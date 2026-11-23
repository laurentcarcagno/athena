import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Aucun texte en dur dans les écrans (plan, règle 4) : tout texte lu par une personne vient du dictionnaire. Le test lit les
 * fichiers `.tsx` de l'application (hors tests) et refuse :
 *  - un texte écrit entre deux balises (`<p>Bonjour</p>`) ou une chaîne en enfant (`{'Bonjour'}`) ;
 *  - une chaîne dans un attribut que lit un lecteur d'écran ou qui s'affiche (`aria-label`, `title`, `alt`, `placeholder`…).
 * La ponctuation seule (` / `, ` : `) passe ; les noms de jetons et les identifiants d'exemple viennent de constantes.
 */
const SRC = join(import.meta.dirname, '..');
const TEXT_ATTRIBUTES = new Set([
  'aria-label',
  'aria-description',
  'aria-roledescription',
  'aria-placeholder',
  'aria-valuetext',
  'title',
  'alt',
  'placeholder',
  'label',
]);
const HAS_WORD = /\p{L}{2,}/u;

function* sources(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* sources(full);
    else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) yield full;
  }
}

function literalsOf(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const where = (node: ts.Node) =>
    `${relative(SRC, file)}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && HAS_WORD.test(node.text))
      found.push(`${where(node)} texte « ${node.text.trim()} »`);
    if (ts.isJsxExpression(node) && node.expression && ts.isJsxElement(node.parent)) {
      const e = node.expression;
      if ((ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) && HAS_WORD.test(e.text))
        found.push(`${where(node)} chaîne « ${e.text} »`);
    }
    if (
      ts.isJsxAttribute(node) &&
      TEXT_ATTRIBUTES.has(node.name.getText(source)) &&
      node.initializer
    ) {
      const init = node.initializer;
      const value = ts.isStringLiteral(init)
        ? init.text
        : ts.isJsxExpression(init) && init.expression && ts.isStringLiteralLike(init.expression)
          ? init.expression.text
          : '';
      if (HAS_WORD.test(value))
        found.push(`${where(node)} attribut ${node.name.getText(source)} « ${value} »`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('aucun texte en dur dans les écrans', () => {
  it('le contrôle voit chaque forme', () => {
    const bad = [
      '<p>Bonjour</p>',
      "<p>{'Bonjour'}</p>",
      '<button aria-label="Fermer" />',
      "<img alt={'Logo'} />",
      '<input placeholder="Nom" />',
    ];
    for (const line of bad)
      expect(literalsOf(join(SRC, 'x.tsx'), `const a = ${line};`), line).not.toEqual([]);
    for (const line of [
      '<p>{t.start.title}</p>',
      '<span> / </span>',
      '<p>{a} : {b}</p>',
      '<div className="a" data-x="b" />',
    ])
      expect(literalsOf(join(SRC, 'x.tsx'), `const a = ${line};`), line).toEqual([]);
  });

  it('les fichiers de l’application n’en contiennent aucun', () => {
    const files = [...sources(SRC)];
    expect(files.length).toBeGreaterThan(5);
    expect(files.flatMap((f) => literalsOf(f, readFileSync(f, 'utf8')))).toEqual([]);
  });
});
