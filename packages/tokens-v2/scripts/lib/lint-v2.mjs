// lint-v2 : garde-fous de l'interface v2. Aucun littéral de couleur, de taille ou de durée hors des jetons,
// aucun `style` hors propriétés personnalisées, aucune primitive lue par un composant.
// Les fichiers CSS sont lus par un petit découpeur (déclarations, préludes d'at-règle), les scripts par l'arbre TypeScript.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import ts from 'typescript';

/**
 * @typedef {{ file: string; line: number; column: number; rule: string; message: string }} Finding
 * @typedef {{ tokenNames: Set<string>; breakpoints: Set<string> }} LintContext
 */

/** Règles et leur énoncé court (README et sortie du lint). */
export const RULES = {
  'no-color-literal': 'Couleur littérale : utiliser un jeton de couleur.',
  'no-size-literal': 'Taille littérale : utiliser un jeton de dimension.',
  'no-duration-literal': 'Durée littérale : utiliser un jeton de mouvement.',
  'no-style-prop': 'Attribut style : seules les propriétés personnalisées (--x) sont admises.',
  'no-dom-style':
    'Écriture directe du style : seules les propriétés personnalisées (--x) sont admises.',
  'no-primitive-read':
    'Primitive lue : un composant ne lit que des jetons sémantiques ou de composant.',
  'unknown-token': 'Jeton --ath-* inconnu.',
  'disable-sans-raison': 'Une désactivation du lint doit dire pourquoi.',
};

/** Les 148 noms de couleur CSS (hors transparent et currentcolor). */
const NAMED_COLORS = new Set(
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(
    ' ',
  ),
);

const COLOR_PROP =
  /(?:^|-)(?:color|background|border|outline|fill|stroke|shadow|caret|accent)(?:-|$)|^--/i;
const LENGTH_UNITS =
  'px|rem|em|ex|ch|cap|ic|lh|rlh|pt|pc|cm|mm|q|in|vmin|vmax|vh|vw|dvh|dvw|svh|svw|lvh|lvw|vi|vb';
