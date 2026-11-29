// Tiny local receiver for map screenshots taken in the running dev game (see README, "Map screenshots").
// The page POSTs { name, dataUrl } to http://localhost:5199/ and the PNG is written to assets/maps/<name>.png.
// Usage: node docs/game-design/build/capture-server.mjs   (stop it with Ctrl+C when done)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const out = path.resolve(import.meta.dirname, '..', 'assets', 'maps');
fs.mkdirSync(out, { recursive: true });
const cors = { 'Access-Control-Allow-Origin': 'http://localhost:5173', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };

http
  .createServer((req, res) => {
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
    if (req.method !== 'POST') return res.writeHead(405, cors).end();
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const { name, dataUrl } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!/^[a-z0-9_-]+$/.test(name) || !dataUrl.startsWith('data:image/png;base64,')) throw new Error('bad request');
        const file = path.join(out, `${name}.png`);
        fs.writeFileSync(file, Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64'));
        console.log('saved', file);
        res.writeHead(200, cors).end('ok');
      } catch (e) {
        res.writeHead(400, cors).end(String(e));
      }
    });
  })
  .listen(5199, '127.0.0.1', () => console.log('capture receiver on http://localhost:5199 ->', out));
