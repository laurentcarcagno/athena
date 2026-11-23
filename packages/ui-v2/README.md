# @athena/ui-v2

Composants de l'interface v2 d'Athena, sur React Aria Components. Les lots L10 (actions et saisie) et L11a (pastilles et puces) sont livrés ; les jauges, les menus et les données suivent. Décisions : `docs/ui-v2/decisions.md`, D-17 et D-18.

## Composants

| Famille | Composants                                                                                                       |
| ------- | ---------------------------------------------------------------------------------------------------------------- |
| Actions | `Button` (principal, secondaire, discret, danger ; `md` et `sm`), `ButtonLink`, `IconButton`, `Kbd`.             |
| Aide    | `Tooltip` avec raccourci.                                                                                        |
| Image   | `Icon` (tracés locaux, grille de 24, trait par jeton), `Logo` (tracé de `logo-athena.svg`).                      |
| Saisie  | `TextField`, `TextArea`, `Select`.                                                                               |
| Choix   | `Checkbox` (indéterminée), `RadioGroup` et `Radio`, `Switch`.                                                    |
| Statut  | `StatusPill` (12 teintes), `StatePill` (5 états), `Counter`, `KeyChip`, `Avatar`, `FilterChip`, `AddFilterChip`. |

La galerie de `apps/web-v2` (`/v2/_galerie`, en développement) les montre dans les deux thèmes, les deux modes et les deux densités.

## Utilisation

```tsx
import '@athena/tokens-v2/tokens.css'; // les jetons d'abord
import '@athena/ui-v2/styles.css'; // puis la feuille des composants
import { Button, TextField } from '@athena/ui-v2';
```

Le paquet est consommé en source (`exports` vers `src/`), sans `dist`. L'application importe la feuille une fois, dans `main.tsx`.

## Commandes

| Commande                            | Effet                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm --filter @athena/ui-v2 test`  | Vitest : axe, clavier, états `data-*`, cibles de 44 px, densités, CSP, garde.   |
| `pnpm --filter @athena/ui-v2 lint`  | Prettier puis lint-v2 (aucune couleur, taille ou durée écrite hors des jetons). |
| `pnpm --filter @athena/ui-v2 build` | Contrôle des types (`tsc`), il n'y a pas de sortie à construire.                |

## Règles

- Un composant ne lit que des jetons sémantiques ou de composant (`--ath-*`), jamais une primitive. lint-v2 refuse tout littéral.
- Un état de React Aria se style par son attribut `data-*` (`data-hovered`, `data-pressed`, `data-disabled`, `data-selected`, `data-invalid`), jamais par une classe posée à la main.
- Au pointeur grossier (`@media (pointer: coarse)`), chaque cible mesure au moins `size.target-min` (44 px).
- Le texte visible passe par les propriétés des composants : le paquet n'embarque aucune chaîne de langue.
- Le paquet n'importe ni `apps/*`, ni `packages/ui`, ni `@nuance/*`, ni `@athena/web-core` : `src/guard.test.ts`.
- CSP : aucun style en ligne écrit par le paquet ; la balise `<style>` de `usePress` est réservée par `src/csp.ts`, et la liste du `Select` est non modale pour ne pas appeler `usePreventScroll` (voir D-17).
- Couleurs forcées : un aplat dessiné en pseudo-élément, en pastille ou en piste a sa règle `@media (forced-colors: active)` (mots-clés de couleur du système, seule exception aux jetons).
- Un état actif (lecture seule, survol, erreur, focus) n'emploie jamais un jeton exempté du contrôle de contraste parce que « inactif » : `styles.test.ts` le refuse.
- La couleur ne porte jamais seule l'information : une pastille a toujours son libellé (`label` obligatoire), un compteur son nombre, une puce son texte. Un fond peint a un `outline` transparent pour les couleurs forcées.
