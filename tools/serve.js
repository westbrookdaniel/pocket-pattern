import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { buildApp, root } from './build.js';
await buildApp();
const page = await readFile(root + 'dist/index.html');
const server = createServer(async (req, res) => {
  const path = req.url?.split('?')[0];
  if (path === '/' || path === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(page);
    return;
  }
  try {
    if (path === '/review' || path === '/review/' || path === '/review/workspace.html') {
      if (path === '/review') {
        res.writeHead(302, { Location: '/review/' });
        res.end();
        return;
      }
      const body = await readFile(
        root + (path.endsWith('workspace.html') ? 'review/workspace.html' : 'review/index.html'),
      );
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(body);
      return;
    }
    if (/^\/review\/assets\/[a-z0-9-]+\.(webp|mp4)$/.test(path)) {
      const body = await readFile(root + path);
      res.writeHead(200, { 'Content-Type': path.endsWith('.mp4') ? 'video/mp4' : 'image/webp' });
      res.end(body);
      return;
    }
  } catch {}
  res.writeHead(404);
  res.end();
});
server.listen(Number(process.env.PORT ?? 4178), '127.0.0.1', () =>
  console.log('Pocket Pattern on http://localhost:' + server.address().port),
);
