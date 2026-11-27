import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { buildApp, root } from './build.js';
await buildApp();
const page = await readFile(root + 'dist/index.html');
const server = createServer((req, res) => {
  if (req.url !== '/' && req.url !== '/index.html') {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(page);
});
server.listen(Number(process.env.PORT ?? 4178), '127.0.0.1', () =>
  console.log('Pocket Pattern on http://localhost:' + server.address().port),
);
