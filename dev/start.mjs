// Seeds the emulators, then serves the site at http://localhost:5173/?emulator
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seed } from './seed.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const PORT = 5173;

console.log(`Seeded ${await seed()} documents.`);
createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  try {
    const body = await readFile(ROOT + (path === '/' ? '/index.html' : path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || (path === '/' ? 'text/html' : 'application/octet-stream'), 'Cache-Control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(PORT, 'localhost', () => console.log(`Open http://localhost:${PORT}/?emulator`));
