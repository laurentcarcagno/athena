// Serveur de test de la bascule v1 / v2 : ce que fait nginx en production (`deploy/docker/nginx.conf`), en quelques lignes.
// Une seule origine (le BFF n'en connaît qu'une) :
//   /v1, /auth, /healthz  -> l'API (flux SSE compris, sans tampon) ;
//   /v2/...               -> `apps/web-v2/dist` (retour sur son index.html pour ses adresses d'écran) ;
//   tout le reste         -> `apps/web/dist` (retour sur son index.html).
// Usage : node support/dual-server.mjs [port] [api]    (par défaut 3000 et http://127.0.0.1:3001). Les deux `dist/` doivent exister.
// Sans en-têtes de sécurité : la CSP de la v2 est contrôlée par les parcours de `tests-v2` (`vite preview`, en-têtes de production).
import { createServer, request as httpRequest } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const V1 = join(root, 'apps/web/dist');
const V2 = join(root, 'apps/web-v2/dist');
const port = Number(process.argv[2] ?? 3000);
const api = new URL(process.argv[3] ?? 'http://127.0.0.1:3001');

for (const dir of [V1, V2]) if (!existsSync(join(dir, 'index.html'))) throw new Error(`${dir} : construire l'interface d'abord (index.html introuvable).`);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};

function sendFile(res, file, cacheable) {
  const body = readFileSync(file);
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': cacheable ? 'public, max-age=31536000, immutable' : 'no-store',
  });
  res.end(body);
}

/** Un fichier de `dir` pour le chemin demandé, ou l'`index.html` (adresse d'écran). Jamais en dehors de `dir`. */
function serve(res, dir, relative) {
  const target = normalize(join(dir, relative));
  if (target !== dir && !target.startsWith(dir + sep)) { res.writeHead(403).end(); return; }
  if (existsSync(target) && statSync(target).isFile()) return sendFile(res, target, /[\\/]assets[\\/]/.test(target));
  // un fichier de `assets/` absent est une erreur, pas une adresse d'écran
  if (/(^|[\\/])assets[\\/]/.test(relative)) { res.writeHead(404).end(); return; }
  sendFile(res, join(dir, 'index.html'), false);
}

function proxy(req, res) {
  const upstream = httpRequest(
    { host: api.hostname, port: api.port, method: req.method, path: req.url, headers: req.headers },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      res.flushHeaders();
      answer.pipe(res);
    },
  );
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}

createServer((req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  if (/^\/(v1|auth|healthz)(\/|$)/.test(pathname)) return proxy(req, res);
  if (pathname === '/v2') { res.writeHead(301, { Location: '/v2/' }).end(); return; }
  let relative;
  try { relative = decodeURIComponent(pathname); } catch { res.writeHead(400).end(); return; }
  if (relative.startsWith('/v2/')) return serve(res, V2, relative.slice('/v2/'.length));
  return serve(res, V1, relative.slice(1));
}).listen(port, () => console.log(`bascule : v1 sur / et v2 sur /v2/ -> http://localhost:${port} (API ${api.origin})`));
