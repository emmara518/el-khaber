/** Tiny static server for dist-web visual verification (favorites agent). */
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(process.cwd(), process.argv[2] ?? '.');
const PORT = process.argv[3] ?? '4173';
http
  .createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    if (!p.includes('.')) p += '.html';
    const f = path.join(root, p);
    fs.readFile(f, (err, data) => {
      if (err) {
        // SPA fallback to the shell
        fs.readFile(path.join(root, 'index.html'), (err2, shell) => {
          if (err2) {
            res.writeHead(404);
            res.end('not found');
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(shell);
        });
        return;
      }
      const ext = path.extname(f);
      const types = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.webp': 'image/webp',
        '.png': 'image/png',
        '.json': 'application/json',
        '.ttf': 'font/ttf',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
        '.ico': 'image/x-icon',
        '.svg': 'image/svg+xml',
        '.txt': 'text/plain',
      };
      res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
      res.end(data);
    });
  })
  .listen(Number(PORT), () => console.log(`serving on http://localhost:${PORT}`));
