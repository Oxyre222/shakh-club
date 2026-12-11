// A turned chess king, modelled as a revolved profile with a bevelled cross.
const profile = [
  [-1.57, 0], [-1.57, .48], [-1.55, .55], [-1.51, .59],
  [-1.45, .61], [-1.40, .605], [-1.37, .59], [-1.35, .535],
  [-1.32, .52], [-1.30, .55], [-1.27, .56], [-1.24, .55],
  [-1.22, .5], [-1.19, .49], [-1.14, .475], [-1.08, .445],
  [-1.02, .39], [-.97, .34], [-.94, .315], [-.915, .313],
  [-.90, .335], [-.875, .34], [-.855, .32], [-.845, .29],
  [-.78, .266], [-.64, .233], [-.46, .196], [-.25, .169],
  [-.07, .16], [.03, .17], [.10, .192], [.16, .23],
  [.20, .28], [.22, .353], [.25, .383], [.28, .397],
  [.30, .392], [.325, .367], [.34, .288], [.36, .269],
  [.387, .273], [.403, .304], [.425, .316], [.447, .308],
  [.465, .252], [.49, .224], [.515, .222], [.55, .242],
  [.61, .28], [.68, .32], [.755, .351], [.82, .361],
  [.865, .353], [.908, .33], [.942, .292], [.964, .24],
  [.975, .166], [.994, .139], [1.01, .143], [1.028, .164],
  [1.05, .166], [1.068, .147], [1.081, .105], [1.081, 0]
];
const cross = { stem: .078, arm: .247, bottom: 1.067, lower: 1.274, upper: 1.424, top: 1.59, depth: .081 };

function crossOutline(inset = 0) {
  const s = cross.stem - inset;
  const a = cross.arm - inset;
  const b = cross.bottom + inset;
  const l = cross.lower + inset;
  const u = cross.upper - inset;
  const t = cross.top - inset;
  return [[-s,b],[s,b],[s,l],[a,l],[a,u],[s,u],[s,t],[-s,t],[-s,u],[-a,u],[-a,l],[-s,l]];
}

function kingMesh() {
  const mesh = [];
  const normals = profile.map(([y,r], i) => {
    const tangent = [0,0];
    for (const neighbour of [i - 1,i + 1]) {
      if (!profile[neighbour]) continue;
      const [ny,nr] = profile[neighbour];
      const length = Math.hypot(ny - y, nr - r) * Math.sign(neighbour - i);
      tangent[0] += (ny - y) / length;
      tangent[1] += (nr - r) / length;
    }
    return [tangent[0],-tangent[1]];
  });
  const slices = 96;
  const rings = profile.map(([y,r], i) => Array.from({length:slices}, (_,j) => {
    const angle = j / slices * Math.PI * 2;
    const x = Math.cos(angle), z = Math.sin(angle);
    return [r*x, y, r*z, normals[i][0]*x, normals[i][1], normals[i][0]*z];
  }));
  function quad(a,b,c,d) { mesh.push(...a,...b,...c,...a,...c,...d); }
  for (let i = 1; i < rings.length; i++) {
    for (let j = 0; j < slices; j++) {
      const next = (j+1) % slices;
      quad(rings[i-1][j],rings[i][j],rings[i][next],rings[i-1][next]);
    }
  }
  const bevel = .015;
  const outer = crossOutline();
  const inner = crossOutline(bevel);
  const vertex = (point,depth,normal) => [...point,depth,...normal];
  for (const sign of [-1,1]) {
    const z = sign * cross.depth;
    const surface = [0,0,sign];
    const face = (x1,y1,x2,y2) => quad(...[[x1,y1],[x2,y1],[x2,y2],[x1,y2]].map(p => vertex(p,z,surface)));
    face(inner[0][0],inner[0][1],inner[1][0],inner[6][1]);
    face(inner[9][0],inner[10][1],inner[8][0],inner[8][1]);
    face(inner[2][0],inner[2][1],inner[3][0],inner[4][1]);
    for (let i = 0; i < outer.length; i++) {
      const j = (i+1) % outer.length;
      const dx = outer[j][0]-outer[i][0], dy = outer[j][1]-outer[i][1];
      const len = Math.hypot(dx,dy);
      const n = [dy/len,-dx/len,0];
      const b = [n[0]*.72,n[1]*.72,.69*sign];
      const step = sign*(cross.depth-bevel);
      quad(vertex(outer[i],step,b),vertex(outer[j],step,b),vertex(inner[j],z,b),vertex(inner[i],z,b));
      if (sign > 0) quad(vertex(outer[i],-step,n),vertex(outer[j],-step,n),vertex(outer[j],step,n),vertex(outer[i],step,n));
    }
  }
  return new Float32Array(mesh);
}

