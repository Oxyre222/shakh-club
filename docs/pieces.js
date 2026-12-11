// Original chess silhouettes drawn on a high resolution canvas.
const shapes = {
  p: ['M22 41 C23 56 19 64 14 72 L50 72 C45 64 41 56 42 41 Z','M42 32 A10 10 0 1 1 22 32 A10 10 0 1 1 42 32'],
  r: ['M15 24 H23 V33 H28 V24 H36 V33 H41 V24 H49 V41 L43 48 L44 62 L50 72 H14 L20 62 L21 48 L15 41 Z'],
  n: ['M15 72 C17 53 29 46 37 41 L29 41 L21 49 L10 45 L15 35 L25 27 L25 19 L33 25 C46 24 55 34 55 47 C55 56 49 64 49 72 Z'],
  b: ['M26 47 C17 43 18 34 23 29 L32 19 L41 29 C46 34 47 43 38 47 L39 54 L48 69 H16 L25 54 Z','M36 16 A4 4 0 1 1 28 16 A4 4 0 1 1 36 16'],
  q: ['M12 32 L23 43 L24 29 L32 41 L40 29 L41 43 L52 32 L43 62 L49 72 H15 L21 62 Z','M16 27 A4 4 0 1 1 8 27 A4 4 0 1 1 16 27 M28 24 A4 4 0 1 1 20 24 A4 4 0 1 1 28 24 M36 20 A4 4 0 1 1 28 20 A4 4 0 1 1 36 20 M44 24 A4 4 0 1 1 36 24 A4 4 0 1 1 44 24 M56 27 A4 4 0 1 1 48 27 A4 4 0 1 1 56 27'],
  k: ['M29 11 H35 V19 H43 V25 H35 V34 H29 V25 H21 V19 H29 Z','M13 41 C13 31 27 29 32 39 C37 29 51 31 51 41 C51 50 44 54 42 62 L49 72 H15 L22 62 C20 54 13 50 13 41 Z']
};
const detail = {
  n:'M23 33 L24 33 M19 64 C24 54 34 49 43 43 M33 28 C44 28 50 38 50 47',
  r:'M21 48 H43 M21 61 H43', b:'M38 28 L30 37 M24 48 H40 M23 55 H41',
  p:'M22 45 H42', q:'M20 59 Q32 55 44 59', k:'M20 53 Q32 48 44 53 M22 62 H42'
};
const cache = new Map();
export const pieceNames = {p:'пешка',n:'конь',b:'слон',r:'ладья',q:'ферзь',k:'король'};
export function pieceArt(color, type) {
  const key = color + type;
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 180;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  ctx.scale(2.19,2.19);
  ctx.translate(9,-2);
  const white = color === 'w';
  const face = ctx.createLinearGradient(12,19,53,78);
  face.addColorStop(0,white?'#ffffff':'#4b4b4b');
  face.addColorStop(1,white?'#dedede':'#141414');
  ctx.fillStyle = face;
  ctx.strokeStyle = white?'#323232':'#111111';
  ctx.lineWidth = 2.15;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const shape of [...shapes[type], 'M15 69 H49 Q55 69 55 75 V78 H9 V75 Q9 69 15 69 Z']) {
    const path = new Path2D(shape);
    ctx.fill(path); ctx.stroke(path);
  }
  ctx.strokeStyle = white?'#686868':'#c1c1c1';
  ctx.globalAlpha = white ? .72 : .68;
  ctx.lineWidth = 1.65;
  ctx.stroke(new Path2D(detail[type]+' M15 73 H49'));
  const url = canvas.toDataURL();
  cache.set(key,url);
  return url;
}
