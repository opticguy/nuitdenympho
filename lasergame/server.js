// Laser Musée — serveur minimal, sans dépendance (Node 18+)
//   node server.js            → http://localhost:3000
// Sert le jeu, stocke le classement partagé (scores.json) et diffuse
// la partie en cours aux spectateurs (Server-Sent Events sur /api/live).
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DB = path.join(ROOT, 'scores.json');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.md': 'text/markdown; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

let scores = [];
try { scores = JSON.parse(fs.readFileSync(DB, 'utf8')); } catch { scores = []; }
const save = () => fs.writeFile(DB, JSON.stringify(scores), () => {});

const spectators = new Set();
let lastState = null;

function readBody(req, max = 512 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > max) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, n);
const num = (v, min, max) => { v = Number(v); return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : null; };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/scores') {
      if (req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(scores)); }
      if (req.method === 'POST') {
        const e = JSON.parse(await readBody(req, 4096));
        const entry = {
          name: clean(e.name, 16) || 'Visiteur', mode: ['solo', 'bots', 'duo'].includes(e.mode) ? e.mode : 'solo', size: ['s', 'm', 'l'].includes(e.size) ? e.size : 'm',
          score: num(e.score, -1e6, 1e6) ?? 0, doors: num(e.doors, 0, 1e4) ?? 0, shots: num(e.shots, 0, 1e5) ?? 0, keys: num(e.keys, 0, 1e6) ?? 0,
          breaks: num(e.breaks, 0, 1e4) ?? 0, exited: !!e.exited, time: e.exited ? num(e.time, 0, 3600) : null, secrets: num(e.secrets, 0, 50) ?? 0, date: Date.now(),
        };
        scores.push(entry); if (scores.length > 2000) scores = scores.slice(-2000); save();
        res.writeHead(201); return res.end();
      }
    }
    if (url.pathname === '/api/live') {
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        if (lastState) res.write(`data: ${lastState}\n\n`);
        spectators.add(res);
        req.on('close', () => spectators.delete(res));
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        JSON.parse(body); // valide
        lastState = body;
        for (const s of spectators) s.write(`data: ${body}\n\n`);
        res.writeHead(204); return res.end();
      }
    }
    // fichiers statiques
    let file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
    if (!file.startsWith(ROOT) || path.basename(file) === 'scores.json' || path.basename(file) === 'server.js') { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Introuvable'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  } catch (err) {
    res.writeHead(400); res.end('Requête invalide');
  }
});

server.listen(PORT, () => console.log(`Laser Musée → http://localhost:${PORT}  (vue visiteur : /?spectate)`));