const objectVertex = `
  attribute vec3 aPosition;
  attribute vec3 aNormal;
  uniform vec2 uSize;
  uniform vec3 uAngles;
  uniform float uScale;
  uniform float uRise;
  varying vec3 vNormal;
  varying vec3 vPosition;
  vec3 rotate(vec3 v) {
    vec3 s=sin(uAngles), c=cos(uAngles);
    v=vec3(c.x*v.x+s.x*v.z,v.y,-s.x*v.x+c.x*v.z);
    v=vec3(v.x,c.y*v.y-s.y*v.z,s.y*v.y+c.y*v.z);
    return vec3(c.z*v.x-s.z*v.y,s.z*v.x+c.z*v.y,v.z);
  }
  void main(){
    vec3 p=rotate(aPosition);
    vNormal=rotate(aNormal);
    vPosition=p;
    vec2 screen=(p.xy+vec2(0.,uRise))*uScale/uSize;
    gl_Position=vec4(screen,-p.z*.35,1.);
  }`;
const objectFragment = `
  precision mediump float;
  varying vec3 vNormal;
  varying vec3 vPosition;
  uniform float uLight;
  float panel(vec3 ray,vec3 center,float width,float height){
    center=normalize(center);
    vec3 side=normalize(cross(vec3(0.,1.,0.),center));
    vec3 up=cross(center,side);
    float front=max(.001,dot(ray,center));
    vec2 p=abs(vec2(dot(ray,side),dot(ray,up)) / front);
    return (1.-smoothstep(width*.50,width,p.x)) *
           (1.-smoothstep(height*.42,height,p.y)) * smoothstep(.02,.18,front);
  }
  void main(){
    vec3 n=normalize(vNormal);
    vec3 eye=normalize(vec3(0.,.04,7.5)-vPosition);
    vec3 r=reflect(-eye,n);
    float facing=clamp(dot(n,eye),0.,1.);
    float diffuse=max(0.,dot(n,normalize(vec3(-.65,1.,.7))));
    float value=.065+.079*diffuse+.028*(1.-facing);
    value+=.32*panel(r,vec3(-.86+uLight,.46,.61),.74,2.2);
    value+=.22*panel(r,vec3(-.92+uLight,.34,.48),.18,2.7);
    value+=.28*panel(r,vec3(1.,.36,.05),.34,2.);
    value+=.10*panel(r,vec3(.1,1.,-.35),1.1,.6);
    value+=.17*pow(1.-facing,3.)*smoothstep(-.1,1.,n.y+.62);
    gl_FragColor=vec4(vec3(value),1.);
  }`;
const backdropVertex = `
  attribute vec2 aPosition;
  varying vec2 vUv;
  void main(){vUv=aPosition*.5+.5; gl_Position=vec4(aPosition,0.,1.);}`;
const backdropFragment = `
  precision mediump float;
  uniform vec2 uSize;
  uniform float uScale;
  varying vec2 vUv;
  float hash(vec2 p) {
    return fract(52.9829189*fract(dot(mod(p,256.),vec2(.06711056,.00583715))));
  }
  void main(){
    vec2 p=(vUv*2.-1.)*uSize/uScale;
    float luminance=.911+.044*exp(-dot(p-vec2(-.65,.72),p-vec2(-.65,.72))*.66);
    luminance-=.035*smoothstep(.6,2.7,length(p*vec2(.75,.56)));
    vec2 ground=p-vec2(.12,-1.56);
    ground.x+=ground.y*.88;
    float contact=exp(-dot(ground*vec2(2.4,14.),ground*vec2(2.4,14.)));
    vec2 cast=ground-vec2(.44,.08);
    float shadow=exp(-dot(cast*vec2(1.35,6.4),cast*vec2(1.35,6.4)));
    luminance-=.26*contact+.13*shadow;
    luminance+=(hash(gl_FragCoord.xy)-.5)*.012;
    gl_FragColor=vec4(vec3(luminance),1.);
  }`;

function createProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error('Shader compilation failed');
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('Shader linking failed');
  return program;
}

function shaderScene(canvas, gl) {
  const surface = createProgram(gl,objectVertex,objectFragment);
  const studio = createProgram(gl,backdropVertex,backdropFragment);
  function buffer(data) {
    const result = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,result);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    return result;
  }
  const king = kingMesh();
  const model = buffer(king);
  const triangle = buffer(new Float32Array([-1,-1, 3,-1, -1,3]));
  const backdropPosition = gl.getAttribLocation(studio,'aPosition');
  const position = gl.getAttribLocation(surface,'aPosition');
  const normal = gl.getAttribLocation(surface,'aNormal');
  function uniforms(program,names) {
    return Object.fromEntries(names.map(name => [name,gl.getUniformLocation(program,name)]));
  }
  const bg = uniforms(studio,['uScale','uSize']);
  const obj = uniforms(surface,['uScale','uSize','uAngles','uLight','uRise']);
  return ({yaw,roll,rise,light}) => {
    const {width,height} = canvas;
    const scale = Math.min(height*.546,width*.99);
    gl.viewport(0,0,width,height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(studio);
    gl.uniform2f(bg.uSize,width,height); gl.uniform1f(bg.uScale,scale);
    gl.bindBuffer(gl.ARRAY_BUFFER,triangle);
    gl.enableVertexAttribArray(backdropPosition);
    gl.vertexAttribPointer(backdropPosition,2,gl.FLOAT,false,0,0);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.disableVertexAttribArray(backdropPosition);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(surface);
    gl.uniform2f(obj.uSize,width,height); gl.uniform1f(obj.uScale,scale);
    gl.uniform3f(obj.uAngles,yaw,.135,roll);
    gl.uniform1f(obj.uLight,light); gl.uniform1f(obj.uRise,rise);
    gl.bindBuffer(gl.ARRAY_BUFFER,model);
    gl.enableVertexAttribArray(position); gl.enableVertexAttribArray(normal);
    gl.vertexAttribPointer(position,3,gl.FLOAT,false,24,0);
    gl.vertexAttribPointer(normal,3,gl.FLOAT,false,24,12);
    gl.drawArrays(gl.TRIANGLES,0,king.length/6);
    gl.disableVertexAttribArray(position); gl.disableVertexAttribArray(normal);
  };
}

