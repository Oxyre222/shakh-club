// The silhouettes are sectioned once. Every visible plate is a projected
// ellipse with its own thickness, depth and local rotation.
const WIDTH = 196;
const HEIGHT = 244;
const SPACING = 3.55;
const TAU = Math.PI * 2;
const foot = 'M55 194 Q53 190 60 187 L136 187 Q143 190 141 194 L137 199 Q139 208 151 216 L158 219 Q161 221 160 226 L155 230 H41 L36 226 Q35 221 38 219 L45 216 Q57 208 59 199 Z';
const pieces = [
  {
    name: 'Конь',
    depth: .56,
    outline: 'M56 191 Q54 169 74 151 Q93 133 98 109 Q87 113 77 109 L60 117 Q53 122 44 116 L35 114 Q28 110 30 103 L36 92 L50 74 Q54 60 71 48 L74 26 Q82 28 89 39 L98 21 Q104 32 104 40 Q138 43 156 73 L145 65 Q163 88 168 108 L157 100 Q168 120 167 139 L157 133 Q165 151 160 166 Q149 153 144 147 Q144 171 136 191 Z',
    cuts: [
      'M67 69 Q73 62 81 65 Q76 73 67 69 Z',
      'M36 102 Q39 96 44 97 Q42 102 36 104 Z',
      'M103 52 Q123 55 139 73 Q121 61 106 58 Z',
      'M112 66 Q132 75 145 98 Q129 80 113 72 Z',
      'M122 85 Q139 99 146 118 Q133 101 123 92 Z'
    ]
  },
  {
    name: 'Ладья',
    depth: .90,
    outline: 'M55 190 Q63 181 65 170 L71 106 Q63 103 63 98 L63 94 Q54 92 54 86 L49 77 L47 37 Q47 33 51 33 H65 L67 50 H79 L80 33 H91 L92 49 H104 L105 32 H117 L118 49 H130 L131 32 H145 Q149 32 149 36 L147 76 Q145 84 140 86 Q139 93 131 94 L131 98 Q131 103 125 105 L131 169 Q132 181 141 190 Z'
  },
  {
    name: 'Ферзь',
    depth: .82,
    outline: 'M57 190 Q72 177 76 156 L81 123 Q82 115 77 110 Q70 108 71 104 L72 101 Q63 99 64 94 L65 90 Q58 89 59 85 L47 49 L67 62 L66 35 L84 57 L95 25 Q98 18 101 25 L112 56 L130 35 L129 63 L149 49 L137 85 Q138 89 131 91 L132 94 Q133 99 124 101 L125 105 Q125 109 119 110 Q114 115 115 123 L120 156 Q124 177 139 190 Z',
    jewels: [[47,46,4.1],[65.5,32,4.2],[98,20,5.5],[130.5,32,4.2],[149,46,4.1]]
  }
];

function sectionPiece(piece) {
  const mask = document.createElement('canvas');
  mask.width = WIDTH;
  mask.height = HEIGHT;
  const brush = mask.getContext('2d', {willReadFrequently:true});
  brush.fill(new Path2D(foot));
  brush.fill(new Path2D(piece.outline));
  for (const [x,y,r] of piece.jewels || []) {
    brush.beginPath();
    brush.arc(x,y,r,0,TAU);
    brush.fill();
  }
  brush.globalCompositeOperation = 'destination-out';
  for (const path of piece.cuts || []) brush.fill(new Path2D(path));
  const rgba = brush.getImageData(0,0,WIDTH,HEIGHT).data;
  const rows = [];
  for (let y=228; y>=13; y-=SPACING) {
    const spans = [];
    let start = -1;
    for (let x=0; x<=WIDTH; x++) {
      const opaque = x < WIDTH && rgba[4*(Math.round(y)*WIDTH+x)+3] > 115;
      if (opaque && start < 0) start = x;
      if (!opaque && start >= 0) {
        const width=x-start;
        if (width>1) {
          const rx=width/2;
          const base=y>=188;
          spans.push({x:(x+start)/2-WIDTH/2, rx, rz:Math.min(55,rx*(base?.94:piece.depth))});
        }
        start=-1;
      }
    }
    rows.push({y:y-125,spans});
  }
  return rows;
}

