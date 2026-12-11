const responseHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; script-src 'self'; worker-src 'self'; style-src 'self'; base-uri 'none'; form-action 'self'"
};
const pagesOrigin='https://oxyre222.github.io';
function withCors(request,response) {
  if(request.headers.get('Origin')!==pagesOrigin)return response;
  const headers=new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin',pagesOrigin);
  headers.append('Vary','Origin');
  headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers','Authorization, Content-Type');
  headers.set('Access-Control-Max-Age','600');
  return new Response(response.body,{status:response.status,headers});
}
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/')) {
      if (request.method==='OPTIONS') return withCors(request,new Response(null,{status:204}));
      let response;
      try {
        if (!env.DB)throw new Error('DB binding unavailable');
        response=await api(request,env.DB,env.BUCKET);
      } catch(error) {
        if(error instanceof Response) response=error;
        else {
          console.error(error);
          response=Response.json({error:'Сетевой режим временно недоступен'},{status:503});
        }
      }
      return withCors(request,response);
    }
    const asset = assets[path === '/' ? '/index.html' : path];
    if (!Array.isArray(asset)) return new Response('Страница не найдена', {status:404});
    return new Response(asset[1], {headers:{...responseHeaders,'Content-Type':asset[0],'Cache-Control':'no-cache'}});
  }
};
