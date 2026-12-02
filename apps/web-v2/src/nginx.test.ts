import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const NGINX_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'deploy',
  'docker',
  'nginx.conf',
);
const conf = readFileSync(NGINX_FILE, 'utf8').replace(/\r\n/g, '\n');

/** Corps du bloc `location <modificateur et chemin> { ... }` (les blocs de nginx.conf ne s'imbriquent pas). */
function location(path: string): string {
  const escaped = path.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const match = new RegExp(`^\\s*location\\s+${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(conf);
  if (!match) throw new Error(`bloc location introuvable : ${path}`);
  return match[1]!;
}

describe('nginx.conf : l’interface est servie à la racine (depuis le retrait de la v1, L72)', () => {
  it('/assets/ : fichiers hachés immuables, sans `always` (rien d’immuable sur un 404), 404 si absent', () => {
    const block = location('/assets/');
    expect(block).toMatch(/add_header\s+Cache-Control\s+"[^"]*immutable[^"]*"\s*;/);
    expect(block).not.toMatch(/immutable[^;]*always/);
    expect(block).toMatch(/try_files\s+\$uri\s+=404\s*;/);
  });

  it('/ retombe sur /index.html pour les adresses d’écran et n’est pas mis en cache', () => {
    const block = location('/');
    expect(block).toMatch(/try_files\s+\$uri\s+\/index\.html\s*;/);
    expect(block).toMatch(/add_header\s+Cache-Control\s+"no-store"\s+always\s*;/);
  });

  it('chaque bloc de contenu inclut les en-têtes de production (nginx n’hérite pas des en-têtes du parent)', () => {
    for (const path of ['/assets/', '/'])
      expect(location(path)).toContain('include /etc/nginx/headers.inc;');
  });

  it('aucun préfixe /v2 nulle part : plus de redirection, de bloc /v2/ ni de repli /v2/index.html', () => {
    expect(conf).not.toMatch(/\/v2/);
  });
});
