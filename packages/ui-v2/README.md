# @athena/ui-v2

Composants de l'interface v2 d'Athena, sur React Aria Components. Les lots L10 à L15b et la coque (L17) sont livrés (actions, saisie, pastilles, puces, jauges, toast, marquage, menus, onglets, fil d'Ariane, barre de vues, modale, tiroir, tableau virtualisé, cartes de tableau de bord, états d'une vue, palette de commandes, sélecteur de dates, chronomètre, éditeur Markdown, mini-graphe de liens et graphique). Décisions : `docs/ui-v2/decisions.md`, D-17 à D-28.

## Composants

| Famille     | Composants                                                                                                                                                                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Actions     | `Button` (principal, secondaire, discret, danger ; `md` et `sm`), `ButtonLink`, `IconButton`, `Kbd`.                                                                                                                                                                                                   |
| Aide        | `Tooltip` avec raccourci.                                                                                                                                                                                                                                                                              |
| Image       | `Icon` (tracés locaux, grille de 24, trait par jeton), `Logo` (tracé de `logo-athena.svg`).                                                                                                                                                                                                            |
| Saisie      | `TextField`, `TextArea`, `Select`.                                                                                                                                                                                                                                                                     |
| Choix       | `Checkbox` (indéterminée), `RadioGroup` et `Radio`, `Switch`.                                                                                                                                                                                                                                          |
| Statut      | `StatusPill` (12 teintes), `StatePill` (5 états), `Counter`, `KeyChip`, `Avatar`, `FilterChip`, `AddFilterChip`.                                                                                                                                                                                       |
| Mesure      | `Gauge`, `CoverageRing`, `StackedBar` et `StackedBarLegend`, `Toast` (`createToastQueue`, `showToast`, `ToastRegion`), `MarkingBanner`.                                                                                                                                                                |
| Menus       | `MenuButton` (actions ou choix ; `danger` refusé en mode choix), `Popover`.                                                                                                                                                                                                                            |
| Navigation  | `Tabs` et `TabPanel` (compteur, mention de plugin, panneau obligatoire), `ToggleButton` (`aria-pressed`), `SectionNav` (groupes, `aria-current`).                                                                                                                                                      |
| Coque       | `AppShell` (bandeau de marquage en haut, rail, barre haute, zone `main#content`, emplacement du tiroir, région des toasts, lien d'évitement ; rail en superposition sous 1024 px) et `Rail` (entrées à pictogramme, replié en icônes, groupes nommés, emplacement `menuItem`). Décisions : D-31.       |
| Barre haute | `TopBar`, `SearchTrigger` (ouvre la palette), `CreateButton`, `NotificationBell` et `NotificationPanel` (non lues en direct), `ProfileMenu`, avec `Breadcrumbs` et `Timer`. Sous 1024 px le champ devient une loupe, sous 820 px « Créer » devient un « + ». Décisions : D-32.                         |
| Couches     | `Modal` (titrée, `alertdialog` ou nue), `Drawer` (480 à 720 px, poignée au pointeur et au clavier), sur `Layer` (focus piégé puis restitué, reste de la page masqué, défilement bloqué par attribut).                                                                                                  |
| Repères     | `Breadcrumbs` (parents en liens, page courante, sélecteur de frères), `ViewBar` (onglets + « + Vue »).                                                                                                                                                                                                 |
| Tableau     | `Table` (TanStack Table et Virtual) : grille ARIA à un seul arrêt de `Tab`, sélection par `X` et par plage, groupes repliables, tri, colonnes redimensionnables, édition en cellule (`F2`), densités, ligne riche. 10 000 lignes : seule la fenêtre est montée.                                        |
| Cartes      | `DashboardGrid` (12 colonnes, une par rangée sous 820 px) et `DashboardCard` (`role="group"` nommé par son titre, largeurs 3, 4, 6, 8 ou 12, lien vers la recherche source, `busy`), `KpiCard` (carte de chiffre clé, lien entier).                                                                    |
| États       | `Skeleton`, `EmptyState` (action nommée obligatoire), `ErrorState`, `ForbiddenState` (« qui peut agir » obligatoire), `OfflineState`, `PartialNotice` : un pictogramme de forme propre et un texte, jamais la couleur seule.                                                                           |
| Commandes   | `CommandPalette` (cmdk dans une `Modal` nue, `Ctrl K` écouté par l'appelant) et `CommandPanel` (champ, groupes, surlignage, accords de touches, mode `>`, `Ctrl Entrée` pour le tiroir) ; filtre pur `filterGroups`. `@radix-ui/react-dialog` est remplacé par `radix-dialog-stub` (alias Vite, D-25). |
| Dates       | `DatePicker` (champ à segments et calendrier, langue réglée par `locale`, `AAAA-MM-JJ` en entrée et en sortie, `workingCalendar` : jours non ouvrés barrés et non choisissables, `min` et `max`, messages de validation fournis) ; modèle pur `createIsWorkingDay`, `parseIso`, `toIso`.               |
| Temps       | `Timer` (pilule de la barre haute : pause et reprise, durée `h:mm:ss`, état tenu par l'appelant) ; modèle pur `startTimer`, `toggleTimer`, `elapsedAt`, `formatElapsed`.                                                                                                                               |
| Graphique   | `Chart` (barres, piles, courbes, aires ; ECharts 5.6 en SVG chargé à la demande, jetons `chart.*`, motifs, vue tableau, export CSV marqué, point = lien, états chargement, vide, partiel, calculé le) ; modèle pur `toCsv`, `peak`, `slotOf`.                                                          |

La galerie de `apps/web-v2` (`/v2/_galerie`, en développement) les montre dans les deux thèmes, les deux modes et les deux densités.

## Utilisation

```tsx
import '@athena/tokens-v2/tokens.css'; // les jetons d'abord
import '@athena/ui-v2/styles.css'; // puis la feuille des composants
import { Button, TextField } from '@athena/ui-v2';
```

Le paquet est consommé en source (`exports` vers `src/`), sans `dist`. L'application importe la feuille une fois, dans `main.tsx`.

**Palette de commandes : l'alias est à poser par chaque application qui consomme `ui-v2`.** `cmdk` importe le `Dialog` de Radix pour un composant que la palette n'emploie pas. L'application le remplace par `@athena/ui-v2/radix-dialog-stub`, dans sa config Vite (et celle de Vitest, qui hérite de la première) :

```ts
resolve: { alias: { '@radix-ui/react-dialog': createRequire(import.meta.url).resolve('@athena/ui-v2/radix-dialog-stub') } }
```

Le module est résolu par l'export du paquet, depuis l'application (une résolution depuis `cmdk` ne verrait pas `@athena/ui-v2` sous pnpm). Sans l'alias, la CSP tient quand même : le `Dialog` et la pile qui crée des balises `<style>` entrent dans le paquet (36 Ko de plus) mais ne s'exécutent que si `Command.Dialog` est monté, ce que `CommandPalette` ne fait jamais. L'alias retire ce code mort et rend l'injection impossible. `apps/web-v2/src/cmdk-bundle.test.ts` le contrôle pour `web-v2`.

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
- CSP : aucun style en ligne écrit par le paquet ; la balise `<style>` de `usePress` est réservée par `src/csp.ts`, et la liste du `Select`, le `MenuButton` et le `Popover` sont non modaux pour ne pas appeler `usePreventScroll` (voir D-17 et D-21) ; la modale et le tiroir (`Layer.tsx`, D-22) se passent de `Modal` de React Aria Components pour la même raison ; la fermeture à l'extérieur est écoutée par `useDismissOnOutsidePress` (`dismiss.ts`).
- Couleurs forcées : un aplat dessiné en pseudo-élément, en pastille ou en piste a sa règle `@media (forced-colors: active)` (mots-clés de couleur du système, seule exception aux jetons). Un composant qui pose `forced-color-adjust: none` reprend aussi au système le fond de survol et l'anneau de focus (`Canvas`, `Highlight`).
- Un état actif (lecture seule, survol, erreur, focus) n'emploie jamais un jeton exempté du contrôle de contraste parce que « inactif » : `styles.test.ts` le refuse.
- La couleur ne porte jamais seule l'information : une pastille a toujours son libellé (`label` obligatoire), un compteur son nombre, une puce son texte. Un fond peint a un `outline` transparent pour les couleurs forcées.

## Contenu Markdown, éditeur et graphe de liens (L15a)

- `MarkdownView` met un texte Markdown en forme sans jamais écrire de HTML brut (`markdown-model.ts` lit, `safeHref` filtre les adresses). Les mentions et les clés de ticket (`SAT1-REQ-0042`) sont reconnues ; les liens vers les fiches viennent de `ticketHref` et `mentionHref`.
- `MarkdownEditor` est un `<textarea>` natif avec barre d'outils, suggestions de mention (`@`) et de clé de ticket, et un bouton « Aperçu ». Tous les textes viennent de `messages`. `Échap` ferme la liste sans fermer la modale qui contient l'éditeur. Décisions et limites : D-27.
- `LinkGraph` montre les liens d'un ticket (amont, centre, aval) : nœuds en HTML, liaisons en SVG tracées d'après la mesure. Chaque nœud écrit sa relation et mène à la fiche ; un lien suspect a un trait en tirets et une pastille.
- Pour tester un composant qui mesure la page (`LinkGraph`), simuler `Element.prototype.getBoundingClientRect` : jsdom ne calcule pas la mise en page.
