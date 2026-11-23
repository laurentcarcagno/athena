# @athena/tokens-v2

Jetons de design de l'interface v2 d'Athena. Sources au format DTCG, générateur Node sans dépendance, deux thèmes : `encre` et `encre-contraste` (contraste élevé), chacun en clair et sombre, densités normale et compacte. Justification : `docs/ui-v2/decisions.md`, D-11 à D-13.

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

`resolved` pèse plusieurs centaines de Ko (les valeurs de tous les thèmes, modes et densités) : un composant ne l'importe pas. Un délai dont le JavaScript a besoin (la durée d'un toast) se lit dans l'export ciblé, quelques dizaines d'octets :

```ts
import { TIMING } from '@athena/tokens-v2/timing';

TIMING['toast.timeout']; // 6000 (millisecondes)
```

`TIMING` est généré depuis les jetons `motion.delay.*` et leurs alias de composant. Un délai est un temps de lecture : le générateur refuse une durée nulle ou illisible, une valeur qui diffère selon le thème, le mode ou la densité, et une variante de mouvement réduit.

## Ajouter ou modifier un jeton

1. Une valeur nouvelle entre d'abord comme primitive. La description dit d'où elle vient (planche) ou qu'elle est « Dérivé ».
2. Le jeton sémantique la vise dans **les deux fichiers de mode** (ou les deux de densité). Le générateur refuse une parité cassée.
3. Un jeton de composant vise un jeton sémantique.
4. `pnpm --filter @athena/tokens-v2 build test`.

Format : un jeton est `{ "$value": …, "$type": …, "$description": … }` ; un groupe peut porter `$type` et `$extensions`, que ses jetons héritent. Clés en minuscules, chiffres et tirets. Écarts au format DTCG : unité `em` acceptée, type `string`, extensions `athena.emit` (`rem`) et `athena.reduced` (valeur sous mouvement réduit).

## Contrastes

`contrast/pairs.json` déclare les paires (texte sur fond, repère sur surface, bordure) par chemin de jeton ; `scripts/check-contrast.mjs` les mesure pour chaque thème et chaque mode, et sort 1 au premier écart.

| Sorte       | Exemples                                                   | `encre` (AA) | `encre-contraste` (AAA) |
| ----------- | ---------------------------------------------------------- | ------------ | ----------------------- |
| `text`      | texte, état, 12 teintes, bouton, rail, tableau             | 4,5:1        | 7:1                     |
| `ui`        | focus, bordure de champ, traits d'état, palette de données | 3:1          | 4,5:1                   |
| `edge`      | bordure de carte, de panneau, de puce, de contrôle         | mesurée      | 4,5:1                   |
| `separator` | filet de ligne                                             | mesuré       | 3:1                     |

Règles : un jeton de couleur (sémantique ou de composant) qui n'est dans aucune paire et qu'aucune exemption n'explique fait échouer le contrôle ; une paire vers un jeton absent ou translucide est une erreur ; un thème sans niveau dans `themes` est une erreur. Pour ajouter un thème : un dossier sous `tokens/themes/`, un niveau (`AA` ou `AAA`) dans `themes`.

## lint-v2

`node scripts/lint-v2.mjs <dossiers ou fichiers>` (sans argument : `apps/web-v2/src` et `packages/ui-v2/src`). Il lit le CSS, le TS, le TSX, le JS et le HTML ; il saute `node_modules`, `dist`, les fichiers `*.test.*` et `*.spec.*` et les `.d.ts`.

| Règle                 | Refuse                                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no-color-literal`    | `#fff`, `rgb()`, `hsl()`, `oklch()`…, couleur nommée (`red`) ; autorisés : `currentColor`, `transparent`, `none`, `color-mix` de jetons             |
| `no-size-literal`     | `12px`, `1.5rem`…, valeur de repli comprise ; autorisés : `0`, `%`, `fr`, `100dvh` ; une requête de média reprend la valeur d'un jeton `breakpoint` |
| `no-duration-literal` | `0.2s`, `300ms` (autorisé : `0s`)                                                                                                                   |
| `no-style-prop`       | `style` autre qu'un objet littéral de propriétés personnalisées (`--x`), `style="…"`, `<style>`                                                     |
| `no-dom-style`        | `el.style.x = …`, `setAttribute('style', …)`, `style.setProperty` hors `--x`                                                                        |
| `no-primitive-read`   | `--ath-core-*`, import des sources de jetons                                                                                                        |
| `unknown-token`       | `--ath-*` que le générateur n'émet pas (faute de frappe, jeton retiré)                                                                              |

Exception : `lint-v2-disable-next-line <règle> : <raison>` en commentaire sur la ligne qui précède ; sans raison, la désactivation est refusée. Trous connus (le lint est un garde-fou, pas une preuve) :

- **Style du DOM** : `el['style']`, `Object.assign(el.style, …)`, `el.style.cssText += …` et un style passé par une variable ou un spread ne sont pas vus ; seuls `el.style.x = …`, `el.style['x'] = …`, `setAttribute('style', …)` et `style.setProperty` le sont.
- **Nombres sans unité** : `size={16}`, `strokeWidth: 2`, un `line-height: 1.5` ou un `z-index` littéraux ne sont pas contrôlés (aucune unité à reconnaître).
- **HTML** : seuls `style="…"` et `<style>` sont contrôlés ; les couleurs, tailles et durées d'une page HTML ne le sont pas.
- **Requêtes de média** : la syntaxe par intervalle (`@media (820px <= width <= 1024px)`) est lue comme `min-width` et `max-width` ; seule la valeur en px d'un jeton `breakpoint` passe, une valeur en `em` ou un `calc()` qui égale un point de rupture est refusé. `@import` et `@layer` ne sont pas lus.
- **Chaînes de texte** : une chaîne qui ressemble à une couleur ou à une durée (`'#add'`, `'5s'`) est un faux positif ; la désactivation motivée existe pour cela. Les chaînes de test (`*.test.*`) ne sont jamais lues.
- **Feuilles importées** : le contenu d'un fichier CSS d'une bibliothèque n'est pas lu, seulement ce qui est écrit dans les dossiers donnés.

Un paquet de la v2 branche le lint dans son script `lint` : `node ../../packages/tokens-v2/scripts/lint-v2.mjs src` (fait pour `apps/web-v2` ; `packages/ui-v2` le fera à sa création).

## Scripts

| Commande         | Rôle                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm build`     | Valide les sources et écrit `dist/` (`tokens.css`, `fonts.css`, `fonts/`, `index.js`, `index.d.ts`, `timing.js`, `timing.d.ts`).        |
| `pnpm test`      | Tests du générateur (sources fictives) et des sources réelles (valeurs des planches, contrastes de toutes les paires, lint-v2, sortie). |
| `pnpm contrast`  | Contrôle des contrastes seul (`--verbose` : toutes les mesures, `--pairs fichier` : autre fichier de paires).                           |
| `pnpm lint-v2`   | lint-v2 sur les chemins donnés.                                                                                                         |
| `pnpm typecheck` | `tsc --checkJs` sur les scripts et les tests.                                                                                           |
| `pnpm lint`      | Prettier, puis le contrôle des contrastes.                                                                                              |
