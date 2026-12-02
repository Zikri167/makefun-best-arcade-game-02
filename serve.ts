// serve.ts — tiny static file server for local preview and screenshots.
//
// Serves the game/ directory over HTTP using only the Node standard
// library, so the headless screenshot runner (and a human with a
// browser) can load the exact bytes that ship in the dossier. Query
// strings such as ?shot=wave&seed=7 pass through untouched to the page.

import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const gameDir = join(repoRoot, 'game');
const port = Number(process.env.PORT || 8137);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  let path = decodeURIComponent(url.pathname);
  if (path === '/') path = '/index.html';
  // Normalise and confine to game/ so ../ cannot escape the root.
  const safe = normalize(path).replace(/^(\.\.[/\\])+/, '');
  const file = join(gameDir, safe);
  if (!file.startsWith(gameDir) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }
  const body = readFileSync(file);
  res.writeHead(200, {
    'content-type': MIME[extname(file)] || 'application/octet-stream',
    'content-length': body.length,
    'cache-control': 'no-store',
  });
  // HEAD requests (health checks) get headers only.
  res.end(req.method === 'HEAD' ? undefined : body);
});

server.listen(port, () => {
  console.log('NEON VORTEX III preview at http://localhost:' + port + '/');
  console.log('screenshot scenes: ?shot=title|wave|upgrade|boss|gameover&seed=7');
});
