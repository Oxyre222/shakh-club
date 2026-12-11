import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import worker from './dist/server/index.js';

const data = new DatabaseSync(process.env.HOD_DATABASE || fileURLToPath(new URL('./hod.sqlite',import.meta.url)));
if (!data.prepare("SELECT 1 FROM sqlite_master WHERE name = 'players'").get()) {
  data.exec(readFileSync(new URL('./drizzle/0000_club.sql',import.meta.url),'utf8'));
}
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
    const response = await worker.fetch(new Request(url,init),{DB});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    res.writeHead(500).end();
  }
}).listen(port,host,() => console.log('ШАХ: http://'+host+':'+port));
