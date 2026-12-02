import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const root = join(__dirname, '../../../..');
const load = async (name: string) => (await import(pathToFileURL(join(root, 'tools', name)).href)) as Record<string, any>;
const tmp = mkdtempSync(join(tmpdir(), 'athena-iso-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('contrôle des URL externes (réseau isolé)', () => {
  it('le code livré ne contient aucune URL externe', async () => {
    const { scan } = await load('check-external-urls.mjs');
    expect(scan({})).toEqual([]);
  });

  it('détecte une URL externe, accepte les hôtes locaux, internes et les espaces de noms', async () => {
    const { externalUrls } = await load('check-external-urls.mjs');
    const css = '@import url("https://fonts.googleapis.com/css2?family=Plex"); a{background:url(http://cdn.example-cdn.io/x.png)}';
    expect(externalUrls(css)).toEqual(['https://fonts.googleapis.com/css2?family=Plex', 'http://cdn.example-cdn.io/x.png']);
    expect(externalUrls('http://localhost:3001/v1 https://keycloak.interne.lan/realms/x http://www.w3.org/2000/svg https://athena.exemple.lan http://127.0.0.1:8200')).toEqual([]);
    expect(externalUrls('http://athena-api.{{ .Release.Namespace }}.svc')).toEqual([]);
  });

  it('échoue (code 1) sur un fichier d’interface qui référence un hôte public', async () => {
    const { scan } = await load('check-external-urls.mjs');
    const fake = join(tmp, 'repo');
    mkdirSync(join(fake, 'apps/web-v2/src'), { recursive: true });
    writeFileSync(join(fake, 'apps/web-v2/src/Banner.tsx'), 'export const logo = "https://cdn.public-site.net/logo.svg";');
    writeFileSync(join(fake, 'apps/web-v2/src/Banner.test.tsx'), 'const x = "https://ignored.example.net";'); // les tests sont ignorés
    expect(scan({ root: fake })).toEqual([{ file: 'apps/web-v2/src/Banner.tsx', url: 'https://cdn.public-site.net/logo.svg' }]);
  });
});

describe('contrôle des URL externes : interface v2', () => {
  it('couvre les paquets de la v2, leur dist et tools/ui-v2', async () => {
    const { SOURCES, DISTS } = await load('check-external-urls.mjs');
    expect(SOURCES).toEqual(expect.arrayContaining(['apps/web-v2', 'packages/ui-v2', 'packages/tokens-v2', 'packages/web-core', 'tools/ui-v2']));
    expect(DISTS).toEqual(expect.arrayContaining(['apps/web-v2/dist', 'packages/ui-v2/dist', 'packages/tokens-v2/dist', 'packages/web-core/dist']));
  });

  it('trouve une adresse publique dans chaque paquet, dans le dist avec --dist seulement, une fois par fichier', async () => {
    const { scan } = await load('check-external-urls.mjs');
    const fake = join(tmp, 'repo-v2');
    const put = (file: string, text: string) => {
      mkdirSync(join(fake, file, '..'), { recursive: true });
      writeFileSync(join(fake, file), text);
    };
    put('apps/web-v2/src/a.ts', 'export const a = "https://cdn.public-site.net/a.js";');
    put('packages/web-core/src/b.ts', 'export const b = "https://cdn.public-site.net/b.js";');
    put('packages/tokens-v2/tokens/c.json', '{ "$description": "https://cdn.public-site.net/c" }');
    put('packages/tokens-v2/dist/tokens.css', '@import url("https://cdn.public-site.net/d.css");');
    put('apps/web-v2/dist/index.html', '<link href="https://cdn.public-site.net/e.css">');
    const files = (found: { file: string }[]) => found.map((f) => f.file).sort();
    expect(files(scan({ root: fake }))).toEqual(['apps/web-v2/src/a.ts', 'packages/tokens-v2/tokens/c.json', 'packages/web-core/src/b.ts']);
    expect(files(scan({ root: fake, dist: true }))).toEqual([
      'apps/web-v2/dist/index.html',
      'apps/web-v2/src/a.ts',
      'packages/tokens-v2/dist/tokens.css',
      'packages/tokens-v2/tokens/c.json',
      'packages/web-core/src/b.ts',
    ]);
  });

  it('tolère les polices des maquettes dans render-maquettes.mjs seulement', async () => {
    const { scan, externalUrls, hostOf } = await load('check-external-urls.mjs');
    const fake = join(tmp, 'repo-tools');
    mkdirSync(join(fake, 'tools/ui-v2'), { recursive: true });
    const fonts = 'const f = "https://fonts.gstatic.com/local/inter-400.woff2";';
    writeFileSync(join(fake, 'tools/ui-v2/render-maquettes.mjs'), fonts);
    writeFileSync(join(fake, 'tools/ui-v2/autre.mjs'), fonts);
    expect(scan({ root: fake })).toEqual([{ file: 'tools/ui-v2/autre.mjs', url: 'https://fonts.gstatic.com/local/inter-400.woff2' }]);
    writeFileSync(join(fake, 'tools/ui-v2/render-maquettes.mjs'), `${fonts} const g = "https://cdn.public-site.net/x.js";`);
    expect(scan({ root: fake }).map((f: { file: string; url: string }) => `${f.file} ${hostOf(f.url)}`).sort()).toEqual([
      'tools/ui-v2/autre.mjs fonts.gstatic.com',
      'tools/ui-v2/render-maquettes.mjs cdn.public-site.net',
    ]);
    // une adresse de code avec un port calculé reste locale ; une adresse publique avec un port calculé ne l'est pas
    expect(externalUrls('const o = `http://127.0.0.1:${port}`;')).toEqual([]);
    expect(externalUrls('const o = `https://cdn.public-site.net:${port}`;')).toHaveLength(1);
  });

  it('l’exception des polices vise les hôtes exacts (les points ne sont pas des jokers)', async () => {
    const { scan } = await load('check-external-urls.mjs');
    const fake = join(tmp, 'repo-dots');
    mkdirSync(join(fake, 'tools/ui-v2'), { recursive: true });
    // un hôte qui ressemble seulement à l'exception : un point remplacé par une autre lettre
    writeFileSync(join(fake, 'tools/ui-v2/render-maquettes.mjs'), 'const c = "https://fontsXgstatic.com/c"; const d = "https://fonts.gstaticXcom/d";');
    expect(scan({ root: fake }).map((f: { url: string }) => f.url).sort()).toEqual(['https://fonts.gstaticXcom/d', 'https://fontsXgstatic.com/c']);
  });

  it('le schéma de Turborepo n’est toléré que dans un fichier turbo.json', async () => {
    const { scan } = await load('check-external-urls.mjs');
    const fake = join(tmp, 'repo-turbo');
    mkdirSync(join(fake, 'apps/web-v2'), { recursive: true });
    const schema = '{ "$schema": "https://turbo.build/schema.json" }';
    writeFileSync(join(fake, 'apps/web-v2/turbo.json'), schema);
    writeFileSync(join(fake, 'apps/web-v2/autre.json'), schema);
    expect(scan({ root: fake })).toEqual([{ file: 'apps/web-v2/autre.json', url: 'https://turbo.build/schema.json' }]);
  });
});