const mix = (a,b,t) => a+(b-a)*t;
function smooth(t) {
  const u=Math.min(1,Math.max(0,t));
  return u*u*(3-2*u);
}
function gradient(ctx, x0,y0,x1,y1, stops) {
  const fill=ctx.createLinearGradient(x0,y0,x1,y1);
  for(const [at,color] of stops) fill.addColorStop(at,color);
  return fill;
}
function studio(ctx,w,h) {
  const back=document.createElement('canvas');
  back.width=w; back.height=h;
  const bg=back.getContext('2d');
  bg.fillStyle='#101010';
  bg.fillRect(0,0,w,h);
  bg.save();
  bg.translate(w*.49,h*.48);
  bg.scale(Math.max(w*.54,h*.64),h*.86);
  const glow=bg.createRadialGradient(-.09,-.10,.02,0,0,1);
  glow.addColorStop(0,'#2c2c2c'); glow.addColorStop(.58,'#1e1e1e');glow.addColorStop(1,'#101010');
  bg.fillStyle=glow;bg.fillRect(-2,-2,4,4);bg.restore();

  // Static, fine-grained studio paper. Keeping the grain still avoids flicker.
  const grain=document.createElement('canvas');
  grain.width=grain.height=96;
  const noise=grain.getContext('2d');
  const image=noise.createImageData(96,96);
  let seed=173;
  for(let i=0;i<image.data.length;i+=4) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    image.data[i]=image.data[i+1]=image.data[i+2]=seed&1?255:0;
    image.data[i+3]=(seed>>>27)%12;
  }
  noise.putImageData(image,0,0);
  bg.fillStyle=bg.createPattern(grain,'repeat'); bg.fillRect(0,0,w,h);
  return back;
}

function polishedPlate(ctx,x,y,rx,rz,yaw,thickness,metal,cap) {
  if(rx<.4 || rz<.3) return;
  const co=Math.cos(yaw),si=Math.sin(yaw), tilt=.15;
  const a=Math.hypot(rx*co,rz*si);
  const incline=(rz*rz-rx*rx)*si*co*tilt/a;
  const b=Math.max(.31,rx*rz*tilt/a);
  const edge=thickness/b;
  ctx.save();
  ctx.translate(x,y);
  ctx.transform(a,incline,0,b,0,0);
  ctx.fillStyle=metal;
  ctx.beginPath();
  ctx.moveTo(-1,0);
  ctx.bezierCurveTo(-1,.5523,-.5523,1,0,1);
  ctx.bezierCurveTo(.5523,1,1,.5523,1,0);
  ctx.lineTo(1,edge);
  ctx.bezierCurveTo(1,.5523+edge,.5523,1+edge,0,1+edge);
  ctx.bezierCurveTo(-.5523,1+edge,-1,.5523+edge,-1,edge);
  ctx.closePath();ctx.fill();
  ctx.fillStyle=cap;
  ctx.beginPath();ctx.arc(0,0,1,0,TAU);ctx.fill();
  ctx.restore();
}

function orbit(ctx,cx,cy,wide,high,angle,pos) {
  ctx.save();
  ctx.translate(cx,cy);ctx.rotate(angle);
  ctx.lineWidth=.72;
  ctx.strokeStyle='rgba(228,228,228,.18)';
  ctx.beginPath();ctx.ellipse(0,0,wide,high,0,0,TAU);ctx.stroke();
  ctx.strokeStyle='rgba(240,240,240,.60)';
  ctx.beginPath();ctx.ellipse(0,0,wide,high,0,pos-.36,pos);ctx.stroke();
  ctx.restore();
}
function bead(ctx,x,y,r) {
  const shine=ctx.createRadialGradient(x-r*.36,y-r*.5,0,x,y,r);
  shine.addColorStop(0,'#fff');shine.addColorStop(.27,'#ddd');shine.addColorStop(.65,'#8d8d8d');shine.addColorStop(1,'#353535');
  ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=shine;ctx.fill();
}

