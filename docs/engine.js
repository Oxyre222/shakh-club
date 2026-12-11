import { Chess } from './chess.js';

// chess.js is pinned to 1.4.0. Its compact 0x88 moves avoid allocating SAN strings
// at every search node. Only UCI coordinates leave the dedicated worker.
const values = {p:100,n:320,b:335,r:500,q:925,k:0};
const square = n => 'abcdefgh'[n & 7] + (8 - (n >> 4));
const uci = m => square(m.from) + square(m.to) + (m.promotion || '');
const stop = Symbol('deadline');
function position(game) {
  let score = 0;
  for (let i = 0; i < 120; i++) {
    if (i & 8) { i += 7; continue; }
    const p = game._board[i];
    if (!p) continue;
    const rank = i >> 4, file = i & 7;
    const advance = p.color === 'w' ? 6-rank : rank-1;
    const center = 7 - Math.abs(3.5-file) - Math.abs(3.5-rank);
    let bonus = 0;
    switch (p.type) {
      case 'p': bonus = 5*advance + 2*center + (advance > 3 ? 7*advance : 0); break;
      case 'n': bonus = 9*center + (advance >= 0 ? 8 : -8); break;
      case 'b': bonus = 5*center + (advance >= 0 ? 7 : 0); break;
      case 'r': bonus = 2*center + Math.max(0,advance)*2; break;
      case 'q': bonus = 2*center; break;
      case 'k': bonus = advance < 0 && [1,2,6].includes(file) ? 23 : -2*center; break;
    }
    score += (p.color === 'w' ? 1 : -1)*(values[p.type]+bonus);
  }
  return game.turn() === 'w' ? score : -score;
}
const priority = m => (m.captured ? 12*values[m.captured] - values[m.piece] : 0) + (values[m.promotion] || 0);
function rankMoves(game, depth, budget) {
  const deadline = performance.now()+budget;
  let nodes = 0;
  function visit(left, alpha, beta, ply) {
    if ((++nodes & 63) === 0 && performance.now() > deadline) throw stop;
    const checked=game.isCheck();
    if (left <= 0 && !checked) return position(game);
    const moves=game._moves().sort((a,b)=>priority(b)-priority(a));
    if (!moves.length) return checked ? -30000+ply : 0;
    if (left < 0) return position(game);
    let best=-Infinity;
    for (const move of moves) {
      game._makeMove(move);
      let value;
      try { value = -visit(left-1,-beta,-alpha,ply+1); }
      finally { game._undoMove(); }
      best=Math.max(best,value);
      alpha=Math.max(alpha,value);
      if (alpha>=beta) break;
    }
    return best;
  }
  const root=game._moves().sort((a,b)=>priority(b)-priority(a));
  let result=[];
  for(let limit=1;limit<=depth;limit++) {
    const scores=[];
    try {
      for(const move of root) {
        game._makeMove(move);
        let score;
        try { score = -visit(limit-1,-Infinity,Infinity,1); }
        finally { game._undoMove(); }
        scores.push({move:uci(move),score});
      }
    } catch(error) { if(error!==stop) throw error; break; }
    result=scores.sort((a,b)=>b.score-a.score);
    if(performance.now()>=deadline) break;
  }
  return result.length ? result : root.map(m=>({move:uci(m),score:priority(m)}));
}
function pick(game, settings) {
  const list=rankMoves(game,settings.depth,[0,180,420,1050,2300][settings.depth]);
  if(!list.length) return null;
  if(Math.random()*100 < settings.error) {
    const alternatives=list.slice(1,1+Math.max(2,Math.ceil(list.length*settings.error/65)));
    if(alternatives.length) return alternatives[Math.floor(Math.random()*alternatives.length)].move;
  }
  return list[0].move;
}
function analyse(moves) {
  const game=new Chess(), moments=[];
  moves.forEach((san,index)=>{
    const played=game.move(san);
    game.undo();
    const ranking=rankMoves(game,2,200);
    const best=ranking[0], actual=ranking.find(m=>m.move===played.lan);
    if (actual && best && best.move!==actual.move && best.score-actual.score>=95) {
      const m=best.move;
      const suggestion=game.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]}).san;
      game.undo();
      moments.push({ply:index+1,played:san,suggestion,loss:best.score-actual.score});
    }
    game.move(san);
  });
  return moments.sort((a,b)=>b.loss-a.loss).slice(0,4).sort((a,b)=>a.ply-b.ply);
}
self.onmessage=({data})=>{
  try {
    const result=data.type==='bot' ? pick(new Chess(data.fen),data.settings) : analyse(data.moves);
    self.postMessage({result});
  } catch { self.postMessage({error:'Не удалось выполнить расчёт'}); }
};