// The illustrated version also runs in browsers with hardware graphics disabled.
function illustratedScene(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  return ({yaw,roll,rise,light}) => {
    const {width:w,height:h} = canvas;
    const s = Math.min(h*.273,w*.495);
    const background = ctx.createRadialGradient(w*.34,h*.31,0,w*.5,h*.5,w*.85);
    background.addColorStop(0,'#f1f1f1'); background.addColorStop(1,'#dddddd');
    ctx.fillStyle=background; ctx.fillRect(0,0,w,h);
    ctx.save();
    ctx.translate(w*.5+s*.19,h*.5+s*1.56); ctx.scale(s*1.24,s*.15);
    const shade=ctx.createRadialGradient(0,0,.02,0,0,1);
    shade.addColorStop(0,'#0006'); shade.addColorStop(1,'#0000');
    ctx.fillStyle=shade; ctx.fillRect(-1,-1,2,2); ctx.restore();
    ctx.save();
    ctx.translate(w*.5,h*.5-rise*s); ctx.scale(s,-s); ctx.rotate(roll);
    for (let i=1; i<profile.length; i++) {
      const [y0,r0]=profile[i-1], [y1,r1]=profile[i];
      if (r0+r1===0) continue;
      const radius=Math.max(r0,r1);
      const arc=(r,y,upper) => {
        if (r > 0) ctx.ellipse(0,y,r,r*.135,0,upper?0:Math.PI,upper?Math.PI:2*Math.PI,upper);
        else ctx.lineTo(0,y);
      };
      ctx.beginPath(); ctx.moveTo(-r0,y0); arc(r0,y0,false); ctx.lineTo(r1,y1); arc(r1,y1,true); ctx.closePath();
      const reflection=ctx.createLinearGradient(-radius,0,radius,0);
      const shift = light*.15;
      const top=Math.max(-1,Math.min(1,(r0-r1)/(Math.abs(y1-y0)+.01)));
      for(const [stop,value] of [[0,35],[.09,62],[.2+shift,118],[.31+shift,72],[.49,28],[.72,17],[.93,70],[1,26]]){
        const tone=Math.round(value+top*14);
        reflection.addColorStop(stop,'rgb('+tone+' '+tone+' '+tone+')');
      }
      ctx.fillStyle=reflection; ctx.fill();
      ctx.strokeStyle=reflection; ctx.lineWidth=.0025; ctx.stroke();
    }
    const outline = crossOutline();
    const project=([x,y],z) => [x*Math.cos(yaw)+z*Math.sin(yaw),y-(z*Math.cos(yaw)-x*Math.sin(yaw))*.135];
    function face(points,color){
      ctx.beginPath(); ctx.moveTo(...points[0]); for(const p of points.slice(1)) ctx.lineTo(...p);
      ctx.closePath(); ctx.fillStyle=color; ctx.fill();
    }
    for(let i=0;i<outline.length;i++){
      const a=outline[i], b=outline[(i+1)%outline.length], z=cross.depth;
      face([project(a,-z),project(b,-z),project(b,z),project(a,z)],a[1]===b[1]?'#797979':'#454545');
    }
    face(outline.map(p=>project(p,cross.depth)),'#242424');
    ctx.restore();
  };
}

function mount(canvas) {
  let gl;
  try { gl=canvas.getContext('webgl',{alpha:false,antialias:true,powerPreference:'low-power'}); } catch {}
  let draw;
  if (gl) {
    try { draw=shaderScene(canvas,gl); }
    catch { const replacement=canvas.cloneNode(false); canvas.replaceWith(replacement); canvas=replacement; }
  }
  draw ??= illustratedScene(canvas);
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  const control=document.getElementById('motion');
  let paused=preference.matches;
  let visible=false, frame=0, last=0, elapsed=0;
  if (paused) elapsed=4;
  function syncControl(){
    if (!control) return;
    const label=paused?'Включить анимацию':'Приостановить анимацию';
    control.title=label;
    control.setAttribute('aria-label',label);
    control.textContent=paused?'▷':'Ⅱ';
  }
  function render(seconds) {
    const box=canvas.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    const ratio=Math.min(devicePixelRatio || 1,2,1050/Math.max(box.width,box.height));
    const w=Math.round(box.width*ratio), h=Math.round(box.height*ratio);
    if (canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; }
    const entrance=Math.exp(-seconds*2.5);
    const sway=Math.sin(seconds*.42);
    draw({yaw:-.41+.24*sway-entrance*.4,roll:-.075-.015*sway,
      rise:-.075*entrance,light:.18*sway});
  }
  function step(now) {
    frame=0;
    if (!visible || document.hidden) return;
    if (!last || now-last>=40) {
      if (last) elapsed+=Math.min(now-last,150)/1000;
      last=now;
      render(elapsed);
    }
    if (!paused) frame=requestAnimationFrame(step);
  }
  function resume() {
    cancelAnimationFrame(frame);
    last=0;
    if (visible && !document.hidden) frame=requestAnimationFrame(step);
  }
  new ResizeObserver(() => { if (visible) render(elapsed); }).observe(canvas);
  new IntersectionObserver(([entry]) => { visible=entry.isIntersecting; resume(); }).observe(canvas);
  document.addEventListener('visibilitychange',resume);
  control?.addEventListener('click',() => {paused=!paused; syncControl(); resume();});
  preference.addEventListener('change',() => {paused=preference.matches; syncControl(); resume();});
  syncControl();
  canvas.addEventListener('webglcontextlost', event => {event.preventDefault(); cancelAnimationFrame(frame);});
  canvas.addEventListener('webglcontextrestored', () => {draw=shaderScene(canvas,gl); resume();});
}
const canvas=document.getElementById('sculpture');
if (canvas) mount(canvas);
