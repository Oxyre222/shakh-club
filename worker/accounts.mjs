import bcrypt from 'bcryptjs';

const sessionLifetime = 30 * 24 * 60 * 60 * 1000;
const nickPattern = /^[a-z0-9_]{3,20}$/;
const cleanNick = nick => typeof nick === 'string' ? nick.trim().toLowerCase() : '';
const digestOf = async value => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
};
const publicPlayer = row => ({id:row.id, name:row.name, nick:row.nick, avatar:row.avatar || null, registered:!!row.registered});
const publicFields = 'id, name, nick, avatar, seen, (password_hash IS NOT NULL) AS registered';

async function accounts({request,route,body,db,one,run,now,auth,bucket}) {
  const method = request.method;
  const isPost = method === 'POST';
  const digest = auth ? await digestOf(auth) : null;
  const stmt = (sql,...params) => db.prepare(sql).bind(...params);
  async function limit(key, maximum) {
    const windowMs = 10*60*1000;
    const id = await digestOf(route+'/'+key);
    const result = await one('INSERT INTO auth_limits (bucket,expires,attempts) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING attempts',id,now+windowMs,now,now);
    if(result.attempts>maximum) fail('Слишком много попыток. Попробуй через 10 минут.',429);
  }
  if (isPost && ['/api/login','/api/register'].includes(route)) {
    await run('DELETE FROM auth_limits WHERE expires<=?',now);
    const ip=request.headers.get('CF-Connecting-IP');
    if(ip)await limit('ip/'+ip, route==='/api/login'?90:18);
  }
  if (isPost && route==='/api/login') {
    const nick=cleanNick(body.nick);
    if(!nickPattern.test(nick)||typeof body.password!=='string'||!body.password.length||bcrypt.truncates(body.password))fail('Неверный логин или пароль',401);
    await limit('login/'+nick,15);
    const row=await one('SELECT '+publicFields+', password_hash FROM players WHERE nick=?',nick);
    const matches=await bcrypt.compare(body.password,row?.password_hash || ('$2b$11$'+'.'.repeat(53)));
    if(!row?.password_hash || !matches)fail('Неверный логин или пароль',401);
    const bearer=token();
    await db.batch([stmt('DELETE FROM login_sessions WHERE expires<=?',now),
      stmt('INSERT INTO login_sessions (digest,player_id,expires) VALUES (?,?,?)',await digestOf(bearer),row.id,now+sessionLifetime)]);
    return ok({...publicPlayer(row),token:bearer});
  }
  if(method==='GET' && route.startsWith('/api/avatars/')) {
    const key=route.slice('/api/avatars/'.length);
    if(!/^[a-f0-9]{32}$/.test(key) || !await one('SELECT id FROM players WHERE avatar=?',key))fail('Фото недоступно',404);
    if(!bucket)fail('Хранилище фотографий недоступно',503);
    const photo=await bucket.get('avatars/'+key);
    if(!photo)fail('Фото недоступно',404);
    return new Response(photo.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'}});
  }
  const player = auth && await one('SELECT '+publicFields+' FROM players WHERE (password_hash IS NULL AND token=?) OR id=(SELECT player_id FROM login_sessions WHERE digest=? AND expires>?)',auth,digest,now);
  if(isPost && route==='/api/session') {
    if(player)return ok({...publicPlayer(player),token:auth});
    if(auth)fail('Время входа истекло. Войди снова.',401);
    const guest={id:crypto.randomUUID(),token:token(),name:'Гость',nick:null,avatar:null,registered:false};
    await run('INSERT INTO players (id,token,name,seen) VALUES (?,?,?,?)',guest.id,guest.token,guest.name,now);
    return ok(guest);
  }
  if (!player) fail('Войди в профиль ещё раз',401);
  if (isPost && route==='/api/register') {
    if(player.registered)fail('Ты уже вошёл в аккаунт',409);
    const nick=cleanNick(body.nick), name=publicName(body.name,nick);
    if(!nickPattern.test(nick))fail('Логин должен содержать 3–20 латинских букв, цифр или подчёркиваний');
    if(typeof body.password!=='string'||[...body.password].length<12)fail('Пароль должен содержать минимум 12 символов');
    if(bcrypt.truncates(body.password))fail('Максимальная длина пароля — 72 байта. Выбери более короткую фразу.');
    await limit('guest/'+player.id,12);
    const hash=await bcrypt.hash(body.password,11);
    const bearer=token();
    const [update]=await db.batch([
      stmt('UPDATE OR IGNORE players SET nick=?,name=?,password_hash=?,token=? WHERE id=? AND password_hash IS NULL AND token=? RETURNING '+publicFields,nick,name,hash,token(),player.id,auth),
      stmt('INSERT INTO login_sessions (digest,player_id,expires) SELECT ?,?,? WHERE changes()=1',await digestOf(bearer),player.id,now+sessionLifetime)
    ]);
    if(!update.results.length)fail('Этот логин уже занят или профиль уже зарегистрирован',409);
    return ok({...publicPlayer(update.results[0]),token:bearer});
  }
  if (isPost && route==='/api/logout') {
    if(player.registered)await run('DELETE FROM login_sessions WHERE digest=?',digest);
    return ok({signedOut:true});
  }
  if(isPost && route==='/api/profile') {
    const name=publicName(body.name,'');
    if(!name)fail('Введи имя игрока');
    if(!player.registered && !player.nick)fail('Сначала зарегистрируй профиль',403);
    const updated=await one('UPDATE players SET name=? WHERE id=? RETURNING '+publicFields,name,player.id);
    return ok(publicPlayer(updated));
  }
  if(isPost && route==='/api/avatar') {
    if(!player.registered)fail('Сначала зарегистрируй профиль',403);
    if(!bucket)fail('Хранилище фотографий недоступно',503);
    const old=player.avatar || null;
    let key=null;
    if(body.photo!==null){
      const bytes=avatarBytes(body.photo);
      key=crypto.randomUUID().replaceAll('-','');
      await bucket.put('avatars/'+key,bytes,{httpMetadata:{contentType:'image/jpeg'}});
    }
    const updated=await one('UPDATE players SET avatar=? WHERE id=? AND avatar IS ? RETURNING '+publicFields,key,player.id,old);
    if(!updated){if(key)await bucket.delete('avatars/'+key);fail('Фото уже изменилось. Обнови страницу.',409);}
    if(old)await bucket.delete('avatars/'+old);
    return ok(publicPlayer(updated));
  }
  return player;
}

// The browser sends a square, re-encoded JPEG thumbnail. Validate the image
// signature and dimensions before storing it as an image/jpeg object.
function avatarBytes(value) {
  if(typeof value!=='string'||value.length>90000||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))fail('Выбери другое изображение');
  const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  const n=bytes.length;
  if(n<16||bytes[0]!==255||bytes[1]!==216||bytes[n-2]!==255||bytes[n-1]!==217)fail('Требуется изображение JPEG');
  for(let i=2;i+9<n && bytes[i]===255;){
    const marker=bytes[i+1], length=bytes[i+2]*256+bytes[i+3];
    if(length<2||i+2+length>n||marker===218)break;
    if([192,193,194].includes(marker)){
      const height=bytes[i+5]*256+bytes[i+6],width=bytes[i+7]*256+bytes[i+8];
      if(height===256 && width===256)return bytes;
      break;
    }
    i+=2+length;
  }
  fail('Не удалось прочитать миниатюру изображения');
}
