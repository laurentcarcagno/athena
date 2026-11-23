// Modèle de jetons : lecture des sources DTCG, validation des 3 niveaux, résolution des alias.
// Aucune dépendance : Node seulement. Voir README.md pour le format.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * @typedef {'primitive' | 'semantic' | 'component'} Level
 * @typedef {{ athena?: { emit?: 'rem'; reduced?: string } }} Extensions
 * @typedef {{
 *   path: string;
 *   level: Level;
 *   type: string;
 *   value: unknown;
 *   description: string;
 *   ext: { emit?: 'rem'; reduced?: string };
 *   file: string;
 * }} Token
 * @typedef {Record<string, unknown>} Tree
 * @typedef {{
 *   primitives: { file: string; tree: Tree }[];
 *   components: { file: string; tree: Tree }[];
 *   themes: Record<string, {
 *     base: Tree;
 *     modes: Record<string, Tree>;
 *     densities: Record<string, Tree>;
 *   }>;
 * }} Sources
 */

/** Types DTCG reconnus, plus `string` (extension : casse, chiffres tabulaires). */
export const TYPES = [
  'color',
  'dimension',
  'number',
  'fontFamily',
  'fontWeight',
  'duration',
  'cubicBezier',
  'shadow',
  'typography',
  'string',
];

/** Membres des types composites, avec le type attendu pour chacun. */
export const COMPOSITES = {
  shadow: {
    color: 'color',
    offsetX: 'dimension',
    offsetY: 'dimension',
    blur: 'dimension',
    spread: 'dimension',
  },
  typography: {
    fontFamily: 'fontFamily',
    fontSize: 'dimension',
    fontWeight: 'fontWeight',
    letterSpacing: 'dimension',
    lineHeight: 'number',
  },
};

/** Nom CSS de chaque membre d'une typographie (une variable par membre). */
export const CSS_MEMBER = {
  fontFamily: 'family',
  fontSize: 'size',
  fontWeight: 'weight',
  letterSpacing: 'letter-spacing',
  lineHeight: 'line-height',
};

export const MODE_FILES = /** @type {const} */ (['light', 'dark']);
const KEY_RE = /^[a-z0-9][a-z0-9-]*$/;
const ALIAS_RE = /^\{([a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)*)\}$/;

