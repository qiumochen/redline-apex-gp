// Redline Apex GP — tiny static file server for local play and screenshot capture.
// Usage: node serve.ts [--port 8080] [--host 127.0.0.1]
// Serves game/ at the site root, exactly as any static host would. Node standard library only.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME_ROOT = join(dirname(fileURLToPath(import.meta.url)), 'game');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function readOption(flag: string, fallback: string): string {
  const at = process.argv.indexOf(flag);
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
}

/** Maps a request path onto a file inside game/, refusing anything that climbs out. */
function resolveRequest(urlPath: string): string | null {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  const relative = normalize(clean === '/' ? '/index.html' : clean).replace(/^([/\\])+/, '');
  const full = join(GAME_ROOT, relative);
  return full === GAME_ROOT || full.startsWith(GAME_ROOT + sep) ? full : null;
}

const port = Number(readOption('--port', process.env.PORT ?? '8080'));
const host = readOption('--host', '127.0.0.1');

const server = createServer(async (req, res) => {
  const file = resolveRequest(req.url ?? '/');
  try {
    if (!file) throw new Error('outside game/');
    let target = file;
    if ((await stat(target)).isDirectory()) target = join(target, 'index.html');
    const body = await readFile(target);
    res.writeHead(200, {
      'content-type': MIME_TYPES[extname(target).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
});

server.listen(port, host, () => {
  process.stdout.write(`Redline Apex GP serving game/ at http://${host}:${port}/\n`);
});
