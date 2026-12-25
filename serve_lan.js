#!/usr/bin/env node
/* Tectonic Impact — Lightweight LAN Static Server
 * Serves the game cleanly to friends on your local network (zero external deps).
 * Usage: node serve_lan.js [port]   (default port: 8080)
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = __dirname;
const PORT = parseInt(process.argv[2] || process.env.PORT || '8080', 10);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '') urlPath = '/index.html';

  // Decode safely and block path traversal / hidden files
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch (_) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const rel = path.normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, '').replace(/^[/\\]+/, '');
  const full = path.join(ROOT, rel);
  const ext = path.extname(full).toLowerCase();

  if (!full.startsWith(ROOT + path.sep) || !MIME[ext] || path.basename(full).startsWith('.')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  fs.readFile(full, (err, data) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[ext],
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(data);
  });
});

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal) {
        ips.push({ iface: name, address: ni.address });
      }
    }
  }
  return ips;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Tectonic Impact LAN server listening on 0.0.0.0:${PORT}`);
  console.log(`  Local:   http://localhost:${PORT}/`);
  for (const item of getLanIps()) {
    console.log(`  Network: http://${item.address}:${PORT}/  (${item.iface})`);
  }
});
