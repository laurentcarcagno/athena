import { build, type Plugin } from 'vite';
import { describe, expect, it } from 'vitest';
import viteConfig from '../vite.config';

/**
 * Graphique et poids du paquet d'entrée (plan L15b : « le chunk ECharts est absent du bundle initial »). `Chart` charge son moteur par
 * `import('./chart-engine')` : ECharts forme un paquet à part, tiré au premier graphique affiché. Le test construit l'entrée du paquet
 * des composants avec la configuration de l'application, comme la production, et lit ce que Rollup en fait.
 */
const PROBE = 'virtual:chart-probe';
const probe: Plugin = {
  name: 'chart-probe',
  resolveId: (id) => (id === PROBE ? `\0${PROBE}` : null),
  load: (id) =>
    id === `\0${PROBE}` ? "import { Chart } from '@athena/ui-v2'; globalThis.probe = Chart;" : null,
};

/** Chaînes que seul le code d'ECharts et de zrender contient (clé interne des instances, nom des formes SVG). */
const ENGINE_MARKERS = ['__ec_inner_', 'zr-element-', 'SVGPainter'];

interface Built {
  entry: string;
  chunks: { name: string; code: string }[];
}

let built: Promise<Built> | undefined;
function bundle(): Promise<Built> {
  built ??= (async () => {
    const result = await build({
      configFile: false,
      logLevel: 'silent',
      plugins: [probe],
      ...(viteConfig.resolve ? { resolve: viteConfig.resolve } : {}),
      build: {
        write: false,
        minify: 'esbuild',
        rollupOptions: {
          input: PROBE,
          external: ['react', 'react-dom', 'react/jsx-runtime'],
          output: { format: 'es' },
        },
      },
    });
    const outputs = Array.isArray(result) ? result : [result];
    const chunks = outputs
      .flatMap((o) => ('output' in o ? o.output : []))
      .flatMap((c) =>
        c.type === 'chunk' ? [{ name: c.fileName, code: c.code, entry: c.isEntry }] : [],
      );
    const entry = chunks.find((c) => c.entry);
    if (!entry) throw new Error('Aucun paquet d’entrée produit');
    return {
      entry: entry.code,
      chunks: chunks.filter((c) => !c.entry).map(({ name, code }) => ({ name, code })),
    };
  })();
  return built;
}

describe('ECharts dans le paquet de production', () => {
  it('le paquet d’entrée ne contient pas le moteur de tracé', async () => {
    const { entry } = await bundle();
    for (const marker of ENGINE_MARKERS) expect(entry, marker).not.toContain(marker);
    // Les composants, eux, y sont : le graphique est dans l'entrée, son moteur non.
    expect(entry).toContain('ath-chart');
  }, 120_000);

  it('le moteur est un paquet à part, chargé par import dynamique', async () => {
    const { entry, chunks } = await bundle();
    const engine = chunks.filter((c) => ENGINE_MARKERS.some((m) => c.code.includes(m)));
    expect(engine).toHaveLength(1);
    expect(engine[0]?.name).toMatch(/chart-engine/);
    expect(entry).toMatch(/import\(\s*["'`]\.\/chart-engine-[^"'`]+\.js["'`]\s*\)/);
    // Rien d'autre que ce paquet ne contient le moteur, et il n'embarque pas les composants.
    expect(engine[0]?.code).not.toContain('ath-chart');
  }, 120_000);

  it('le moteur est réduit à ce que le graphique emploie : barres et courbes, grille, infobulle, SVG, aria', async () => {
    const { chunks } = await bundle();
    const engine = chunks.find((c) => ENGINE_MARKERS.some((m) => c.code.includes(m)));
    // Un ECharts complet (tous les graphiques, tous les composants, canevas) dépasse 1 Mo une fois réduit ; celui-ci mesure environ
    // 495 Ko réduit (168 Ko gzip) : le seuil laisse de la marge à une mise à jour, pas à un import de trop.
    expect(engine?.code.length).toBeLessThan(550_000);
    expect(engine?.code).not.toContain('PieSeries');
    expect(engine?.code).not.toContain('CanvasPainter');
  }, 120_000);
});
