// Seeds the emulators, then serves the site at http://localhost:5173/?emulator
import { createServer } from 'node:http';
import { connect, createServer as createRelay } from 'node:net';
import { networkInterfaces } from 'node:os';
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

// An iPhone can't open this Mac's localhost, so pass its connections along (ports
// match RidePool/Demo.swift). Only the iPhone's own cable is let in, never Wi-Fi:
// macOS gives a cable two links, anri* and one with a 169.254 address, and the
// iPhone may use either.
const plain = address => address?.replace(/^::ffff:|%.*$/g, '');
const overCable = address => Object.entries(networkInterfaces()).some(([name, link]) =>
  (name.startsWith('anri') || link.some(a => a.address.startsWith('169.254.'))) && link.some(a => plain(a.address) === plain(address)));

for (const [open, port] of [[5174, PORT], [9199, 9099], [8185, 8085]]) {
  createRelay(phone => {
    if (!overCable(phone.localAddress)) return phone.destroy();
    const demo = connect(port, 'localhost');
    phone.on('error', () => demo.destroy()).on('close', () => demo.destroy());
    demo.on('error', () => phone.destroy()).on('close', () => phone.destroy());
    phone.pipe(demo).pipe(phone);
  }).listen(open);
}