/** @param {unknown} value @returns {string | null} chemin visé, ou null si la valeur n'est pas un alias */
export function aliasOf(value) {
  if (typeof value !== 'string') return null;
  const match = ALIAS_RE.exec(value);
  return match ? (match[1] ?? null) : null;
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Range les entrées d'un objet : d'abord celles de `first`, dans cet ordre, puis les autres par ordre alphabétique.
 * @param {Record<string, Tree>} record @param {string[]} first
 */
function ordered(record, first) {
  const keys = [
    ...first.filter((k) => k in record),
    ...Object.keys(record)
      .filter((k) => !first.includes(k))
      .sort(),
  ];
  return Object.fromEntries(keys.map((k) => [k, /** @type {Tree} */ (record[k])]));
}

/**
 * Lit le dossier des sources.
 * @param {string} root dossier `tokens/`
 * @returns {Sources}
 */
export function loadSources(root) {
  /** @param {string} file */
  const readJson = (file) => /** @type {Tree} */ (JSON.parse(readFileSync(file, 'utf8')));
  /** @param {string} dir */
  const jsonFiles = (dir) =>
    readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .sort()
      .map((name) => ({ file: join(dir, name), tree: readJson(join(dir, name)) }));

  /** @type {Sources['themes']} */
  const themes = {};
  for (const entry of readdirSync(join(root, 'themes'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(root, 'themes', entry.name);
    /** @type {Record<string, Tree>} */
    const modes = {};
    /** @type {Record<string, Tree>} */
    const densities = {};
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.json')) continue;
      const key = name.slice(0, -5);
      if (key === 'base') continue;
      if (key.startsWith('density-'))
        densities[key.slice('density-'.length)] = readJson(join(dir, name));
      else modes[key] = readJson(join(dir, name));
    }
    themes[entry.name] = {
      base: readJson(join(dir, 'base.json')),
      modes: ordered(modes, [...MODE_FILES]),
      densities: ordered(densities, ['normal']),
    };
  }
  return {
    primitives: jsonFiles(join(root, 'primitives')),
    components: jsonFiles(join(root, 'components')),
    themes,
  };
}

/**
 * Aplatit un arbre DTCG : hérite `$type` et `$extensions.athena` des groupes, refuse les clés mal formées.
 * @param {Tree} tree
 * @param {Level} level
 * @param {string} file
 * @param {string[]} errors
 * @returns {Token[]}
 */
export function flatten(tree, level, file, errors) {
  /** @type {Token[]} */
  const out = [];
  /**
   * @param {Tree} node
   * @param {string[]} path
   * @param {string | undefined} inheritedType
   * @param {{ emit?: 'rem'; reduced?: string }} inheritedExt
   */
  const walk = (node, path, inheritedType, inheritedExt) => {
    const type = typeof node['$type'] === 'string' ? node['$type'] : inheritedType;
    const own = isObject(node['$extensions'])
      ? /** @type {Extensions} */ (node['$extensions']).athena
      : undefined;
    const ext = { ...inheritedExt, ...(own ?? {}) };
    const where = `${file} : ${path.join('.') || '(racine)'}`;
    if ('$value' in node) {
      const tokenType = type;
      if (!tokenType || !TYPES.includes(tokenType)) {
        errors.push(`${where} : type absent ou inconnu (${String(tokenType)})`);
        return;
      }
      // `reduced` ne s'hérite pas : il appartient au jeton qui le déclare.
      const tokenExt = {
        ...(inheritedExt.emit ? { emit: inheritedExt.emit } : {}),
        ...(own ?? {}),
      };
      out.push({
        path: path.join('.'),
        level,
        type: tokenType,
        value: node['$value'],
        description: typeof node['$description'] === 'string' ? node['$description'] : '',
        ext: tokenExt,
        file,
      });
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('$')) continue;
      if (!KEY_RE.test(key)) {
        errors.push(`${where}.${key} : nom de clé invalide (minuscules, chiffres et tirets)`);
        continue;
      }
      if (!isObject(child)) {
        errors.push(`${where}.${key} : un groupe ou un jeton est attendu`);
        continue;
      }
      walk(child, [...path, key], type, { ...(ext.emit ? { emit: ext.emit } : {}) });
    }
  };
  walk(tree, [], undefined, {});
  return out;
}

/** @param {string} type @param {unknown} value @returns {string | null} message d'erreur */
function checkLiteral(type, value) {
  switch (type) {
    case 'color':
      return typeof value === 'string' && /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)
        ? null
        : 'couleur #RRGGBB ou #RRGGBBAA attendue';
    case 'dimension':
      return typeof value === 'string' && /^-?\d+(?:\.\d+)?(?:px|rem|em)$/.test(value)
        ? null
        : 'dimension en px, rem ou em attendue';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? null : 'nombre attendu';
    case 'fontWeight':
      return typeof value === 'number' && value >= 1 && value <= 1000
        ? null
        : 'graisse entre 1 et 1000 attendue';
    case 'duration':
      return typeof value === 'string' && /^\d+(?:\.\d+)?m?s$/.test(value)
        ? null
        : 'durée en ms ou s attendue';
    case 'cubicBezier':
      return Array.isArray(value) &&
        value.length === 4 &&
        value.every((n) => typeof n === 'number') &&
        /** @type {number[]} */ (value).every((n, i) => (i % 2 === 0 ? n >= 0 && n <= 1 : true))
        ? null
        : 'quatre nombres attendus, abscisses entre 0 et 1';
    case 'fontFamily':
      return Array.isArray(value) && value.length > 0 && value.every((n) => typeof n === 'string')
        ? null
        : 'liste de noms de police attendue';
    case 'string':
      return typeof value === 'string' && value.length > 0 ? null : 'chaîne non vide attendue';
    default:
      return `type ${type} sans contrôle de valeur`;
  }
}

