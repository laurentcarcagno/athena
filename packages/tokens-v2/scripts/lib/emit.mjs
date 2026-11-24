// Génération : variables CSS par thème, module JS et déclarations de types.
import { COMPOSITES, CSS_MEMBER, MODE_FILES, aliasOf, finalOf, scopeOf } from './model.mjs';

/** @typedef {import('./model.mjs').Model} Model */
/** @typedef {import('./model.mjs').Token} Token */
/** @typedef {{ name: string; css: string; literal: string }} Variable */

export const PREFIX = '--ath-';

/** @param {string} path */
export const varName = (path) => `${PREFIX}${path.split('.').join('-')}`;

/** @param {number} n */
const trim = (n) => String(Number(n.toFixed(4)));

/**
 * Valeur CSS d'un littéral scalaire.
 * @param {string} type @param {unknown} value @param {Token['ext']} ext
 */
export function literalCss(type, value, ext) {
  switch (type) {
    case 'dimension': {
      const text = String(value);
      if (ext.emit === 'rem' && text.endsWith('px')) return `${trim(parseFloat(text) / 16)}rem`;
      return text;
    }
    case 'fontFamily':
      return /** @type {string[]} */ (value)
        .map((name) => (/\s/.test(name) ? `"${name}"` : name))
        .join(', ');
    case 'cubicBezier':
      return `cubic-bezier(${/** @type {number[]} */ (value).map(trim).join(', ')})`;
    default:
      return String(value);
  }
}

/**
 * Variables d'un jeton dans un contexte. `css` peut renvoyer à une autre variable ; `literal` est la valeur finale.
 * @param {Token} token @param {Map<string, Token>} scope
 * @returns {Variable[]}
 */
export function expand(token, scope) {
  const name = varName(token.path);
  const composite = /** @type {Record<string, Record<string, string>>} */ (COMPOSITES)[token.type];
  const alias = aliasOf(token.value);

  /** Valeur d'un alias : variable si la cible est émise, littéral si c'est une primitive. */
  /** @param {string} target @param {string} suffix */
  const reference = (target, suffix = '') => {
    const t = scope.get(target);
    if (!t) throw new Error(`Alias vers ${target}, qui n'existe pas`);
    return t.level === 'primitive' ? null : `var(${varName(t.path)}${suffix})`;
  };

  if (!composite) {
    const end = finalOf(token, scope);
    const literal = literalCss(end.type, end.value, end.ext);
    const ref = alias ? reference(alias) : null;
    return [{ name, css: ref ?? literal, literal }];
  }

  // composite défini par alias : on recopie chaque membre, ou la variable entière pour une ombre
  if (alias) {
    const target = scope.get(alias);
    if (!target) throw new Error(`Alias vers ${alias}, qui n'existe pas`);
    const end = expand(target, scope);
    if (token.type === 'shadow')
      return [{ name, css: `var(${varName(target.path)})`, literal: end[0]?.literal ?? '' }];
    return end.map((v) => {
      const suffix = v.name.slice(varName(target.path).length);
      return { name: `${name}${suffix}`, css: `var(${v.name})`, literal: v.literal };
    });
  }

  // composite littéral (membres en alias)
  const members = /** @type {Record<string, unknown>} */ (token.value);
  /** @type {Record<string, { css: string; literal: string }>} */
  const parts = {};
  for (const member of Object.keys(composite)) {
    const memberAlias = aliasOf(members[member]);
    if (!memberAlias) throw new Error(`${token.path}.${member} : alias attendu`);
    const target = scope.get(memberAlias);
    if (!target) throw new Error(`Alias vers ${memberAlias}, qui n'existe pas`);
    const end = finalOf(target, scope);
    const literal = literalCss(end.type, end.value, end.ext);
    parts[member] = { css: reference(memberAlias) ?? literal, literal };
  }
  if (token.type === 'shadow') {
    const join = (/** @type {'css' | 'literal'} */ key) =>
      ['offsetX', 'offsetY', 'blur', 'spread', 'color'].map((m) => parts[m]?.[key]).join(' ');
    return [{ name, css: join('css'), literal: join('literal') }];
  }
  return Object.keys(composite).map((member) => ({
    name: `${name}-${CSS_MEMBER[/** @type {keyof typeof CSS_MEMBER} */ (member)]}`,
    css: parts[member]?.css ?? '',
    literal: parts[member]?.literal ?? '',
  }));
}

/**
 * @param {Map<string, Token>} tokens @param {Map<string, Token>} scope
 * @returns {Variable[]}
 */
function expandAll(tokens, scope) {
  return [...tokens.values()].flatMap((token) => expand(token, scope));
}

/**
 * Variables d'un thème, rangées par bloc CSS.
 * @param {Model} model @param {string} themeId
 */
