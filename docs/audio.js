let ctx, taps;
export async function enableAudio() {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if(ctx.state !== 'running') await ctx.resume();
    if(!taps) {
      taps={};
      for(const [name,pitch,decay] of [['move',730,.085],['capture',430,.13],['start',990,.08],['end',520,.14],['check',865,.10]]) {
        const rate=ctx.sampleRate, buffer=ctx.createBuffer(1,Math.ceil(rate*decay*2),rate);
        const samples=buffer.getChannelData(0);
        let noise=0;
        for(let i=0;i<samples.length;i++) {
          const t=i/rate;
          noise=.46*noise+.54*(Math.random()*2-1);
          const transient=noise*Math.exp(-t*240)*.57;
          const body=(Math.sin(2*Math.PI*pitch*t)*.27+Math.sin(2*Math.PI*pitch*1.72*t)*.14)*Math.exp(-t*7/decay);
          samples[i]=(transient+body)*Math.min(1,t/.0018);
        }
        taps[name]=buffer;
      }
    }
  } catch {}
}
export function playSound(kind) {
  if(ctx?.state!=='running'||!taps?.[kind])return;
  const click=(name,delay,volume)=>{
    const tap=ctx.createBufferSource(), gain=ctx.createGain();
    tap.buffer=taps[name];gain.gain.value=volume;tap.connect(gain);gain.connect(ctx.destination);
    tap.start(ctx.currentTime+delay);tap.onended=()=>{tap.disconnect();gain.disconnect();};
  };
  click(kind,0,.70);
  if(kind==='capture')click('move',.036,.39);
  if(kind==='check'||kind==='end')click('move',kind==='end'?.14:.1,.38);
}