function mount(canvas) {
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx) return;
  const meshes=pieces.map(sectionPiece);
  const control=document.getElementById('motion');
  const label=document.getElementById('figure-name');
  const indexLabel=document.getElementById('figure-step');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let paused=reduced.matches,elapsed=.22,last=0,frame=0;
  let backdrop,seenFigure=-1,nearby=true;
  const held=4.15,transition=1.95,period=held+transition;

  function render(t) {
    const bounds=canvas.getBoundingClientRect();
    if(bounds.width<2 || bounds.height<2)return;
    const dpr=Math.min(window.devicePixelRatio||1,1.8,1700/bounds.width);
    const w=Math.round(bounds.width*dpr),h=Math.round(bounds.height*dpr);
    if(canvas.width!==w || canvas.height!==h || !backdrop) {
      canvas.width=w;canvas.height=h;
      backdrop=studio(ctx,w,h);
    }
    ctx.setTransform(1,0,0,1,0,0);
    ctx.drawImage(backdrop,0,0);
    const scale=Math.min(h/275,w/233);
    const viewWidth=w/scale;
    ctx.setTransform(scale,0,0,scale,w/2,h*.505);
    const phase=t % period;
    const figure=Math.floor(t/period)%pieces.length;
    const next=(figure+1)%pieces.length;
    const ratio=(phase-held)/transition;
    const display=ratio<.52?figure:next;
    if(display!==seenFigure) {
      seenFigure=display;
      if(label)label.textContent=pieces[display].name;
      if(indexLabel)indexLabel.textContent=String(display+1).padStart(2,'0')+' / 03';
    }
    const floor=113;
    ctx.save();ctx.translate(1,floor+2);ctx.scale(78,9);
    const shadow=ctx.createRadialGradient(0,0,0,0,0,1);
    shadow.addColorStop(0,'#000c');shadow.addColorStop(.48,'#0006');shadow.addColorStop(1,'#0000');
    ctx.fillStyle=shadow;ctx.fillRect(-1,-1,2,2);ctx.restore();
    const radius=Math.min(viewWidth*.43,253);
    const orbitY=-5,orbitH=48,tilt=-.195;
    const travel=t*.77+.55;
    const px=radius*Math.cos(travel),py=orbitH*Math.sin(travel);
    const bx=px*Math.cos(tilt)-py*Math.sin(tilt);
    const by=orbitY+px*Math.sin(tilt)+py*Math.cos(tilt);
    orbit(ctx,0,orbitY,radius,orbitH,tilt,travel);
    if(Math.sin(travel)<0)bead(ctx,bx,by,3.2);

    const highlight=.18+.105*Math.sin(t*1.36);
    const face=gradient(ctx,-1,0,1,0,[
      [0,'#787878'],[highlight*.65,'#bababa'],[highlight,'#fcfcfc'],
      [highlight+.22,'#dedede'],[.61,'#a8a8a8'],[.76,'#6d6d6d'],[.88,'#bbb'],[1,'#666']
    ]);
    const side=gradient(ctx,-1,0,1,0,[
      [0,'#777'],[highlight,'#e8e8e8'],[.40,'#777'],[.54,'#414141'],
      [.76,'#323232'],[.91,'#a5a5a5'],[1,'#5a5a5a']
    ]);
    const yaw=.10+.38*Math.sin(t*1.02);
    const float=Math.sin(t*1.32)*2.8;
    const current=meshes[figure],target=meshes[next];
    for(let i=0;i<current.length;i++) {
      const row=current[i],progress=i/(current.length-1);
      const change=smooth((ratio-progress*.38)/.62);
      const open=Math.sin(change*Math.PI);
      const localYaw=yaw+change*TAU+open*.40*Math.sin(progress*10);
      const drift=open*(20+22*progress)*Math.sin(progress*6.7+t*.9);
      const y=row.y+float-open*(9*progress+3);
      const a=row.spans,b=target[i].spans;
      const n=change===0?a.length:change===1?b.length:Math.max(a.length,b.length);
      for(let j=0;j<n;j++) {
        const old=a[j],upcoming=b[j];
        if(!old&&!upcoming)continue;
        const cx=mix(old?.x??upcoming.x,upcoming?.x??old.x,change);
        const rx=mix(old?.rx??0,upcoming?.rx??0,change);
        const rz=mix(old?.rz??0,upcoming?.rz??0,change);
        const x=cx*Math.cos(localYaw)+drift;
        polishedPlate(ctx,x,y-cx*Math.sin(localYaw)*.15,rx,rz,localYaw,2.68,side,face);
      }
    }
    // At the front of its orbit the satellite glides across the plates.
    if(Math.sin(travel)>=0)bead(ctx,bx,by,3.2);
  }

  function step(now) {
    frame=0;
    if(document.hidden||!nearby)return;
    if(last)elapsed+=(now-last)/1000;
    last=now;render(elapsed);
    if(!paused)frame=requestAnimationFrame(step);
  }
  function refresh() {
    cancelAnimationFrame(frame);frame=0;last=0;
    if(nearby&&!document.hidden) {
      render(elapsed);
      if(!paused)frame=requestAnimationFrame(step);
    }
  }
  function controls() {
    if(!control)return;
    const text=paused?'Включить анимацию':'Приостановить анимацию';
    control.setAttribute('aria-label',text);
    control.title=text;control.textContent=paused?'▷':'Ⅱ';
  }
  control?.addEventListener('click',()=>{paused=!paused;controls();refresh();});
  reduced.addEventListener('change',()=>{paused=reduced.matches;controls();refresh();});
  if('ResizeObserver' in window)new ResizeObserver(refresh).observe(canvas);
  else window.addEventListener('resize',refresh);
  if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{
    nearby=entry.isIntersecting;refresh();
  }).observe(canvas);
  window.addEventListener('pageshow',refresh);
  document.addEventListener('visibilitychange',refresh);
  controls();refresh();
}

const canvas=document.getElementById('sculpture');
if(canvas)mount(canvas);
