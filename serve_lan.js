#!/usr/bin/env node
/* Tectonic Impact — Lightweight LAN Static Server
 * Serves dist/ automatically when a production bundle exists (pass --dev for raw source).
 * Zero external deps · Gzip compression for text/JS/CSS/SVG assets.
 * Usage: node serve_lan.js [port] [--dev]   (default port: 8080)
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');

const args = process.argv.slice(2);
const forceDev = args.includes('--dev');
const portArg = args.find((a) => /^\d+$/.test(a));
const DIST_DIR = path.join(__dirname, 'dist');
const USE_DIST = !forceDev && fs.existsSync(path.join(DIST_DIR, 'index.html'));
const ROOT = USE_DIST ? DIST_DIR : __dirname;
const PORT = parseInt(portArg || process.env.PORT || '8080', 10);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg']);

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

    const isHashedAsset = USE_DIST && rel.startsWith('assets' + path.sep);
    const cacheControl = isHashedAsset
      ? 'public, max-age=31536000, immutable'
      : 'no-cache';

    const headers = {
      'Content-Type': MIME[ext],
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };

    const acceptEnc = String(req.headers['accept-encoding'] || '');
    const shouldGzip = COMPRESSIBLE.has(ext) && data.length > 512 && /\bgzip\b/i.test(acceptEnc);

    if (shouldGzip) {
      zlib.gzip(data, (zErr, gz) => {
        if (zErr) {
          res.writeHead(200, headers);
          if (req.method === 'HEAD') res.end();
          else res.end(data);
          return;
        }
        headers['Content-Encoding'] = 'gzip';
        headers['Vary'] = 'Accept-Encoding';
        res.writeHead(200, headers);
        if (req.method === 'HEAD') res.end();
        else res.end(gz);
      });
      return;
    }

    res.writeHead(200, headers);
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
  console.log(`Tectonic Impact LAN server (${USE_DIST ? 'dist/' : 'dev root'}) listening on 0.0.0.0:${PORT}`);
  console.log(`  Local:   http://localhost:${PORT}/`);
  for (const item of getLanIps()) {
    console.log(`  Network: http://${item.address}:${PORT}/  (${item.iface})`);
  }
});
