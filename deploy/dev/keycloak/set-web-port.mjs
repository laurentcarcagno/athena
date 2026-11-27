// Fait connaître au client `athena-web` d'un Keycloak de développement DÉJÀ importé l'origine de l'interface sur un autre port que 3000.
// À l'import d'un realm neuf, la variable `ATHENA_WEB_PORT` suffit (voir `athena-realm.json` et `docker-compose.yml`) ; ce script sert quand le
// realm existe déjà. Il ne touche qu'aux URI de redirection, aux origines web et à la redirection de déconnexion de `athena-web`, et AJOUTE
// l'origine : celle du port 3000 reste. Aucun secret : l'administrateur factice est lu dans `deploy/dev/.env` (ignoré par Git).
//
//   node deploy/dev/keycloak/set-web-port.mjs 3100
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error('Usage : node deploy/dev/keycloak/set-web-port.mjs <port>');
  process.exit(2);
}
const env = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../.env'), 'utf8');
const get = (name) => new RegExp(`^${name}=(.+)$`, 'm').exec(env)?.[1]?.trim();
const base = process.env.KEYCLOAK_URL ?? 'http://127.0.0.1:8080';
const origin = `http://localhost:${port}`;

const token = await (
  await fetch(`${base}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli', username: get('KEYCLOAK_ADMIN'), password: get('KEYCLOAK_ADMIN_PASSWORD') }),
  })
).json();
if (!token.access_token) throw new Error('Connexion administrateur refusée.');
const headers = { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' };
const clients = await (await fetch(`${base}/admin/realms/athena/clients?clientId=athena-web`, { headers })).json();
const client = clients[0];
if (!client) throw new Error('Client athena-web introuvable.');

const add = (list, value) => [...new Set([...(list ?? []), value])];
client.redirectUris = add(client.redirectUris, `${origin}/*`);
client.webOrigins = add(client.webOrigins, origin);
const logout = new Set((client.attributes?.['post.logout.redirect.uris'] ?? '').split('##').filter(Boolean));
logout.add(`${origin}/*`);
client.attributes = { ...client.attributes, 'post.logout.redirect.uris': [...logout].join('##') };
const response = await fetch(`${base}/admin/realms/athena/clients/${client.id}`, { method: 'PUT', headers, body: JSON.stringify(client) });
if (!response.ok) throw new Error(`Mise à jour refusée (${response.status}).`);
console.log(`athena-web : origine ${origin} ajoutée (redirections, origines web, déconnexion).`);
