import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const port = Number(process.env.ROOM_CANVAS_PORT || 4180);
const base = '/room-canvas/';
const available = /^(?:index\.html|assets\/[a-zA-Z0-9_.-]+\.(?:js|css)|models\/[a-z-]+\.glb|licenses\/dependencies\.txt)$/;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.txt': 'text/plain; charset=utf-8', '.glb': 'model/gltf-binary' };

createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
  if (pathname === '/') { response.writeHead(302, { Location: base }).end(); return; }
  const relative = pathname.startsWith(base) ? pathname.slice(base.length) || 'index.html' : '';
  if (!available.test(relative)) { response.writeHead(404).end(); return; }
  try {
    const bytes = await readFile(new URL('../dist/' + relative, import.meta.url));
    response.writeHead(200, { 'Content-Type': types[extname(relative)], 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch { response.writeHead(404).end('Run npm run build first.'); }
}).listen(port, '127.0.0.1', () => console.log('Room Canvas: http://127.0.0.1:' + port + base));
