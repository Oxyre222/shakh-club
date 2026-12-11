import { Chess } from './chess.js';
import { pieceArt, pieceNames } from './pieces.js';

import { setIcon } from './icons.js';
import { enableAudio, playSound } from './audio.js';
import { setupStudy } from './study.js';
import './sculpture.js';
import { accountPanel,showAvatar } from './account.js';
const apiOrigin = location.hostname==='oxyre222.github.io' ? 'https://hod-chess-room.reflectivebeak32.chatgpt.site' : '';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
$$('[data-icon]').forEach(node=>setIcon(node,node.dataset.icon));
const presets = {'3+2':[180000,2000],'10+0':[600000,0],'30+0':[1800000,0]};
const board = $('#board');
const dialog = $('#dialog');
let selected = null;
let facing = 'w';
let preset = '10+0';
let chess = new Chess();
let player;
let online = null;
let waiting = false;
let networkBusy = false;
let pollBusy = false;
let clock;
let localHistory = [];
let lastMove = null;
let toastTimer;
let sound = read('hod-sound') !== 'off';
let bot=null, botWorker, localId, recordedId, localPreset;
const levels=[
  {name:'Новичок',depth:1,error:65},{name:'Любитель',depth:2,error:28},
  {name:'Тактик',depth:3,error:8},{name:'Эксперт',depth:4,error:0}
];
const customName='Свой уровень';
function settings(raw) {
  if(!raw || !Number.isFinite(raw.depth) || !Number.isFinite(raw.error)) return {...levels[1]};
  const depth=Math.max(1,Math.min(4,Math.round(raw.depth))), error=Math.max(0,Math.min(80,Math.round(raw.error)));
  return {depth,error,name:levels.find(l=>l.depth===depth&&l.error===error)?.name || customName};
}
function storedJson(key){try{return JSON.parse(read(key));}catch{return null;}}
let choice=settings(storedJson('shakh-bot-settings'));
let sessionTask;
const files = 'abcdefgh';
const cells = new Map();
let page = 'home';

function notify(text) {
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 2700);
}
function soundCue(kind) { if(sound) playSound(kind); }
async function armSound(){if(sound)await enableAudio();}
document.addEventListener('pointerdown',armSound,{passive:true});
document.addEventListener('keydown',armSound);
function soundButton() {
  const button = $('#sound');
  button.setAttribute('aria-pressed',String(sound));
  button.title = sound ? 'Выключить звук' : 'Включить звук';
  setIcon(button.querySelector('[data-icon]'),sound?'sound':'muted');
}
$('#sound').onclick = async () => {
  sound = !sound;
  save('hod-sound',sound?'on':'off');
  soundButton();
  if (sound) { await armSound(); soundCue('move'); }
};
soundButton();

