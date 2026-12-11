import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from './dist/server/index.js';

const data = new DatabaseSync(process.env.HOD_DATABASE || fileURLToPath(new URL('./hod.sqlite',import.meta.url)));
if (!data.prepare("SELECT 1 FROM sqlite_master WHERE name = 'players'").get()) {
  data.exec(readFileSync(new URL('./drizzle/0000_club.sql',import.meta.url),'utf8'));
}
if (!data.prepare("SELECT 1 FROM sqlite_master WHERE name = 'login_sessions'").get()) {
  data.exec("BEGIN");
  try {
    data.exec(readFileSync(new URL('./drizzle/0001_accounts.sql',import.meta.url),'utf8'));
    data.exec("COMMIT");
  } catch(error){ data.exec("ROLLBACK"); throw error; }
}
if (!data.prepare("SELECT 1 FROM pragma_table_info('games') WHERE name='match_ticket'").get()) data.exec(readFileSync(new URL('./drizzle/0002_match_ticket.sql',import.meta.url),'utf8'));
const photoDirectory = resolve(process.env.HOD_AVATARS || fileURLToPath(new URL('./.local/avatars',import.meta.url)));
function photoPath(key) {
  if(!/^avatars\/[a-f0-9]{32}$/.test(key))throw new Error('Invalid avatar key');
  return join(photoDirectory,key.slice(8));
}
const BUCKET = {
  async put(key,bytes){await mkdir(photoDirectory,{recursive:true});await writeFile(photoPath(key),bytes);},
  async get(key){try{return {body:await readFile(photoPath(key))};}catch(error){if(error.code==='ENOENT')return null;throw error;}},
  async delete(key){try{await unlink(photoPath(key));}catch(error){if(error.code!=='ENOENT')throw error;}}
};
const DB = {
  prepare(sql) {
    return { bind(...params) {
      const statement = data.prepare(sql);
      return {
        first: () => statement.get(...params) ?? null,
        all: () => ({results:statement.all(...params)}),
        run: () => statement.run(...params)
      };
    }};
  },
  batch(statements) {
    data.exec('BEGIN');
    try {
      const output = statements.map(statement => statement.all());
      data.exec('COMMIT');
      return output;
    } catch (error) {
      data.exec('ROLLBACK');
      throw error;
    }
  }
};
const port = Number(process.env.PORT || 4180);
const host = process.env.HOD_HOST || '127.0.0.1';
createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://'+req.headers.host);
    const init = {method:req.method,headers:req.headers};
    if (req.method === 'POST') { init.body = req; init.duplex = 'half'; }
    const response = await worker.fetch(new Request(url,init),{DB,BUCKET});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    res.writeHead(500).end();
  }
}).listen(port,host,() => console.log('ШАХ: http://'+host+':'+port));