export function themeVariables(model, themeId) {
  const theme = model.themes[themeId];
  if (!theme) throw new Error(`Thème inconnu : ${themeId}`);
  const modes = Object.keys(theme.modes);
  const densities = Object.keys(theme.densities);
  const firstMode = /** @type {string} */ (modes[0]);
  const firstDensity = /** @type {string} */ (densities[0]);
  // Les jetons de composant et les jetons statiques se résolvent dans un contexte quelconque : ce sont des renvois.
  const scope = scopeOf(model, themeId, firstMode, firstDensity);

  /** @type {Variable[]} */
  const reduced = [];
  for (const token of theme.base.values()) {
    const target = token.ext.reduced;
    if (!target) continue;
    const alias = aliasOf(target);
    const t = alias ? scope.get(alias) : undefined;
    if (!t) throw new Error(`${token.path} : valeur de mouvement réduit invalide`);
    reduced.push({
      name: varName(token.path),
      css: literalCss(t.type, t.value, t.ext),
      literal: literalCss(t.type, t.value, t.ext),
    });
  }

  return {
    base: expandAll(theme.base, scope),
    components: expandAll(model.components, scope),
    modes: Object.fromEntries(
      modes.map((m) => [
        m,
        expandAll(
          /** @type {Map<string, Token>} */ (theme.modes[m]),
          scopeOf(model, themeId, m, firstDensity),
        ),
      ]),
    ),
    densities: Object.fromEntries(
      densities.map((d) => [
        d,
        expandAll(
          /** @type {Map<string, Token>} */ (theme.densities[d]),
          scopeOf(model, themeId, firstMode, d),
        ),
      ]),
    ),
    reduced,
  };
}

/** @param {Variable[]} vars @param {string} indent */
const declarations = (vars, indent = '  ') =>
  vars.map((v) => `${indent}${v.name}: ${v.css};`).join('\n');

/**
 * Feuille de style de tous les thèmes. Les trois attributs se posent sur le même élément (en pratique `<html>`).
 * @param {Model} model
 */
export function emitCss(model) {
  const blocks = [
    '/* Généré par scripts/build.mjs depuis tokens/ : ne pas modifier.\n   Les attributs data-theme, data-mode et data-density se posent sur le même élément (<html>).\n   Les primitives ne sont pas émises : un composant ne lit que des jetons sémantiques ou de composant. */',
  ];
  for (const themeId of Object.keys(model.themes)) {
    const v = themeVariables(model, themeId);
    const t = `[data-theme="${themeId}"]`;
    blocks.push(`${t} {\n${declarations([...v.base, ...v.components])}\n}`);
    for (const mode of MODE_FILES) {
      blocks.push(
        `${t}[data-mode="${mode}"] {\n  color-scheme: ${mode};\n${declarations(v.modes[mode] ?? [])}\n}`,
      );
    }
    for (const [density, vars] of Object.entries(v.densities)) {
      blocks.push(`${t}[data-density="${density}"] {\n${declarations(vars)}\n}`);
    }
    if (v.reduced.length > 0) {
      blocks.push(
        `@media (prefers-reduced-motion: reduce) {\n  ${t} {\n${declarations(v.reduced, '    ')}\n  }\n}`,
      );
    }
  }
  return `${blocks.join('\n\n')}\n`;
}

/**
 * Valeurs finales de chaque combinaison (thème, mode, densité) : pour les tests de contraste et la galerie.
 * @param {Model} model
 */
export function resolvedTable(model) {
  /** @type {Record<string, Record<string, Record<string, Record<string, string>>>>} */
  const table = {};
  for (const [themeId, theme] of Object.entries(model.themes)) {
    /** @type {Record<string, Record<string, Record<string, string>>>} */
    const byMode = {};
    for (const mode of Object.keys(theme.modes)) {
      /** @type {Record<string, Record<string, string>>} */
      const byDensity = {};
      for (const density of Object.keys(theme.densities)) {
        const scope = scopeOf(model, themeId, mode, density);
        const tokens = [
          ...theme.base.values(),
          ...(theme.modes[mode]?.values() ?? []),
          ...(theme.densities[density]?.values() ?? []),
          ...model.components.values(),
        ];
        /** @type {Record<string, string>} */
        const map = {};
        for (const token of tokens)
          for (const variable of expand(token, scope)) map[variable.name] = variable.literal;
        byDensity[density] = map;
      }
      byMode[mode] = byDensity;
    }
    table[themeId] = byMode;
  }
  return table;
}

/**
 * Module JS et déclarations de types.
 * @param {Model} model
 * @returns {{ js: string; dts: string }}
 */
