// Místní server: web + mezislužba webkamer na stejné adrese. Klíč čte z ../local.properties (není v repozitáři).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const props = await readFile(join(root, '../local.properties'), 'utf8').catch(() => '');
const env = { WINDY_API_KEY: /^windy\.apiKey=(.+)$/m.exec(props)?.[1].trim() ?? '' };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/webcams') {
    const r = await worker.fetch(new Request(url, { headers: { Origin: 'https://jirka123soukup.github.io' } }), env);
    res.writeHead(r.status, { 'Content-Type': r.headers.get('Content-Type') }).end(await r.text());
    return;
  }
  const path = normalize(url.pathname).replace(/\/$/, '/index.html');
  try {
    if (path.includes('/.')) throw new Error();
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'Content-Type': `${TYPES[extname(path)] ?? 'text/plain'}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(8791, '127.0.0.1');
