// Contrôle des contrastes : lit contrast/pairs.json, développe les paires, les mesure pour chaque thème et chaque mode.
import { contrast } from './contrast.mjs';
import { varName } from './emit.mjs';

/**
 * @typedef {{ kind: string; fg: string; on: string[]; for?: Record<string, string[]> }} PairSpec
 * @typedef {{
 *   levels: Record<string, Record<string, number | null | string>>;
 *   kinds: Record<string, string>;
 *   themes: Record<string, string>;
 *   pairs: PairSpec[];
 *   exempt: { tokens: string[]; pairs?: { fg: string; on: string }[]; reason: string }[];
 * }} PairsFile
 * @typedef {{ kind: string; fg: string; on: string }} Pair
 * @typedef {{
 *   theme: string;
 *   mode: string;
 *   kind: string;
 *   fg: string;
 *   on: string;
 *   fgValue: string;
 *   onValue: string;
 *   ratio: number;
 *   min: number | null;
 *   ok: boolean;
 * }} Result
 * @typedef {Record<string, Record<string, Record<string, Record<string, string>>>>} Table
 */

/**
 * Développe les paires : remplace {variable} par chaque valeur de `for`.
 * @param {PairSpec[]} specs
 * @returns {Pair[]}
 */
export function expandPairs(specs) {
  /** @type {Pair[]} */
  const out = [];
  for (const spec of specs) {
    const variables = Object.entries(spec.for ?? {});
    /** @type {Record<string, string>[]} */
    let combos = [{}];
    for (const [name, values] of variables)
      combos = combos.flatMap((c) => values.map((v) => ({ ...c, [name]: v })));
    for (const combo of combos) {
      const fill = (/** @type {string} */ text) =>
        text.replace(/\{([a-z]+)\}/g, (whole, name) => combo[name] ?? whole);
      for (const on of spec.on) out.push({ kind: spec.kind, fg: fill(spec.fg), on: fill(on) });
    }
  }
  return out;
}

/** Nom de variable d'un chemin de jeton. @param {string} path */
const nameOf = (path) => varName(path);

/**
 * Mesure toutes les paires de chaque thème et de chaque mode.
 * @param {Table} table valeurs finales (emit.resolvedTable)
 * @param {PairsFile} file
 * @param {string[]} colorPaths chemins de tous les jetons de couleur sémantiques et de composant
 * @returns {{ results: Result[]; failures: Result[]; problems: string[]; uncovered: string[] }}
 */
export function checkContrast(table, file, colorPaths) {
  /** @type {string[]} */
  const problems = [];
  const pairs = expandPairs(file.pairs);
  /** @type {Result[]} */
  const results = [];
  const covered = new Set();
  const exempt = new Set(file.exempt.flatMap((e) => e.tokens));

  for (const [theme, modes] of Object.entries(table)) {
    const levelName = file.themes[theme];
    const level = levelName ? file.levels[levelName] : undefined;
    if (!levelName || !level) {
      problems.push(`${theme} : aucun niveau déclaré dans contrast/pairs.json (themes)`);
      continue;
    }
    for (const [mode, densities] of Object.entries(modes)) {
      const values = Object.values(densities)[0] ?? {};
      // Les couleurs appartiennent aux modes : une densité qui en change une rendrait la mesure fausse.
      /** @param {string | undefined} v */
      const isColor = (v) => v !== undefined && /^#[0-9a-f]{6,8}$/i.test(v);
      // On compare l'union des jetons : une couleur absente de la première densité mais présente dans une autre compte aussi.
      for (const [density, other] of Object.entries(densities)) {
        for (const name of new Set([...Object.keys(values), ...Object.keys(other)])) {
          const value = values[name];
          const next = other[name];
          if ((isColor(value) || isColor(next)) && next !== value)
            problems.push(
              `${theme}/${mode} : ${name} change avec la densité ${density} (${value ?? 'absent'} puis ${next ?? 'absent'})`,
            );
        }
      }
      for (const pair of pairs) {
        const min = level[pair.kind];
        if (min === undefined) {
          problems.push(`${pair.kind} : sorte de paire absente du niveau ${levelName}`);
          continue;
        }
        const fgValue = values[nameOf(pair.fg)];
        const onValue = values[nameOf(pair.on)];
        if (fgValue === undefined || onValue === undefined) {
          problems.push(`${theme}/${mode} : jeton inconnu dans ${pair.fg} sur ${pair.on}`);
          continue;
        }
        if (!/^#[0-9a-f]{6}$/i.test(fgValue) || !/^#[0-9a-f]{6}$/i.test(onValue)) {
          problems.push(
            `${theme}/${mode} : ${pair.fg} (${fgValue}) sur ${pair.on} (${onValue}) : couleur opaque #RRGGBB attendue`,
          );
          continue;
        }
        covered.add(pair.fg);
        covered.add(pair.on);
        const ratio = contrast(fgValue, onValue);
        const required = typeof min === 'number' ? min : null;
        results.push({
          theme,
          mode,
          kind: pair.kind,
          fg: pair.fg,
          on: pair.on,
          fgValue,
          onValue,
          ratio,
          min: required,
          ok: required === null || ratio >= required,
        });
      }
    }
  }
  const uncovered = colorPaths.filter((p) => !covered.has(p) && !exempt.has(p)).sort();
  // Une paire exemptée n'est mesurée nulle part : l'exemption nomme la paire (et non le jeton, qui reste mesuré ailleurs).
  for (const { fg, on } of file.exempt.flatMap((e) => e.pairs ?? [])) {
    if (pairs.some((p) => p.fg === fg && p.on === on))
      problems.push(`${fg} sur ${on} : paire exemptée et pourtant mesurée`);
    for (const token of [fg, on])
      if (!colorPaths.includes(token)) problems.push(`${token} : exemption d'un jeton inconnu`);
  }
  for (const token of exempt) {
    if (covered.has(token)) problems.push(`${token} : exempté et pourtant dans une paire`);
    if (!colorPaths.includes(token)) problems.push(`${token} : exemption d'un jeton inconnu`);
  }
  return { results, failures: results.filter((r) => !r.ok), problems, uncovered };
}

/**
 * Chemins des jetons de couleur à couvrir (sémantiques des modes, composants), hors primitives.
 * @param {import('./model.mjs').Model} model
 * @returns {string[]}
 */
export function colorTokenPaths(model) {
  const theme = Object.values(model.themes)[0];
  const modes = theme ? Object.values(theme.modes)[0] : undefined;
  return [...(modes?.values() ?? []), ...model.components.values()]
    .filter((t) => t.type === 'color')
    .map((t) => t.path);
}