/**
 * Contrôle un jeton isolément (forme de la valeur et règle du niveau).
 * @param {Token} token
 * @param {string[]} errors
 */
function checkToken(token, errors) {
  const where = `${token.file} : ${token.path}`;
  const composite = /** @type {Record<string, Record<string, string>>} */ (COMPOSITES)[token.type];
  const alias = aliasOf(token.value);
  if (typeof token.value === 'string' && token.value.includes('{') && alias === null) {
    errors.push(`${where} : alias mal formé (${token.value})`);
    return;
  }
  if (token.level !== 'primitive' && !alias && !composite) {
    errors.push(
      `${where} : un jeton ${token.level === 'semantic' ? 'sémantique' : 'de composant'} est un alias, pas une valeur littérale`,
    );
    return;
  }
  if (alias) {
    if (token.level === 'primitive')
      errors.push(`${where} : une primitive est une valeur littérale, pas un alias`);
    return;
  }
  if (composite) {
    if (!isObject(token.value)) {
      errors.push(`${where} : objet ${token.type} attendu`);
      return;
    }
    const members = Object.keys(composite);
    for (const key of Object.keys(token.value)) {
      if (!members.includes(key)) errors.push(`${where} : membre inconnu ${key}`);
    }
    for (const member of members) {
      const value = token.value[member];
      if (value === undefined) {
        errors.push(`${where} : membre ${member} absent`);
        continue;
      }
      if (aliasOf(value)) {
        if (token.level === 'primitive')
          errors.push(`${where}.${member} : une primitive n'a pas d'alias`);
        continue;
      }
      if (token.level !== 'primitive') {
        errors.push(
          `${where}.${member} : un membre de jeton ${token.level === 'semantic' ? 'sémantique' : 'de composant'} est un alias`,
        );
        continue;
      }
      const problem = checkLiteral(composite[member] ?? '', value);
      if (problem) errors.push(`${where}.${member} : ${problem}`);
    }
    return;
  }
  const problem = checkLiteral(token.type, token.value);
  if (problem) errors.push(`${where} : ${problem}`);
}

/** Niveaux qu'un alias a le droit de viser. */
const ALLOWED_TARGETS = {
  primitive: [],
  semantic: ['primitive', 'semantic'],
  component: ['semantic', 'component'],
};

/**
 * @typedef {{
 *   primitives: Map<string, Token>;
 *   components: Map<string, Token>;
 *   themes: Record<string, {
 *     base: Map<string, Token>;
 *     modes: Record<string, Map<string, Token>>;
 *     densities: Record<string, Map<string, Token>>;
 *   }>;
 * }} Model
 */

/**
 * Valide les sources et construit le modèle. Lève une erreur qui liste tous les problèmes.
 * @param {Sources} sources
 * @returns {Model}
 */
