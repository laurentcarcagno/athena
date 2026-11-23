# @athena/tokens-v2

Jetons de design de l'interface v2 d'Athena. Sources au format DTCG, générateur Node sans dépendance, thème `encre` (clair et sombre, densités normale et compacte). Justification : `docs/ui-v2/decisions.md`, D-11 et D-12.

## Les trois niveaux

| Niveau     | Dossier                  | Contenu                                                                                     | Peut viser              |
| ---------- | ------------------------ | ------------------------------------------------------------------------------------------- | ----------------------- |
| Primitive  | `tokens/primitives/`     | Valeurs brutes (`core.color.neutral.750` = `#141824`). Seul niveau qui porte des littéraux. | Rien                    |
| Sémantique | `tokens/themes/<thème>/` | Rôles (`color.bg.surface`, `text.body`, `size.row`). Un thème est un dossier.               | Primitives, sémantiques |
| Composant  | `tokens/components/`     | Mesures et couleurs d'un composant (`button.primary.bg`).                                   | Sémantiques, composants |

Un composant ne lit jamais une primitive : les primitives ne sont pas émises dans le CSS, et le générateur refuse un alias de composant vers une primitive.

Fichiers d'un thème : `base.json` (typographie, espacements, dimensions, mouvement, empilement), `light.json` et `dark.json` (couleurs et élévations, mêmes jetons), `density-normal.json` et `density-compact.json` (hauteurs de ligne, texte de cellule, mêmes jetons).

## Utiliser

```css
@import '@athena/tokens-v2/fonts.css';
@import '@athena/tokens-v2/tokens.css';
```

```html
<html data-theme="encre" data-mode="dark" data-density="compact"></html>
```

Les trois attributs se posent sur le même élément (la racine, ou celle d'un aperçu). Le mode système est résolu par l'exécution des thèmes (lot L08), qui pose `data-mode`.

```css
.row {
  height: var(--ath-table-row-height);
  background: var(--ath-color-bg-surface);
  font: var(--ath-text-cell-weight) var(--ath-text-cell-size) var(--ath-text-cell-family);
}
```

Nom d'une variable : `--ath-` puis le chemin du jeton, tirets pour séparateurs. Une typographie donne cinq variables (`-family`, `-size`, `-weight`, `-letter-spacing`, `-line-height`). Les tailles de police sont en `rem`.

```ts
import { cssVar, resolved, type TokenName } from '@athena/tokens-v2';

cssVar('--ath-color-state-blocking-fg'); // 'var(--ath-color-state-blocking-fg)'
resolved.encre.dark.normal['--ath-color-bg-surface']; // '#151A24'
```

## Ajouter ou modifier un jeton

1. Une valeur nouvelle entre d'abord comme primitive. La description dit d'où elle vient (planche) ou qu'elle est « Dérivé ».
2. Le jeton sémantique la vise dans **les deux fichiers de mode** (ou les deux de densité). Le générateur refuse une parité cassée.
3. Un jeton de composant vise un jeton sémantique.
4. `pnpm --filter @athena/tokens-v2 build test`.

Format : un jeton est `{ "$value": …, "$type": …, "$description": … }` ; un groupe peut porter `$type` et `$extensions`, que ses jetons héritent. Clés en minuscules, chiffres et tirets. Écarts au format DTCG : unité `em` acceptée, type `string`, extensions `athena.emit` (`rem`) et `athena.reduced` (valeur sous mouvement réduit).

## Scripts

| Commande         | Rôle                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| `pnpm build`     | Valide les sources et écrit `dist/` (`tokens.css`, `fonts.css`, `fonts/`, `index.js`, `index.d.ts`).              |
| `pnpm test`      | Tests du générateur (sources fictives) et des sources réelles (valeurs des planches, contrastes de base, sortie). |
| `pnpm typecheck` | `tsc --checkJs` sur les scripts et les tests.                                                                     |
| `pnpm lint`      | Prettier.                                                                                                         |

Le contrôle de contraste complet et le lint des littéraux viennent au lot L06.