export function emitModule(model) {
  const themes = Object.keys(model.themes);
  const first = /** @type {string} */ (themes[0]);
  const theme = /** @type {NonNullable<Model['themes'][string]>} */ (model.themes[first]);
  const modes = Object.keys(theme.modes);
  const densities = Object.keys(theme.densities);
  const table = resolvedTable(model);
  const names = Object.keys(
    /** @type {Record<string, string>} */ (table[first]?.[modes[0] ?? '']?.[densities[0] ?? '']),
  );
  const lit = (/** @type {unknown} */ v) => JSON.stringify(v);

  const js = `// Généré par scripts/build.mjs depuis tokens/ : ne pas modifier.
export const THEMES = ${lit(themes)};
export const MODES = ${lit(modes)};
export const DENSITIES = ${lit(densities)};
export const DEFAULTS = ${lit({ theme: first, mode: modes.includes('light') ? 'light' : modes[0], density: densities.includes('normal') ? 'normal' : densities[0] })};
export const TOKEN_NAMES = ${lit(names)};

/** Référence CSS d'un jeton : \`var(--ath-…)\`. */
export function cssVar(name) {
  return \`var(\${name})\`;
}

/** Valeur finale de chaque jeton, par thème, mode et densité. */
export const resolved = ${lit(table)};
`;

  const union = (/** @type {string[]} */ list) => list.map((n) => `'${n}'`).join(' | ');
  const dts = `// Généré par scripts/build.mjs depuis tokens/ : ne pas modifier.
export declare const THEMES: readonly [${themes.map((t) => `'${t}'`).join(', ')}];
export declare const MODES: readonly [${modes.map((m) => `'${m}'`).join(', ')}];
export declare const DENSITIES: readonly [${densities.map((d) => `'${d}'`).join(', ')}];
export type ThemeId = ${union(themes)};
export type Mode = ${union(modes)};
export type Density = ${union(densities)};
export declare const DEFAULTS: { readonly theme: ThemeId; readonly mode: Mode; readonly density: Density };
export type TokenName =
${names.map((n) => `  | '${n}'`).join('\n')};
export declare const TOKEN_NAMES: readonly TokenName[];
export declare function cssVar(name: TokenName): string;
export declare const resolved: Readonly<
  Record<ThemeId, Readonly<Record<Mode, Readonly<Record<Density, Readonly<Record<TokenName, string>>>>>>>
>;
`;
  return { js, dts };
}

/** Durée d'un jeton en millisecondes (« 6000ms », « 6s »). Une durée illisible ou nulle lève une erreur. */
/** @param {string} value @param {string} label */
export function durationMs(value, label) {
  const match = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(value.trim());
  const amount = Number(match?.[1]);
  if (!match || !(amount > 0))
    throw new Error(`${label} : durée illisible ou nulle (« ${value} »)`);
  return match[2] === 's' ? amount * 1000 : amount;
}

/**
 * Les temps de lecture lus en JavaScript : chaque jeton `motion.delay.*` et chaque jeton de composant qui en est l'alias
 * (`toast.timeout`), en millisecondes. Un délai est un temps de lecture, pas un mouvement : il vaut la même chose dans tous les
 * thèmes, modes et densités, et il n'a pas de variante de mouvement réduit. Le générateur refuse l'un ou l'autre.
 * @param {Model} model
 * @returns {Record<string, number>}
 */
export function timingTable(model) {
  const table = resolvedTable(model);
  /** @type {Set<string>} */
  const paths = new Set();
  for (const theme of Object.values(model.themes)) {
    for (const token of theme.base.values()) {
      if (token.path.startsWith('motion.delay.')) {
        if (token.ext.reduced)
          throw new Error(`${token.path} : un délai n'a pas de variante de mouvement réduit`);
        paths.add(token.path);
      }
    }
  }
  for (const token of model.components.values()) {
    const target = aliasOf(token.value);
    if (token.type === 'duration' && target?.startsWith('motion.delay.')) paths.add(token.path);
  }
  /** @type {Record<string, number>} */
  const out = {};
  for (const path of [...paths].sort()) {
    const name = varName(path);
    /** @type {Set<number>} */
    const values = new Set();
    for (const [theme, byMode] of Object.entries(table))
      for (const [mode, byDensity] of Object.entries(byMode))
        for (const [density, map] of Object.entries(byDensity)) {
          const literal = map[name];
          if (literal === undefined)
            throw new Error(`${theme}/${mode}/${density} : ${path} absent`);
          values.add(durationMs(literal, `${theme}/${mode}/${density} : ${path}`));
        }
    if (values.size !== 1)
      throw new Error(
        `${path} : le délai diffère selon le contexte (${[...values].join(', ')} ms)`,
      );
    out[path] = /** @type {number} */ ([...values][0]);
  }
  if (Object.keys(out).length === 0)
    throw new Error('Aucun jeton motion.delay.* : rien à exporter');
  return out;
}

/**
 * Module `timing` : les seuls délais dont le JavaScript a besoin, sans la table `resolved` (plusieurs centaines de Ko).
 * @param {Model} model
 * @returns {{ js: string; dts: string }}
 */
export function emitTiming(model) {
  const timing = timingTable(model);
  const js = `// Généré par scripts/build.mjs depuis tokens/ (motion.delay.* et ses alias) : ne pas modifier.
/** Temps de lecture en millisecondes, par chemin de jeton. Identiques dans tous les thèmes, modes et densités. Table gelée. */
export const TIMING = Object.freeze(${JSON.stringify(timing)});
`;
  const dts = `// Généré par scripts/build.mjs depuis tokens/ (motion.delay.* et ses alias) : ne pas modifier.
export type TimingName =
${Object.keys(timing)
  .map((n) => `  | '${n}'`)
  .join('\n')};
/** Temps de lecture en millisecondes, par chemin de jeton. Identiques dans tous les thèmes, modes et densités. */
export declare const TIMING: Readonly<Record<TimingName, number>>;
`;
  return { js, dts };
}
