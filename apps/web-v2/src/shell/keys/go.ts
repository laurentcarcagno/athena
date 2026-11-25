import type { RailSectionSpec } from '@athena/ui-v2';
import { GO_LETTERS } from './model';
import type { GoTarget } from './registry';

/**
 * Les destinations de « G puis une lettre » : celles du rail que la personne voit. Une entrée absente du rail (écran pas livré, rôle
 * ou module qui ne l'ouvre pas) n'a pas de lettre : la touche mène là où le rail mène, jamais ailleurs.
 */
export function goTargetsOf(rail: {
  sections: readonly RailSectionSpec[];
  footerSections: readonly RailSectionSpec[];
}): GoTarget[] {
  const targets: GoTarget[] = [];
  const seen = new Set<string>();
  for (const section of [...rail.sections, ...rail.footerSections])
    for (const entry of section.entries) {
      if (entry.kind !== 'link') continue;
      const letter = GO_LETTERS[entry.id];
      if (letter === undefined || seen.has(letter)) continue;
      seen.add(letter);
      targets.push({ letter, label: entry.label, href: entry.href });
    }
  return targets;
}