const VIEWPORT_UNITS = new Set([
  'vh',
  'vw',
  'dvh',
  'dvw',
  'svh',
  'svw',
  'lvh',
  'lvw',
  'vi',
  'vb',
  'vmin',
  'vmax',
]);
const HEX_RE = /(?<![\w&-])#([0-9a-fA-F]{3,8})(?![\w-])/g;
const COLOR_FN_RE = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g;
const SIZE_RE = new RegExp(
  `(?<![\\w.#-])[-+]?(\\d+\\.?\\d*|\\.\\d+)(${LENGTH_UNITS})(?![\\w-])`,
  'gi',
);
const DURATION_RE = /(?<![\w.#-])(\d+\.?\d*|\.\d+)(ms|s)(?![\w-])/g;
const TOKEN_RE = /--ath-[a-z0-9-]+/g;

/**
 * Contexte du lint : noms de variables émises et points de rupture, lus dans les sources de jetons.
 * @param {import('./model.mjs').Model} model
 * @param {Record<string, Record<string, Record<string, Record<string, string>>>>} table
 * @returns {LintContext}
 */
export function contextOf(model, table) {
  const first = Object.values(model.themes)[0];
  void first;
  const theme = Object.values(table)[0];
  const mode = theme ? Object.values(theme)[0] : undefined;
  const values = (mode ? Object.values(mode)[0] : undefined) ?? {};
  const breakpoints = new Set(
    Object.entries(values)
      .filter(([name]) => name.startsWith('--ath-breakpoint-'))
      .map(([, value]) => value),
  );
  return { tokenNames: new Set(Object.keys(values)), breakpoints };
}

/** @param {string} text @returns {number[]} positions des débuts de ligne */
function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

/** @param {number[]} starts @param {number} offset */
function position(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((starts[mid] ?? 0) <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: offset - (starts[lo] ?? 0) + 1 };
}

/**
 * Désactivations `lint-v2-disable-next-line <règle> : <raison>` : renvoie les lignes couvertes et les oublis de raison.
 * @param {string} text @param {string} file
 */
function directives(text, file) {
  /** @type {Map<number, Set<string>>} */
  const covered = new Map();
  /** @type {Finding[]} */
  const missing = [];
  text.split('\n').forEach((raw, index) => {
    const match = /lint-v2-disable-next-line\s+([a-z-]+)(.*)$/.exec(raw);
    if (!match) return;
    const reason = (match[2] ?? '')
      .replace(/\*\/|-->/g, '')
      .replace(/^\s*[:\-–—]\s*/, '')
      .trim();
    if (!reason) {
      missing.push({
        file,
        line: index + 1,
        column: (match.index ?? 0) + 1,
        rule: 'disable-sans-raison',
        message: RULES['disable-sans-raison'],
      });
      return;
    }
    const set = covered.get(index + 2) ?? new Set();
    set.add(match[1] ?? '');
    covered.set(index + 2, set);
  });
  return { covered, missing };
}

/**
 * Applique les désactivations et trie.
 * @param {Finding[]} findings @param {string} text @param {string} file
 */
function finish(findings, text, file) {
  const { covered, missing } = directives(text, file);
  return [...findings.filter((f) => !covered.get(f.line)?.has(f.rule)), ...missing].sort(
    (a, b) => a.line - b.line || a.column - b.column,
  );
}

/**
 * Contrôles de valeur communs au CSS et aux chaînes des scripts.
 * @param {string} text fragment (déclaration, prélude ou chaîne)
 * @param {{ ctx: LintContext; at: (index: number) => { line: number; column: number }; file: string; media?: boolean; namedColors?: boolean; strictHex?: boolean }} options
 * @returns {Finding[]}
 */
export function checkFragment(text, options) {
  const { ctx, at, file } = options;
  /** @type {Finding[]} */
  const out = [];
  /** @param {number} index @param {string} rule @param {string} message */
  const push = (index, rule, message) => out.push({ file, ...at(index), rule, message });

  if (!options.media) {
    for (const m of text.matchAll(HEX_RE)) {
      const digits = m[1] ?? '';
      if ([3, 4, 6, 8].includes(digits.length))
        push(
          m.index ?? 0,
          'no-color-literal',
          `Couleur littérale ${m[0]} : utiliser un jeton de couleur.`,
        );
    }
    for (const m of text.matchAll(COLOR_FN_RE))
      push(
        m.index ?? 0,
        'no-color-literal',
        `Couleur littérale ${m[0]}…) : utiliser un jeton de couleur.`,
      );
    if (options.namedColors) {
      for (const m of text.matchAll(/(?<![\w-])[a-zA-Z]+(?![\w-(])/g)) {
        if (NAMED_COLORS.has(m[0].toLowerCase()))
          push(
            m.index ?? 0,
            'no-color-literal',
            `Couleur nommée ${m[0]} : utiliser un jeton de couleur.`,
          );
      }
    }
    for (const m of text.matchAll(DURATION_RE)) {
      if (Number.parseFloat(m[1] ?? '0') !== 0)
        push(
          m.index ?? 0,
          'no-duration-literal',
          `Durée littérale ${m[0]} : utiliser un jeton de mouvement.`,
        );
    }
  }
  for (const m of text.matchAll(SIZE_RE)) {
    const amount = Number.parseFloat(m[1] ?? '0');
    const unit = (m[2] ?? '').toLowerCase();
    if (amount === 0) continue;
    if (options.media) {
      const normal = `${amount}${unit}`;
      if (ctx.breakpoints.has(normal)) continue;
      push(
        m.index ?? 0,
        'no-size-literal',
        `Point de rupture ${m[0]} : une requête de média reprend la valeur d'un jeton breakpoint (${[...ctx.breakpoints].join(', ')}).`,
      );
      continue;
    }
    if (amount === 100 && VIEWPORT_UNITS.has(unit)) continue;
    push(
      m.index ?? 0,
      'no-size-literal',
      `Taille littérale ${m[0]} : utiliser un jeton de dimension.`,
    );
  }
  for (const m of text.matchAll(TOKEN_RE)) {
    const name = m[0].replace(/-+$/, '');
    if (name.startsWith('--ath-core-'))
      push(
        m.index ?? 0,
        'no-primitive-read',
        `${name} : les primitives ne sont pas émises, un composant ne les lit pas.`,
      );
    else if (!ctx.tokenNames.has(name))
      push(m.index ?? 0, 'unknown-token', `${name} n'est pas un jeton émis par @athena/tokens-v2.`);
  }
  return out;
}

/**
 * Masque commentaires, chaînes et url() en gardant les positions.
 * @param {string} text
 */
function maskCss(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i] ?? '';
    const next = text[i + 1] ?? '';
    if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end < 0 ? text.length : end + 2;
      out += text.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      out += c + ' '.repeat(Math.max(0, j - i - 1)) + (text[j] === c ? c : '');
      i = j + (text[j] === c ? 1 : 0);
    } else if (/^url\(/i.test(text.slice(i, i + 4))) {
      const end = text.indexOf(')', i);
      const stop = end < 0 ? text.length : end + 1;
      out += text.slice(i, i + 4) + text.slice(i + 4, stop - 1).replace(/[^\n]/g, ' ') + ')';
      i = stop;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/**
 * @param {string} text contenu d'une feuille CSS
 * @param {string} file
 * @param {LintContext} ctx
 * @returns {Finding[]}
 */
export function lintCss(text, file, ctx) {
  const masked = maskCss(text);
  const starts = lineStarts(text);
  const at = (/** @type {number} */ offset) => position(starts, offset);
  /** @type {Finding[]} */
  const findings = [];
  let begin = 0;
  /** @param {number} stop @param {boolean} block */
  const flush = (stop, block) => {
    const raw = masked.slice(begin, stop);
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    const base = begin + lead;
    begin = stop + 1;
    if (!body) return;
    if (block) {
      if (/^@(?:media|container|supports)\b/i.test(body))
        findings.push(...checkFragment(body, { ctx, file, media: true, at: (i) => at(base + i) }));
      return;
    }
    if (body.startsWith('@')) return;
    const colon = body.indexOf(':');
    if (colon < 0) return;
    const prop = body.slice(0, colon).trim();
    findings.push(
      ...checkFragment(body, {
        ctx,
        file,
        namedColors: COLOR_PROP.test(prop),
        at: (i) => at(base + i),
      }),
    );
  };
  for (let i = 0; i < masked.length; i += 1) {
    const c = masked[i];
    if (c === '{') flush(i, true);
    else if (c === ';') flush(i, false);
    else if (c === '}') flush(i, false);
  }
  return finish(findings, text, file);
}

/** Attributs JSX et propriétés d'objet qui portent une couleur. */
const COLOR_NAMES = new Set([
  'fill',
  'stroke',
  'color',
  'stopColor',
  'floodColor',
  'lightingColor',
  'background',
  'backgroundColor',
  'borderColor',
  'outlineColor',
]);
const COLOR_KEYWORDS = new Set([
  'none',
  'currentcolor',
  'transparent',
  'inherit',
  'initial',
  'unset',
]);

/** @param {ts.Expression} node */
function unwrap(node) {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isTypeAssertionExpression(current) ||
    ts.isNonNullExpression(current)
  )
    current = current.expression;
  return current;
}

/** @param {ts.Node | undefined} node texte d'une clé ou d'une chaîne, ou null */
function staticText(node) {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text;
  if (ts.isComputedPropertyName(node)) return staticText(node.expression);
  return null;
}

/**
 * @param {string} text contenu d'un fichier TypeScript, JavaScript ou JSX
 * @param {string} file
 * @param {LintContext} ctx
 * @returns {Finding[]}
 */
export function lintScript(text, file, ctx) {
  const ext = extname(file).toLowerCase();
  const kind =
    ext === '.tsx'
      ? ts.ScriptKind.TSX
      : ext === '.jsx'
        ? ts.ScriptKind.JSX
        : ext.includes('ts')
          ? ts.ScriptKind.TS
          : ts.ScriptKind.JS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, kind);
  /** @type {Finding[]} */
  const findings = [];
  /** @param {number} offset */
  const at = (offset) => {
    const p = source.getLineAndCharacterOfPosition(offset);
    return { line: p.line + 1, column: p.character + 1 };
  };
  /** @param {ts.Node} node @param {string} rule @param {string} message */
  const push = (node, rule, message) =>
    findings.push({ file, ...at(node.getStart(source)), rule, message });

  /** @param {ts.Node} node @param {string} content */
  const fragment = (node, content) => {
    const origin = node.getStart(source) + 1;
    findings.push(...checkFragment(content, { ctx, file, at: (i) => at(origin + i) }));
  };

  /** @param {ts.Node} node */
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const spec = node.moduleSpecifier;
      if (
        spec &&
        ts.isStringLiteral(spec) &&
        /tokens-v2\/(?:tokens\/|scripts\b)|\/primitives?\b/.test(spec.text)
      )
        push(
          spec,
          'no-primitive-read',
          `Import de ${spec.text} : les primitives et les sources de jetons ne s'importent pas.`,
        );
      return;
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      fragment(node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      const joined = [
        node.head.text,
        ...node.templateSpans.map((s) => `\u0000${s.literal.text}`),
      ].join('');
      // les noms de variables bâtis par gabarit (--ath-color-hue-${h}-bg) se comparent à la liste des jetons émis
      const dynamic = [...joined.matchAll(/--ath-[a-z0-9\u0000-]+/g)].filter((m) =>
        m[0].includes('\u0000'),
      );
      const plain = joined.replace(/--ath-[a-z0-9\u0000-]+/g, (m) =>
        m.includes('\u0000') ? ' ' : m,
      );
      fragment(node, plain.replaceAll('\u0000', ' '));
      for (const m of dynamic) {
        const pattern = new RegExp(
          `^${m[0]
            .split('\u0000')
            .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('[a-z0-9-]+')}$`,
        );
        if (m[0].startsWith('--ath-core-'))
          push(
            node,
            'no-primitive-read',
            `${m[0].replaceAll('\u0000', '…')} : les primitives ne sont pas émises.`,
          );
        else if (![...ctx.tokenNames].some((n) => pattern.test(n)))
          push(
            node,
            'unknown-token',
            `${m[0].replaceAll('\u0000', '…')} ne correspond à aucun jeton émis.`,
          );
      }
      for (const span of node.templateSpans) visit(span.expression);
      return;
    } else if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(source);
      const init = node.initializer;
      if (name === 'style') {
        if (!init || ts.isStringLiteral(init)) {
          push(
            node,
            'no-style-prop',
            'style="…" : seules les propriétés personnalisées (--x) sont admises.',
          );
        } else if (ts.isJsxExpression(init) && init.expression) {
          const expr = unwrap(init.expression);
          if (!ts.isObjectLiteralExpression(expr)) {
            push(
              node,
              'no-style-prop',
              'style={…} doit être un objet littéral de propriétés personnalisées (--x).',
            );
          } else {
            for (const prop of expr.properties) {
              const key = ts.isPropertyAssignment(prop) ? staticText(prop.name) : null;
              if (key === null || !key.startsWith('--'))
                push(
                  prop,
                  'no-style-prop',
                  `style : ${prop.name?.getText(source) ?? 'propriété'} n'est pas une propriété personnalisée (--x).`,
                );
            }
          }
        }
      } else if (COLOR_NAMES.has(name) && init && ts.isStringLiteral(init)) {
        const value = init.text.trim().toLowerCase();
        if (NAMED_COLORS.has(value) && !COLOR_KEYWORDS.has(value))
          push(
            init,
            'no-color-literal',
            `Couleur nommée ${init.text} : utiliser un jeton de couleur.`,
          );
      }
    } else if (ts.isPropertyAssignment(node)) {
      const key = ts.isIdentifier(node.name) || ts.isStringLiteral(node.name) ? node.name.text : '';
      if (COLOR_NAMES.has(key) && ts.isStringLiteral(node.initializer)) {
        const value = node.initializer.text.trim().toLowerCase();
        if (NAMED_COLORS.has(value))
          push(
            node.initializer,
            'no-color-literal',
            `Couleur nommée ${node.initializer.text} : utiliser un jeton de couleur.`,
          );
      }
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      const left = node.left;
      const target =
        ts.isPropertyAccessExpression(left) || ts.isElementAccessExpression(left)
          ? left.expression
          : null;
      if (target && ts.isPropertyAccessExpression(target) && target.name.text === 'style')
        push(
          node,
          'no-dom-style',
          'Écriture de element.style.… : passer par une classe et un jeton, ou style.setProperty("--x", …).',
        );
    } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      const first = node.arguments[0];
      if (
        callee.name.text === 'setAttribute' &&
        first &&
        ts.isStringLiteral(first) &&
        first.text.toLowerCase() === 'style'
      )
        push(
          node,
          'no-dom-style',
          'setAttribute("style", …) : seules les propriétés personnalisées (--x) sont admises.',
        );
      if (
        callee.name.text === 'setProperty' &&
        ts.isPropertyAccessExpression(callee.expression) &&
        callee.expression.name.text === 'style'
      ) {
        const key = staticText(first);
        if (key === null || !key.startsWith('--'))
          push(
            node,
            'no-dom-style',
            'style.setProperty : seul un nom de propriété personnalisée (--x) littéral est admis.',
          );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return finish(findings, text, file);
}

/**
 * @param {string} text @param {string} file @param {LintContext} ctx
 * @returns {Finding[]}
 */
export function lintHtml(text, file, ctx) {
  void ctx;
  const starts = lineStarts(text);
  /** @type {Finding[]} */
  const findings = [];
  for (const m of text.matchAll(/<style\b|\sstyle\s*=/gi))
    findings.push({
      file,
      ...position(starts, m.index ?? 0),
      rule: 'no-style-prop',
      message:
        'Balise <style> ou attribut style : interdits par la CSP, passer par une feuille et des jetons.',
    });
  return finish(findings, text, file);
}

/**
 * @param {string} text @param {string} file @param {LintContext} ctx
 * @returns {Finding[]}
 */
export function lintSource(text, file, ctx) {
  const ext = extname(file).toLowerCase();
  if (ext === '.css') return lintCss(text, file, ctx);
  if (ext === '.html') return lintHtml(text, file, ctx);
  if (['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts'].includes(ext))
    return lintScript(text, file, ctx);
  return [];
}

const SKIP_DIRS = new Set(['node_modules', 'dist', '.turbo', 'coverage', '__tests__']);
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const LINTABLE = /\.(?:css|html|[cm]?[jt]sx?)$/;

/**
 * Fichiers à contrôler : un fichier donné tel quel, un dossier parcouru sans les tests ni les déclarations de types.
 * @param {string[]} paths
 * @returns {string[]}
 */
export function collectFiles(paths) {
  /** @type {string[]} */
  const files = [];
  /** @param {string} path @param {boolean} explicit */
  const walk = (path, explicit) => {
    const stats = statSync(path);
    if (stats.isDirectory()) {
      for (const name of readdirSync(path).sort()) {
        if (SKIP_DIRS.has(name)) continue;
        walk(join(path, name), false);
      }
    } else if (
      LINTABLE.test(path) &&
      (explicit || (!TEST_FILE.test(path) && !path.endsWith('.d.ts')))
    ) {
      files.push(path);
    }
  };
  for (const path of paths) walk(path, true);
  return files;
}

/**
 * @param {string[]} paths @param {LintContext} ctx @param {string} [root] dossier pour les chemins affichés
 * @returns {{ files: number; findings: Finding[] }}
 */
export function lintPaths(paths, ctx, root = process.cwd()) {
  const files = collectFiles(paths);
  /** @type {Finding[]} */
  const findings = [];
  for (const file of files) {
    const shown = relative(root, file).split(sep).join('/');
    findings.push(...lintSource(readFileSync(file, 'utf8'), shown, ctx));
  }
  return { files: files.length, findings };
}
