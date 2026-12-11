import { readFile, mkdir, writeFile, copyFile, readdir } from 'node:fs/promises';

const read = path => readFile(new URL(path,import.meta.url),'utf8');
const url = path => new URL(path,import.meta.url);
const publicFiles = (await readdir(url('./public'))).filter(name=>/\.(js|html|css)$/.test(name));
const browser = Object.fromEntries(publicFiles.map(name=>['/'+name,'./public/'+name]));
browser['/chess.js']='./node_modules/chess.js/dist/esm/chess.js';
browser['/chess-license.txt']='./node_modules/chess.js/LICENSE';
const mime = {html:'text/html',css:'text/css',js:'text/javascript',txt:'text/plain'};
const assets = Object.fromEntries(await Promise.all(Object.entries(browser).map(async ([path,source])=>
  [path,[mime[path.split('.').at(-1)]+'; charset=utf-8',(await read(source)).replace(/^\/\/# sourceMappingURL=.*$/m,'')]]
)));
if(process.argv.includes('--pages')) {
  await mkdir(url('./docs'),{recursive:true});
  for(const [path,[,body]] of Object.entries(assets)) await writeFile(url('./docs'+path),body);
  await writeFile(url('./docs/.nojekyll'),'');
  console.log('GitHub Pages build ready in docs/');
} else {
  const engine=assets['/chess.js'][1].replace(/^export \{[^\n]+\};?$/m,'');
  const license=assets['/chess-license.txt'][1].replaceAll('*/','* /');
  const api=(await read('./worker/api.mjs')).replace(/^import[^\n]*\n/,'').replace('export async function api','async function api');
  const bcryptModule=await read('./node_modules/bcryptjs/umd/index.js');
  // Load the package's UMD build with the platform Web Crypto implementation.
  const bcryptSource='const bcrypt = (()=>{ const exports={}; const module={exports}; const require=()=>globalThis.crypto;\n'+bcryptModule+'\nreturn module.exports;})();';
  const accountsSource=(await read('./worker/accounts.mjs')).replace(/^import[^\n]*\n/,'');
  const entry=await read('./worker/entry.mjs');
  for(const dir of ['dist/server','dist/.openai'])await mkdir(url('./'+dir),{recursive:true});
  await copyFile(url('./.openai/hosting.json'),url('./dist/.openai/hosting.json'));
  await writeFile(url('./dist/server/index.js'),'/*\n'+license+'\n*/\n'+engine+'\nconst assets = '+JSON.stringify(assets)+';\n'+bcryptSource+'\n'+accountsSource+'\n'+api+'\n'+entry);
  console.log('ШАХ · Worker build ready.');
}
