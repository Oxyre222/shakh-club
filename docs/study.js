import { Chess } from './chess.js';
import { pieceArt, pieceNames } from './pieces.js';
import { puzzles } from './puzzles.js';

const byId=id=>document.getElementById(id);
function stored(key,fallback) { try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;} }
function persist(key,value) {try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
const fromUci=s=>({from:s.slice(0,2),to:s.slice(2,4),promotion:s[4]});
function label(text,kind='p') {const el=document.createElement(kind);el.textContent=text;return el;}
function positionBoard(container,game,facing,click,selected,last) {
  const files=facing==='b'?'hgfedcba':'abcdefgh';
  const targets=new Set(selected?game.moves({square:selected,verbose:true}).map(m=>m.to):[]);
  const fragment=document.createDocumentFragment();
  for(let row=0;row<8;row++) for(let col=0;col<8;col++){
    const rank=facing==='b'?1+row:8-row,sq=files[col]+rank,piece=game.get(sq);
    const cell=document.createElement(click?'button':'div');
    cell.className='square'+((row+col)%2?' dark':'')+(piece?' occupied':'')+(selected===sq?' selected':'')+(targets.has(sq)?' legal':'')+(last && [last.from,last.to].includes(sq)?' last':'');
    const name=sq+(piece?' · '+(piece.color==='w'?'белые':'чёрные')+' · '+pieceNames[piece.type]:'');
    cell.setAttribute('aria-label',name);
    if(click)cell.onclick=()=>click(sq);
    if(piece){const art=new Image();art.src=pieceArt(piece.color,piece.type);art.className='piece';art.alt='';cell.append(art);}
    if(!col){const marker=label(rank,'span');marker.className='coord rank';cell.append(marker);}
    if(row===7){const marker=label(files[col],'span');marker.className='coord file';cell.append(marker);}
    fragment.append(cell);
  }
  container.replaceChildren(fragment);
}
export function setupStudy({sound,promote,resultLabel}) {
  let owner=stored('shakh-study-owner',null);
  const key=base=>owner?base+'-'+owner:base;
  let solved=new Set(stored(key('shakh-solved'),[]));
  let index=0,puzzle,board,ply,selected,facing,last,timer,done;
  const feedback=msg=>{byId('puzzle-message').textContent=msg;};
  const progress=()=>{byId('puzzle-progress').textContent='Решено '+solved.size+' из '+puzzles.length;};
  const render=()=>positionBoard(byId('puzzle-board'),board,facing,select,selected,last);
  function choose(i) {
    clearTimeout(timer);index=i;puzzle=puzzles[i];board=new Chess(puzzle.fen);ply=0;selected=null;last=null;facing=board.turn();done=false;
    byId('puzzle-select').value=String(i);byId('puzzle-title').textContent=puzzle.title;byId('puzzle-goal').textContent=puzzle.goal;
    byId('puzzle-level').textContent=puzzle.level+' уровень';byId('hint').disabled=false;
    feedback('Выбери фигуру и поле для хода.');render();progress();
  }
  function attempt(move) {
    if(done||move.lan!==puzzle.line[ply]){
      feedback('Этот ход не решает задачу. Попробуй ещё раз.');selected=null;render();return;
    }
    last=board.move(fromUci(move.lan));ply++;selected=null;render();
    if(ply===puzzle.line.length) {
      done=true;solved.add(puzzle.id);persist(key('shakh-solved'),[...solved]);progress();byId('hint').disabled=true;
      feedback('Решено! '+puzzle.explanation);sound('end');return;
    }
    sound('move');feedback('Верно. Соперник отвечает…');
    timer=setTimeout(()=>{last=board.move(fromUci(puzzle.line[ply++]));render();sound(last.captured?'capture':'move');feedback('Твой ход. Продолжи комбинацию.');},430);
  }
  function select(sq) {
    if(done||board.turn()!==facing)return;
    const moves=selected?board.moves({square:selected,verbose:true}).filter(m=>m.to===sq):[];
    if(moves.length>1){promote(moves,attempt);return;}
    if(moves.length){attempt(moves[0]);return;}
    selected=board.get(sq)?.color===facing && selected!==sq?sq:null;render();
  }
  puzzles.forEach((item,i)=>byId('puzzle-select').add(new Option(item.title+' · '+item.level,i)));
  byId('puzzle-select').onchange=e=>choose(Number(e.target.value));
  byId('puzzle-retry').onclick=()=>choose(index);
  byId('next-puzzle').onclick=()=>choose((index+1)%puzzles.length);
  byId('hint').onclick=()=>{if(board.turn()===facing&&!done){const move=puzzle.line[ply];feedback(ply?'Посмотри на фигуру на поле '+move.slice(0,2)+'.':puzzle.hint);}};
  choose(0);

  let records=stored(key('shakh-reports'),[]), current,step=0,analysis;
  let moves=[];
  function saveGame(record) {
    records=stored(key('shakh-reports'),records);
    if(records.some(row=>row.id===record.id))return;
    records=[record,...records].slice(0,60);persist(key('shakh-reports'),records);
    if(!byId('reports').hidden)openReports(record.id);
  }
  function at(n) {
    if(!current)return;
    step=Math.max(0,Math.min(n,moves.length));
    const position=step?new Chess(moves[step-1].after):new Chess();
    positionBoard(byId('review-board'),position,'w',null,null,moves[step-1]);
    byId('review-prev').disabled=!step;byId('review-next').disabled=step===moves.length;
    byId('review-index').textContent=step?'Полуход '+step+' из '+moves.length:'Начальная позиция';
    [...byId('report-moves').children].forEach((b,i)=>i===step-1?b.setAttribute('aria-current','step'):b.removeAttribute('aria-current'));
  }
  function insights(list) {
    const panel=byId('report-insights');panel.replaceChildren();
    byId('report-note').textContent=list.length?'Нажми на ход, чтобы увидеть позицию перед ним. Альтернативы подобраны коротким поиском.':'Короткий поиск не нашёл явных потерь. Партию можно просмотреть по ходам.';
    list.forEach(item=>{
      const m=moves[item.ply-1],b=label(Math.ceil(item.ply/2)+(m.color==='w'?'. ':'… ')+item.played+' · попробовать '+item.suggestion,'button');
      b.className='insight';b.onclick=()=>at(item.ply-1);panel.append(b);
    });
  }
  function selectReport(id) {
    analysis?.terminate();current=records.find(r=>r.id===id);if(!current)return;
    const game=new Chess();moves=current.moves.map(san=>game.move(san));
    byId('report-mode').textContent=current.mode;
    byId('report-result').textContent=resultLabel(current.result);
    byId('report-stats').textContent='Ходов белых — '+Math.ceil(moves.length/2)+', чёрных — '+Math.floor(moves.length/2)+'. Взятий — '+moves.filter(m=>m.captured).length+', шахов — '+moves.filter(m=>/[+#]/.test(m.san)).length+'.';
    byId('report-moves').replaceChildren();
    moves.forEach((m,i)=>{const b=label((i%2?'':(i/2+1)+'. ')+m.san,'button');b.className='notation';b.onclick=()=>at(i+1);byId('report-moves').append(b);});
    at(moves.length);byId('report-insights').replaceChildren();
    if(current.moments){insights(current.moments);return;}
    if(!moves.length){byId('report-note').textContent='Партия завершилась до первого хода.';return;}
    byId('report-note').textContent='Идёт разбор ходов…';
    analysis=new Worker(new URL('./engine.js',import.meta.url),{type:'module'});
    analysis.onerror=()=>{byId('report-note').textContent='Расчёт недоступен. Все ходы доступны для просмотра.';};
    analysis.onmessage=({data})=>{
      analysis.terminate();
      if(data.error){byId('report-note').textContent=data.error;return;}
      current.moments=data.result;records=stored(key('shakh-reports'),records).map(r=>r.id===id?current:r);persist(key('shakh-reports'),records);insights(data.result);
    };
    analysis.postMessage({type:'analysis',moves:current.moves});
  }
  function openReports(focus) {
    records=stored(key('shakh-reports'),records);
    byId('report-empty').hidden=!!records.length;byId('report-view').hidden=!records.length;
    if(!records.length)return;
    const list=byId('report-list');list.replaceChildren();
    records.forEach(r=>list.add(new Option(new Date(r.date).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' · '+r.mode+' · '+resultLabel(r.result),r.id)));
    list.value=focus || current?.id || records[0].id;if(!list.value)list.selectedIndex=0;selectReport(list.value);
  }
  byId('report-list').onchange=e=>selectReport(e.target.value);
  byId('review-prev').onclick=()=>at(step-1);byId('review-next').onclick=()=>at(step+1);
  function setOwner(next,upgrade=false){
    if(owner===next)return;
    const adopt=upgrade && !owner && next;
    analysis?.terminate();current=null;
    owner=next;persist('shakh-study-owner',next);
    if(adopt){
      persist(key('shakh-solved'),[...solved]);persist(key('shakh-reports'),records);
      persist('shakh-solved',[]);persist('shakh-reports',[]);
    }
    solved=new Set(stored(key('shakh-solved'),[]));records=stored(key('shakh-reports'),[]);
    choose(0);if(!byId('reports').hidden)openReports();
  }
  return {saveGame,openReports,setOwner};
}