describe('rendu des maquettes : repli sur un Chromium déjà installé', () => {
  const exe = (base: string, dir: string) => {
    mkdirSync(join(base, dir, 'chrome-linux'), { recursive: true });
    writeFileSync(join(base, dir, 'chrome-linux', 'chrome'), '');
    return join(base, dir, 'chrome-linux', 'chrome');
  };

  it('choisit la révision la plus récente, par ordre numérique, et ignore les autres dossiers', async () => {
    const { newestChromium } = await load('ui-v2/chromium.mjs');
    const base = join(tmp, 'ms-playwright');
    exe(base, 'chromium-999');
    const newest = exe(base, 'chromium-1208');
    exe(base, 'chromium_headless_shell-9999');
    exe(base, 'chromium-tip-of-tree-5000');
    exe(base, 'chromium-abc');
    expect(newestChromium(base)).toBe(newest);
  });

  it('un dossier de révision sans exécutable est sauté ; aucun navigateur ou dossier absent : undefined', async () => {
    const { newestChromium } = await load('ui-v2/chromium.mjs');
    const base = join(tmp, 'ms-playwright-vide');
    mkdirSync(join(base, 'chromium-2000'), { recursive: true });
    const older = exe(base, 'chromium-1000');
    expect(newestChromium(base)).toBe(older);
    expect(newestChromium(join(tmp, 'ms-playwright-vide', 'chromium-2000'))).toBeUndefined();
    expect(newestChromium(join(tmp, 'nexiste-pas'))).toBeUndefined();
  });
});

