import { Chess } from 'chess.js';

const presets = {'3+2': [180000, 2000], '10+0': [600000, 0], '30+0': [1800000, 0]};
const inviteAge = 24 * 60 * 60 * 1000;
const token = () => crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
const publicName = (name, fallback) => typeof name === 'string' && name.trim() ? name.trim().slice(0, 24) : fallback;
const ok = body => Response.json(body, {headers: {'Cache-Control': 'no-store'}});
function fail(message, status = 400) { throw new Response(JSON.stringify({error: message}), {status, headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}}); }

export async function api(request, db, bucket) {
  const one = (sql, ...params) => db.prepare(sql).bind(...params).first();
  const all = async (sql, ...params) => (await db.prepare(sql).bind(...params).all()).results;
  const run = (sql, ...params) => db.prepare(sql).bind(...params).run();
  const now = Date.now();
  const route = new URL(request.url).pathname;
  const auth = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  let body = {};
  if (request.method === 'POST') {
    const maxBytes=route==='/api/avatar'?92000:4096;
    if(Number(request.headers.get('Content-Length'))>maxBytes)fail('Слишком большой запрос',413);
    const reader=request.body?.getReader(), parts=[];
    let size=0;
    if(reader)while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>maxBytes){await reader.cancel();fail('Слишком большой запрос',413);}
      parts.push(value);
    }
    const raw=await new Blob(parts).text();
    try { body = JSON.parse(raw); } catch { fail('Неверный запрос'); }
    if (!body || typeof body !== 'object') fail('Неверный запрос');
  } else if (request.method !== 'GET') fail('Неверный метод', 405);

  if (route === '/api/health' && request.method === 'GET') {
    await one('SELECT id FROM players LIMIT 1');
    return ok({online: true});
  }
  const identity=await accounts({request,route,body,db,one,run,now,auth,bucket});
  if(identity instanceof Response)return identity;
  const player=identity;
  if(now-player.seen>30000)await run('UPDATE players SET seen=? WHERE id=?',now,player.id);
  if (route === '/api/friends') {
    if (!player.nick) fail('Сначала создай профиль');
    if (request.method === 'POST') {
      const nick = typeof body.nick === 'string' ? body.nick.trim().toLowerCase().replace(/^@/, '') : '';
      const other = await one('SELECT id FROM players WHERE nick = ?', nick);
      if (!other) fail('Игрок с таким ником не найден', 404);
      if (other.id === player.id) fail('Это твой ник');
      if (body.action === 'accept') {
        await run("UPDATE friendships SET status = 'accepted' WHERE sender = ? AND receiver = ?", other.id, player.id);
      } else {
        await run("INSERT OR IGNORE INTO friendships SELECT ?, ?, 'pending' WHERE NOT EXISTS (SELECT 1 FROM friendships WHERE sender = ? AND receiver = ?)", player.id, other.id, other.id, player.id);
      }
    }
    return ok(await all(
      'SELECT p.name, p.nick, p.avatar, p.seen, f.status, f.receiver = ? AS incoming FROM friendships f JOIN players p ON p.id = CASE WHEN f.sender = ? THEN f.receiver ELSE f.sender END WHERE f.sender = ? OR f.receiver = ? ORDER BY p.nick',
      player.id, player.id, player.id, player.id
    ));
  }

  const preset = Object.hasOwn(presets, body.preset) ? body.preset : '10+0';
  const initial = () => JSON.stringify({moves: [], w: presets[preset][0], b: presets[preset][0], tick: 0, result: ''});
  if (route === '/api/games' && request.method === 'POST') {
    const id = crypto.randomUUID().replaceAll('-', '');
    await run('INSERT INTO games (id, white, preset, created, state) VALUES (?, ?, ?, ?, ?)', id, player.id, preset, now, initial());
    return ok({id});
  }
  if (route === '/api/quick' && request.method === 'POST') {
    if(body.cancel && typeof body.id==='string'){
      await run('DELETE FROM games WHERE id=? AND white=? AND quick=1 AND black IS NULL',body.id,player.id);
      const paired=await one('SELECT id FROM games WHERE id=? AND black IS NOT NULL AND (white=? OR black=?)',body.id,player.id,player.id);
      return ok(paired || {cancelled:true});
    }
    if (body.cancel) {
      await run('DELETE FROM games WHERE white = ? AND quick = 1 AND black IS NULL', player.id);
      return ok({});
    }
    if (typeof body.waiting === 'string') {
      const own = await one('SELECT id, black FROM games WHERE id = ? AND white = ?', body.waiting, player.id);
      if (own) {
        if (!own.black) await run('UPDATE games SET created = ? WHERE id = ? AND black IS NULL', now, own.id);
        return ok({id:own.id});
      }
      return ok({cancelled:true});
    }
    const id = crypto.randomUUID().replaceAll('-', '');
    const [,,paired] = await db.batch([
      db.prepare('DELETE FROM games WHERE white = ? AND quick = 1 AND black IS NULL').bind(player.id),
      db.prepare('INSERT INTO games (id,white,preset,created,state,quick) VALUES (?,?,?,?,?,1)').bind(id,player.id,preset,now,initial()),
      db.prepare('UPDATE games SET black = ?, match_ticket = ?, quick = 0 WHERE id = (SELECT id FROM games WHERE quick = 1 AND preset = ? AND black IS NULL AND white <> ? AND created > ? ORDER BY created LIMIT 1) RETURNING id').bind(player.id, id, preset, player.id, now - 30000),
      db.prepare('DELETE FROM games WHERE id=? AND EXISTS (SELECT 1 FROM games WHERE black=? AND match_ticket=?)').bind(id,player.id,id)
    ]);
    return ok(paired.results[0] || {id});
  }

  const match = route.match(/^\/api\/games\/([a-f0-9]{32})$/);
  if (!match) fail('Страница не найдена', 404);
  const id = match[1];
  const getGame = () => one('SELECT g.*, w.name AS whiteName, b.name AS blackName, w.avatar AS whiteAvatar, b.avatar AS blackAvatar FROM games g JOIN players w ON w.id = g.white LEFT JOIN players b ON b.id = g.black WHERE g.id = ?', id);
  let game = await getGame();
  if (!game || (!game.black && game.created < now - inviteAge)) fail('Приглашение больше недоступно', 404);
  if (game.white !== player.id && game.black !== player.id) {
    if (request.method !== 'POST' || body.action !== 'join' || game.black || game.quick) fail('Место в этой партии недоступно', 403);
    await run('UPDATE games SET black = ? WHERE id = ? AND black IS NULL', player.id, id);
    game = await getGame();
    if (game.black !== player.id) fail('К партии уже подключился другой игрок', 409);
  }
  const color = game.white === player.id ? 'w' : 'b';
  let state = JSON.parse(game.state);
  if (game.black) {
    const clock = new Chess();
    for (const move of state.moves) clock.move(move);
    const active = clock.turn();
    const other = active === 'w' ? 'b' : 'w';
    let changed = false;
    const remaining = state.tick ? state[active] - (now - state.tick) : state[active];
    if (!state.result && remaining <= 0) {
      state[active] = 0;
      state.result = clock.isInsufficientMaterial() ? 'draw' : other + ':time';
      changed = true;
    }
    if (!state.result && request.method === 'POST') {
      if (body.action === 'resign') {
        state.result = (color === 'w' ? 'b' : 'w') + ':resign';
        state[active] = remaining;
        changed = true;
      }
      if (body.action === 'move') {
        if (active !== color) fail('Сейчас очередь соперника', 409);
        const from = body.from, to = body.to;
        if (typeof from !== 'string' || typeof to !== 'string' || !/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) fail('Неверный ход');
        let played;
        try { played = clock.move({from,to,promotion:body.promotion}); } catch { fail('Так ходить нельзя'); }
        state.moves.push(played.san);
        state[active] = remaining + presets[game.preset][1];
        state.tick = now;
        if (clock.isCheckmate()) state.result = active + ':mate';
        else if (clock.isDraw()) state.result = 'draw';
        changed = true;
      }
    }
    if (changed) {
      const updated = await one('UPDATE games SET state = ?, revision = revision + 1 WHERE id = ? AND revision = ? RETURNING revision', JSON.stringify(state), id, game.revision);
      if (updated) game.revision = updated.revision;
      else {
        game = await getGame();
        state = JSON.parse(game.state);
        if (request.method === 'POST' && body.action === 'move') fail('Позиция изменилась. Попробуй ещё раз.', 409);
      }
    }
  }
  return ok({id, color, preset:game.preset, white:game.whiteName, black:game.blackName, whiteAvatar:game.whiteAvatar, blackAvatar:game.blackAvatar, revision:game.revision, state, now});
}