export function compile(sources) {
  /** @type {string[]} */
  const errors = [];

  /** @param {{ file: string; tree: Tree }[]} files @param {Level} level */
  const collect = (files, level) => {
    /** @type {Map<string, Token>} */
    const map = new Map();
    for (const { file, tree } of files) {
      for (const token of flatten(tree, level, file, errors)) {
        const previous = map.get(token.path);
        if (previous)
          errors.push(`${token.file} : ${token.path} est déjà défini dans ${previous.file}`);
        else map.set(token.path, token);
      }
    }
    return map;
  };

  const primitives = collect(sources.primitives, 'primitive');
  const components = collect(sources.components, 'component');
  /** @type {Model['themes']} */
  const themes = {};
  for (const [id, theme] of Object.entries(sources.themes)) {
    const base = collect([{ file: `themes/${id}/base.json`, tree: theme.base }], 'semantic');
    /** @type {Record<string, Map<string, Token>>} */
    const modes = {};
    for (const [name, tree] of Object.entries(theme.modes))
      modes[name] = collect([{ file: `themes/${id}/${name}.json`, tree }], 'semantic');
    /** @type {Record<string, Map<string, Token>>} */
    const densities = {};
    for (const [name, tree] of Object.entries(theme.densities))
      densities[name] = collect([{ file: `themes/${id}/density-${name}.json`, tree }], 'semantic');
    themes[id] = { base, modes, densities };
  }
  const model = { primitives, components, themes };

  for (const token of [...primitives.values(), ...components.values()]) checkToken(token, errors);

  // Un chemin n'appartient qu'à un niveau, et un groupe ne coexiste pas avec un jeton du même nom.
  for (const path of components.keys()) {
    if (primitives.has(path)) errors.push(`${path} : défini en primitive et en composant`);
  }

  for (const [id, theme] of Object.entries(themes)) {
    for (const token of theme.base.values()) checkToken(token, errors);
    const modeNames = Object.keys(theme.modes).sort();
    const densityNames = Object.keys(theme.densities).sort();
    if (modeNames.join() !== [...MODE_FILES].sort().join())
      errors.push(
        `${id} : les modes attendus sont ${MODE_FILES.join(', ')} (trouvés : ${modeNames.join(', ') || 'aucun'})`,
      );
    if (densityNames.length === 0) errors.push(`${id} : aucune densité`);
    for (const group of [...Object.values(theme.modes), ...Object.values(theme.densities)]) {
      for (const token of group.values()) checkToken(token, errors);
    }
    // parité des modes et des densités
    for (const [kind, groups] of /** @type {const} */ ([
      ['mode', theme.modes],
      ['densité', theme.densities],
    ])) {
      const names = Object.keys(groups);
      const first = names[0];
      if (first === undefined) continue;
      const reference = new Set(groups[first]?.keys());
      for (const name of names.slice(1)) {
        const keys = new Set(groups[name]?.keys());
        for (const path of reference)
          if (!keys.has(path))
            errors.push(`${id} : ${path} absent du ${kind} ${name} (présent dans ${first})`);
        for (const path of keys)
          if (!reference.has(path))
            errors.push(`${id} : ${path} absent du ${kind} ${first} (présent dans ${name})`);
      }
    }
    // un jeton sémantique n'est défini qu'à un seul endroit
    const seen = new Map([...theme.base.keys()].map((path) => [path, 'base']));
    for (const [kind, groups] of /** @type {const} */ ([
      ['mode', theme.modes],
      ['densité', theme.densities],
    ])) {
      const first = Object.keys(groups)[0];
      if (first === undefined) continue;
      for (const path of groups[first]?.keys() ?? []) {
        const where = seen.get(path);
        if (where) errors.push(`${id} : ${path} défini à la fois en ${where} et en ${kind}`);
        else seen.set(path, kind);
      }
    }
    for (const path of seen.keys()) {
      if (primitives.has(path) || components.has(path))
        errors.push(`${id} : ${path} défini à plusieurs niveaux`);
    }
  }
  // même jeu de jetons dans tous les thèmes
  const ids = Object.keys(themes);
  const signature = (/** @type {string} */ id) => {
    const theme = themes[id];
    if (!theme) return '';
    const mode = Object.values(theme.modes)[0];
    const density = Object.values(theme.densities)[0];
    return [...theme.base.keys(), ...(mode?.keys() ?? []), ...(density?.keys() ?? [])]
      .sort()
      .join('|');
  };
  const first = ids[0];
  if (first !== undefined) {
    for (const id of ids.slice(1))
      if (signature(id) !== signature(first))
        errors.push(`${id} : le jeu de jetons diffère de celui de ${first}`);
  }

  // résolution de chaque combinaison : tous les alias existent, respectent les niveaux et les types, sans cycle
  if (errors.length === 0) {
    for (const [id, theme] of Object.entries(themes)) {
      for (const mode of Object.keys(theme.modes)) {
        for (const density of Object.keys(theme.densities)) {
          const scope = scopeOf(model, id, mode, density);
          for (const token of scope.values()) {
            if (token.level === 'primitive') continue;
            for (const message of verifyAliases(token, scope))
              errors.push(`${id}/${mode}/${density} : ${message}`);
          }
        }
      }
    }
  }
  const unique = [...new Set(errors)];
  if (unique.length > 0)
    throw new Error(`Jetons invalides (${unique.length}) :\n- ${unique.join('\n- ')}`);
  return model;
}