describe('lot transférable', () => {
  it('écrit manifest et sommes, puis détecte une altération ou un fichier manquant', async () => {
    const lib = await load('bundle-lib.mjs');
    const dir = join(tmp, 'bundle');
    mkdirSync(join(dir, 'images'), { recursive: true });
    mkdirSync(join(dir, 'chart'));
    const refs = ['athena-api:0.1.0', 'quay.io/keycloak/keycloak:26.0'];
    const images = refs.map((ref) => ({ ref, file: `images/${lib.imageFile(ref)}` }));
    images.forEach((i, n) => writeFileSync(join(dir, i.file), `image ${n}`));
    writeFileSync(join(dir, 'chart/athena-0.1.0.tgz'), 'chart');
    writeFileSync(join(dir, 'values-isolated.yaml'), 'isolated: { enabled: true }');
    const manifest = await lib.writeManifest(dir, { version: '0.1.0', images, chart: 'chart/athena-0.1.0.tgz', extra: ['values-isolated.yaml'] });
    expect(manifest.images.map((i: { file: string }) => i.file)).toEqual(['images/athena-api_0.1.0.tar', 'images/quay.io_keycloak_keycloak_26.0.tar']);
    expect(manifest.images[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await lib.verifyBundle(dir)).toEqual([]);
    const parsed = lib.parseSums(readFileSync(join(dir, 'SHA256SUMS'), 'utf8'));
    expect(parsed.map((p: { path: string }) => p.path)).toEqual(expect.arrayContaining(['manifest.json', 'chart/athena-0.1.0.tgz', 'values-isolated.yaml']));
    writeFileSync(join(dir, images[1]!.file), 'altéré');
    rmSync(join(dir, 'values-isolated.yaml'));
    expect(await lib.verifyBundle(dir)).toEqual([`${images[1]!.file} : somme différente`, 'values-isolated.yaml : fichier absent']);
    const cli = spawnSync(process.execPath, [join(root, 'tools/export-bundle.mjs'), '--verify', dir], { encoding: 'utf8' });
    expect(cli.status).toBe(1);
    expect(cli.stderr).toContain('somme différente');
  });

  it('le script de chargement vérifie les sommes avant de charger et pousse vers le registre interne', async () => {
    const lib = await load('bundle-lib.mjs');
    const script: string = lib.loadScript([{ ref: 'athena-api:0.1.0' }, { ref: 'postgres:16' }]);
    expect(script.indexOf('sha256sum -c SHA256SUMS')).toBeLessThan(script.indexOf('load_and_push "athena-api_0.1.0.tar"'));
    expect(script).toContain('"$ENGINE" push "$target"');
    expect(script).toContain('REGISTRY:?');
    expect(lib.parseSums).toBeTypeOf('function');
    expect(() => lib.parseSums('pas une somme\n')).toThrow(/invalide/);
  });

  it('--dry-run liste les images (Athena, PostgreSQL, Keycloak, OpenBao) et le chart sans rien écrire', () => {
    const out = spawnSync(process.execPath, [join(root, 'tools/export-bundle.mjs'), '--dry-run', '--version', '9.9.9'], { encoding: 'utf8' }).stdout;
    for (const ref of ['athena-api:9.9.9', 'athena-web:9.9.9', 'postgres:16', 'keycloak', 'openbao']) expect(out).toContain(ref);
    expect(out).toContain('chart/athena-9.9.9.tgz');
  });
});

describe('chart Helm en réseau isolé', () => {
  const policy = readFileSync(join(root, 'deploy/helm/athena/templates/networkpolicy.yaml'), 'utf8');
  const isolated = policy.slice(policy.indexOf('{{- if .Values.isolated.enabled }}'), policy.indexOf('{{- else }}'));
  const values = readFileSync(join(root, 'deploy/helm/athena/values-isolated.yaml'), 'utf8');

  it('refuse tout par défaut et n’ouvre aucune sortie HTTPS générique : chaque port 443 est limité à un bloc d’adresses interne', () => {
    expect(policy).toContain('name: athena-default-deny');
    const lines = isolated.split('\n');
    lines.forEach((l, i) => { if (/port: 443/.test(l)) expect(lines.slice(Math.max(0, i - 2), i + 1).join('\n'), `ligne ${i}`).toContain('ipBlock'); });
    expect(isolated).toContain('athena-keycloak-allow');
    expect(isolated).toContain('athena-openbao-allow');
    expect(isolated).toMatch(/athena-openbao-allow[\s\S]*egress: \[\]/); // OpenBao ne sort nulle part
  });

  it('les valeurs isolées pointent vers un registre interne, activent Keycloak et OpenBao locaux et les politiques réseau', () => {
    expect(values).toContain('registre.interne.lan');
    expect(values).toMatch(/isolated:\s*\n\s+enabled: true/);
    expect(values).toMatch(/networkPolicy:\s*\n\s+enabled: true/);
    expect(readFileSync(join(root, 'deploy/helm/athena/templates/isolated.yaml'), 'utf8')).toContain('kind: StatefulSet');
  });

  it('le DNS du cluster isolé ne relaie rien vers l’extérieur (aucun forward) mais garde la résolution du cluster', () => {
    const corefile = readFileSync(join(root, 'deploy/helm/athena/coredns-isolated.yaml'), 'utf8');
    expect(corefile).not.toMatch(/^\s*forward\s/m);
    expect(corefile).toContain('kubernetes cluster.local');
  });
});
