// Serveur local minimal, sans dépendance : npm start
const http = require('http'), fs = require('fs'), path = require('path');
const root = __dirname, port = process.env.PORT || 5173;
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
http.createServer((q, r) => {
  let p; try { p = path.normalize(decodeURIComponent(q.url.split('?')[0])); } catch (e) { r.writeHead(400).end(); return; }
  const f = path.join(root, p === path.sep ? 'index.html' : p);
  if (!f.startsWith(root + path.sep) || !T[path.extname(f)]) { r.writeHead(404).end('Introuvable'); return; }
  fs.readFile(f, (e, d) => e ? r.writeHead(404).end('Introuvable') : r.writeHead(200, { 'Content-Type': T[path.extname(f)], 'Cache-Control': 'no-cache' }).end(d));
}).listen(port, '127.0.0.1', () => console.log(`QG Revente : http://localhost:${port}`));