/**
 * Tous les jetons visibles dans un contexte (thème, mode, densité).
 * @param {Model} model @param {string} theme @param {string} mode @param {string} density
 * @returns {Map<string, Token>}
 */
export function scopeOf(model, theme, mode, density) {
  const t = model.themes[theme];
  if (!t) throw new Error(`Thème inconnu : ${theme}`);
  return new Map([
    ...model.primitives,
    ...t.base,
    ...(t.modes[mode] ?? []),
    ...(t.densities[density] ?? []),
    ...model.components,
  ]);
}

/**
 * Alias d'un jeton : le jeton lui-même, ou chaque membre d'un composite.
 * @param {Token} token
 * @returns {{ alias: string; expected: string; label: string }[]}
 */
export function aliasesOf(token) {
  const composite = /** @type {Record<string, Record<string, string>>} */ (COMPOSITES)[token.type];
  const own = aliasOf(token.value);
  if (own) return [{ alias: own, expected: token.type, label: token.path }];
  if (composite && isObject(token.value)) {
    /** @type {{ alias: string; expected: string; label: string }[]} */
    const out = [];
    for (const [member, expected] of Object.entries(composite)) {
      const alias = aliasOf(token.value[member]);
      if (alias) out.push({ alias, expected, label: `${token.path}.${member}` });
    }
    return out;
  }
  return [];
}

/**
 * @param {Token} token @param {Map<string, Token>} scope @returns {string[]}
 */
function verifyAliases(token, scope) {
  /** @type {string[]} */
  const problems = [];
  for (const { alias, expected, label } of aliasesOf(token)) {
    /** @type {string[]} */
    const trail = [label];
    let current = alias;
    let depth = 0;
    for (;;) {
      const target = scope.get(current);
      if (!target) {
        problems.push(`${label} : alias vers ${current}, qui n'existe pas`);
        break;
      }
      trail.push(current);
      if (depth === 0) {
        const allowed =
          /** @type {Record<string, string[]>} */ (ALLOWED_TARGETS)[token.level] ?? [];
        if (!allowed.includes(target.level)) {
          problems.push(
            `${label} : un jeton ${token.level === 'semantic' ? 'sémantique' : 'de composant'} ne vise pas un jeton de niveau ${target.level} (${current})`,
          );
          break;
        }
      }
      if (target.type !== expected) {
        problems.push(
          `${label} : alias vers ${current} de type ${target.type}, ${expected} attendu`,
        );
        break;
      }
      const next = aliasOf(target.value);
      if (!next) break;
      if (trail.length > 16 || trail.includes(next)) {
        problems.push(`${label} : cycle d'alias (${[...trail, next].join(' → ')})`);
        break;
      }
      current = next;
      depth += 1;
    }
  }
  return problems;
}

/**
 * Valeur finale d'un jeton scalaire : suit les alias jusqu'à la primitive.
 * @param {Token} token @param {Map<string, Token>} scope
 * @returns {{ value: unknown; type: string; ext: Token['ext'] }}
 */
export function finalOf(token, scope) {
  let current = token;
  for (let i = 0; i < 32; i += 1) {
    const next = aliasOf(current.value);
    if (!next) return { value: current.value, type: current.type, ext: current.ext };
    const target = scope.get(next);
    if (!target) throw new Error(`Alias vers ${next}, qui n'existe pas`);
    current = target;
  }
  throw new Error(`Alias trop profonds depuis ${token.path}`);
}
