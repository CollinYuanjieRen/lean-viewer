/** Serve a built proof website on loopback, with its local folder available to the handoff. */
import http from 'node:http';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

const [directory, entry = '/index.html', port = '4186'] = process.argv.slice(2);
if (!directory) throw Error('Usage: node serve_viewer.mjs DIRECTORY /index.html PORT');
const root = await realpath(directory);
const origin = 'http://127.0.0.1:' + Number(port);
const mime = {'.html':'text/html', '.mjs':'text/javascript', '.js':'text/javascript',
  '.css':'text/css', '.json':'application/json', '.md':'text/plain', '.txt':'text/plain',
  '.zip':'application/zip', '.svg':'image/svg+xml', '.pdf':'application/pdf',
  '.png':'image/png', '.jpg':'image/jpeg', '.otf':'font/otf', '.woff2':'font/woff2'};
const escapeAttr = text => text.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
http.createServer(async (req, res) => {
  if (req.headers.host !== new URL(origin).host) { res.writeHead(403).end(); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  try {
    const page = decodeURIComponent(new URL(req.url, origin).pathname);
    if (page === '/' && entry !== '/') { res.writeHead(302,{Location:entry}).end(); return; }
    const file = await realpath(path.join(root, page, page.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + path.sep) || !(await stat(file)).isFile()) {
      res.writeHead(404).end(); return;
    }
    const ext = path.extname(file);
    const type = mime[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', type + (type.startsWith('text/') ? '; charset=utf-8' : ''));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'HEAD') { res.end(); return; }
    if (ext === '.html') {
      const html = await readFile(file,'utf8');
      const folder = escapeAttr(path.dirname(file));
      res.end(html.replace('</head>', '<meta name="lean-viewer-local-folder" content="'+folder+'"></head>'));
    } else {
      await pipeline(createReadStream(file), res);
    }
  } catch {
    if (!res.headersSent) res.writeHead(404).end();
  }
}).listen(Number(port),'127.0.0.1',()=>console.log(origin+entry));