function showDialog(title, html) {
  $('#dialog-title').textContent = title;
  $('#dialog-body').innerHTML = '<div class="dialog-content">'+html+'</div>';
  if (!dialog.open) dialog.showModal();
}
$('#close-dialog').onclick = () => dialog.close();
function route() {
  const key = location.hash.slice(1);
  page = ['game','friends','profile','puzzles','reports'].includes(key) ? key : 'home';
  for (const section of $$('.page')) section.hidden = section.id !== page;
  for (const tab of $$('.nav a')) {
    if (tab.dataset.page === page) tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  if(page==='reports')study.openReports();
  if(page==='home')$('#resume').hidden=!(online||bot||chess.history().length) || !!activeResult();
  if (page === 'friends') refreshFriends().catch(error => notify(error.message));
}
window.addEventListener('hashchange',route);

async function request(path, data) {
  const headers = {Accept:'application/json'};
  const stored = read('hod-token');
  if (player?.token || stored) headers.Authorization = 'Bearer ' + (player?.token || stored);
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(apiOrigin+'/api'+path,{method:data === undefined?'GET':'POST',headers,body:data === undefined?undefined:JSON.stringify(data)});
  let result;
  try { result = await response.json(); }
  catch { throw new Error('Сетевой режим временно недоступен'); }
  if (!response.ok) {const error=new Error(result.error || 'Сетевой режим временно недоступен');error.status=response.status;throw error;}
  return result;
}
async function session() {
  if (player) return player;
  sessionTask ??= request('/session',{}).catch(async error=>{
    if(error.status!==401)throw error;
    clearIdentity();notify('Сеанс закончился. Для доступа к аккаунту войди снова.');
    return request('/session',{});
  }).then(result=>{
    player=result;save('hod-token',result.token);account.render(player);
    study.setOwner(result.registered?result.id:null);
    setConnection(true);return player;
  }).finally(()=>{sessionTask=undefined;});
  return sessionTask;
}
function setConnection(onlineNow) {
  $('.rail').classList.toggle('online',onlineNow);
  $('#connection').textContent = onlineNow ? 'Сеть доступна' : 'Локальный режим';
}
const avatarUrl=key=>/^[a-f0-9]{32}$/.test(key || '')?apiOrigin+'/api/avatars/'+key:null;
function clearIdentity(){
  player=null;
  try{localStorage.removeItem('hod-token');}catch{}
  study.setOwner(null);account.render(null);friendList([]);
  waiting=false;syncSearch();startLocal();
}
async function acceptIdentity(row,upgrade=false) {
  const changed=player?.id!==row.id;
  if(changed && online && !online.state.result){
    if(waiting)await request('/quick',{cancel:true}).catch(()=>{});
    else if(online.black && player?.id)sessionStorage.setItem('shakh-room-'+player.id,online.id);
  }
  if(changed){waiting=false;syncSearch();startLocal();friendList([]);}
  player={...(!changed?player:{}),...row};
  if(row.token)save('hod-token',row.token);
  study.setOwner(player.registered?player.id:null,upgrade);
  account.render(player);setConnection(true);
  if(changed && player.registered){
    const id=sessionStorage.getItem('shakh-room-'+player.id);
    if(id){try{const game=await request('/games/'+id);if(!game.state.result)applyNetwork(game,true);}catch{}}
  }
  if(player.nick)refreshFriends().catch(()=>{});
}
async function signOut(){
  if(waiting)await request('/quick',{cancel:true});
  if(online?.black && !online.state.result)sessionStorage.setItem('shakh-room-'+player.id,online.id);
  await request('/logout',{});
  clearIdentity();
}
window.addEventListener('storage',event=>{if(event.key==='hod-token' && event.newValue!==(player?.token || null))location.reload();});
function friendList(people) {
  const list = $('#friends-list');
  list.replaceChildren();
  const incoming = people.filter(person => person.incoming && person.status === 'pending').length;
  $('#friend-count').textContent = incoming;
  $('#friend-count').hidden = !incoming;
  if (!people.length) {
    const note = document.createElement('p');
    note.textContent = 'Запросов и друзей пока нет.';
    list.append(note);
  }
  for (const person of people) {
    const line = document.createElement('div');
    const avatar = document.createElement('span');
    const info = document.createElement('div');
    const name = document.createElement('strong');
    const nick = document.createElement('small');
    line.className = 'friend-row'; avatar.className = 'avatar';
    showAvatar(avatar,person.name,avatarUrl(person.avatar));
    name.textContent = person.name;
    const status = person.status === 'accepted' ? (Date.now()-person.seen < 70000 ? ' · в сети' : '') : (person.incoming ? ' · входящий запрос' : ' · ждёт ответа');
    nick.textContent = '@'+person.nick+status;
    info.append(name,nick); line.append(avatar,info);
    if (person.status === 'accepted' || person.incoming) {
      const button = document.createElement('button');
      button.className = 'secondary';
      button.textContent = person.status === 'accepted' ? 'Пригласить' : 'Принять';
      button.onclick = async () => {
        try {
          if (person.status === 'accepted') await invite(person.name);
          else friendList(await request('/friends',{action:'accept',nick:person.nick}));
        } catch (error) { notify(error.message); }
      };
      line.append(button);
    }
    list.append(line);
  }
}
async function refreshFriends() {
  if(player?.nick){ const id=player.id, result=await request('/friends'); if(player?.id===id)friendList(result); }
}
$('#friend-form').onsubmit = async event => {
  event.preventDefault();
  if (!player?.nick) { location.hash = 'profile'; notify('Сначала создай профиль'); return; }
  try {
    friendList(await request('/friends',Object.fromEntries(new FormData(event.currentTarget))));
    $('#friend-form').reset(); notify('Запрос добавлен');
  } catch (error) { notify(error.message); }
};

function initBoard() {
  board.replaceChildren();
  cells.clear();
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const file = files[facing === 'w'?col:7-col];
    const rank = facing === 'w'?8-row:row+1;
    const sq = file + rank;
    const button = document.createElement('button');
    button.className = 'square'+((row+col)%2?' dark':'');
    button.type = 'button';
    button.onclick = () => selectSquare(sq);
    button.ondragover = event => event.preventDefault();
    button.ondrop = event => { event.preventDefault(); if (selected) selectSquare(sq); };
    const art = document.createElement('img');
    art.className = 'piece'; art.alt = ''; art.draggable = false;
    button.append(art);
    if (col === 0 || row === 7) {
      for (const [kind,value] of [...(col===0?[['rank',rank]]:[]),...(row===7?[['file',file]]:[])]) {
        const coord = document.createElement('span');
        coord.className = 'coord '+kind; coord.textContent = value; coord.setAttribute('aria-hidden','true');
        button.append(coord);
      }
    }
    button.ondragstart = event => {
      const piece = chess.get(sq);
      if (!canMove() || piece?.color !== chess.turn()) { event.preventDefault(); return; }
      selected = sq;
      event.dataTransfer.setData('text/plain',sq);
      event.dataTransfer.effectAllowed = 'move';
      renderBoard();
    };
    cells.set(sq,{button,art,col,row}); board.append(button);
  }
}
function renderBoard(animate) {
  const legal = new Set(selected ? chess.moves({square:selected,verbose:true}).map(move => move.to) : []);
  for (const [sq,{button,art,col,row}] of cells) {
    const piece = chess.get(sq);
    button.classList.toggle('occupied',!!piece);
    button.classList.toggle('selected',sq === selected);
    button.classList.toggle('legal',legal.has(sq));
    button.classList.toggle('last',sq === lastMove?.from || sq === lastMove?.to);
    button.setAttribute('aria-label',piece ? sq+' · '+(piece.color==='w'?'белые':'чёрные')+' · '+pieceNames[piece.type] : sq);
    button.draggable = !!piece;
    art.hidden = !piece;
    if (piece) {
      const uri = pieceArt(piece.color,piece.type);
      if (art.getAttribute('src') !== uri) art.src = uri;
    }
    if (animate?.to === sq) {
      const start = cells.get(animate.from);
      art.classList.remove('piece-in');
      art.style.setProperty('--dx',(start.col-col)*116+'%');
      art.style.setProperty('--dy',(start.row-row)*116+'%');
      void art.offsetWidth;
      art.classList.add('piece-in');
    }
  }
}
const colorName = color => color === 'w' ? 'Белые' : 'Чёрные';
function resultLabel(result) {
  if (result === 'draw') return 'Ничья';
  const [winner,cause] = result.split(':');
  return colorName(winner)+' победили'+({mate:' · мат',time:' · по времени',resign:' · соперник сдался'}[cause]||'');
}
function activeResult() { return online?.state.result || (!online && clock.result) || ''; }
function canMove() { return !networkBusy && !waiting && !activeResult() && (!bot || chess.turn()==='w') && (!online || online.black && online.color === chess.turn()); }
function resultFromBoard() {
  if (chess.isCheckmate()) return (chess.turn()==='w'?'b':'w')+':mate';
  if (chess.isDraw()) return 'draw';
  return '';
}
function renderStatus() {
  const result = activeResult();
  $('#game-status').textContent = result ? resultLabel(result) : online && !online.black ? 'Ждём соперника' :
    ((bot ? (chess.turn()==='w'?'Твой ход':'Бот обдумывает ход') : online ? (chess.turn()===online.color?'Твой ход':'Ход соперника') : (chess.turn()==='w'?'Ход белых':'Ход чёрных'))+(chess.isCheck()?' · шах':''));
  $('#mode-label').textContent = online ? 'Сетевая партия' : bot ? 'Бот · '+bot.name : 'Локальная партия';
  $('#undo').hidden = !!online;
  $('#resign').hidden = !!result || (online ? !online.black : !bot && !lastMove);
  $('#bot-setup').textContent=bot && !result?'Настроить бота':'Играть с ботом';
  $('#undo').disabled=!!result||!lastMove;
  if(result) {
    const id=online?.id || localId;
    if(recordedId!==id){
      recordedId=id;
      const mode=online?'По сети · '+online.white+' / '+(online.black||'Гость') : bot?'Бот · '+bot.name:'На одном экране';
      study.saveGame({id,mode,result,date:Date.now(),moves:chess.history()});
    }
    document.getElementById('game-report').hidden=false;
  } else document.getElementById('game-report').hidden=true;
}
function renderMoves() {
  const container = $('#moves');
  container.replaceChildren();
  const history = chess.history();
  if (!history.length) {
    const note = document.createElement('p'); note.textContent = 'Сделай первый ход'; container.append(note);
  }
  for (let index = 0; index < history.length; index += 2) {
    const row = document.createElement('div'); row.className = 'move-row';
    const number = document.createElement('span'); number.textContent = (index/2+1)+'.';
    const white = document.createElement('b'); white.textContent = history[index];
    const black = document.createElement('b'); black.textContent = history[index+1] || '';
    row.append(number,white,black); container.append(row);
  }
  container.scrollTop = container.scrollHeight;
}
function renderClocks() {
  const data = online?.state || clock;
  const current = chess.turn();
  const ended = !!activeResult();
  for (const [selector,color] of [['#player-top',facing==='w'?'b':'w'],['#player-bottom',facing]]) {
    const node = $(selector);
    const name = online?.[color==='w'?'white':'black'] || (bot?(color==='b'?'Бот · '+bot.name:(player?.name || 'Ты')):colorName(color));
    const avatar = node.querySelector('.avatar');
    const time = node.querySelector('time');
    const ms = data[color] - (!ended && data.tick && current===color ? Math.max(0,Date.now()-(online?.offset||0)-data.tick):0);
    const seconds = Math.ceil(Math.max(0,ms)/1000);
    node.querySelector('strong').textContent = name;
    node.querySelector('small').textContent = online ? (color===online.color?'Ты':(online.black?'Соперник':'Свободное место'))+' · '+colorName(color).toLowerCase() : (bot ? colorName(color) : 'Локальная партия');
    const key=online?.[color==='w'?'whiteAvatar':'blackAvatar'] || (bot && color==='w'?player?.avatar:null);
    showAvatar(avatar,color==='w'?'Б':'Ч',avatarUrl(key));
    avatar.classList.toggle('light-avatar',color==='w');
    avatar.classList.toggle('dark-avatar',color==='b');
    time.textContent = String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
    time.classList.toggle('active-clock',!ended && current===color);
    if (!online && !ended && data.tick && current===color && ms<=0) {
      clock.result = chess.isInsufficientMaterial()?'draw':(color==='w'?'b':'w')+':time';
      clock[color] = 0;
      renderStatus(); persistLocal(); stopBot(); soundCue('end');
    }
  }
}
function draw(move) { renderBoard(move); renderMoves(); renderStatus(); renderClocks(); }
function startLocal(clearSaved = true) {
  stopBot(); bot=null; localId=crypto.randomUUID(); recordedId=null; localPreset=preset;
  online = null; selected = null; lastMove = null; chess = new Chess();
  if (clearSaved) { try { sessionStorage.removeItem('hod-game'); sessionStorage.removeItem('shakh-local'); } catch {} }
  localHistory = [];
  clock = {w:presets[preset][0],b:presets[preset][0],tick:0,result:''};
  draw();
}
function applyNetwork(result, reset = false) {
  if (!reset && online?.id !== result.id) return;
  if (!reset && (online.revision > result.revision || online.black && !result.black)) return;
  const old = reset ? 0 : online.state.moves.length;
  const wasReady = !reset && !!online.black;
  const previousResult = !reset && online.state.result;
  online = {...result,offset:Date.now()-result.now};
  if (online.black && !online.state.result) {
    try { sessionStorage.setItem('hod-game',online.id); } catch {}
  }
  if (reset) { stopBot(); bot=null; try{sessionStorage.removeItem('shakh-local');}catch{} selected = null; facing = online.color; initBoard(); }
  const changed = reset || old !== result.state.moves.length;
  let move;
  if (changed) {
    chess = new Chess();
    for (const san of result.state.moves) move = chess.move(san);
    lastMove = move || null;
    selected = null;
  }
  if (online.black && !wasReady) {
    waiting = false; syncSearch(); location.hash = 'game'; soundCue('start');
    if (dialog.open && $('#invite-link')) dialog.close();
  }
  if (changed || !wasReady || previousResult !== online.state.result) draw(!reset && move);
  if (online.state.result && !previousResult && !reset) soundCue('end');
  else if (!reset && move) soundCue(chess.isCheck()?'check':move.captured?'capture':'move');
}
async function playMove(move) {
  if (!canMove()) return;
  if (online) {
    networkBusy = true;
    try { applyNetwork(await request('/games/'+online.id,{action:'move',from:move.from,to:move.to,promotion:move.promotion})); }
    catch (error) { notify(error.message); }
    finally { networkBusy = false; }
    return;
  }
  localMove(move);
  if(bot&&!clock.result)scheduleBot();
}
function localMove(move) {
  renderClocks();
  if(clock.result)return;
  const active = chess.turn();
  const now = Date.now();
  localHistory.push({...clock});
  if (clock.tick) clock[active] -= now-clock.tick;
  clock[active] += presets[localPreset][1];
  clock.tick = now;
  lastMove = chess.move(move);
  clock.result = resultFromBoard();
  selected = null;
  draw(lastMove);
  persistLocal();
  soundCue(clock.result?'end':chess.isCheck()?'check':lastMove.captured?'capture':'move');
}
function promote(matches,callback) {
  showDialog('Превратить пешку','<div class="promotion"></div>');
  for (const move of matches) {
    const button=document.createElement('button'),image=new Image();
    image.src=pieceArt(move.color,move.promotion);image.alt=pieceNames[move.promotion];
    button.append(image);$('.promotion').append(button);
    button.onclick=()=>{dialog.close();callback(move);};
  }
}
function selectSquare(sq) {
  if (!canMove()) return;
  const matches = selected && chess.moves({square:selected,verbose:true}).filter(move => move.to === sq);
  if (matches?.length > 1) {
    promote(matches,move=>void playMove(move));
  } else if (matches?.length) void playMove(matches[0]);
  else {
    selected = chess.get(sq)?.color === chess.turn() && selected !== sq ? sq : null;
    renderBoard();
  }
}
$('#flip').onclick = () => { facing = facing==='w'?'b':'w'; initBoard(); draw(); };
$('#undo').onclick = () => {
  if (!localHistory.length || online || activeResult()) return;
  stopBot();
  if(bot && chess.turn()==='w' && localHistory.length>=2){chess.undo();localHistory.pop();}
  chess.undo(); clock = localHistory.pop();
  if (clock.tick) clock.tick = Date.now();
  lastMove = chess.history({verbose:true}).at(-1) || null;
  selected = null; draw();persistLocal();
};
$('#resign').onclick = () => {
  showDialog('Сдаться в этой партии?','<p>Победа будет засчитана сопернику.</p><button class="primary" id="confirm-resign">Сдаться</button>');
  $('#confirm-resign').onclick = async () => {
    try {
      if(online)applyNetwork(await request('/games/'+online.id,{action:'resign'}));
      else{stopBot();clock.result=(bot || chess.turn()==='w'?'b':'w')+':resign';draw();persistLocal();soundCue('end');}
      dialog.close();
    }
    catch (error) { notify(error.message); }
  };
};
function withReplacement(callback) {
  if (waiting || online?.black && !online.state.result) {
    notify('Сначала заверши партию или отмени поиск');
    return;
  }
  return callback();
}
$$('[data-time]').forEach(button => {
  button.onclick = () => withReplacement(() => {
    preset = button.dataset.time;
    $$('[data-time]').forEach(item => item.setAttribute('aria-pressed',String(preset===item.dataset.time)));
    if (!online && !bot && !lastMove) startLocal();
  });
});
$('#local').onclick = () => withReplacement(() => { facing = 'w'; initBoard(); startLocal(); soundCue('start'); });
let queuedRequest, cancelling=false;
function syncSearch() {
  $('#match-label').textContent=cancelling?'Отменяем…':waiting?'Отменить поиск':'Найти соперника';
  $('#match').disabled=cancelling;
}
$('#match').onclick=async()=>{
  if(cancelling)return;
  if(waiting){
    cancelling=true;syncSearch();
    try{
      const ticket=await queuedRequest;
      const result=await request('/quick',{cancel:true,id:ticket?.id||online?.id});
      if(result.id){applyNetwork(await request('/games/'+result.id),true);notify('Соперник уже найден');}
      else{waiting=false;online=null;startLocal();notify('Поиск отменён');}
    }catch(error){notify(error.message);}
    finally{cancelling=false;syncSearch();}
    return;
  }
  if(online?.black && !online.state.result){notify('Сначала заверши партию');return;}
  waiting=true;syncSearch();
  const task=session().then(()=>request('/quick',{preset}));
  queuedRequest=task;
  try{
    const {id}=await task;
    if(cancelling||!waiting||queuedRequest!==task)return;
    const game=await request('/games/'+id);
    if(cancelling||!waiting||queuedRequest!==task)return;
    applyNetwork(game,true);
    if(waiting)notify('Ищем игрока с таким же контролем времени');
  }catch(error){
    if(!cancelling){waiting=false;notify(error.message);}
    else if(!online)waiting=false;
  }finally{syncSearch();}
};
async function invite(name) {
  return withReplacement(async () => {
    await session();
    const {id} = await request('/games',{preset});
    applyNetwork(await request('/games/'+id),true);
    const url = new URL(location.pathname,location.origin);
    url.searchParams.set('game',id);
    showDialog('Приглашение готово','<p id="invite-note"></p><input class="dialog-input" id="invite-link" aria-label="Ссылка на партию" readonly><button class="primary" id="copy-link">Скопировать ссылку</button>');
    $('#invite-note').textContent = (name ? 'Отправь игроку '+name+' ссылку.' : 'Отправь ссылку другу.')+' Она действует 24 часа.';
    $('#invite-link').value = url.href;
    $('#copy-link').onclick = async () => {
      try { await navigator.clipboard.writeText(url.href); $('#copy-link').textContent = 'Ссылка скопирована'; }
      catch { $('#invite-link').select(); $('#copy-link').textContent = 'Ссылка выделена'; }
    };
  });
}
$('#invite-top').onclick = () => invite().catch(error => notify(error.message));
function stopBot(){botWorker?.terminate();botWorker=null;}
function scheduleBot() {
  stopBot();
  if(!bot || chess.turn()!=='b'||activeResult())return;
  const expected=chess.fen();
  const worker=new Worker(new URL('./engine.js',import.meta.url),{type:'module'});botWorker=worker;
  const failure=()=>{
    if(botWorker!==worker)return;
    stopBot(); notify('Расчёт прервался. Открой настройки бота и нажми «Применить».');
  };
  worker.onerror=failure;
  worker.onmessage=({data})=>{
    if(botWorker!==worker || expected!==chess.fen()||activeResult())return;
    if(!data.result){failure();return;}
    const move=data.result;stopBot();localMove({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});
  };
  worker.postMessage({type:'bot',fen:expected,settings:bot});
}
function persistLocal(){
  if(online)return;
  try{sessionStorage.setItem('shakh-local',JSON.stringify({id:localId,moves:chess.history(),clock,history:localHistory,bot,preset:localPreset,facing}));}catch{}
}
function restoreLocal(){
  try{
    const saved=JSON.parse(sessionStorage.getItem('shakh-local'));
    if(!saved || !Object.hasOwn(presets,saved.preset) || !saved.id)return;
    const restored=new Chess();for(const san of saved.moves)restored.move(san);
    chess=restored;clock=saved.clock;localHistory=saved.history;localId=saved.id;localPreset=saved.preset;
    bot=saved.bot?settings(saved.bot):null;facing=saved.facing==='b'?'b':'w';
    lastMove=chess.history({verbose:true}).at(-1);initBoard();draw();scheduleBot();
  }catch{startLocal();}
}
function botDialog(edit=false) {
  withReplacement(()=>{
    let selected={...(edit?bot:choice)};
    showDialog(edit?'Настройки бота':'Игра с ботом','<div id="levels" class="level-grid"></div><details class="tuning"><summary>Своя сложность</summary><label for="depth">Глубина поиска <output id="depth-value"></output></label><input id="depth" type="range" min="1" max="4"><label for="mistake">Вероятность ошибки <output id="mistake-value"></output></label><input id="mistake" type="range" min="0" max="80"></details><p id="bot-info"></p><button id="bot-start" class="primary"></button>');
    $('#bot-start').textContent=edit?'Применить':'Начать партию';
    if(selected.name===customName)$('.tuning').open=true;
    function update(){
      selected=settings(selected);
      $('#depth').value=selected.depth;$('#depth-value').textContent=selected.depth+' из 4';
      $('#mistake').value=selected.error;$('#mistake-value').textContent=selected.error+'%';
      $('#bot-info').textContent=selected.name+' · Ты играешь белыми.';
      $$('.level-choice').forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===selected.name)));
    }
    levels.forEach(level=>{const button=document.createElement('button');button.className='level-choice';button.textContent=level.name;
      button.onclick=()=>{selected={...level};update();};$('#levels').append(button);});
    $('#depth').oninput=$('#mistake').oninput=()=>{selected={depth:Number($('#depth').value),error:Number($('#mistake').value)};update();};
    update();
    $('#bot-start').onclick=()=>{
      choice={...selected};save('shakh-bot-settings',JSON.stringify(choice));
      if(!edit){facing='w';initBoard();startLocal();}
      bot={...choice};draw();persistLocal();scheduleBot();location.hash='game';dialog.close();soundCue('start');
    };
  });
}
$('#bot-setup').onclick=()=>botDialog(!!bot&&!activeResult());
$('#home-bot').onclick=()=>botDialog(!!bot&&!activeResult());
$('#home-online').onclick=()=>{
  if(online){location.hash='game';return;}
  showDialog('Игра по сети','<p>Найди соперника или отправь другу ссылку на закрытую партию.</p><label for="network-time">Контроль времени</label><select id="network-time"><option value="3+2">Блиц · 3+2</option><option value="10+0">Рапид · 10 минут</option><option value="30+0">Классика · 30 минут</option></select><button class="primary" id="find-online">Найти соперника</button><button class="secondary" id="invite-online">Пригласить друга</button>');
  $('#network-time').value=preset;
  for(const [id,target] of [['find-online','match'],['invite-online','invite-top']])$('#'+id).onclick=()=>{
    preset=$('#network-time').value;
    $$('[data-time]').forEach(item=>item.setAttribute('aria-pressed',String(preset===item.dataset.time)));
    dialog.close();location.hash='game';$('#'+target).click();
  };
};
let quickTick = 0;
async function poll() {
  if (!online || cancelling || networkBusy || pollBusy || online.state.result) return;
  pollBusy = true;
  const previousId = online.id;
  try {
    let result = await request('/games/'+previousId);
    if (!result.black && waiting && ++quickTick % 4 === 0) {
      const {id} = await request('/quick',{preset,waiting:previousId});
      if (id && id !== previousId && waiting && online?.id === previousId) { applyNetwork(await request('/games/'+id),true); return; }
    }
    if (!cancelling && online?.id === previousId && !networkBusy) applyNetwork(result);
  } catch { /* A temporary network error is retried on the next tick. */ }
  finally { pollBusy = false; }
}
async function entry() {
  const inviteId = new URL(location.href).searchParams.get('game');
  if (inviteId && /^[a-f0-9]{32}$/.test(inviteId)) {
    showDialog('Тебя пригласили сыграть','<p>Присоединись к партии, чтобы занять место у доски.</p><button class="primary" id="join">Присоединиться</button>');
    $('#join').onclick = async () => {
      try {
        await session();
        applyNetwork(await request('/games/'+inviteId,{action:'join'}),true);
        dialog.close();
        history.replaceState(null,'',location.pathname+'#game');
      } catch (error) { notify(error.message); }
    };
  }
  try {
    if (read('hod-token')) {
      await session();
      const active = sessionStorage.getItem('hod-game');
      if (!inviteId && active) {
        try {
          const game = await request('/games/'+active);
          if (!game.state.result && !online) applyNetwork(game,true);
          else if (game.state.result) {
            study.saveGame({id:game.id,mode:'По сети · '+game.white+' / '+game.black,result:game.state.result,date:Date.now(),moves:game.state.moves});
            sessionStorage.removeItem('hod-game');
          }
        } catch {}
      }
      if (page==='friends') await refreshFriends();
    }
    else { await request('/health'); setConnection(true); }
  } catch { setConnection(false); }
}
const account=accountPanel({request,session,accept:acceptIdentity,signOut,avatarUrl});
const study=setupStudy({sound:soundCue,promote,resultLabel});
initBoard();
startLocal(false);
restoreLocal();
route();
void entry();
setInterval(renderClocks,200);
setInterval(poll,1200);
setInterval(() => { if(page==='friends') refreshFriends().catch(()=>{}); },9000);
