const byId = id => document.getElementById(id);

export function showAvatar(node,name,url) {
  const key = url || name;
  if(node.dataset.avatar===key)return;
  node.dataset.avatar=key;
  node.textContent=name.slice(0,1).toUpperCase();
  if(!url)return;
  const image=new Image();
  image.alt='';
  image.onerror=()=>{if(node.firstChild===image)node.textContent=name.slice(0,1).toUpperCase();};
  image.src=url;
  node.replaceChildren(image);
}

async function thumbnail(file) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>12*1024*1024)
    throw new Error('Выбери JPEG, PNG или WebP до 12 МБ.');
  const image=new Image();
  const source=URL.createObjectURL(file);
  try {
    image.src=source;
    await image.decode();
    const side=Math.min(image.naturalHeight,image.naturalWidth);
    if(!side)throw new Error();
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#232323';
    ctx.fillRect(0,0,256,256);
    ctx.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,256,256);
    return canvas.toDataURL('image/jpeg',.82);
  } catch {throw new Error('Не удалось открыть фото. Попробуй другой файл.');}
  finally{URL.revokeObjectURL(source);}
}

export function accountPanel({request,session,accept,signOut,avatarUrl}) {
  let current, mode='login', draft=null, photoVersion=0, busy=false;
  const form=byId('auth-form');
  const message=text=>{const node=byId('account-status');node.textContent=text;node.hidden=!text;};
  function setMode(next){
    mode=next;const creating=mode==='register';
    byId('tab-login').setAttribute('aria-pressed',String(!creating));
    byId('tab-register').setAttribute('aria-pressed',String(creating));
    byId('register-name').hidden=byId('password-help').hidden=byId('nick-help').hidden=!creating;
    byId('auth-password').autocomplete=creating?'new-password':'current-password';
    byId('auth-password').minLength=creating?12:1;
    byId('auth-password').value='';
    byId('auth-submit').textContent=creating?'Создать аккаунт':'Войти';
    message('');
    if(creating && current?.nick){
      byId('auth-nick').value=current.nick;byId('auth-name').value=current.name;
      message('Добавь пароль к своему профилю. Друзья и приглашения сохранятся.');
    }
  }
  function showPhoto(){
    const actual=avatarUrl(current?.avatar);
    showAvatar(byId('profile-avatar'),current?.name||'Гость',draft||actual);
    byId('save-photo').hidden=byId('cancel-photo').hidden=!draft;
    byId('remove-photo').hidden=!actual||!!draft;
  }
  function clearDraft(){
    photoVersion++;
    draft=null;
    byId('photo-file').value='';
    showPhoto();
  }
  function render(row){
    const changed=current?.id!==row?.id, wasRegistered=!!current?.registered;
    current=row;
    const name=row?.name||'Гость', signed=!!row?.registered;
    byId('nav-name').textContent=signed||row?.nick?name:'Войти';
    byId('preview-name').textContent=name;
    byId('preview-nick').textContent=row?.nick?'@'+row.nick:'Гостевой профиль';
    byId('auth-box').hidden=signed;byId('account-settings').hidden=!signed;
    byId('profile-friends').hidden=!row?.nick;
    byId('display-name').value=signed?name:'';
    showAvatar(byId('nav-avatar'),name,avatarUrl(row?.avatar));
    if(changed || wasRegistered!==signed){
      clearDraft();
      if(signed)form.reset();
      else if(row?.nick)setMode('register');
      else if(!row){form.reset();setMode('login');}
    }
    showPhoto();
  }
  async function perform(action){
    if(busy)return;
    busy=true;message('');
    const controls=[...document.querySelectorAll('.account-panel button, .account-panel input')];
    controls.forEach(node=>node.disabled=true);
    try{await action();}
    catch(e){message(e.message || 'Не удалось сохранить изменения.');}
    finally{busy=false;controls.forEach(node=>node.disabled=false);}
  }
  byId('tab-login').onclick=()=>setMode('login');
  byId('tab-register').onclick=()=>setMode('register');
  form.onsubmit=event=>{
    event.preventDefault();
    const nick=byId('auth-nick').value.trim(),password=byId('auth-password').value,name=byId('auth-name').value.trim();
    const creating=mode==='register';
    void perform(async()=>{
      await session();
      const row=await request(creating?'/register':'/login',creating?{nick,name,password}:{nick,password});
      await accept(row,creating);
      message(creating?'Аккаунт создан. Теперь можно добавить фото.':'Ты вошёл в аккаунт.');
    });
  };
  byId('name-form').onsubmit=event=>{
    event.preventDefault();
    const name=byId('display-name').value.trim();
    void perform(async()=>{await accept(await request('/profile',{name}));message('Имя сохранено.');});
  };
  byId('photo-file').onchange=async event=>{
    const file=event.target.files[0];
    clearDraft();message('');
    if(!file)return;
    const version=photoVersion;
    try{
      const image=await thumbnail(file);
      if(version!==photoVersion)return;
      draft=image;showPhoto();message('Предпросмотр готов. Сохрани фото, чтобы его увидели другие игроки.');
    }catch(error){if(version===photoVersion)message(error.message);}
  };
  byId('cancel-photo').onclick=()=>{clearDraft();message('');};
  const changePhoto=value=>perform(async()=>{
    const row=await request('/avatar',{photo:value});
    clearDraft();await accept(row);message(value?'Фото сохранено.':'Фото убрано.');
  });
  byId('save-photo').onclick=()=>{if(draft)void changePhoto(draft.split(',')[1]);};
  byId('remove-photo').onclick=()=>void changePhoto(null);
  byId('logout').onclick=()=>void perform(async()=>{await signOut();message('Ты вышел из аккаунта.');});
  render(null);
  return {render};
}
