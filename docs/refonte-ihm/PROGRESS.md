# Refonte IHM : journal de progression

Tenu par les agents `athena-dev` à la fin de chaque lot. Le plus récent en haut.
Gabarit d'entrée :

```
## Lnn : titre (commit <sha>)
- Fait :
- Écarts au plan :
- Décisions :
- Points à vérifier :
- Tests de l'ancienne suite e2e remplacés :
```

---

## L15c : reprise des composants avant la revue du système de design (commits b00e015, bb2c1aa, a721c0c, a119f46, 71644c7, 0a48de1, a34470a, 35c33e1)
- Fait, par paquet (puces barrées dans « Remarques reportées ») ; décisions : D-29 de `docs/ui-v2/decisions.md` :
  - **b00e015, L11c** : `dist-tokens.test.ts` (l'entrée de production n'embarque ni `resolved` ni `TOKEN_NAMES`, mutation vérifiée), `TIMING` gelé, intervalle des parts en couleurs forcées testé, guillemets français de la galerie en espaces insécables (`gallery/messages.test.ts`) ;
  - **bb2c1aa, L12a et L14b** : `useTriggerToggle` : le bouton du `Select`, du menu et du calendrier bascule ; menu à choix sans entrée dangereuse par le type ;
  - **a721c0c, L12a et L12b** : compteur et mention de plugin à la police du libellé, « + Vue » au ton des onglets, chevron de 24 px au pointeur fin, `aria-haspopup="dialog"`, nom calculé de `menuLabel`, anneau de la navigation testé ;
  - **a119f46, L13a, L13b et L14a** : `Échap` du tableau sans fermer la modale, erreur explicite des cartes sans source, modalité de la palette suivie en continu, surlignage inversé sur `color.inverse.*` ;
  - **71644c7, L15a** : axe de la galerie par section (délai par défaut), alphabet du test mémoire étendu, option `memo` interne, écarts à CommonMark dans D-27 (testés) ;
  - **0a48de1, L14b** : message d'erreur du sélecteur selon la cause (`dateErrorMessage`), `firstDayOfWeek` du calendrier ouvré, en-têtes de jours abrégés, paire `ui` du segment ;
  - **a34470a, L15b** : `chart.plot-inset` et `chart.label-glyph-ratio`, axe des valeurs mesuré sur les nombres écrits, résumé du lecteur d'écran selon la mise en page tracée, redimensionnement testé, bruit jsdom de navigation supprimé ;
  - **35c33e1, L12b et L13a** : retour du focus depuis les toasts par `F6` et `Maj F6`, anneau de la page courante de `SectionNav` visible en couleurs forcées sombres (il se confondait avec le fond : mesuré), marge de cellule du tableau.
- Vérifié dans Chromium (script ad hoc non versionné) : `F6` aller et retour, chevrons de 24 px, résumé et rendu du graphique à 768 px, couleurs forcées (onglets, bascule, navigation avec focus, menu à raccourci au focus, tableau avec focus, modale, tiroir), champs en encre sombre. Captures relues : `docs/refonte-ihm/captures/L15c/` (9).
- Contrôles : `turbo run build lint typecheck test --concurrency=1` verts sur `tokens-v2`, `ui-v2`, `web-v2`, `web-core` ; `check-external-urls` propre ; contrastes : 2 888 mesures, aucun échec. `@athena/e2e#test` (hors des quatre paquets) échoue sans l'infrastructure de développement, comme avant ce lot.
- Renvoyé à L16 avec sa raison : essai de `KpiCard` et des lecteurs d'écran (impossible ici) ; thèmes de contraste Windows réels ; puces « Pour L16 » laissées intactes.
- Piège : un script Python qui écrit une expression régulière avec `` ou `
` dans une chaîne non brute la corrompt (caractère de retour arrière, saut de ligne) : écrire avec une chaîne brute (`r"""`) ou l'outil Edit.

## L15b, correction : revue L15b (commit 62a0a6b)
- Fait (détail : D-28, note de correction) :
  - **bloquant 1, bas des étiquettes rogné** : `grid.bottom` vaut `chart.symbol-size` (8 px, jeton) et `axisLabel.lineHeight` la hauteur de ligne du jeton `text.caption` lue en pixels (`labelLineHeight`) ; « Charge utile » et « Segment sol » sont entiers (captures `graphique-contraste-light-1440.png` et 390 px) ;
  - **bloquant 2, étiquettes qui se chevauchent à 390 px** : `layoutOf` (`chart-option.ts`) décide de la place d'après la largeur du tracé, mesurée par `Chart` (`ResizeObserver`, la largeur est dans l'option et redessine) : chaque bande de catégorie donne sa largeur à l'étiquette (`axisLabel.width`, `overflow: 'break'`), et quand une bande fait moins de trois épaisseurs de barre les barres se couchent d'elles-mêmes (noms à gauche, entiers). 390 px : les deux graphiques en barres sont couchés, aucun nom rogné ni superposé. Tests de l'option : largeur inconnue, assez de place, seuil exact (`edge` et `edge - 1`), bascule, marge basse ;
  - **infobulle** : `transitionDuration: 0`, `enterable: true` (le pointeur peut passer dessus), Échap la ferme (`hideTip` du moteur, écouteur du document tant que le moteur est prêt, WCAG 1.4.13) ; l'option déclare `trigger: 'axis'` et `confine: true` (testé) ; test versionné avec le vrai moteur dans `Chart.engine.test.tsx` : `dispatchAction showTip`, contenu en DOM construit, aucun `setAttribute('style')`, ombre nulle, pas de transition, `Échap` la cache ;
  - **adresses** : `hrefAt` passe par `safeHref` (`javascript:`, `data:`, adresse à contrôle refusés), donc clic, Ctrl ou Cmd, curseur de lien et tableau suivent ; les liens du tableau sont des `<a>` qui respectent `onNavigate` au clic simple et laissent le navigateur faire au clic modifié (tests) ; `AriaLink` retiré du tableau ;
  - **CSV** : la ligne de marquage est neutralisée comme une cellule (`=`, `+`, `-`, `@` en tête) ;
  - **`chart-bundle.test.ts`** : seuil à 550 000 caractères (le moteur réduit pèse 495 Ko, 168 Ko gzip), champ mort `entryImportsEngine` retiré.
- Contrôles : `turbo run build lint typecheck test --concurrency=1` verts sur `tokens-v2`, `ui-v2`, `web-v2`, `web-core` ; `check-external-urls` propre ; CSP revérifiée dans Chromium (aucune violation ni erreur de console) ; captures `docs/refonte-ihm/captures/L15b/` refaites et relues.
- Reporté à L16 (selon la revue) : palette de « Avancement par tracker » face à Main, épaisseur de grille et d'axes en contraste élevé, barre d'outils sur sa propre rangée.
- Piège : Playwright, pour capturer un élément plus haut que la fenêtre, change la taille de la fenêtre : le graphique, qui suit sa largeur, se redessine alors à une largeur transitoire et la capture est fausse. Capturer le téléphone avec une fenêtre aussi haute que la section (390 x 4200), pas 390 x 844.

## L15b : Composant `<Chart>` (commit voir `git log`)
- Fait (détail : D-28 de `docs/ui-v2/decisions.md`) :
  - **moteur** : Apache ECharts 5.6.0, version exacte dans `packages/ui-v2` (lockfile : 3 lignes), importé seulement par `chart-engine.ts` (barres, courbes, grille, infobulle, aria, rendu SVG) et atteint par `import('./chart-engine')` depuis `Chart.tsx` : paquet à part de 509 Ko (173 Ko gzip, construit en mode développement), absent du paquet d'entrée. Gardé par `guard.test.ts` et `apps/web-v2/src/chart-bundle.test.ts` (construction Rollup de l'entrée : aucun marqueur du moteur dans l'entrée, un seul paquet `chart-engine`, ni camembert ni canevas) ;
  - **jetons** (`tokens-v2`) : `tokens/components/chart.json` (`chart.*`, 60 jetons), sémantiques `size.chart`, `size.chart-bar-max`, `data.decal` (0 en `encre`, 1 en `encre-contraste`), `data.area-opacity`, primitives `core.ratio.0/10/100` ; paires de contraste ajoutées (2 860 mesures, aucun échec) ; test « encre-contraste ne change que… » complété de `data.decal` ;
  - **`ui-v2`** : `chart-model.ts` (types, CSV marqué, formats), `chart-theme.ts` (lecture des jetons, relue au changement de thème, mode ou densité), `chart-option.ts` (barres de 24 px, extrémité de 4 px, intervalle de 2 px, traits de 2 px, points de 8 px, aucune animation, infobulle en DOM construit), `Chart.tsx` (chargement, vide, partiel, calculé le, erreur de moteur avec relance, légende HTML, vue tableau à liens, export CSV marqué, clic sur un point = lien, Ctrl ou Cmd = autre onglet), `styles/chart.css`, README ;
  - **motifs** : huit motifs (rayures à 45° et 135°, points, losanges) sur les barres, formes de point sur courbes et aires ; actifs d'office en contraste élevé et en couleurs forcées ; piège : la palette de motifs d'ECharts les attribue par nom de série dans une table globale, d'où un motif donné série par série ;
  - **CSP** (critère du lot) vérifiée dans Chromium sous les en-têtes de `headers.inc` (script ad hoc non versionné, galerie construite en mode développement) : aucune balise `<style>`, aucune violation ni erreur de console au rendu, au survol, au changement de mode et à l'export (téléchargement d'un blob), animation ou non ; les attributs `style` des SVG sont posés par le CSSOM, non bloqués ;
  - **galerie** : section « Graphique » (28 sections de composants), FR et EN (avancement par tracker en barres empilées couchées, courbes, aires, barres groupées, chargement, vide, valeurs manquantes) ; test de galerie et axe FR et EN ; captures relues dans `docs/refonte-ihm/captures/L15b/` (9 : clair, sombre, contraste élevé clair et sombre, motifs, 390 px, couleurs forcées, infobulle, vue tableau).
- Contrôles : `turbo run build lint typecheck test --concurrency=1` verts sur `tokens-v2` (108 tests), `ui-v2` (946), `web-v2` (173), `web-core` (129) ; `check-external-urls` propre. Mutation contrôlée : `animation: true` fait échouer le test de l'option.
- Écarts au plan : aucun sur les critères. `PLAN.md` laissé non coché (consigne de l'appelant).
- Écarts à valider : aucune planche ne montre de graphique ECharts (dérivé du motif de carte de Main) ; la palette de données (catégorielle) donne des séries bleu, orange, vert, ocre : les états de workflow de Main restent en teintes de statut dans `StackedBar`, pas dans `Chart` ; barre d'outils (Vue tableau, Exporter en CSV) sur une rangée sous le titre de la carte ; grille et axes plus marqués en contraste élevé (jetons de filet).
- Reportés : essai d'un lecteur d'écran et du thème sombre de contraste élevé de Windows (texte et filets du SVG en couleurs forcées non vus sur fond sombre) ; infobulle non atteignable au clavier (la vue tableau la remplace) ; passage d'un graphique de 9 séries ou plus à « Autres » (aujourd'hui : 8 tracées et un avis) ; axes de dates et échelles logarithmiques ; branchement aux écrans (L17 et suivants, Rapports, Traçabilité).
- Pièges : `getComputedStyle` de jsdom ne transmet pas les propriétés personnalisées (aide `inheritCustomProperties` dans `test-utils.ts`) ; jsdom n'a pas de canevas (ECharts y mesure le texte : contexte simulé) ni `Blob.text()` ; un heredoc ou un script Python qui écrit `\u00A0` peut le perdre (utiliser `String.fromCharCode`) ; les aides `test-*.ts` comptent comme production pour `lint-v2` (désactivation motivée).

## L15a, 2e correction : revue de la correction (commit 606839f)
- Fait (détail : D-27, note de 2e correction) :
  - **bloquant 1, mémo et saut** : `findClosing` saute exactement ce que saute `parseInline`, par les mêmes fonctions (`isEscape`, `codeCloseAt`, `linkAt`, la table de `pair`) : échappement, code en ligne (fermeture suivie d'un autre accent refusée comme dans `parseInline`), lien hors d'un texte de lien. `pair` n'échappe plus que les caractères de `ESCAPABLE`. Tests : un accent grave dans l'adresse d'un lien, une fermeture de code suivie d'un accent, un italique après un lien ; **comparaison avec et sans mémoire** (`parseMarkdown(texte, { memo: false })`) sur 40 000 textes tirés au hasard (générateur congruentiel, 1 à 48 caractères) : arbres identiques. Mutations contrôlées (saut de lien retiré, titre vide retiré) : chacune fait échouer un test ;
  - **bloquant 2, U+2028 et U+2029** : `FENCE`, `HEADING` et `LIST` ne sont plus ancrées en fin de ligne (`FENCE_AT`, `HEADING_AT`, `LIST_AT`), le reste de la ligne se prend avec `slice` (`fenceOf`, `headingOf`, `listOf`). Six entrées ajoutées au test « longue ligne » (`#` + espaces + U+2028, accents graves + U+2028, `-` + espaces + U+2028, U+2029, `1.`, `~~~`), 100 000 caractères chacune sous 2 s ;
  - `#`, `#  `, `## `, `# #` sont des titres vides (test) ; barrière `~~~` dont la langue contient un accent grave : bloc de code (test), avec ``` : paragraphe (test) ; `ESCAPABLE` et `ESCAPED` fusionnées (l'expression est construite depuis la liste) ; coût d'environ n^1,5 des suites d'accents graves de longueurs différentes : test (440 suites) et D-27 ; `useMemo` renommé `memoEnabled`.
- Contrôles : `turbo run build lint typecheck test --concurrency=1` verts sur `tokens-v2`, `ui-v2`, `web-v2`, `web-core` ; `check-external-urls` propre.
- Reste : rien de bloquant ; essai d'un lecteur d'écran, axe par section (L15c) et liste rognée dans un tiroir (L16) restent reportés.

## L15a, correction : revue L15a (commit ef0b96e)
- Fait (détail : D-27, note de correction) :
  - **bloquant, pile** : `parseBlocks` et `parseList` reçoivent la profondeur ; au-delà de `MAX_BLOCK_DEPTH` (8) le reste des lignes est un paragraphe de texte ; `parseInline` plafonné à `MAX_INLINE_DEPTH` (16). 10 000 `>`, 1 000 listes imbriquées et 5 000 gras ne lèvent plus de `RangeError` (rendu `MarkdownView` compris, testé) ;
  - **bloquant, temps** : crochets et parenthèses appariés en un passage (`pair`), mémo « aucune fermeture après cette position » par marque (`*`, `_`, longueur) et par longueur de barrière de code ; titre et barrière de code lus sans expression régulière à retour arrière (`headingOf`, `fenceOf`). `*a `, `[`, `_a `, `[x](`, `**a `, `[a]`, codes sans fermeture : 100 000 caractères en moins de 2 s (bornes de test, mesures de l'ordre de la centaine de ms) ;
  - tests : l'ancien test « texte pathologique » est remplacé par 9 tests de 100 000 caractères, les `>` (10 000), les listes (1 000 niveaux), les gras imbriqués et les longues lignes (titre, barrière, liste) ;
  - `[x](a\)b)` donne l'adresse `a)b` (test) ; en-tête de `markdown-model.ts` : `MarkdownView.tsx` ; D-27 : table « relation → amont ou aval » à poser côté domaine au branchement de la fiche ticket.
- Reportés, non touchés (selon la revue) : axe par section (L15c), liste rognée dans un tiroir (L16).
- Piège : un heredoc ou un script Python qui écrit une barre oblique inversée peut la perdre : relire le fichier, préférer l'outil Edit.

## L15a : Éditeur Markdown et mini-graphe de liens (commit 087d414)
- Fait (détail : D-27 de `docs/ui-v2/decisions.md`) :
  - **jetons** (`tokens-v2`) : `tokens/components/content.json` (`prose.*`, `editor.*`, `graph.*`), tailles `size.editor-list`, `size.graph-node`, `size.graph-gap` (les deux thèmes), paires de contraste (2 620 mesures, aucun échec) ;
  - **`ui-v2`** : `markdown-model.ts` et `MarkdownView` (sous-ensemble de Markdown, aucun HTML brut, `safeHref`), `editor-model.ts` et `MarkdownEditor` (zone native, barre d'outils, `Ctrl B` et `Ctrl I`, mentions `@`, clés de ticket, aperçu, `aria-activedescendant`, `Échap` qui ne ferme que la liste), `graph-model.ts` et `LinkGraph` (nœuds HTML, liaisons SVG mesurées, amont et aval, lien suspect en tirets, nœud « + n autres liens »), 5 icônes, `editor.css`, `graph.css`, README ; tests : 827 dans le paquet (modèles, composants, feuilles, axe) ;
  - **galerie** (`web-v2`) : sections « Éditeur Markdown » et « Mini-graphe de liens » (27 sections de composants), FR et EN, 2 tests de galerie, axe FR et EN ; délai de 30 s pour les deux tests axe de la galerie (5,1 s mesurées, au-delà des 5 s de Vitest) ;
  - **vérifié dans Chromium** sous les en-têtes de `headers.inc` (script ad hoc non versionné) : aucune balise `<style>` ajoutée, aucune violation de CSP ni erreur de console, `Ctrl Z` défait un gras (`insertText`), `aria-activedescendant` valide, `Échap` ferme la liste, extrémités des liaisons sur les nœuds (4 à 1440 px, 0 à 390 px), cibles de 44 px au doigt, couleurs forcées lisibles, 390 px sans défilement horizontal. Captures relues : `docs/refonte-ihm/captures/L15a/` (9).
- Contrôles : `turbo run build lint typecheck test --concurrency=1` verts sur `tokens-v2`, `ui-v2` (827), `web-v2` (169), `web-core` ; `check-external-urls` propre. 4 mutations contrôlées (`safeHref` ouvert, `stopPropagation` retiré, liaison tracée en colonnes superposées, anneau de l'option active retiré) : chacune fait échouer un test.
- Écarts au plan : aucun. `PLAN.md` laissé non coché (consigne de l'appelant).
- Écarts à valider : ni l'éditeur ni le graphe n'ont de planche (dérivés de Ticket et Tracker) ; sens des flèches = sens de lecture (amont vers aval), pas le verbe de la relation ; titres de groupe en capitales (jeton du thème) ; liste de suggestions sous la zone.
- Reportés : position de la liste sous le curseur et retournement en bas de fenêtre ; essai d'un lecteur d'écran ; graphe à plusieurs sauts ; envoi par `Ctrl Entrée`, pièces jointes, branchement à la fiche (L29 et suivants) ; `descriptionHint` de la galerie reformulé.
- Pièges : `Markdown.tsx` et `markdown.ts` se confondent sous Windows (insensible à la casse) : fichiers nommés `MarkdownView.tsx` et `markdown-model.ts` ; un script Python qui écrit un fichier de jetons convertit les fins de ligne en CRLF (Prettier refuse) : utiliser `newline=''` ou l'outil Edit ; `box-shadow:\s*(?!var)` s'apparie à l'espace (écrire `(?!var\()\S`) ; la galerie en mode développement se construit avec `NODE_ENV=development`.

## L14b : Sélecteur de dates et chronomètre (commit voir `git log`)
- Fait (détail : D-26 de `docs/ui-v2/decisions.md`) :
  - **dépendance** : `@internationalized/date` 3.12.4 exacte (celle de React Aria Components), gardée par `guard.test.ts` ; `pnpm-lock.yaml` : 3 lignes ;
  - **jetons** (`tokens-v2`) : groupes `calendar.*` (17) et `datefield.*` (6), 11 jetons ajoutés à `timer.*` (état en pause) ; paires de contraste (2 236 mesures, aucun échec), `calendar.cell-fg-disabled` exempté ;
  - **`ui-v2`** : `DatePicker` (champ à segments et calendrier de React Aria Components, popover non modal, `AAAA-MM-JJ`, `locale`, `min` et `max`, `workingCalendar` : jours non ouvrés barrés, `aria-disabled`, non choisissables, invalides à la saisie ; `messages` de validation fournis, React Aria ne les écrit qu'en anglais), `date-model.ts` ; `Timer` (pilule : pause et reprise, durée `h:mm:ss`, état tenu par l'appelant, minuterie calée sur la seconde, durée lue par `aria-describedby`, sans région live), `timer-model.ts` ; `FieldChrome` : `errorContent` ; feuilles `date.css` et `timer.css` ; README ; tests : date-model 12, timer-model 14, Timer 12, DatePicker 30, feuilles 16 ;
  - **galerie** (`web-v2`) : sections « Sélecteur de dates » et « Chronomètre » (25 sections de composants), FR et EN, 2 tests de galerie, axe FR et EN ; le test des styles en ligne autorise `unicode-bidi` (conteneur des segments) et `caret-color` (segments), posés par React Aria via le DOM ;
  - **vérifié dans Chromium** sous les en-têtes de `headers.inc` (script ad hoc non versionné) : aucune violation de CSP, aucune balise `<style>` ajoutée à l'ouverture, pas d'erreur de console, jours non ouvrés en `line-through`, cases et pilule de 44 px au doigt, 390 px sans défilement horizontal, la durée avance et se fige en pause. Captures relues : `docs/refonte-ihm/captures/L14b/` (8 : dates ouvertes en clair et sombre, 390 px, encre contraste en couleurs forcées, jour choisi ; chronomètre en cours et en pause, couleurs forcées).
- Corrigé pendant le lot : un jour hors des bornes était indiscernable d'un jour permis en couleurs forcées (règle `GrayText` ajoutée, testée) ; `<header>` du calendrier remplacé par un `div` (pas de repère de page dans un dialogue) ; le libellé « Effacer le chronomètre » de la galerie, interdit par le test de vocabulaire, devient « Retirer le chronomètre ».
- Contrôles : `turbo run build lint typecheck test --concurrency=1` verts sur `tokens-v2` (108 tests), `ui-v2` (691), `web-v2` (167), `web-core` (129) ; `check-external-urls` propre. 2 mutations contrôlées (minuterie qui ne se relance pas, `isDateUnavailable` retiré) : 6 tests échouent.
- Écarts au plan : aucun sur le critère (aucun `<style>` injecté, vérifié sous CSP). `PLAN.md` laissé non coché (consigne de l'appelant).
- Écarts à valider : aucune planche ne montre le sélecteur de dates (champ et calendrier dérivés des motifs de champ et de panneau) ; le chronomètre en pause est dérivé (neutre, point creux, pictogramme de reprise) ; l'appui sur le bouton du calendrier n'ouvre que (comportement de React Aria) ; un jour du mois voisin est masqué, pas sélectionnable.
- Reportés : plage de dates en un seul calendrier (deux sélecteurs avec `min` suffisent pour le Gantt, à confirmer à l'écran Planning) ; sélecteurs de mois et d'année (React Aria 1.22 les propose) ; premier jour de la semaine propre à l'organisation (il suit la langue) ; arrêt du chronomètre et saisie du temps (dialogue, `Worklog_add`), conservation de l'état entre onglets : coque et fiche ticket ; essai d'un lecteur d'écran.
- Pièges : `userEvent` se bloque sous `vi.useFakeTimers` (l'attente de RTL n'avance pas les minuteries de Vitest) : utiliser `fireEvent` ou `shouldAdvanceTime` ; React Aria ajoute un second bouton « Suivant » masqué après la grille du calendrier ; sous Playwright, `pointer: coarse` repasse à `fine` après un appui de touche du clavier (mesurer les cibles tactiles avant) ; défiler ferme le calendrier (popover non modal) : positionner la page avant de l'ouvrir pour les captures ; un heredoc Bash avec apostrophes casse (écrire avec l'outil Write).

## L14a, correction : revue L14a (commit voir `git log`)
- Fait (détail : D-25 mis à jour) :
  - **1** l'anneau de focus de la ligne choisie suit le focus : règle conditionnée à `.ath-command:focus-within` (le cadre de galerie sans focus n'en trace plus, une seule palette en a un quand la modale est ouverte) ; en plus, à l'ouverture la modalité est celle du geste (`useFocusVisible` de React Aria) : ouverte au clic, aucun anneau, ouverte au clavier, la première ligne a le sien. Tests : feuille (un seul anneau, conditionné au focus), composant (clic et clavier, mutation vérifiée) ; mesuré dans Chromium (anneau `none` sans focus et à l'ouverture au clic, `solid` au clavier, un seul anneau à l'écran) ;
  - **2** surlignage de la ligne choisie : jetons `command.mark-bg-selected` (encre) et `command.mark-fg-selected` (surface), à l'inverse du texte ; paires texte (sur le surlignage) et bord (surlignage contre `command.item-bg-selected`) mesurées, 2 160 mesures, aucun échec. Un surlignage plus foncé ne tient pas à la fois 4,5:1 sous le texte et 3:1 contre la ligne ; en sombre l'inversion est aussi lisible ;
  - puce de type grise : contour dans la couleur du texte de la ligne (`.ath-command__item[data-selected] .ath-command__type`), en couleurs forcées `HighlightText` ;
  - `csp.test.ts` : les noms que cmdk lit dans le `Dialog` (`index.mjs`) sont ceux qu'exporte `radix-dialog-stub.ts` (Root, Portal, Overlay, Content) ;
  - `vite.config.ts` : l'alias est résolu par l'export `@athena/ui-v2/radix-dialog-stub` (`createRequire(...).resolve`), plus par un chemin relatif ;
  - D-25 et README d'`ui-v2` : chaque application qui consomme `ui-v2` pose l'alias ; sans lui la CSP tient (code mort, jamais monté) ;
  - PROGRESS : « non fait » devenu « reporté à L19 » (état de chargement, clé partielle) et « reporté à L16 » (`check-licenses`, SBOM) ; écart « Créer une anomalie… surlignée » ajouté aux écarts à valider.
- Captures `docs/refonte-ihm/captures/L14a/` refaites et relues (encre clair et sombre, 1440 et 390 px, fenêtre ouverte ; couleurs forcées en encre contraste).
- Contrôles : `turbo run build lint typecheck test --concurrency=1` verts sur `tokens-v2`, `ui-v2`, `web-v2`, `web-core` (`tokens-v2` 108, `ui-v2` 609, `web-v2` 165, `web-core` 129 tests ; `check-external-urls` propre).

## L14a : Palette de commandes (commit 4c90f75)
- Fait (détail : D-25 de `docs/ui-v2/decisions.md`) :
  - **dépendance** : `cmdk` 1.1.1 exacte (MIT), figée par `guard.test.ts` ; **jetons** (`tokens-v2`) : primitives `core.font.size.16`, `core.size.18`, `core.size.520`, sémantiques `text.input-lg`, `size.command-list`, `size.command-type`, groupe `command.*` (60 jetons), paires de contraste (2 152 mesures, aucun échec) ;
  - **`ui-v2`** : `command-model.ts` (filtre pur sans casse ni accents, mode `>`, surlignage, `alwaysShown`), `CommandPalette` (cmdk dans une `Modal` nue en haut) et `CommandPanel` (utilisable seul), `styles/command.css`, `radix-dialog-stub.ts` ; tests : modèle 18, composant 37, feuille 14, CSP 11 ;
  - **`web-v2`** : alias de `@radix-ui/react-dialog` vers le remplaçant dans `vite.config.ts` (et `vitest.config.ts`), `cmdk-bundle.test.ts` ; galerie : section « Palette de commandes » (23 sections de composants, FR et EN), `Command.tsx` (cadre en ligne sur « watchdog » comme la planche, et bouton qui ouvre la modale), test de galerie (filtre, `>`, ouverture, sélection) et axe FR et EN ; `scrollIntoView` ajouté à `test-setup.ts` (cmdk l'appelle) ;
  - **vérifié dans Chromium** (script ad hoc : galerie construite en mode développement, servie par `vite preview` sous les en-têtes de `headers.inc`) : CSP sans `unsafe-inline`, aucune violation ni erreur de console, aucune balise `<style>` ni feuille ajoutée à l'ouverture, focus dans le champ, `aria-activedescendant` valide (ouverture, saisie, flèche), `Ctrl Entrée`, `Échap` et retour du focus, 390 px sans défilement horizontal (page, section, fenêtre), couleurs forcées. Captures relues dans `docs/refonte-ihm/captures/L14a/` (encre clair et sombre, 1440 et 390 px, section et fenêtre ouverte ; encre contraste en couleurs forcées).
- Corrigé pendant la vérification Chromium : l'anneau de l'application (`base.css`) encadrait le champ en plus du filet de l'en-tête (même poids, chargé après) : `.ath-command__input:focus-visible { outline: none }` et son test ; la section de galerie débordait à 390 px (`gal__stack--fill`).
- Contrôles : `turbo run build lint typecheck test --concurrency=1` verts sur `tokens-v2` (108 tests), `ui-v2` (604), `web-v2` (165), `web-core` (129) ; `check-external-urls` propre ; licences : cmdk et Radix MIT ; `check-licenses.mjs` (SBOM) reporté à L16.
- Écarts au plan : aucun sur le critère (aucun `<style>` injecté, vérifié sous CSP). Le repli sur React Aria Autocomplete n'est pas nécessaire : cmdk n'injecte rien ; le `Dialog` Radix qu'il importe est remplacé par un alias (D-25, `decisions.md`). `PLAN.md` laissé non coché (consigne de l'appelant).
- Écarts à la planche Palette (à faire valider) : la ligne choisie porte l'anneau de focus au clavier en plus du fond (le fond seul ne passe pas 3:1) ; le champ est souligné par l'anneau (filet de l'en-tête) ; libellés qui passent à la ligne au lieu d'être coupés ; légende des touches et indice « ↵ » cachés au doigt ; titres de groupe en capitales (jeton du thème, comme la planche) ; l'action « Créer une anomalie… » a son mot « watchdog » surligné (le libellé le contient), alors que la planche ne le surligne pas.
- Reportés : état de chargement de la palette (résultats serveur) et recherche par clé partielle sans zéros (`REQ-42`) : **reporté à L19** ; `check-licenses` et SBOM : **reporté à L16** ; ouverture par `Ctrl K` et branchement des tickets (coque, L17) ; essai d'un lecteur d'écran ; dans la galerie, les deux actions `alwaysShown` restent affichées quel que soit le texte (comportement voulu, planche) ; dans le cadre en ligne à 390 px la liste défile dans sa hauteur limite.

## L13b, correction : revue L13b (commit 07854ce)
- Fait (détail : D-24 mis à jour) :
  - **1** lien vers la recherche source obligatoire (prompt § 3.3 et § 11) : `source` (`DashboardCard`) et `href` (`KpiCard`) deviennent obligatoires ; le test « sans lien source, aucun lien » est remplacé par un `@ts-expect-error` sur une carte sans source (et sans adresse) ; le lien reste rendu pendant `busy` (testé en `ui-v2` et dans la galerie) ; toutes les cartes de la galerie en ont un (12 liens dans la section des cartes : 4 chiffres clés, 2 cartes, 6 largeurs, soit 8 groupes de cartes de contenu et de chiffres) ;
  - **2** trace corrigée : D-24 (le lien obligatoire n'est plus une alternative écartée) et l'entrée L13b ci-dessous ;
  - **3** jauge « Couverture de traçabilité » en `state="validated"`, libellé « En bonne voie » (le typage de `Gauge` impose d'écrire la valeur : elle figure deux fois dans la carte) ;
  - **4** `state-view.icon-fg-notice` : lu par l'icône de l'avis partiel (`.ath-notice > .ath-icon`, ambre mesuré en capture), paire de contraste ajoutée sur `state-view.notice-bg` ;
  - **5** `inline-size: 60%` de la dernière ligne du squelette : jeton `skeleton.last-line-ratio` (nombre 0,6, alias de `size.skeleton.last-line` sur la primitive `core.ratio.60`, la feuille écrit `calc(100% * var(…))` car le générateur refuse une dimension en pourcentage) ; test de feuille.
- Contrôles : `turbo run build lint typecheck test` verts sur `tokens-v2`, `ui-v2`, `web-v2`, `web-core` ; captures `docs/refonte-ihm/captures/L13b/` refaites et relues.
- Reportés, non touchés : lien en pied de carte, sous-titre, action et pastille d'en-tête (L17) ; nom accessible de `KpiCard` (essai au lecteur d'écran).

## L13b : Cartes de tableau de bord et états d'une vue (commit 8a533e9)
- Fait (détail : D-24 de `docs/ui-v2/decisions.md`) ; lien source rendu obligatoire par la correction ci-dessus :
  - **jetons** (`tokens-v2`) : primitives `core.grid.12` et `core.duration.1200`, sémantiques `grid.columns`, `size.skeleton.*`, `size.state-message`, `motion.duration.pulse` (réduit à 1 ms), composants `card.*`, `dashboard.*`, `state-view.*`, `skeleton.*` ; paires de contraste ajoutées, exemption de `skeleton.bg` et `skeleton.bg-pulse` ; 2 012 mesures, aucun échec ;
  - **`ui-v2`** : `DashboardGrid`, `DashboardCard` (titre, nombre, lien vers la recherche source, largeurs 3/4/6/8/12, 2 rangées, `busy`), `KpiCard` ; `Skeleton`, `EmptyState` (action obligatoire), `ErrorState`, `ForbiddenState` (« qui peut agir » obligatoire), `OfflineState`, `PartialNotice` ; icône `wifi-off` ; feuilles `card.css` et `state.css` ; README mis à jour ;
  - **galerie** (`web-v2`) : sections « Cartes de tableau de bord » et « États d'une vue » (22 sections), FR et EN, 3 tests de galerie ajoutés (liens et largeurs, sept états, axe FR et EN) ;
  - **vérifié dans Chromium** : captures `docs/refonte-ihm/captures/L13b/` relues (encre clair et sombre, 1440 et 390 px ; couleurs forcées 1440 px) : pas de défilement horizontal à 390 px, pictogrammes lisibles, contours conservés en couleurs forcées, aucune requête externe ni erreur de console. Comparaison à Main : rayon, marges, chiffre de 28 px, jauge, lien d'une carte entière conformes.
- Contrôles : `turbo run build lint typecheck test` verts sur `tokens-v2`, `ui-v2`, `web-v2`, `web-core` (ui-v2 : 530 tests). Le test de mouvement réduit de `tokens-v2` comptait trois durées à 1 ms, il en compte quatre (la respiration du squelette).
- Écarts au plan : aucun. `PLAN.md` laissé non coché (consigne de l'appelant).
- Décisions (D-24) : carte en `role="group"` nommé et non en région (axe `landmark-unique`) ; squelette sans dégradé, respiration par `background-color`, seulement sous `no-preference` ; erreur en `state.blocking`, partiel en `state.at-risk`, vide, interdit et hors ligne en neutre ; lien source obligatoire (corrigé à la revue, voir ci-dessus), nommé par le titre de la carte.
- Non fait / à confirmer : aucune planche ne montre d'état, la mise en forme (centré en page, aligné à gauche en carte) est dérivée ; pas de détection réseau (`navigator.onLine`) ni de gabarit de page d'états : relevé pour L17 ; `OfflineState` reçoit sa date déjà formatée ; respiration du squelette vue seulement en capture fixe ; écart léger de la galerie à la planche : légende de la barre empilée sous les barres ; essai d'un lecteur d'écran non fait ; dans la carte « Partiel », l'avis est encadré et centré avec une marge haute marquée (à revoir en L15c si la planche finale l'exige).
- Pièges : un `heredoc` Bash avec apostrophes casse des commandes (écrire avec l'outil Write ou Python) ; lint-v2 exige `style={{ '--x': … } as CSSProperties}` littéral à l'endroit de l'attribut ; `exactOptionalPropertyTypes` impose `compact?: boolean | undefined` ; `resolved` contient des valeurs déjà résolues ; les erreurs de rendu attendues dans un test jsdom se taisent par un écouteur `error` de la fenêtre ; l'identifiant de section de la galerie est sur le `h2` : capturer `section[aria-labelledby="…"]` ; `turbo` en parallèle fait échouer `ui-v2#test` sous Windows (`kill EPERM`), relancer le paquet seul.

## L13a, 2e correction : revue de la correction (commit voir `git log`)
- Fait (détail : D-23 mis à jour) :
  - **1** la bulle de texte entier ne couvre plus la cellule : sous elle, au-dessus si la place manque, jamais dessus ; l'anneau de focus (2 px) reste vu, mesuré dans Chromium (bulle sans recouvrement) ; la ligne qui porte la bulle passe au-dessus des voisines ; test de feuille ;
  - **2** détection du texte coupé : en plus du défilement (arrondi), largeur non arrondie du texte (`Range`) contre la boîte. Chromium à 390 px, nom de projet du Portefeuille : défilement 168 contre 168, texte 167,78 contre 167,59, la bulle s'ouvre ; à 1440 px le texte tient, pas de bulle. Test jsdom (168,4 contre 168 : bulle ; 168 contre 168 : aucune) ;
  - **3** couleurs forcées : fond `Canvas`, texte `CanvasText`, bordure `CanvasText` (mesuré), plus de `forced-color-adjust: none` ; test de feuille ;
  - **4** `Échap` ferme la bulle où que soit le focus (écouteur du document tant qu'elle est ouverte) ; test (survol, focus hors du tableau) et mesure Chromium.
- Contrôles : `turbo run build lint typecheck test` verts sur `tokens-v2`, `ui-v2`, `web-v2`, `web-core` ; `check-external-urls` propre.
- Non fait : essai de la bulle avec un lecteur d'écran ; l'écouteur d'`Échap` du document ne bloque pas les autres (une modale qui contient le tableau se ferme aussi, la bulle étant ouverte).

## L13a, correction : revue L13a (commit voir `git log`)
- Fait (détail : D-23 mis à jour) :
  - **1** la poignée de largeur ne trie plus (le clic venait de l'en-tête) ; test au pointeur (clic, glisser, puis en-tête déjà trié), mutation vérifiée ;
  - **2** libellés coupés : prop de colonne `fullText` pour les cellules composées, bulle dans la cellule au survol et au focus (`Échap` la ferme, retirée quand la colonne s'élargit), l'attribut `title` disparaît ; Portefeuille : nom du projet ; 4 tests dont axe avec la bulle ouverte ;
  - **3** paires `choice.border` et `choice.bg-checked` sur les quatre fonds de tableau ; `color.border.field` sombre `neutral.375` vers `neutral.350` (2,97:1 vers plus de 3:1) : la bordure des champs sombres s'éclaircit aussi ; contrastes : 1 848 mesures, aucun échec ;
  - **4** couleurs forcées : contour `Highlight` d'une ligne cochée (test de feuille) ; capture relue ;
  - **5** cadre de la galerie : hauteur de son contenu avec limite en jetons, plus de bande vide ni de ligne rognée ; captures refaites et relues.
- Contrôles : `turbo run build lint typecheck test` verts sur `tokens-v2`, `ui-v2`, `web-v2`, `web-core` ; `check-external-urls` propre ; mesure Chromium refaite : affichage 10 000 lignes, pire de 3 mesures 320 ms (budget 1 000 ms), 21 lignes montées.
- Reporté à L15c (non traité, selon la revue) : écarts à la maquette Portefeuille (tendance teintée, alignement « Liens », pied), anneau de focus contre le texte en couleurs forcées.
- Non fait : essai de la bulle avec un lecteur d'écran (elle est masquée pour eux, le texte de la cellule est entier dans le DOM).

## L13a : Tableau virtualisé (commit voir `git log`)
- Fait (détail : D-23 de `docs/ui-v2/decisions.md`) :
  - **dépendances** : `@tanstack/react-table` 8.21.3 et `@tanstack/react-virtual` 3.13.12 (versions exactes, MIT, gardées par `guard.test.ts`) ;
  - **jetons** (`tokens-v2`) : primitives de taille 64, 96, 130, 220, `size.col.*`, `table.*` complété, `table.meter-track`, 7 paires de contraste ;
  - **`ui-v2`** : `table-model.ts`, `Table.tsx` (grille ARIA, `treegrid` si groupée, un seul arrêt de `Tab`, flèches, J K, X et plage, Ctrl+A, groupes repliables, tri, colonnes redimensionnables au pointeur, à la poignée et par Alt+flèches, édition en cellule F2, densités, ligne riche, pied, état vide), `styles/table.css` ;
  - **galerie** : section « Tableau virtualisé » (liste d'exigences du Tracker : groupes, pastilles, titre modifiable, bouton 10 000 lignes ; tableau du Portefeuille : ligne riche, jauge), textes FR et EN, 20 sections de composants ; correctifs de la galerie (`min-inline-size: 0` : un tableau large faisait défiler toute la page à 390 px) ;
  - **mesure des 10 000 lignes dans Chromium 140** (`apps/web-v2/scripts/perf-table.mjs`, `pnpm --filter @athena/web-v2 perf:table`, mode développement de React) : affichage **246 à 253 ms** (3 mesures, budget 1 000 ms), fin de liste 73 à 85 ms, tri 150 à 169 ms, 19 lignes montées. Processeur ralenti 6 fois : 1 179 ms (information, hors critère). Le script échoue au-delà du budget (vérifié avec un budget de 100 ms) ou au-delà de 100 lignes montées ;
  - **vérifié dans Chromium** : lignes de 40, 32 (compact) et 44 px (doigt), pastille de 21 px dans la ligne de 32 px, un seul arrêt de `Tab`, couleurs forcées, axe sans défaut, 390 px sans défilement de page, info-bulle du libellé coupé au survol (reprend la remarque reportée « libellés tronqués » : résolue par l'info-bulle du navigateur, à confirmer à la revue). Captures relues : `docs/refonte-ihm/captures/L13a/`.
- Contrôles : `turbo run build lint typecheck test` sur `tokens-v2`, `ui-v2`, `web-v2`, `web-core` verts (ui-v2 461 tests, web-v2 159).
- Écarts au plan : aucun. `PLAN.md` laissé non coché (consigne de l'appelant).
- Non fait / à confirmer : tri multiple ; essai VoiceOver iOS et NVDA (grille, `treegrid`) ; ligne sélectionnée en couleurs forcées reconnue à sa case cochée seulement ; une colonne redimensionnée devient fixe en pixels ; info-bulle du navigateur pour les libellés coupés (délai et style non réglables) ; mesure faite en mode développement seulement (la galerie n'existe pas en production).
- Pièges : le virtualiseur ne refait ses mesures que si `getItemKey` change ; rendre aucune ligne tant que les sondes valent 0 ; un état `sorting` neuf à chaque rendu recalcule le tri de 10 000 lignes ; `aria-expanded` sur une ligne exige `treegrid` ; la largeur d'un enfant flex dépend de son contenu (une jauge dans l'enveloppe de texte réserve elle-même sa place) ; la galerie compte maintenant plusieurs `role="status"` (un par tableau) ; jsdom : mocker `offsetHeight`, `getBoundingClientRect` et `Element.scrollTo`.

## L12b, correction : revue L12b (commit voir `git log`)
- Fait (détail : D-22 mis à jour) :
  - **1** bande découverte de la largeur de la barre au bord droit du voile et du tiroir : `scrollbar-gutter: stable` retiré de `modal.css` (page bloquée par `overflow: hidden` seul). Mesuré dans Chromium : voile de 1440 px pour une fenêtre de 1440 px ; captures claire et sombre refaites et relues (plus de bande) ; la page se décale d'une largeur de barre derrière le voile (accepté) ;
  - **2** toasts : test d'un toast émis pendant une modale (région `data-react-aria-top-layer` non masquée, bouton « Annuler » présent). Constat : `Tab` ne l'atteint pas (piège de focus) ; ajout de `F6` depuis le panneau vers la région des toasts (`Layer.tsx`), testé. D-22 et ce journal corrigés (ils disaient l'inverse) ;
  - **3** `guard.test.ts` : `react-aria` et `react-aria-components` à la version exacte attendue ;
  - **4** test du `mousedown` du voile : `fireEvent.mouseDown` n'atteint pas le voile sous jsdom (aucun écouteur, même natif, n'est appelé : React Aria intercepte l'événement, cause non cherchée) ; le test passe donc par `user.pointer` (le focus reste dans le panneau) et échoue sans le gestionnaire (mutation vérifiée) ;
  - **5** captures de `docs/refonte-ihm/captures/L12b/` réduites aux six relues : `modale-alerte-encre-light-1440`, `modale-liste-encre-light-1440`, `tiroir-encre-dark-1440` (après correction), `fil-ariane-menu-encre-light-1440`, `fil-ariane-menu-encre-dark-390`, `barre-de-vues-encre-light-1440`.
- Reste : essai VoiceOver iOS et NVDA ; `F6` non essayé dans Chromium ; ton de « + Vue » face à la planche Tracker (L15c, reporté).

## L12b : Fil d'Ariane, tiroir, modale, barre de vues (commit voir `git log`)
- Fait (détail : D-22 de `docs/ui-v2/decisions.md`) :
  - **jetons** (`tokens-v2`) : `breadcrumb.*`, `drawer.*`, `dialog.*`, `size.dialog-sm`, `size.dialog-offset`, 8 paires de contraste ;
  - **composants** (`ui-v2`) : `Breadcrumbs` (sélecteur de frères), `Modal` (titrée, `alertdialog`, nue), `Drawer` (480 à 720, poignée), `ViewBar`, prop `trailing` de `Tabs`, `Layer` (focus piégé puis restitué, `Échap`, voile, **reste de la page masqué par `ariaHideOutside`**, défilement bloqué par attribut, aucune balise `<style>`), `MenuShell` extrait de `MenuButton` ; dépendance directe `react-aria` 3.53.1 (garde mise à jour) ;
  - **tests** : modale, tiroir, fil d'Ariane, barre de vues, feuilles, CSP (aucune brique modale de React Aria qui bloque le défilement) ; 4 sections de galerie FR et EN (19 sections de composants) et leurs tests ;
  - **vérifié dans Chromium** (script ad hoc non versionné) : voir D-22. Captures `docs/refonte-ihm/captures/L12b/` : seules les six relues sont conservées (voir la correction).
- Défauts trouvés et corrigés pendant le lot : bornes du tiroir jamais mesurées (panneau pas encore attaché) ; listes et menus ouverts dans une modale masqués par `ariaHideOutside` (portails dans la couche) ; `Échap` perdu après un appui sur le voile d'une alerte (Chromium).
- Écarts au plan : aucun. `PLAN.md` laissé non coché (consigne de l'appelant).
- Non fait / à vérifier :
  - essai VoiceOver iOS et NVDA (modale, tiroir, listes et menus de L12a) : impossible ici ;
  - le `preventDefault` du `mousedown` sur le voile (`Layer.tsx`) n'a pas de test jsdom (le gestionnaire n'y est pas appelé par un événement synthétique, cause non cherchée) : il est vérifié dans Chromium seulement (`Échap` après un appui sur le voile d'une alerte) ;
  - `ariaHideOutside` est importé d'un chemin privé de `react-aria` (version figée) ; `aria-hidden` sans `inert` ;
  - toasts : non masqués (voir la correction ci-dessus) ;
  - voile translucide en couleurs forcées (la bordure du panneau le distingue) ;
  - choix à confirmer : tiroir modal seulement (le tiroir fixé de la planche Tracker est une composition d'écran) ; fil d'Ariane sans repli des segments intermédiaires ; barre de vues = onglets et « + Vue ».
- Pièges : un heredoc Bash avec apostrophes casse (utiliser Write) ; un `\b` dans une chaîne Python non brute devient un retour arrière ; jsdom n'a pas `PointerEvent` (`useMove` lit la souris, sur `window`) ; un enfant monté avant l'attache du ref du parent ne voit pas `ref.current`.

## L12a, correction : revue L12a (commit voir `git log`)
- Fait (détail : D-21 mis à jour) :
  - **1** `MenuButton` refuse `tone: 'danger'` en mode choix (erreur à l'exécution, testée seule et en section, permis en mode actions) ; `menu.item-fg-danger` sur `menu.item-bg-selected` inscrite dans `exempt` de `pairs.json` par une exemption de paire (clé `pairs`, support ajouté dans `contrast-check.mjs`, testé : une paire exemptée pourtant mesurée est une erreur) ;
  - **2** onglets en couleurs forcées : fond de survol `Canvas`, anneau `Highlight` (test). Même défaut corrigé pour la bascule enfoncée (anneau `Highlight`) et la page courante de `SectionNav` (anneau `HighlightText`), testés pour les onglets et la bascule ;
  - **3** paires ajoutées : `kbd.fg` sur `popover.bg`, `menu.item-bg-hover`, `menu.item-bg-selected` ; `badge.counter-quiet-fg` sur `tabs.bg-hover`, `section-nav.item-bg-hover`, `section-nav.item-bg-active` : 1 652 mesures, aucun échec ;
  - **4** `README.md` de `ui-v2` mis à jour (familles, CSP, couleurs forcées).
- Contrôles : `build`, `lint`, `typecheck`, `test` verts sur `tokens-v2` (108), `ui-v2` (319) ; le test `module timing` de `tokens-v2` a dépassé son délai une fois sous charge parallèle et passe seul. Captures non refaites (CSS forcé seulement).
- Reportés au lot L15c, comme demandé : bascule du `Select`, compteur et mention « · plugin » face à la planche, `aria-haspopup` du Popover, test du nom calculé de `menuLabel`, vérification en couleurs forcées d'une entrée à raccourci au focus. Non mesuré dans Chromium : les anneaux forcés de la bascule et de la navigation (ajoutés sans nouvelle capture).

## L12a : Composants, menus et onglets (commit voir `git log`)
- Fait (détail : D-21 de `docs/ui-v2/decisions.md`) :
  - **jetons** (`tokens-v2`) : `popover.*`, `menu.*`, `section-nav.*`, `toggle.*`, `tabs.*` complétés, `listbox.*` aliasé sur `popover.*`, paires de contraste (focus étendu) : 107 tests, aucun échec ;
  - **composants** (`ui-v2`) : `MenuButton` (actions ou choix, sections, séparateur, raccourci, danger, lien, bouton carré), `Popover`, `Tabs` et `TabPanel` (compteur, mention de plugin, plugins en dernier, lien, taille `sm`, activation manuelle), `ToggleButton`, `SectionNav`, `dismiss.ts`, `refs.ts` ; `Button` et `IconButton` en `forwardRef` ;
  - **tests** : 318 dans `ui-v2` (dont menu, popover, onglets, bascule, navigation, `dismiss`, feuilles : cibles de 44 px et couleurs forcées), 153 dans `web-v2` (6 tests de galerie ajoutés, 15 sections de composants) ; `build`, `lint`, `typecheck`, `test` verts sur `tokens-v2`, `web-core`, `ui-v2`, `web-v2` ; `check-external-urls` propre ;
  - **galerie** : sections « Menu et popover », « Onglets soulignés », « Boutons à bascule », « Navigation de section » (FR et EN), `test-setup.ts` de `web-v2` complété (`ResizeObserver`, `CSS.escape` pour jsdom) ;
  - **vérifié dans Chromium** (script ad hoc, non versionné) : aucune balise `<style>` ajoutée, `Échap` restitue le focus au bouton, clic à côté ferme, cibles à 44 px au doigt, couleurs forcées claires et sombres. Captures `docs/refonte-ihm/captures/L12a/` (menu, menu-choix, popover, tabs, toggles, section-nav : encre clair et sombre 1440 et 390, encre-contraste clair ; `forces-*` en couleurs forcées). **Relues** : `menu-encre-light-1440`, `tabs-encre-dark-1440`, `toggles-encre-light-1440`, `section-nav-encre-{light,dark}-1440`, `popover-encre-light-390`, `popover-encre-dark-1440`, `forces-tabs-dark-1440`, `forces-menu-light-1440` (avant correction de la description au focus, non rouverte ensuite). Les autres ne l'ont pas été.
- Défauts trouvés et corrigés pendant le lot : `menuLabel` ignoré (nom du bouton prioritaire) ; menu et popover jamais refermés par leur bouton ; `aria-haspopup="dialog"` annoncé à tort dans la doc de `Popover` (React Aria ne le pose pas) ; onglets sans panneau (`aria-controls` vide, violation axe) : `children` devient obligatoire ; texte de l'onglet actif invisible en couleurs forcées sombres ; compteur des onglets en gris sur fond noir en couleurs forcées ; navigation de section réduite à son contenu dans la carte de la galerie.
- Écarts au plan : aucun. `PLAN.md` laissé non coché.
- Points à vérifier / restes :
  - le `Select` (lot antérieur) a le même défaut de bascule (un appui sur son bouton ouvert le referme puis le rouvre, constaté en test) : non corrigé, hors lot ; reprise possible avec `keepOpenForTrigger` et le traitement du menu ;
  - regroupement des sections de Paramètres du projet, Administration et Portefeuille : non fixé, groupes de démonstration dans la galerie (à décider en L16 ou aux écrans concernés) ;
  - `aria-haspopup` absent du déclencheur d'un popover (limite de React Aria) ; essai VoiceOver et NVDA des menus non fait (L12b) ;
  - non revérifié visuellement après la dernière correction : description et touche de raccourci d'une entrée de menu au focus en couleurs forcées (règle ajoutée, mesure non refaite) ; `README.md` du paquet `ui-v2` non mis à jour ;
  - `check-external-urls` : `node tools/check-external-urls.mjs`.
- Pièges : un heredoc Bash avec apostrophes casse (utiliser Write) ; `pnpm turbo run … --filter=` et non `pnpm --filter x build lint` ; `pairs.json` est en format compact ; jsdom manque de `ResizeObserver` et `CSS.escape` pour tout test de menu ou popover ; la restitution du focus se fait après la disparition du panneau (utiliser `waitFor`).

---

## L11c : Reprise des composants de mesure (commit 224b023)
- Fait (détail et mesures : D-20 de `docs/ui-v2/decisions.md`) :
  - **délais du toast** : export ciblé `@athena/tokens-v2/timing` (`TIMING`, généré par `emitTiming` depuis `motion.delay.*` et ses alias de composant, 353 octets) ; le générateur refuse durée nulle ou illisible, valeur différente selon le contexte, variante de mouvement réduit, absence de délai. `Toast.tsx` le lit ; `durationMs` retiré du composant. `guard.test.ts` interdit la racine `@athena/tokens-v2` en production dans `ui-v2`. **Poids** (esbuild, minifié) : 457 480 octets avant, 209 051 après (moins 248 Ko) ; plus aucun nom de variable dans le paquet ;
  - **barre empilée au-delà de quatre parts en couleurs forcées** : `forcedSlot` répète les rangs (voisins toujours différents), testé (composant, CSS, galerie) ; carte « Sept états » ajoutée à la galerie (FR et EN) ;
  - **`Mark` vérifié dans Chromium 140** : confondu avec `LinkText` en sombre, presque invisible sur `Canvas` en clair. **Retiré : quatre rangs au lieu de cinq** (`Highlight`, `LinkText`, `GrayText`, `CanvasText`) ; un test refuse tout autre mot-clé. Mesures sur 3 contextes, captures dans `docs/refonte-ihm/captures/L11c/` (relues : clair et sombre en couleurs forcées) ;
  - **relecture des 8 captures `composants-*` de L11b** (relues en tuiles, les 8) : aucun défaut bloquant. Remarques : la case sans libellé visible de « Cases, boutons radio et interrupteurs » est muette à l'oeil (démo du nom accessible) ; à 390 px, le texte du toast se coupe entre « Annuler » et « » » (espace insécable absente dans les textes de la galerie, dont les guillemets français en général) ; les libellés de galerie (`gal__value`) sont en chasse fixe sans être des identifiants.
- Contrôles : `build`, `lint`, `typecheck`, `test` verts sur `tokens-v2` (107), `web-core`, `ui-v2` (256), `web-v2` (147) : 16 tâches sur 16. 4 mutations de contrôle toutes détectées (import de `resolved` dans `Toast.tsx`, rangs non répétés, `Mark` au rang 4, délai différent selon le contexte accepté).
- Écarts au plan : aucun, sauf la carte de galerie ajoutée (support de la vérification) et la réduction à quatre rangs (conséquence de la mesure). `PLAN.md` laissé non coché (décision de l'agent appelant).
- Décisions : D-20.
- Points à vérifier : palette des couleurs forcées mesurée sur l'émulation de Chromium, pas sur de vrais thèmes de contraste Windows (à confirmer à la main à l'occasion de L16) ; espaces insécables des guillemets français dans les textes de la galerie.

## L11b, correction : revue L11b (commit 30b0771)
- Fait (détail : D-19 mis à jour) :
  - **1 (bloquant) délais du toast** : `toast.timeout` et `toast.timeout-action` (type duration), alias de `motion.delay.notice` et `notice-action` (nouveaux jetons sémantiques, valeurs `core.duration.6000` et `10000`), sans variante `reduced` (test sur `tokens.css`). `Toast.tsx` les lit par `resolved` (`durationMs` refuse une durée nulle ou illisible). Tests : identiques dans tous les contextes, le toast se ferme à la milliseconde que dit le jeton (avec et sans action), durée nulle refusée, pas de raccourci en mouvement réduit. Mutations : 5000 en dur et 0 : détectés (2 et 3 échecs). Coût à noter : `resolved` entre dans le paquet de tout écran qui importe `Toast` (la table fait environ 270 Ko non compressés) : à mesurer et à réduire quand la coque montera le toast (L17-L18) ;
  - **2 (bloquant) jugement sans valeur** : le typage de `Gauge` interdit `showValue={false}` avec `state` (`@ts-expect-error` testé) et un garde d'exécution écrit la valeur dès qu'il y a un jugement ; la carte « Couverture de traçabilité » de la galerie est une jauge neutre (test) ;
  - **3 (bloquant) teintes de la barre empilée** : `MeasureTone` accepte les 12 teintes de statut, les cinq états et le neutre ; `GaugeTone` est limité aux quatre jugements. `.ath-tone--<teinte>` lit `color.hue.<teinte>.solid` (12 règles testées), la galerie met Validé en vert, En cours en bleu, En revue en orange, À faire en gris ; `card.bg` ajouté aux surfaces mesurées des teintes pleines (1 460 mesures, aucun échec). **Conséquence en couleurs forcées** : les parts ne portent plus de teinte d'état, la couleur du système vient du rang (`data-slot`, identique pour la part et le carré de légende : `Highlight`, `LinkText`, `GrayText`, `CanvasText`, `Mark`). Les anciens `VisitedText` et `ActiveText` sont écartés : Chromium les rend comme `LinkText` (mesuré, parts 2 à 4 identiques), les quatre parts de la galerie sont maintenant distinctes (capture relue) ;
  - **4** : `mesures-couleurs-forcees-1440.png` régénérée (supprimée par erreur lors d'un nettoyage), captures `composants-*` et `mesures-*` refaites et relues (mesures encre clair 1440, couleurs forcées 1440) ;
  - **5** : test des seuils `@media` de `gallery.css` : tout seuil doit être celui d'un jeton `breakpoint.*`, et celui des barres est `breakpoint.narrow` (mutation 800 px : détectée) ;
  - **6** : casse du marquage en capitales : point clos, la casse de phrase est suspendue pendant la refonte (prompt, l. 47).
- Contrôles : `build`, `lint`, `typecheck`, `test` verts sur `tokens-v2`, `web-core`, `ui-v2` (251 tests), `web-v2` ; toast re-vérifié dans Chromium (action à 44 px, 0 balise `<style>`, aucune erreur de console). 7 mutations de contrôle toutes détectées.
- Écarts au plan : aucun. Reportés comme demandé : teinte de l'anneau et de la jauge face aux planches, position de la légende (L16) ; `UNSTABLE_Toast*`, `display: contents`, essai lecteur d'écran (L17-L18).

## L11b : Composants, jauges, toast et marquage (commit c0a6436)
- Fait (détail : D-19 de `docs/ui-v2/decisions.md`) :
  - **composants** (`packages/ui-v2`) : `Gauge` (3 épaisseurs, `stack` et `inline` repliable), `CoverageRing`, `StackedBar` et `StackedBarLegend`, `Toast` (`createToastQueue`, `showToast`, `ToastRegion`), `MarkingBanner` (haut et bas). Valeur toujours écrite, jugement = pictogramme + `stateLabel` obligatoire (typage), parts nommées par description et légende ;
  - **jetons** (`packages/tokens-v2`) : `progress.*`, `ring.*`, `marking-banner.*`, `toast.*`, tailles et textes ajoutés, paires de contraste : 1 412 mesures, aucun échec ;
  - **remarques de la revue L11a** : toutes traitées (`countLabel`, `editLabel`/`popup`/`isExpanded`, `focus.color` sur la puce, rayons des boutons de la puce, croix de « Priorité : Haute » fonctionnelle, `counters.named` supprimé, teinte violette « À arbitrer ») ;
  - **galerie** : sections « Jauges, anneau et barres empilées » (règles de Traçabilité, 3 épaisseurs, carte de synthèse, anneau 87 %, 5 barres de Main avec légende) et « Toast annulable », marquage par `MarkingBanner` (`.gal__marking-band` supprimé) ;
  - **tests** : 230 dans `ui-v2`, 144 dans `web-v2` ; `build`, `lint` (prettier et `lint-v2`), `typecheck`, `test` verts sur `tokens-v2`, `web-core`, `ui-v2`, `web-v2` ; `check-external-urls` propre. 6 mutations de contrôle (pictogramme, description de la barre, bouton de fermeture, minuteur persistant, `aria-hidden` du bas, texte lu) : toutes détectées ;
  - **vérifié dans Chromium** : anneau (départ en haut, bouts arrondis, rayon lu dans le CSS), couleurs forcées (émulation `forcedColors: active`), impression du bandeau (`print-color-adjust: exact`, fond conservé), toast à 390 px avec `pointer: coarse` (action à 44 px, 0 balise `<style>`, aucune erreur de console), jauge `inline` repliée à 390 px. Captures `docs/refonte-ihm/captures/L11b/` : `composants-<thème>-<mode>-<largeur>.png` (8), `marquage-*` (4), `mesures-encre-<mode>-<largeur>` (4), `toast-encre-light-{1440,390}`, `mesures-couleurs-forcees-1440`, `marquage-couleurs-forcees-1440`, `marquage-impression`. Relues : mesures encre clair et sombre 1440, mesures encre clair 390, marquage encre clair, toast 1440, mesures en couleurs forcées ; les huit `composants-*` n'ont pas été ouvertes.
- Écarts au plan : aucun. `PLAN.md` laissé non coché (décision de l'agent appelant).
- Décisions : D-19.
- Points à vérifier :
  - choix non tranchés par une maquette : région des toasts en bas et centrée (480 px) ; fermeture visible seulement pour un toast persistant ; survol de l'action = soulignement ; une seule taille d'anneau ; pictogrammes de jugement ; part « à faire » en gris ; positionnement fixe des bandeaux laissé à la coque (L16) ;
  - jauge neutre : trois épaisseurs montrées en gris sans jugement dans la galerie (aucune maquette n'en donne la teinte) ;
  - toast : le rôle `alertdialog` est posé par React Aria sur le toast, l'annonce vient d'un `role="alert"` interne (le reste est reporté en L17-L18, voir « Remarques reportées ») ;
  - `e2e` v2 non relancé (aucun écran touché, la galerie n'existe pas en production) ; essai lecteur d'écran réel (NVDA, VoiceOver) de l'annonce du toast non fait.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L11a : Composants, pastilles et puces (commit 24a08dd)
- Fait (détail : D-18 de `docs/ui-v2/decisions.md`) :
  - **composants** (`packages/ui-v2`) : `StatusPill` (12 teintes, `count`, apparence en point), `StatePill` (5 états), `Counter` (`strong` et `quiet`, `99+`, `label` pour le lecteur d'écran), `KeyChip` (mono, `plain` ou `boxed`), `Avatar` (initiales, 3 tailles, `strong`, `decorative`), `FilterChip` (libellé et croix = deux boutons) et `AddFilterChip` (« + Filtre », bordure en tirets). Le libellé est obligatoire dans les pastilles (typage) : la couleur ne porte jamais seule le sens ;
  - **jetons** : `size.counter`, `text.micro-strong`, `text.caption-strong` (deux thèmes), `badge.*`, `avatar.*`, `chip.*` complétés, groupe `key.*`, paires de contraste correspondantes : `check-contrast` 1 340 mesures, aucun échec ;
  - **tests** : 156 dans `ui-v2` (axe, clavier, libellés, initiales, correspondance teinte et jetons pour les 12 teintes et 5 états, contour transparent, point en couleurs forcées, cibles de 44 px), 140 dans `web-v2` (galerie : 9 sections de composants, 12 teintes et 5 états écrits, retrait et ajout d'un filtre). Le test « chaque classe écrite existe dans la feuille » a trouvé une classe orpheline, supprimée ;
  - **vérifié dans Chromium** : couleurs forcées (émulation `forcedColors: active` : formes lisibles ; un contour sur la pastille en point gênait, retiré), pointeur grossier (6 boutons de puces à 44 px) ;
  - **galerie** : sections « Pastilles de statut et d'état », « Compteurs, clés et avatars », « Puces de filtre », et une ligne de ticket dans les deux densités ; 8 captures dans `docs/refonte-ihm/captures/L11a/` (`composants-<thème>-<mode>-<largeur>.png`), relues : encre clair et sombre 1440 ; les six autres n'ont pas été ouvertes ;
  - **remarque reportée traitée** : `field.border-invalid` et `field.placeholder` mesurés sur `field.bg-readonly` (aucun échec).
- Écarts au plan : aucun. Ambiguïté de la planche : « État : En revue × » est un seul bouton sans dire ce que le clic fait ; choix retenu : libellé = modifier, croix = retirer (à confirmer en revue).
- Décisions : D-18.
- Points à vérifier :
  - lecture seule peu visible en encre sombre (fond ~1,07:1 contre la surface, contour 3,04:1) : reste à trancher avec l'utilisateur en L16 ;
  - avatar sans photo (l'API n'en porte pas) ; nom court en initiales : à confirmer avec les noms réels ;
  - pastille de 12 px dans une ligne de 32 px : à confirmer à la mise en page du tableau (L13a) ;
  - `PLAN.md` laissé non coché (décision de l'agent appelant) ; e2e non relancé (aucun écran touché).
- Tests de l'ancienne suite e2e remplacés : aucun.

## L10, correction 2 : revue de la correction L10 (commit ea38e62)
- Fait (détail : D-17 de `docs/ui-v2/decisions.md`) :
  - **bloquant, lecture seule** : le contour `field.border-disabled` (exempté du contrôle, environ 1,4:1) est abandonné. Un champ en lecture seule garde `field.border` (3:1 sur `field.bg` et `color.bg.surface`) et son texte, et se distingue par son fond : nouveau jeton `field.bg-readonly` (alias de `color.bg.disabled`). Mesuré dans `pairs.json` : `field.fg` en texte, `field.border` et `field.border-focus` en repère, sur le nouveau fond, 2 thèmes x 2 modes : 1 252 mesures, aucun échec ; test et mutation (fond égal au texte ou à la bordure : échec). Test générique dans `ui-v2` : aucun jeton exempté pour cause d'inactif (`pairs.json`) ne style un sélecteur sans `[data-disabled]` ; mutation : retour à `field.border-disabled`, échec ;
  - **2** : couleurs forcées : le point du radio coché et inactif passe en `GrayText` (règle et test) ; le test générique couvre `background` et `background-color` et les sélecteurs `__thumb` et `__track` en plus des pseudo-éléments (il a trouvé un cas : sélecteurs groupés, désormais séparés) ; mutations : règle retirée, 2 échecs ;
  - **3** : `.ath-switch[data-focus-visible] .ath-switch__track { outline-color: Highlight }` en couleurs forcées (test, mutation) ;
  - **4** : les 4 captures compactes sont supprimées. Deux étaient identiques octet pour octet aux captures normales (contraste élevé) ; les deux autres (encre) ne différaient que par du bruit de rendu (écart maximal de 33 sur 255, trois bandes de moins de 10 px de haut). Les contrôles gardent la même hauteur dans les deux densités : la section « Composants dans les deux densités » de chaque capture montre déjà les deux colonnes. Il reste 8 captures (`composants-<thème>-<mode>-<largeur>.png`) ;
  - **5** : le commentaire de `Select.tsx` décrit le mécanisme réel : `pointerdown` écouté sur le document en capture, et l'effet de bord (poser le doigt sur la page pour la faire défiler ferme la liste, le défilement d'un parent aussi).
- Contrôles : `turbo run build lint typecheck test` sur `@athena/tokens-v2` (98 tests), `@athena/web-core` (129), `@athena/ui-v2` (90), `@athena/web-v2` (137) : verts ; `pnpm check` filtré : 35 tâches sur 35 ; `check-external-urls` propre ; `git diff --check` propre.
- Écarts au plan : aucun.
- Points à vérifier : essai de la liste non modale avec VoiceOver iOS et NVDA (avant L12b, reporté sur demande de la revue) ; le fond de lecture seule est un alias de `color.bg.disabled` (à reprendre si un thème veut un fond propre) ; e2e `stub` non relancé.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L10, correction : revue L10 (commit ac92992)
- Fait (détail : D-17 de `docs/ui-v2/decisions.md`) :
  - **bloquant 1** : `data-invalid` est sur la racine `.ath-field` du `Select`, pas sur son bouton ; `field.css` porte `:where(.ath-field[data-invalid]) .ath-select__button.ath-input` (même spécificité qu'un champ : la lecture seule et l'inactif passent après). Test : la racine porte `data-invalid`, le bouton non, et un sélecteur de la règle de bordure d'erreur atteint le bouton (et pas celui d'un sélecteur sans erreur) ; mutation : retour à `.ath-select__button.ath-input[data-invalid]`, le test échoue. Mesuré dans Chromium : bordure rouge sur le sélecteur en erreur. La galerie montre un second sélecteur en erreur (Priorité) ;
  - **bloquant 2** : la liste du `Select` est un `Popover` non modal (`isNonModal`), il n'appelle plus `usePreventScroll`. Test qui simule iOS (plateforme et agent) : aucune balise `<style>` ajoutée, `overflow` de la page intact ; mutation : sans `isNonModal` il échoue. Effet de bord corrigé : un popover non modal ne se ferme plus à l'appui sur une zone non focalisable (aucune cible de blur), le `Select` ferme donc sa liste à tout appui hors du bouton et de la liste (écouteur `pointerdown` à la capture, ouverture contrôlée ; `isOpen` et `defaultOpen` retirés de son type). Tests : `Échap`, choix d'une option, retour du focus au bouton (déjà là), clic sur un autre bouton, clic sur la page (mutation sans l'écouteur : échec). Chromium réel : un clic à l'écart ferme la liste. Reste connu pour L12 : les composants modaux (modale, tiroir) appelleront `usePreventScroll` ;
  - **3** : `:where([data-react-aria-pressable])` dans `base.css` (spécificité nulle), `csp.test.ts` mis à jour ;
  - **4** : `@media (forced-colors: active)` dans `choice.css` pour le point du radio et la pastille de l'interrupteur (mots-clés de couleur du système, `forced-color-adjust: none`) ; deux tests (règles présentes, et tout `::before` ou `::after` rempli d'un fichier a sa règle) ; mutation : bloc retiré, 2 échecs. Vérifié en émulation Chromium `forcedColors: active` : point, pastilles et pistes visibles, états cochés, inactifs et normaux distincts ;
  - **5** : `IconButton` avec info-bulle pose `aria-describedby=""` (l'info-bulle répète le nom accessible ; l'appelant peut poser le sien) ; test qui exige l'absence de l'identifiant de l'info-bulle, mutation : échec ;
  - **6** : galerie : le champ de recherche garde son libellé visible (la note de section dit que le libellé reste visible) ; « Champ verrouillé » en `isReadOnly` (la feuille donne à `.ath-input[readonly]` le contour `field.border-disabled`, texte inchangé : aucun jeton ajouté) ; « règle de gate » remplacé par « Valeur fixée par le projet » ; « 40 px » et « 32 px » avec espace insécable (`nbspUnit`) ; 3 tests de galerie ;
  - **7** : `focus.color` est mesuré sur `listbox.bg`, `listbox.option-bg-hover` et `listbox.option-bg-selected` (`pairs.json`, ajout textuel) : 1 240 mesures, aucun échec ; test et mutation (paires retirées : échec). Le premier test de `csp.test.ts` appelait lui-même `claimInjectedStyles` : il importe désormais l'entrée du paquet après `vi.resetModules()` et contrôle l'effet de bord ;
  - petits ajouts : `turbo.json` de `ui-v2` déclare `build` sans sortie (l'avertissement « no output files » disparaît), README et `csp.ts` mis à jour, captures refaites.
- Contrôles : `turbo run build lint typecheck test` sur `@athena/tokens-v2` (97 tests), `@athena/web-core` (129), `@athena/ui-v2` (86), `@athena/web-v2` (137) : verts ; `check-contrast` : 1 240 mesures, aucun échec ; `check-external-urls` propre ; `git diff --check` propre, fins de ligne LF ; `pnpm check` filtré comme `verify` : 35 tâches sur 35 vertes.
- Écarts au plan : aucun nouveau. Un choix à confirmer : la lecture seule n'a pas de jeton propre (elle réemploie `field.border-disabled`) ; un jeton dédié se décidera avec les formulaires de L12 si le contour ne suffit pas.
- Points à vérifier : popover non modal sur de vrais lecteurs d'écran (la page n'est plus masquée pendant que la liste est ouverte) ; e2e `stub` non relancé (aucun écran de cette correction n'est dans le smoke) ; les 3 fichiers non suivis de la racine ne sont pas à moi.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L10 : Composants, actions et saisie (commit 6c85ebc)
- Fait (détail et justifications : D-17 de `docs/ui-v2/decisions.md`) :
  - **jetons** (`packages/tokens-v2`) : bouton danger (`red.650` dérivé, `solid-hover` et `solid-active` des états bloquants ; en clair le contraste élevé prend `red.750`, `800`, `900` pour tenir 7:1), `size.icon.lg`, `size.icon-stroke`, `size.switch.*`, `layer.popover`, jetons de composant `icon`, `logo`, `choice`, `switch`, `select`, `tooltip`, `listbox` et compléments de `field` ; 19 paires et 2 exemptions dans `contrast/pairs.json`. `check-contrast` : 1 228 mesures, aucun échec ;
  - **`packages/ui-v2`** (nouveau, `@athena/ui-v2`, React Aria Components 1.22.1, Apache-2.0) : `Button` (principal, secondaire, discret, danger ; `md` et `sm`), `ButtonLink`, `IconButton`, `Kbd`, `Tooltip` avec raccourci, `Icon` (43 tracés locaux, grille de 24, trait par jeton), `Logo` (`currentColor`), `TextField`, `TextArea`, `Select`, `Checkbox` (indéterminée), `RadioGroup` et `Radio`, `Switch`. 81 tests (axe sans contraste, clavier, étiquettes, erreurs, états `data-*`, 44 px, densités, garde d'import, CSP) ; README ; `turbo.json` avec les jetons dans le hachage ;
  - **CSP** : la balise `<style>` de `usePress` est réservée par un `<meta id>` (`csp.ts`), règle recopiée dans `base.css`. Preuve par mutation : sans la réservation le smoke e2e sous CSP échoue, avec il passe ; `csp.test.ts` échoue si une autre injection apparaît ;
  - **`apps/web-v2`** : le bouton provisoire de `base.css` est supprimé, `Start`, `SessionGate` et la galerie utilisent `Button` et `ButtonLink` ; galerie : six sections de composants (`Components.tsx`, `parts.tsx`, textes dans `messages.ts`), le test de galerie les exige ; option `--selector` et `--name` pour `scripts/captures.mjs` ;
  - **galerie corrigée** : la grille des icônes se rétractait à une colonne (la pile aligne ses enfants au début : `align-self: stretch` posé) ; les deux densités s'empilent à 390 px (grille propre `gal__samples`, le champ n'est plus tronqué) ;
  - **cibles de 44 px prouvées au pointeur grossier** (Chromium avec `hasTouch` et `isMobile`, `pointer: coarse` vrai) : 53 contrôles de la galerie mesurés, aucun sous 44 px dans les deux densités, options de la liste à 44 px. La mesure a trouvé une case sans libellé large de 16 px : `min-inline-size` ajouté à `.ath-choice` au doigt, avec son test ;
  - **mutations de contrôle** (chacune fait échouer un test, puis restaurée) : `data-disabled` renommé dans la feuille du bouton, `min-block-size` de `target-min` retiré, tracé d'icône hors de la grille de 24, import interdit (`@athena/web-core`) ; contrôle des densités réduit à la première densité (nouveau test) ;
  - **revue L06 traitée** : `contrast-check` compare l'union des jetons de chaque densité, une couleur présente seulement dans une densité suivante est signalée ;
  - 8 captures dans `docs/refonte-ihm/captures/L10/` (`composants-<thème>-<mode>-<largeur>.png`; les captures compactes ont été retirées à la correction 2), relues : encre clair 1440 et 390, encre sombre 1440, contraste élevé clair 1440, contraste élevé sombre 390, compact clair 1440 ; les six autres suivent le même gabarit et n'ont pas été ouvertes.
- Écarts au plan : `pnpm-lock.yaml` touche aussi `@swc/core` et `unplugin-swc` (suffixe `@swc/helpers`, apporté par React Aria) ; les contrôles ne changent pas de hauteur selon la densité (la planche Fondations ne fait varier que la ligne de tableau) ; `PLAN.md` laissé non coché (décision de l'agent appelant).
- Décisions : D-17.
- Points à vérifier :
  - `usePreventScroll` sur iOS : corrigé pour le `Select` dans la correction de la revue L10 (liste non modale) ; les composants modaux de L12 (modale, tiroir) devront l'éviter de même ;
  - favicon : `favicon.ico` répond toujours 404 (hors livrables, ignoré par les e2e) ; le logo existe maintenant, le favicon reste à décider ;
  - navigation de section verticale (Paramètres du projet, Administration, Portefeuille : plus de six entrées) renvoyée à L12 ;
  - e2e `stub` (dernier passage, avant les derniers ajouts de CSS sans effet sur la CSP) : 2 échecs sans lien avec le lot sur cette machine (origine 3000 codée en dur alors que le port 3000 est pris par un autre projet ; message CSP `style-src-elem` absent du Chromium 1248) ; le smoke sous CSP passe sur 3055 ;
  - `Logo-Athena.png`, `PROMPT_REFONTE_IHM_ATHENA.md` et `prompt-ppm-athena-v2.md` à la racine ne sont pas à moi : non ajoutés au commit.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L09, correction : revue L09
- Fait :
  - **bloquant 1** : `e2e/support/api-env.ts` ne lit plus `deploy/dev/.env` à l'import mais dans `apiEnv()`, appelé seulement par la branche `live` (les configurations v1 et v2 l'appellent). Preuve : mode `stub` lancé avec `deploy/dev/.env` renommé (5 passés, 8 ignorés), fichier restauré ;
  - **bloquant 2** : `newestChromium` déplacé dans `tools/ui-v2/chromium.mjs` (regex `/^chromium-\d+$/` rétablie, fichier écrit avec l'outil Write) ; 2 tests sur un dossier factice (ordre numérique, dossiers étrangers ignorés, révision sans exécutable sautée, dossier absent). Mutation `d+` : 2 échecs. Les autres fichiers du lot ont été relus : aucune autre barre oblique inverse perdue ;
  - **bloquant 3** : `apps/web-v2/turbo.json` déclare `deploy/docker/headers.inc` et `deploy/docker/nginx.conf` dans les entrées de `test` ; `apps/api/turbo.json` déclare `tools/check-external-urls.mjs` et `tools/ui-v2/*.mjs` pour les tests des outils. Vérifié par `turbo run test --dry=json` (les fichiers figurent dans le hachage) ;
  - **non bloquants** : points de l'exception des polices échappés (test : un point remplacé par une lettre n'est plus toléré) ; `turbo.build` n'est plus un hôte autorisé partout, seulement dans les fichiers nommés `turbo.json` (test) ; `apps/web-v2/src/nginx.test.ts` (5 tests : `location = /v2`, `/v2/assets/` immuable sans `always`, retour sur `/v2/index.html`, en-têtes inclus, v1 inchangée ; mutation du retour : échec) ; report à L12 de la confirmation de D-04 (`:vue`) noté dans D-16. Mutations des deux exceptions de `check-external-urls` : chacune fait échouer un test ;
  - **régression de mon commit précédent** : l'entrée B-08 de `besoins-api.md` portait « à traiter (optionnel) » et le test `contract.test.ts` refusait ce statut (non relancé après l'ajout) : statut « à traiter », « optionnel » passé dans le besoin ;
  - **décision de l'utilisateur** : `verify` exécute `pnpm check --filter='!@athena/e2e' --filter='!@athena/sdk'` (les paquets ne sont pas touchés). Mesure provisoire, à revoir plus tard, consignée dans `docs/dev/CI.md` et D-16. Le filtre a été contrôlé par `pnpm check ... --dry=json` : les deux paquets sont absents du plan, `@athena/plugin-sdk` y reste, le YAML est relu.
- Contrôles : `turbo run build lint typecheck test` sur `@athena/tokens-v2`, `@athena/web-core`, `@athena/web-v2`, `@athena/api` : 16 tâches sur 16 vertes (web-v2 : 134 tests, api : 949 passés, 7 ignorés) ; `check-external-urls` avec et sans `--dist` ; mode `stub` sans `.env` : 5 passés ; `pnpm check` filtré : plan à 10 paquets sans `@athena/e2e` ni `@athena/sdk` ; `pnpm maquettes` : 10 planches rendues sans requête externe ; listes de tests e2e v1 (79) et v2 (13) chargées. Un premier passage de `@athena/api#test` a échoué pendant que d'autres tests tournaient en parallèle sur la même base ; relancé seul : vert (voir aussi le second passage complet).
- Écarts au plan : aucun. Le défaut de `verify` relevé à L09 est traité par la mesure provisoire ci-dessus (il n'est plus « non traité »).
- Points à vérifier : premier pipeline GitLab (`verify` filtré, `e2e-v2`) ; retirer le filtre quand l'infra d'`@athena/e2e` et le test de `@athena/sdk` seront prêts.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L09 : Déploiement, CI et e2e de la v2
- Fait (détail et mesures : D-16 de `docs/ui-v2/decisions.md`) :
  - **nginx et Dockerfile** : `/v2/` sert `apps/web-v2/dist` avec retour sur son `index.html`, ressources hachées immuables, redirection `/v2` vers `/v2/`. Image `web` construite et contrôlée au `curl` (301, 200, adresse profonde, 404 sans en-tête immuable, v1 inchangée, `nginx -t`). Le Dockerfile de la v1, cassé avant le lot (`@athena/ui` non construit, `docs/user/GUIDE.md` exclu du contexte), est corrigé ;
  - **`check-external-urls`** : couvre `apps/web-v2`, `packages/ui-v2`, `packages/tokens-v2`, `packages/web-core`, `tools/ui-v2` et leurs `dist` ; une exception par fichier (polices Google de `render-maquettes.mjs`) ; 3 tests (`isolated.test.ts`, 12 verts) ; mutations contrôlées ;
  - **e2e** : `e2e/playwright.v2.config.ts` (mode `live`) et `playwright.v2.stub.config.ts` (mode `stub`), `apps/web-v2/prod-headers.ts` (CSP de `headers.inc` sous `vite preview`), `e2e/tests-v2/` (`smoke`, `live`, `flux`, `roles`). Stub : 5 passés, 8 ignorés ; live : 12 sur 12, trois fois. Un `<script>` en ligne dans `index.html` fait échouer le smoke et `check-dist` (critère « une violation CSP volontaire le fait échouer ») ;
  - **CI** : job `e2e-v2` (image Playwright 1.55.1, mode `stub`, `check-external-urls --dist`), YAML analysé, `docs/dev/CI.md` à jour ;
  - **remarques de la revue L01** : `render-maquettes.mjs` (polices attendues par `document.fonts.load`, repli du navigateur limité, `decodeURIComponent` protégé), script racine `pnpm maquettes`, exception de `tools/ui-v2` ; les 10 PNG sont rendus à l'identique ;
  - **remarques reportées traitées** : flux calme mesuré (ouverture 11 ms, premier message 27 067 ms, `resync` 25 à 28 s après reconnexion), besoin B-08 ajouté, délai jugé acceptable (D-16) ; B-04 confirmé sur `finance.dev`, B-05 sur `director.dev`, `pm.dev` porte `athena-pm` et `athena-team-member` (D-06) ; D-14 mis à jour.
- Contrôles : `turbo run build lint typecheck test` sur `@athena/tokens-v2`, `@athena/web-core`, `@athena/web-v2` (12 tâches sur 12) ; `turbo run lint typecheck test` sur tout le dépôt sauf `@athena/e2e` et `@athena/sdk` : 31 tâches sur 31 vertes (api : 945 tests passés, 7 ignorés) ; `check-external-urls` avec et sans `--dist` verts ; fins de ligne des fichiers modifiés en LF (`git diff --check` propre).
- Écarts au plan :
  - **« le job e2e de la CI est vérifié » : vérifié en partie seulement.** Le job `e2e-v2` n'a jamais tourné sur GitLab (pas de runner ici), son YAML est analysé et ses trois commandes passent à la main ; il tourne en mode `stub`, le mode `live` ne tourne que sur le poste de développement ;
  - **défaut antérieur au lot (traité dans la correction : mesure provisoire, filtre de `verify`)** : le job `verify` exécute `pnpm check`, qui inclut `@athena/e2e#test` (Keycloak, MinIO et base requis) et `@athena/sdk#test` (échec antérieur au lot) ; il ne passe pas sur le seul service PostgreSQL. 
  - `PLAN.md` : L09 non cochée (consigne de l'agent lanceur).
- Décisions : D-16 (déploiement, CI, deux modes d'e2e), D-14 mis à jour.
- Points à vérifier :
  - premier pipeline GitLab : `e2e-v2` (image Playwright, installation des dépendances) et `verify` ;
  - L12 : valeurs de `:vue` de la v1 et route index de `/p/:p` (D-04) à confirmer sur la v1 en marche ; une panne de `/v1/appearance` seule et un 404 sur les préférences comptent comme panne (revue L08) ; filtrage du rail pour finance (B-04) et directeur (B-05) ; B-08 à trancher côté API (battement immédiat, optionnel) ;
  - `favicon.ico` : la requête automatique répond 404 jusqu'à L10 (ignorée dans les e2e) ; une `style={}` React ne viole pas la CSP, c'est `lint-v2` qui la garde ;
  - `Logo-Athena.png`, `PROMPT_REFONTE_IHM_ATHENA.md`, `prompt-ppm-athena-v2.md` restent hors du dépôt (non versionnés, hors lot).
- Pièges : `nginx.conf` et `.gitlab-ci.yml` étaient en CRLF dans la copie de travail (l'index est en LF) : convertir en LF avant un remplacement multiligne ; dans l'outil Bash, `$uri` d'un gabarit JS est développé par le shell, utiliser l'outil Write ; une route Playwright inachevée à la fin du test laisse partir la requête vers le serveur (bruit « http proxy error ») : attendre l'écran.
- Infra de développement : Docker en marche (`athena-dev-` postgres, redis, keycloak, minio, openbao, gitlab) ; `global-setup.mjs` retire le TOTP d'`admin.dev`, `global-teardown.mjs` le rétablit ; base jetable `athena_e2e` ; `CHROMIUM_PATH` facultatif.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L08, correction : revue L08
- Fait :
  - **bloquant** : une panne des préférences ne réécrit plus le réglage gardé. `loadAccountSettings` distingue le refus du rôle (403 : la valeur vaut `null`, le thème de l'organisation puis les valeurs par défaut s'appliquent, le résultat est gardé) de la panne (5xx, réseau coupé, réponse illisible : `outage`). En panne, `PreferencesProvider` garde le réglage de `localStorage` appliqué (comme avant la réponse) et n'appelle pas `writeStored`. Tests : refus 403 (préférences et apparence) distinct de la panne, 500, 502, 503, forme inattendue, réseau coupé ; « panne des préférences : le réglage gardé reste appliqué et n'est pas réécrit » (500, 503 de l'apparence, réseau coupé sans réglage gardé : défauts, rien d'écrit) ; le test du refus vérifie aussi l'écriture. Mutation (la panne traitée comme une réponse) : 3 échecs ;
  - `lang` sur chaque nom de langue (WCAG 3.1.2) : l'option de `Choice` porte un `lang` facultatif, que le Profil reprendra pour son sélecteur de langue ; test, mutation contrôlée ;
  - galerie : le « : » du JSX passe par le dictionnaire (`labels.row(densité, hauteur)`), le réglage appliqué et la ligne de tableau écrivent mode et densité en casse de phrase (« Appliqué : Encre, sombre, densité normale. »), clés `rowNormal` et `rowCompact` supprimées ;
  - « Dimensions de la coque » : barres à l'échelle (`inline-size` = le jeton, plus de `min(…, 100%)`), zone qui défile horizontalement (`role="group"` nommé, focalisable au clavier), note de section mise à jour ; recapturées et relues : tiroir (480), palette (640) et tiroir maximal (720) se distinguent ; test sur le CSS.
- Écarts au plan : aucun.
- Décisions : D-15 complétée (refus et panne, `lang`).
- Points à vérifier :
  - « 3 thèmes » = clair, sombre et contraste élevé, couverts par `encre` et `encre-contraste` en deux modes (réponse de l'utilisateur à Q5) : ce n'est plus un écart à confirmer ;
  - cibles de 44 px des cases et boutons radio : reportées en L10 (composants) ;
  - une panne de l'apparence seule (préférences lues) garde aussi le réglage gardé : tant que l'une des deux réponses manque, rien n'est réécrit.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L08 : Application `apps/web-v2`
- Fait :
  - **application** : Vite 6.4.5, React 18.3.1, react-router-dom 7.18.5, `@athena/web-core`. `base` `/v2/` (`ATHENA_BASE`), `basename` du routeur tiré de `BASE_URL`, proxy `/auth` `/v1` `/healthz` vers `ATHENA_API`, `assetsInlineLimit: 0` (CSP), polices locales (`@athena/tokens-v2/fonts.css`), `tsconfig` qui inclut `vite.config.ts` et `vitest.config.ts`, entrées de `test` dans `turbo.json` (`docs/ui-v2/*.md`, `openapi.json`, realm Keycloak) ;
  - **thèmes** (`src/preferences/`, `public/theme-boot.js`) : préférences du compte, thème par défaut et thèmes autorisés de l'organisation, mode système suivi en direct, densité, dernier réglage gardé dans `localStorage`, aucun flash (script de démarrage comparé à `model.ts` par `boot.test.ts`), changement sans rechargement ;
  - **langues** : `fr.ts` et `en.ts`, parité imposée par le type `Dictionary` ; tests de vocabulaire (ADR-0003) et de texte en dur ;
  - **session** : `SessionGate` (renvoi vers `/auth/login?returnTo=` avec le préfixe, panne, 429 avec « Réessayer »), `leaveTo` isolé pour les tests, écran de démarrage provisoire ;
  - **galerie** `/_galerie` (développement seulement, absente de `dist`), `scripts/check-dist.mjs` (CSP) branché sur `build`, `scripts/captures.mjs` : 8 captures dans `docs/refonte-ihm/captures/L08/` (encre et encre-contraste, clair et sombre, 1440 et 390), lues, fidèles aux jetons, aucune requête externe ni erreur de console ;
  - **remarques de revue traitées** : garde d'import de `apps/web-v2` (`guard.test.ts`) ; `useFeature` pendant le chargement (règle 7 : inactif tant que la liste est inconnue ou illisible, `useFeatureState` et état d'erreur, `packages/web-core/src/features.ts` et son test, D-15) ; cibles de 44 px (`base.css`, `base.css.test.ts`) ; `contract.test.ts` : rôles de chaque profil comparés à l'écran d'arrivée de chaque tâche, toute touche citée déclarée (`Ctrl+K` ajouté aux raccourcis, nouveau tableau « Touches du système » dans `parcours.md`) ; correction hors paquet de `lint-v2` (`no-primitive-read` refusait `import '@athena/tokens-v2/tokens.css'`) et son test ;
  - tests ajoutés : `guard`, `router`, `SessionGate` (7, dont anonyme, panne, 429 et galerie sans session), `base.css`, `contract` (+2), `features` (8 au lieu de 5) ; D-15 dans `decisions.md` ; `README.md` du paquet ;
  - `turbo run build lint typecheck test` sur `@athena/tokens-v2`, `@athena/web-core` et `@athena/web-v2` : 12 tâches sur 12 vertes (web-v2 : 113 tests, web-core : 129). Mutations contrôlées, chacune fait échouer un test : import `@athena/ui` dans `Start.tsx`, redirection anonyme sans l'adresse de retour, bloc `pointer: coarse` retiré, densité par défaut de `theme-boot.js`, mot interdit dans `fr.ts`, texte en dur dans `Start.tsx`, `useFeature` actif pendant le chargement, `Ctrl+K` non déclaré, touche `Échap` citée, rôle du profil Finance changé, touche du système retirée.
- Écarts au plan :
  - « 3 thèmes » (critère de la galerie) : clair, sombre et contraste élevé, soit `encre` et `encre-contraste` en deux modes (réponse de l'utilisateur à Q5) ; la galerie et les captures couvrent ces 4 contextes ;
  - `comfortable` lu comme `normal` (C10) ; vocabulaire et galerie : les textes de la galerie sont hors du dictionnaire de production (`gallery/messages.ts`) ;
  - Vitest ne reprend pas la `base` de Vite : `src/test-setup.ts` pose `BASE_URL` à `/v2/`.
- Décisions : D-15.
- Points à vérifier :
  - non faisables sans infra de développement, renvoyés : confirmation par e2e des valeurs de `:vue` de la v1 (D-04), comptes réels pour B-04 (finance seul) et B-05 (directeur), `pm` sans `team-member` (L09 et L12) ;
  - `setWriteActivity` non branché (pas d'indicateur de travail avant la coque, L12) ; favicon absent (le logo vient en L10) ; `prefers-contrast: more` non lu (hors plan) ;
  - la coque (L12) doit lire `useFeatureState` : rail en attente pendant le chargement, erreur avec « Réessayer », route de module qui attend avant d'afficher « introuvable » ;
  - le test `lint-v2` de `tokens-v2` (« code de la v2 conforme ») est vert depuis la correction de la galerie ;
  - `check-external-urls` ne couvre pas encore `apps/web-v2` ni `packages/web-core` (L09).
- Pièges rencontrés :
  - `style` : lint-v2 exige un objet littéral de propriétés `--x` (`style={{ '--x': … } as CSSProperties}`), pas `style={vars({…})}` ;
  - Vite remplace mal `%BASE_URL%` pour un script classique : `index.html` référence `/theme-boot.js`, Vite ajoute le préfixe ;
  - les polices en `data:` (seuil d'inlining) violeraient `font-src 'self'` : `assetsInlineLimit: 0` ;
  - le dictionnaire de la galerie dans le paquet principal l'aurait embarquée en production ;
  - jsdom remplace `URL` (lire un fichier avec `import.meta.dirname`) et ne laisse pas simuler `location.assign` (d'où `leaveTo`) ;
  - dans l'outil Bash, un heredoc contenant des apostrophes casse : écrire ces fichiers avec l'outil Write.
- Tests de l'ancienne suite e2e remplacés : aucun.

## Remarques reportées
- Pour L16, à corriger avant la présentation (revue L15c) : écart d'au moins 2 px entre l'anneau de cellule et le texte en encre-contraste, avec test (`table.css` l. 158-165) ; marge droite des barres couchées mesurée comme `valueAxisWidth` au lieu de `labelSize * 2` (`chart-option.ts` l. 307) ; `useTriggerToggle` (`dismiss.ts`) limité au bouton principal, `onOpenChange(false)` appelé par le `Select`, test au doigt ; test de `F6` avec un tiroir et une modale empilés (`Layer.tsx`) ; nom calculé du lien de `KpiCard` testé dans jsdom ; piles d'erreurs non rattrapées dans `Menu.test.tsx`.
- ~~Pour la reprise avant L16 (revues L15b) : résumé lu par le lecteur d'écran calculé sur la prop `horizontal` et non sur `layoutOf` (barres couchées à 390 px annoncées debout) ; jeton dédié (`chart.plot-inset` vers un `gap.*`) au lieu de `chart.symbol-size` pour les marges, l'écart des étiquettes et le seuil de `layoutOf` ; test du redimensionnement en cours de vie (`ResizeObserver` inerte dans `test-setup.ts`) et capture à environ 768 px (étiquettes à la ligne) ; largeur de l'axe des valeurs estimée à `labelSize * 4` (valeurs longues) ; bruit « Not implemented: navigation » de jsdom dans `Chart.test.tsx`.~~ Traité en L15c (a34470a, 35c33e1).
- Pour L16 (revues L15b) : faire valider le graphique (aucune planche ECharts) : palette de « Avancement par tracker » face à Main (Validé en bleu, contre vert, piste grise et totaux à droite), grille et axes épais en contraste élevé, barre d'outils sur sa propre rangée ; lignes et texte du SVG en couleurs forcées sur fond sombre à vérifier.
- ~~Pour la reprise avant L16 (revues L15a) : tests axe de la galerie par section (`it.each`, délai par défaut ; garder 30 s seulement comme filet) ; alphabet du test « avec et sans mémoire » de `markdown-model` étendu à U+2028, U+2029 et `~~~` ; option `memo` marquée interne ; noter dans D-27 les deux écarts à CommonMark (emphase fermée avec l'ouverture la plus lointaine, code en ligne abandonné quand la fermeture est suivie d'un accent grave).~~ Traité en L15c (71644c7).
- Pour L16 (revue L15a) : vérifier dans un tiroir que la liste de suggestions de l'éditeur n'est pas rognée par un parent en `overflow` (la capture actuelle coupe la 2e option et recouvre l'aide du champ) ; faire valider l'éditeur et le mini-graphe (aucune planche), le sens de lecture des flèches et la liste sous la zone de texte plutôt que sous le curseur.
- ~~Pour la reprise avant L16 (revue L14b) : bouton du calendrier en bascule comme `Select`, `MenuButton` et `Popover` (ou corriger la phrase de `keepOpenForTrigger` dans `dismiss.ts` ; test `DatePicker.test.tsx` l. 184) ; `errorContent` ne renvoie `messages.unavailable` que pour une date refusée, sinon `validation.validationErrors` ; option `firstDayOfWeek` reliée à `WorkingCalendar` ; paire `ui` de `datefield.segment-bg-focus` contre `field.bg` ; en-têtes de jours en `weekdayStyle="short"` (mardi et mercredi distincts).~~ Traité en L15c (bb2c1aa, 0a48de1).
- Pour L16 (revue L14b) : faire valider le sélecteur de dates et l'état en pause du chronomètre (aucune planche, dérivés des motifs).
- ~~Pour la reprise avant L16 (revue correction L14a) : règle `forced-colors` de `.ath-command__type` en double dans `command.css` ; commentaire d'en-tête de `command.css` à mettre à jour (`:focus-within`, modalité lue à l'ouverture) ; `CommandPanel` posé dans une page ne lit la modalité qu'au montage (survol puis Tab : pas d'anneau) : suivre `isFocusVisible` en continu ; `command.mark-bg-selected` pointe vers un jeton de texte, et `mark-fg-selected` sans `$description`.~~ Traité en L15c (a119f46).
- Pour L16 (revues L14a) : faire valider le surlignage inversé sur la ligne choisie (boîte claire en sombre ; garder le surlignage ordinaire en sombre si sa paire tient), l'anneau en plus du fond de la ligne choisie, les libellés à la ligne au lieu d'être coupés, la légende des touches cachée au doigt, l'action « Créer une anomalie… » surlignée.
- ~~Pour la reprise avant L16 (revue correction L13b) : dans PROGRESS, « correction ci-dessous » de l'entrée L13b devient « ci-dessus » et « 12 liens… un par groupe » devient 8 groupes ; commentaire « trois cartes » de `Gallery.test.tsx` à aligner sur `4 + 2 + 6` ; erreur explicite (et non `TypeError`) quand `DashboardCard` reçoit une carte sans `source` depuis du JS ; nom accessible de `KpiCard` quand elle est un lien (jauge comprise, « 87 % » lu deux fois) à essayer au lecteur d'écran.~~ Traité en L15c (a119f46) ; l'essai de `KpiCard` au lecteur d'écran est renvoyé à L16 (impossible ici).
- Pour L17 (revues L13b) : lien en pied de carte (« Tout le flux d'activité », planche Main) ; sous-titre, action et pastille de nombre dans l'en-tête de carte (planche MonTravail) ; variante de `Gauge` avec état sans valeur écrite (« 87 % » affiché deux fois dans la carte de couverture) ; avis partiel sur une ligne, pictogramme devant le texte, avec la mise en page des états et la détection réseau.
- ~~Pour la reprise avant L16 (revue correction 2 L13a) : `Échap` du tableau (bulle et sélection) doit appeler `stopPropagation` pour ne pas fermer la modale ou le tiroir qui le contient (`useOverlay` ignore `defaultPrevented`) ; test avec un tableau dans une `Modal` ; regarder à l'écran les champs en encre sombre avec la bordure #7C859A.~~ Traité en L15c (a119f46, capture des champs sombres relue : bordure bien visible).
- Pour la reprise avant L16 (revue L13a) : anneau de focus de la cellule qui touche le texte en couleurs forcées ; à faire valider en L16 : tendance du Portefeuille en ▼/▲ teintés et « = stable » (planche), alignement à droite de « Liens », pied du tableau absent de la planche Portefeuille. **L15c :** l'anneau de focus de la cellule ne touche plus le texte (marge de cellule `table.cell-padding-x`, 35c33e1, capture relue) ; reste à faire valider en L16 : tendance du Portefeuille, alignement de « Liens », pied du tableau.
- ~~Pour la reprise avant L16 (revue correction L12b) : `F6` vers les toasts à essayer dans Chromium (superposition avec le gestionnaire de repères de React Aria, retour au panneau par `F6`/`Maj F6`, viser la région des toasts nommément) ; remettre au moins une capture relue en couleurs forcées de la modale et du tiroir.~~ Traité en L15c (35c33e1) : `F6` et `Maj F6` rendent le focus au panneau, essayé dans Chromium ; captures forcées de la modale et du tiroir relues.
- ~~Pour la reprise avant L16 (revue L12b) : bouton « + Vue » au même ton discret que les onglets inactifs (planche Tracker) ; taille de cible du chevron du fil d'Ariane au pointeur fin (WCAG 2.5.8, 24 px).~~ Traité en L15c (a721c0c).
- Règle des captures (orchestrateur, 2026-11-24) : ne versionner que les captures relues par l'agent ; les autres se produisent à la demande.
- ~~Pour la reprise avant L16 (revue correction L12a) : remonter le commentaire de `assertNoDangerChoice` au-dessus de celui de `MenuButton` ; interdire `tone: 'danger'` en mode choix par le type plutôt que par une exception au rendu ; refaire les captures en couleurs forcées (onglets, bascule, navigation) et tester l'anneau de la navigation de section.~~ Traité en L15c (bb2c1aa, a721c0c, 35c33e1).
- ~~Pour la reprise avant L16 (revue L12a) : bascule du `Select` (un appui sur le bouton ouvert le referme puis le rouvre) ; compteur des onglets au même poids que le libellé et « · plugin » à la taille du libellé en teinte atténuée (planche Ticket) ; `aria-haspopup` posé par `Popover` sur son déclencheur ; test du nom calculé de `menuLabel` ; vérifier en couleurs forcées une entrée de menu à raccourci au focus.~~ Traité en L15c (bb2c1aa, a721c0c, 35c33e1).
- ~~Pour la reprise avant L16 (revue L11c) : test de bundle qui refuse la table `resolved` (`--ath-`) dans le JS d'une entrée de production (`apps/web-v2/src/preferences/model.ts` importe la racine de tokens-v2) ; `Object.freeze` sur `TIMING` ; test de l'intervalle entre parts en couleurs forcées ; espaces insécables autour des guillemets français dans les textes (toast coupé à 390 px).~~ Traité en L15c (b00e015).
- Pour L16 (revue L11c) : gris `gray` et `slate` presque identiques dans la barre et la légende ; palette de couleurs forcées à vérifier sur de vrais thèmes de contraste Windows.
- ~~Pour L11c (revue correction L11b)~~ traité en L11c (voir l'entrée L11c).
- Pour L16 (revue L11b) : faire valider l'anneau et la jauge en teinte de jugement (orange « à risque » à 87 % pour 95 %, planches en vert), l'intervalle entre parts de la barre empilée et la légende sous les barres (planche Main : en haut à droite).
- Pour L17/L18 (revue L11b) : monter la région des toasts dans la coque ; surveiller `UNSTABLE_Toast*` de React Aria et le wrapper `display: contents` ; essai réel NVDA et VoiceOver de l'annonce du toast.
- ~~Pour L11b (revue L11a)~~ traité en L11b (voir l'entrée L11b).
- Pour L13a (revue L11a) : libellés tronqués des puces et pastilles sans texte complet visible.
- Décision de l'utilisateur (2026-11-24, D-18) : puce de filtre en deux boutons confirmée (libellé = modifier, croix = retirer).
- ~~Pour L11a (revue correction 2 L10)~~ traité en L11a pour la mesure (`field.border-invalid`, `field.placeholder` sur `field.bg-readonly`, aucun échec) ; reste la lecture seule peu visible en encre sombre, à trancher avec l'utilisateur en L16.
- Pour L12b (revue correction L10) : essai réel VoiceOver iOS et NVDA de la liste non modale du `Select` (le reste de la page n'est plus masqué aux lecteurs d'écran) ; la modale et le tiroir rencontreront le même `usePreventScroll`.
- Au premier pipeline GitLab (revue L10) : confirmer vert sur l'image Playwright 1.55.1 le test `smoke.spec.ts` (l. 76) qui attend `style-src-elem` (absent des messages du Chromium local) ; sur le poste, l'origine 3000 est prise par un autre projet.
- Au premier pipeline GitLab (revue L09) : confirmer que `e2e-v2` et `verify` filtré tournent ; `@athena/api#test` (`isolated.test.ts`) parcourt des sources v2 hors de ses entrées turbo (rattrapé par `check-external-urls` dans `e2e-v2`).
- Pour L17 (revue correction L08 ; anciennement « L12 », renuméroté par l'orchestrateur) : une panne de `/v1/appearance` seule fait ignorer des préférences bien lues ; un 404 sur les préférences compte comme panne : revoir avec B-04/B-05 sur les comptes réels.
- Pour L10 (revue L08) : appliquer explicitement les cibles de 44 px (`pointer: coarse`) aux cases, radios et options ; la galerie sert de référence.
- Pour L09 (revue correction L07) : mesurer en e2e le délai de `resync` après reconnexion sur flux calme (25 à 28 s) ; si gênant, confirmation côté client après un court délai sans `error`, ou battement à l'ouverture côté API (`besoins-api.md`).
- ~~Pour L08 (revue L07)~~ traité en L08 : `apps/web-v2/turbo.json` — déclarer en entrées de `test` les fichiers lus par `contract.test.ts` et `inventory.test.ts` (`docs/ui-v2/*.md`, `docs/api/openapi.json`) ; décider si `useFeature` masque l'entrée pendant le chargement (règle 7 du plan) et le noter dans `decisions.md` ; garde d'import propre à `apps/web-v2`.
- Pour L10 (revue L07) : garde d'import propre à `packages/ui-v2`.
- Pour L18 (orchestrateur) : rôle `finance` seul (B-04) refusé sur le flux SSE : la cloche ne s'abonne pas pour ce rôle.
- Pour L10 (revue L06) : `packages/ui-v2` déclare `@athena/tokens-v2` et ses entrées de hash dans un `turbo.json` de paquet ; le contrôle des densités doit aussi comparer les couleurs absentes de la première densité.
- ~~Pour L06 (revue L05)~~ traité en L06 : garder la paire `border.field` sur `bg-hover` en sombre (3,04:1) dans le contrôle ; unifier l'écriture des fichiers de jetons (`surfaces.json` reformaté, `controls.json` compact).
- ~~Pour L08 (revue L05)~~ traité en L08 : cibles de 44 px — `size.target-min` n'est utilisé par aucun composant ; bloc `pointer: coarse` ou règle écrite.
- Pour L16 (revue L05) : faire valider par l'utilisateur la casse des étiquettes (`font.transform.label` = `uppercase`), les demi-pas d'espacement 2/6/10/14/18, les fusions de valeurs et `text.subtle`, et les 7 teintes de statut dérivées.
- ~~Pour L08 (revue correction L04)~~ traité en L08 : `contract.test.ts` — vérifier que les rôles de chaque profil recoupent ceux de la section d'arrivée de chaque tâche (`urls.md`) ; déclarer `Ctrl+K` dans le tableau « Raccourcis » et contrôler toutes les touches citées, pas seulement en début d'étape.
- Pour L20 (revue correction L04) : WCAG 2.1.4 — 13 raccourcis d'une seule touche : les rendre désactivables ou remappables dans les préférences, et inactifs quand le focus est dans un champ de saisie.
- Écart au plan accepté par l'utilisateur : 8 profils au lieu de 6 (D-09).
- ~~Revue L04 (non bloquant)~~ traité dans le commit de correction de L04 : `?tab=` étendu à Rapports, Avancement et Portefeuille ; écrans « Aide », « Fiche projet imprimable » et « Page introuvable » dans `screens.ts`, colonne Écran des routes testée ; objectifs 1, 3 et 4 remesurés (voir l'entrée « L04, correction ») ; regex d'adresse sans accents, rôles du rail global comparés à l'inventaire, entrée Paramètres sans module ; `ROLE_ORDER` défini une seule fois, `inventory.test.ts` conforme à Prettier ; Administration réservée à `athena-admin` (D-10).
- ~~Pour L04 (revue L03)~~ traité en L04 : (1) compléter les trous de rôles `pm` (`Integrations_listRules`, `ProjectTemplate_status`, `Core_listProjects`, `ProjectOverview_overviewOf/modules/activity`, notifications, favoris ; `finance` seul ; préférences `director`) et les inscrire dans `besoins-api.md` ; (2) archivage des notifications absent de l'API : corriger la ligne `Notify_list` et l'inscrire dans `besoins-api.md` ; (3) compléter la liste des sections du Portefeuille dans « Lecture » ; (4) citer tous les écrans lecteurs de `Lifecycle_config` ; (5) réécrire D-03 sans `PENDING`, et ajouter au test le contrôle des sections par écran une fois `parcours.md`/`urls.md` fixés.
- Pour L39 (revue L04, rattachée par la revue de L06) : boîte de réception sans archivage ni pagination au-delà de 200 (B-06) : afficher le plafond, ne pas proposer « Archiver ».
- Pour L17 et L21 (revue L04, renvoyé par L08 ; anciennement « L12 », renuméroté par l'orchestrateur) : confirmer par les e2e les valeurs de `:vue` que la v1 acceptait (D-04), la route index de `/p/:p` et le comportement de l'accueil ; vérifier sur les comptes réels les trous du rôle finance seul (B-04) et du directeur (B-05) avant de filtrer le rail ; le chef de projet n'est plus concerné (D-06).
- Pour L12a (revue L04) : sections nommées par des noms de travail (`urls.md`) ; Paramètres du projet (15 sections), Administration (17) et Portefeuille (16) dépassent six entrées : prévoir une navigation de section verticale groupée, pas des onglets. Équipes vit désormais dans Capacité (D-10).
- ~~Pour L03 (revue L02)~~ traité en L03 : `inventory.test.ts` — exiger que tout rôle de `x-athena-roles` soit dans `ROLE_ORDER` ; figer le nombre d'opérations en attente (ou corriger D-03) ; supprimer le test redondant et remplacer `screen.length > 10` par un contrôle de préfixe du glossaire.
- ~~Pour L04 (revue L02)~~ traité en L04 : rattacher à une entrée du rail les écrans « Versions », « Page du sprint », « Barre de vues du projet », « Vue Arbre du tracker » de l'inventaire.
- ~~Pour L09 et L12 (revue L02)~~ sans objet : `vitest.config.ts` fait en L08 ; le chef de projet a toujours `athena-team-member` (D-06).
- Pour L09 (revue L01) : `tools/ui-v2/render-maquettes.mjs` — attendre les polices avec `document.fonts.load` après rendu ; repli de `launch()` limité à l'absence du navigateur et chemins Linux/macOS ; exception commentée (ou cible) dans `check-external-urls` pour `tools/ui-v2` ; script `pnpm maquettes` à la racine ; `decodeURIComponent` protégé.

## L07, correction : revue L07
- Fait :
  - **bloquant** : `place.test.ts` lit `docs/ui-v2/urls.md`, hors du hash turbo. `packages/web-core/turbo.json` déclare une tâche `test` avec les entrées `$TURBO_DEFAULT$` et `$TURBO_ROOT$/docs/ui-v2/urls.md` ; contrôlé par `turbo run test --filter=@athena/web-core --dry=json` (le fichier figure dans les entrées de `@athena/web-core#test`) ;
  - flux SSE : un `error` qui porte des données (refus envoyé dans le flux, quota de 3) est traité comme un refus : `drop()` puis `scheduleRetry()` avec attente croissante, même si le navigateur dit que le flux est encore ouvert. `open` ne remet plus le compteur d'essais à zéro et n'émet plus `resync` : le premier message réel (battement compris) le fait, et une rouverture par le navigateur doit se confirmer à son tour (`confirmed` remis à faux sur `error`) ;
  - `upload()` traite le 429 comme `send()` (`RateLimitedError`, message du serveur, `Retry-After`) par une fonction commune `rateLimited` ;
  - `project-role.ts` : `encodeURIComponent` sur la clé du projet ;
  - `guard.test.ts` : imports dynamiques avec gabarit (`` import(`…`) ``) lus comme les autres ; tout `import(…)` ou `require(…)` dont l'argument n'est pas une chaîne fixe (gabarit avec `${…}`, variable, concaténation) est refusé ;
  - 126 tests (5 de plus). Mutations contrôlées : refus avec données ignoré (3 échecs), compteur remis à zéro à l'ouverture (2), `upload` sans 429, clé non encodée, `import(`…`)` dans une source : chacune fait échouer un test ; build, lint et typecheck verts.
- Écarts au plan : aucun.
- Décisions : D-14 inchangée (le comportement du flux est celui décrit, précisé ci-dessus).
- Points à vérifier :
  - `resync` attend désormais un message réel : sur un flux calme il peut arriver jusqu'à 28 s après la réouverture (battement du serveur toutes les 25 s au plus) ; l'état `open` est en revanche posé dès l'ouverture ;
  - un refus du serveur dans le flux (403 avant ouverture, `error` avec données après) suit le même chemin de reprise, bornée à 30 s : voir le point « flux refusé » de L07 pour les rôles sans accès au flux ;
  - hors lot, déjà reportés : entrées turbo de `apps/web-v2`, choix de `useFeature` pendant le chargement (L08), gardes d'import de web-v2 et ui-v2 (L08, L10).
- Tests de l'ancienne suite e2e remplacés : aucun.

## L07 : Logique partagée `packages/web-core` (T-0283)
- Fait :
  - paquet `@athena/web-core` : `api` (client, session, CSRF, écritures identiques fusionnées, 401 et 429, envoi de fichier, types de l'API), `roles`, `project-role`, `features`, `visibility`, `protection`, `filter-query`, `duration`, `schedule`, `create-target`, `place` (`placeOf`), `origin`, `ticket-events`, plus `messages` (FR et EN) et le flux SSE (`event-stream`, `stream-hooks`). `react` est la seule dépendance paire ; build `tsc` vers `dist/`, `lint` = Prettier puis lint-v2, `turbo.json` du paquet ajoutant les jetons au hash du lint (24 fichiers de `tokens-v2` dans le hash, contrôlé par `--dry=json`) ;
  - coupures : `writeActivity` devient `setWriteActivity` (rappel injecté), `Layout` devient `TrackerLayout` (écrit d'après `LayoutSchema` de l'API), `placeOf` réécrit d'après `urls.md` avec un `basename` pour `/v2`, `origin` sans routeur, `ticket-events` branché sur le flux partagé ;
  - flux SSE unique : une connexion pour la fenêtre, abonnements par type (`notification`, `unread`, `ticket`), ouverture au premier abonné et fermeture au dernier, reconnexion (1 s doublée jusqu'à 30 s, 20 % de hasard), chien de garde de 60 s, `resync` après reconnexion, état observable ;
  - messages d'erreur métier repris de `errors` et `steer.roleNames` de `i18n.ts`, en français et en anglais, mêmes clés imposées par le type, et ceux qui étaient écrits dans `api.ts` ;
  - 121 tests dans 15 fichiers, dont `guard.test.ts` (aucun import de `@athena/ui*`, `@athena/web*`, `@nuance/*`, du routeur, aucun chemin relatif vers `apps/web*` ou `packages/ui*`, aucune dépendance déclarée) et `place.test.ts` qui relit les tableaux « Routes » et « Redirections » de `urls.md` (chaque adresse d'un projet, avec ou sans tracker). Mutations contrôlées : import `@athena/ui` (guard), tracker de `/t/` retiré, `resync` supprimé, fusion des écritures identiques supprimée : chacune fait échouer un test. Deux mutations survivantes (condition redondante dans `placeOf`, plafond redondant de l'attente) ont été supprimées du code ;
  - D-14 dans `decisions.md` ; `README.md` du paquet.
- Écarts au plan :
  - `ROW_HEIGHT`, `HEAD_HEIGHT`, `DAY_WIDTH` du planning supprimés : `axisOf(tasks, dayWidth)`, `visibleWindow(…, rowHeight)` et `Axis.dayWidth` reçoivent des pixels de l'appelant (règle « aucune valeur en dur ») ;
  - `primaryRole` ajoute `athena-finance` (le rôle retombait sur « Membre d'équipe », alors que D-09 en fait un profil) : modification de comportement par rapport à la copie ;
  - `useOrigin` non repris (il lisait le routeur) ; `publishTicketChange` supprimé ;
  - `hooks.ts` et `status.ts` (cités par le constat C7 mais absents des livrables de L07) non repris : `useFailure` lit un toast de `@athena/ui`, `status.ts` des types de teinte de `@athena/ui`. `useBusy` est un crochet d'écran. À poser avec les composants (L10) ; `errorMessage(error)` est fourni ;
  - `pnpm-lock.yaml` : ajout de l'importateur `packages/web-core` seulement.
- Décisions : D-14.
- Points à vérifier :
  - lecture des tests de l'ancienne suite pour les seuls modules repris : `lib/filter-query.test.ts` (copié), `lib/ticket-events.test.tsx` (réécrit, le flux a changé), `project-role.test.tsx` et `features.test.tsx` (seules les parties de crochets, la moitié « pages » de `project-role.test.tsx` a été survolée et ignorée) ; aucun fichier de `pages/` ou `components/` ouvert ;
  - **flux refusé (403)** : `Notify_stream` est réservé à `team-member`, `admin` et `qa` ; un compte `pm` sans `athena-team-member` ou un compte `finance` seul (B-03, B-04) reçoit 403 et `EventSource` ne dit pas pourquoi : le gestionnaire réessaie toutes les 30 s sans fin. L'écran de la cloche (L08 et suivants) devrait ne pas s'abonner pour ces rôles, ou B-03 et B-04 être réglés côté API ;
  - **un ticket n'a pas de tracker dans son adresse** (`/p/:p/a/:clé`) : la cible de création y est le projet. Si l'on veut le tracker du ticket ouvert, il vient de l'API, pas de `placeOf` ;
  - `createTarget` et `placeOf` reçoivent l'adresse du routeur (sans préfixe) ; avec `window.location.pathname`, passer `basename` (`/v2`) ;
  - `loginUrl(returnTo)` attend l'adresse complète, préfixe compris (`/v2/...`) ; le BFF la renvoie telle quelle (urls.md) ;
  - le guard d'import n'existe que dans `web-core` : `apps/web-v2` (L08) et `packages/ui-v2` (L10) devront avoir le leur (« la v2 n'importe jamais `apps/web` ni `packages/ui*` ») ;
  - `check-external-urls` ne couvre pas encore `packages/web-core` (L09, à ajouter à la liste) ; contrôle à la main : aucune adresse externe ;
  - `turbo run build lint typecheck test --filter=@athena/web-core --filter=@athena/web-v2 --filter=@athena/tokens-v2` : 12 tâches sur 12 vertes ; `test` complet du dépôt non relancé (échecs préexistants, voir L01) ;
  - le flux n'est pas testé contre le vrai serveur (pas d'infra de développement lancée) : le comportement du navigateur (rouverture seule, `readyState`) est simulé ; à confirmer par l'e2e de L09 ou L14.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L06, correction : revue L06
- Fait :
  - **bloquant** : le lint de `apps/web-v2` était mis en cache par turbo sans dépendre de `tokens-v2` (aucun fichier du paquet dans le hash). `@athena/tokens-v2` est déclaré en devDependency (`workspace:*`, `pnpm-lock.yaml` : l'importateur `apps/web-v2` seulement) et `apps/web-v2/turbo.json` ajoute `tokens/`, `scripts/` et `package.json` du paquet aux entrées de `lint` (la dépendance seule n'y suffit pas : `lint` n'a pas de `dependsOn`). Vérifié par `turbo run lint --filter=@athena/web-v2 --dry=json` : 24 fichiers de `tokens-v2` dans le hash, et le hash change quand un fichier de jeton change (puis revient à l'identique) ;
  - palette de données du contraste élevé clair : `color.bg.canvas` ajouté aux paires de la palette (et de la valeur « à faire »), les 8 teintes (sauf 6, 7) refaites à 4,55:1 au moins sur `#FFFFFF` et `#F5F6F8` (avant : 4,26 à 4,29:1 sur le fond de page). Script `dataviz` sur les deux surfaces : CVD 8,1 pour 8 requis, vision normale 15,8 pour 15 requis, tout passe. Les autres thèmes tenaient déjà ;
  - `contrast-check.mjs` : une couleur qui change avec la densité est une erreur (les deux densités sont comparées) ; test de mutation ;
  - README, « lint-v2 » : liste des trous connus (style du DOM par `el['style']`, `Object.assign`, `cssText +=` ; nombres sans unité ; HTML limité à `style` ; syntaxe de média par intervalle, qui est lue ; chaînes ; feuilles importées), tests de la syntaxe par intervalle ;
  - la remarque « Pour L06 (revue L04) » (boîte de réception, B-06) est réattribuée à L39 ;
  - chiffres mis à jour : 255 paires par contexte, 1 020 mesures, 94 tests dans le paquet.
- Écarts au plan : aucun.
- Décisions : D-13 mis à jour (palette, densité, cache turbo).
- Points à vérifier :
  - le lint de `packages/ui-v2` (L10) devra de même déclarer `@athena/tokens-v2` et ajouter ses entrées de hash dans un `turbo.json` de paquet ;
  - `turbo run build lint typecheck test` sur `@athena/tokens-v2` et `@athena/web-v2` : 8 tâches sur 8 vertes.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L06 : Contraste élevé, contrôle des contrastes, lint-v2
- Fait :
  - thème `encre-contraste` (clair et sombre, densités normale et compacte) : texte à 7:1, repères et bordures à 4,5:1, filets à 3:1, filet de 2 px et anneau de focus de 3 px ; primitives ajoutées dans `tokens/primitives/color-contrast.json` (toutes « Dérivé ») ; palette de données validée avec le script `dataviz` (clair CVD 8,1 et vision normale 15,8 ; sombre 8,4 et 19,3) ;
  - contrôle des contrastes : `contrast/pairs.json` (paires par chemin de jeton, niveaux AA et AAA par thème) et `scripts/check-contrast.mjs` : 1 020 mesures (255 paires, 2 thèmes, 2 modes), 12 teintes, 5 états, palette de données, focus, composants ; échoue aussi sur un jeton de couleur sans paire ni exemption, une paire vers un jeton absent ou translucide, un thème sans niveau ;
  - corrections de `encre` : les trois paires sous 3:1 de L05 sont traitées (trait « à risque » clair `amber.650`, valeur « à faire » `neutral.350` et `neutral.375`), le test qui les figeait est supprimé ; `border.field` sur `bg.hover` en sombre (3,04:1) est une paire déclarée ;
  - lint-v2 (`scripts/lint-v2.mjs`) : couleur, taille et durée littérales, `style` hors propriétés personnalisées, écriture directe du style, primitive lue, jeton `--ath-*` inconnu, requête de média hors points de rupture des jetons ; désactivation locale avec raison obligatoire. Fichiers fautifs de démonstration dans `packages/tokens-v2/fixtures/lint-v2/` ;
  - branchement : `pnpm lint` de `@athena/tokens-v2` (Prettier puis contrastes) et `lint` de `@athena/web-v2` (lint-v2), donc `pnpm check` ; D-13 dans `decisions.md` ; README du paquet ;
  - écriture des fichiers de jetons unifiée (remarque de la revue L05) : tous les fichiers de thème et de composant sont au format développé de Prettier (`controls.json`, `base.json`, densités) ;
  - 94 tests dans le paquet (56 avant : 19 sur les contrastes et 24 sur le lint ajoutés, 6 anciens tests de contraste de base retirés). Mutations contrôlées : bordure de champ sombre éclaircie vers le fond (19 échecs), texte à 5:1 (échoue en AAA seulement), teintes gray, yellow, pink, palette de données, jeton sans paire, exemption fausse, fichier CSS `#fff` dans `apps/web-v2/src` (lint échoue, sortie 1).
- Écarts au plan :
  - le lint vit dans `packages/tokens-v2` (il lit la liste des variables émises) et non dans un paquet à part ; `apps/web-v2` l'appelle par chemin relatif, (depuis la correction 09271ac : devDependency `@athena/tokens-v2` et `apps/web-v2/turbo.json`, lockfile modifié) ;
  - ajout de la sorte `edge` et `separator` (bordures de carte et filets) : mesurées en AA, exigées en contraste élevé (D-13) ;
  - ajout de la règle `unknown-token` et de la désactivation motivée, non listées au plan.
- Décisions : D-13.
- Points à vérifier :
  - **seuils non-texte du contraste élevé** (4,5:1 repères et bordures, 3:1 filets) : choix du projet, WCAG n'a pas de critère AAA pour les composants graphiques ; à confirmer en revue ;
  - **valeurs dérivées sans planche** : toutes les couleurs de `encre-contraste` (surfaces, neutres, 11 teintes, noir `#000000`, `#0B0E14`) et les deux corrections de `encre` (`amber.650` `#BE7614`, `data.neutral`) ; à voir sur les composants (L09 et suivants) ;
  - en contraste élevé le mode clair garde `bg.canvas` gris (`#F5F6F8`) et `bg.surface` blanc : l'écart de 1,1:1 est porté par la bordure à 4,5:1, pas par le fond ;
  - `no-size-literal` laisse passer `100vh`/`100dvh`, `%` et `fr` ; il ne voit pas un nombre passé à une bibliothèque (`size={16}`), ni un faux positif possible sur une chaîne de texte qui ressemble à une couleur (`'#add'`, `'5s'`) : la désactivation motivée existe ;
  - le lint saute les fichiers `*.test.*` et `*.spec.*` ; `packages/ui-v2` (L10) doit appeler lint-v2 dans son `lint` ; `check-external-urls` ne couvre toujours pas ces paquets (L09) ;
  - `turbo run build lint typecheck` complet : 24 tâches sur 24 vertes ; `test` complet non relancé (échecs préexistants, voir L01), seuls les tests de `@athena/tokens-v2` et `@athena/web-v2` ont été exécutés ; un dossier `test/` supprimé par erreur en cours de lot a été recréé (aucune perte, tout est versionné au commit).
- Tests de l'ancienne suite e2e remplacés : aucun.

## L05, correction : revue L05
- Fait :
  - focus sur surfaces inversées : `color.focus.ring-inverse` (papier en clair, encre en sombre, 16:1 sur `inverse.bg`), `toast.focus` et `bulk-bar.focus` ; paire testée ;
  - `color.border.field` portée à `#7C859A` (clair) et `#636B7D` (sombre) : au moins 3:1 sur `bg-field`, `bg-surface` et `bg-canvas` dans les deux modes ; paires testées ; écart consigné en D-12 ;
  - trois paires sous 3:1 déclarées dans le test avec leur mesure (`data.neutral` sur surface en clair et en sombre, trait « à risque » sur `bg-track` en clair), à traiter en L06 ; parade : le libellé porte le sens ;
  - D-12 : rail 232 px (Fondations dit 240) et recherche 280 px (6 planches sur 7 disent 240), plan retenu ; phrase des rayons corrigée ;
  - mouvement réduit à 1 ms (primitive `core.duration.reduced`) et `unicode-range` du jeu `latin` dans chaque `@font-face` ;
  - 56 tests (4 de plus). Mutations contrôlées : anneau inversé égal au fond, bordure de champ d'origine : chacune fait échouer un test.
- Écarts au plan : aucun.
- Décisions : D-11 et D-12 mis à jour.
- Points à vérifier :
  - `border.field` plus sombre que les planches (champs et recherche de la barre haute) : à regarder en L09 sur les composants ;
  - L06 retire du test les trois paires connues dès qu'elles passent 3:1 ;
  - cibles de 44 px (L08) et validations de casse, d'espacements, de fusions, de `text.subtle` et des teintes dérivées (L16) : reportées par la revue, non traitées ici.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L05 : Jetons et thème `encre` (T-0281)
- Fait :
  - paquet `packages/tokens-v2` (`@athena/tokens-v2`) : sources DTCG en 3 niveaux (277 primitives, 230 jetons sémantiques dont 124 par mode et 4 par densité, 175 jetons de composant) ; thème `encre` en clair et sombre, densités normale et compacte ;
  - générateur Node sans dépendance (`scripts/lib/model.mjs`, `emit.mjs`, `scripts/build.mjs`) : refuse un littéral hors des primitives, un composant qui lit une primitive, un alias absent, de mauvais type ou en cycle, une parité de modes, de densités ou de thèmes cassée. Produit `dist/tokens.css` (`[data-theme][data-mode][data-density]`, 565 variables par contexte, mouvement réduit), `fonts.css` et 6 fichiers `woff2` locaux avec leur licence OFL, `index.js` et `index.d.ts` ;
  - valeurs : neutres, 5 états (dont suspect), 12 teintes de statut (noms de l'API, contrôlés contre `hues.ts`), palette de données de 8 teintes validée avec le script `dataviz`, échelle de 28 à 10 px, espacements, rayons, élévations (palette, barre de masse), mouvement, dimensions de la coque ; jetons de composant pour bouton, puce, pastille, champ, touche, avatar, jauge, onglets, chronomètre, bandeau de marquage, carte, rail, barre haute, page, tiroir, dialogue, toast, barre de masse, tableau ;
  - 52 tests : 27 sur le générateur (sources fictives), 25 sur les sources réelles (valeurs des planches, contrastes de base : texte sur 8 surfaces, états, 12 teintes, palette de données, focus, sortie construite). 5 mutations contrôlées (valeur de planche, littéral dans un composant, composant qui lit une primitive, texte sous 4,5:1, jeton absent d'un mode) : chacune fait échouer un test ;
  - D-11 (format et outillage) et D-12 (relevés et écarts) dans `decisions.md` ; `README.md` du paquet.
- Écarts au plan :
  - `text.subtle` assombri en clair (`#636B7D`) et éclairci en sombre (`#848DA2`) : les valeurs des planches font 4,0 à 4,4:1 sur le survol, la sélection et les puces, sous l'AA exigé (D-12) ;
  - espacements : grille de 4 px avec les demi-pas 2, 6, 10, 14 et 18, que les planches emploient ; rayons 3, 9 et 13 px des planches ramenés à l'échelle du plan ;
  - fusion de 6 valeurs voisines des planches (écart d'une à deux unités), listées en D-12 ;
  - un test de contraste de base est livré dès L05 (plan : L06). Il sert de garde aux valeurs dérivées et L06 le reprend.
- Décisions : D-11, D-12.
- Points à vérifier :
  - **casse des étiquettes** : les planches mettent en capitales les en-têtes de colonne et les titres de bloc ; la charte de la v1 impose la casse de phrase mais le prompt la suspend. Le jeton `font.transform.label` vaut `uppercase` (la planche) ; `none` suffit à changer. À trancher en revue ;
  - **valeurs dérivées**, sans modèle dans les planches, à relire : 7 teintes de statut (slate, sky, teal, lime, yellow, orange, pink ; gray réutilise les neutres : voir `core.color.*` « Dérivé »), mouvement (100/160/240 ms), anneau de focus, surface inversée sombre, voile clair, lignes ajoutée et retirée en clair, fonds discrets sombres. Vérification visuelle : les jetons ont été posés sur une page qui refait la planche Fondations (clair, sombre, densité compacte), rendue avec Chromium : fidèle à la planche. Cette page n'est pas versionnée (la galerie `/_galerie` du lot L08 la remplace) et ne donne pas lieu à des captures du lot ;
  - la palette de données a 8 teintes, ordre fixe, valable pour des graphiques en barres, lignes et empilements (voisines seulement) ; pour nuage de points, bulles ou carte, le script limite à 3 séries (règle de `dataviz`) ;
  - polices : jeu `latin` seul (français et anglais, œ compris). Il faudra `latin-ext` si une langue l'exige ;
  - `dist/` est ignoré par git : `turbo` construit le paquet avant ses consommateurs (`dependsOn: ^build`). Un consommateur doit déclarer `@athena/tokens-v2` en dépendance ;
  - `pnpm-lock.yaml` : ajout de l'importateur `packages/tokens-v2` seulement ; `check-external-urls` ne couvre pas encore le paquet (lot L09), un contrôle à la main ne trouve aucune adresse externe ;
  - `turbo run build lint typecheck` complet : 24 tâches sur 24 vertes ; `test` complet non relancé (échecs préexistants et sans lien, voir L01), seul `@athena/tokens-v2#test` a été exécuté.
- ~~Pour L06~~ traité en L06 : reprendre les 4 contrôles de contraste de `test/encre.test.mjs` en un script qui lit `resolved` de `@athena/tokens-v2`, l'étendre à toutes les paires déclarées et à l'AAA du contraste élevé ; le lint ne doit pas autoriser de variable `--ath-core-*` (elles n'existent pas) ; un thème est un dossier de plus sous `tokens/themes/`.
- Pour L08 : l'exécution des thèmes pose `data-theme`, `data-mode` et `data-density` sur `<html>` avant le premier rendu ; importer `fonts.css` et `tokens.css`.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L04, correction : décisions de l'utilisateur et remarques de revue
- Fait :
  - D-06 : chef de projet = `athena-pm` + `athena-team-member`. B-03 reclassé en hypothèse de déploiement. Les 97 lignes d'inventaire ouvertes au membre d'équipe donnent désormais `pm`, et `inventory.test.ts` applique la règle. Le realm de développement est conforme : `pm.dev` a les deux rôles (rien à signaler, realm non modifié), contrôlé par `contract.test.ts` ;
  - D-07 : `ppm.capacity` toujours actif. Retiré de `urls.md` (rail, routes, sections, onglet Temps) et de `parcours.md` ; le test interdit toute mention comme condition. Dans l'API, le défaut est `false` (`feature.service.ts`) et la ligne d'organisation l'emporte : il faut une tâche back-end, inscrite en B-07 sans toucher l'API ;
  - D-08 : touche `H` (libre parmi les raccourcis du § 8.2) pour saisir du temps, 2 actions. Tableau « Raccourcis » dans `parcours.md`, contrôlé par le test ;
  - D-09 : profils Finance (8 tâches) et Manager (6 tâches) dans `parcours.md`, 8 profils au total ; le test exige que les huit rôles soient rattachés ;
  - D-10 : Équipes devient `/capacite?onglet=equipes` (inventaire : 8 lignes « Capacité, Équipes ») ; Administration et toutes ses sections réservées à `admin`, vérifié par le test ;
  - remarques de revue : `?tab=` sur quatre portées ; trois écrans ajoutés à `screens.ts` et colonne Écran des routes testée ; objectif 1 sans « premier résultat » (le mot du titre vaut 3 actions), objectif 3 calculé sur les adresses `/p/:p/…` du rail et non plus sur le nombre de lignes, objectif 4 compté une fois dans le projet (0 action, arrivée comptée à part) ; regex d'adresse sans accent, rôles du rail global comparés à l'inventaire, entrée Paramètres sans module ; `ROLE_ORDER` importé de `docs.ts`, `inventory.test.ts` formaté.
- Écarts au plan : aucun.
- Décisions : D-06 à D-10 ; D-05 mis à jour.
- Points à vérifier :
  - B-07 : tant que l'API n'est pas modifiée, un administrateur doit activer `ppm.capacity` à la main, sinon le temps passé, la capacité, les allocations et les dépendances répondent 404 ;
  - la saisie de temps par `H` suppose que la durée se saisit dans un champ dédié (format à fixer en L06 ou L08) ;
  - le profil Finance n'a pas de projet ouvert (B-04) : Rapports, Finances et le rail de projet lui restent fermés ;
  - 15 mutations contrôlées (rôles du rail, Administration élargie, onglet Temps conditionné, entrée Paramètres, `?tab=`, écran de route, adresse accentuée, premier résultat, santé, touche H, touche non déclarée, profil renommé, ppm.capacity, B-03, rôle pm d’inventaire) : chacune fait échouer le test.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L04 : Parcours et contrat d'URL (T-0280)
- Fait :
  - `docs/ui-v2/urls.md` : 32 routes (dont 3 nouvelles), 18 redirections (toutes relevées dans `App.tsx` par Grep sur `path=` et `Navigate`), rail global (12 entrées) et rail du projet (8, ordre fixe), 27 écrans rattachés à une entrée du rail (dont Versions, Page du sprint, Barre de vues du projet, Vue Arbre du tracker), paramètres de requête réservés, onglets de la fiche ticket, 74 sections d'écran avec adresse, module et rôles ;
  - `docs/ui-v2/parcours.md` : 6 profils (rôles, accueil, parcours, 5 à 12 tâches chiffrées chacun), règle de décompte des actions, 4 objectifs du § 5.2 chiffrés (ticket en 3 actions au plus, 5 tâches sans souris, rail du projet à 8 entrées identiques, santé et couverture en 2 actions au plus sans export) ;
  - `apps/web-v2/src/contract.test.ts` (21 tests), `docs.ts`, `screens.ts` : adresses du § 3.2, redirections sans chaîne ni collision, écran → rail, sections de l'inventaire déclarées avec des rôles que l'API laisse entrer, nombre d'actions recalculé, résultats des objectifs recalculés, B-03 égal à l'inventaire. 15 mutations contrôlées (route, redirection, chaîne, section, rôle, rail, actions, souris, export, profil, B-03, B-04, B-05, sections et rôles d'inventaire) : chacune fait échouer le test ;
  - revue L03 : trous de rôles inscrits en B-03 (97 opérations, chef de projet sans `athena-team-member`), B-04 (finance seul), B-05 (directeur) ; archivage des notifications en B-06 ; ligne `Notify_list` corrigée ; sections du Portefeuille complétées dans « Lecture » ; `Lifecycle_config` cite ses lecteurs ; D-03 réécrit sans `PENDING` ; revue L02 : les quatre écrans sont rattachés au rail.
- Écarts au plan :
  - ajout de 4 notes dans `besoins-api.md` (B-03 à B-06), non listées dans les livrables mais exigées par la revue de L03 ;
  - écran « Trackers » ajouté au glossaire (`screens.ts`), déplacé hors de `inventory.test.ts` pour être partagé ;
  - « Finances, projet » devient « Finances, Projet » et « Vue d'ensemble du projet et Paramètres du projet, Général » est scindé en deux écrans dans l'inventaire (le test lit une section par écran).
- Décisions : D-04 (contrat d'URL), D-05 (décompte des actions, rattachement des rôles aux profils, temps par la palette).
- Points à vérifier :
  - le temps passé (onglet Temps, chronomètre, feuille de temps) dépend du module `ppm.capacity`, désactivé par défaut (`WorklogController`) ; `ppm.capacity` porte aussi les dépendances et les allocations, `ppm.demand` la priorisation (objectifs, scoring, scénarios, valeur acquise, demandes), `ppm.portfolios` les équipes et la charge. `ppm.roadmap` n'est lu ni par l'API ni par une route de la v1 : à confirmer avant de lui donner un rôle ;
  - le prompt ne définit pas de raccourci pour le temps : la saisie passe par la palette (D-05), à confirmer ;
  - le rôle finance n'a pas de profil dans le prompt : rattaché à PMO et directeur, comme manager l'est au chef de projet (D-05) ;
  - les adresses nouvelles (`/admin/:s`, `/portefeuilles/:clé/:s`, `/p/:p/sprints/:id`) et les noms de sections sont des propositions ;
  - l'objectif « lire n'importe quel autre projet sans formation » n'est mesuré que par la structure (rail et adresses identiques) ; seul un essai avec des utilisateurs le prouve ;
  - le Grep ne montre pas la route index de `/p/:p`, le composant d'accueil ni les valeurs de `:vue` (voir D-04) ;
  - `turbo` complet non relancé : seuls les scripts de `@athena/web-v2` et `check-external-urls` ont été exécutés, le lot ne touche rien d'autre ; `inventory.test.ts` n'est pas conforme à Prettier (déjà avant ce lot), laissé tel quel.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L03 : Inventaire, fin
- Fait :
  - `docs/ui-v2/inventaire.md` : 358 opérations sur 358 placées, 24 domaines (215 ajoutés : Normatif 26, Accès 10, Approbations 3, Tableaux de bord 31, Équipes 19, Finances 11, Portefeuille 47, Notifications 21, Automatisation 20, Administration 13, Projets 2, Bff 5, Health 3, Metrics 1, GraphQL 2, OpenApi 1). Chaque ligne a son écran ou son action, ses rôles effectifs, son droit projet et « Implémenté : non ». La section « En attente » est supprimée ; une ligne « Écrans hors projet » précise les écrans globaux et les routes ;
  - `apps/web-v2/src/inventory.test.ts` (5 tests) : `PENDING` supprimé, plus aucune exception. Remarques de la revue L02 traitées : tout rôle de `x-athena-roles` doit figurer dans `ROLE_ORDER` ; test redondant supprimé ; `screen.length > 10` remplacé par un contrôle de préfixe (liste `SCREENS` : glossaire, routes du contrat d'URL, « Aucun écran ») ; total de la synthèse égal au nombre d'opérations. Mutations contrôlées (ligne supprimée, écran hors glossaire, rôle modifié, mot interdit, total faux) : chacune fait échouer le test ;
  - D-03 mise à jour dans `decisions.md`.
- Écarts au plan :
  - le plan liste 15 domaines ; le seizième, **Projets** (`Core_listProjects`, `Core_createProject`), a été ajouté en L02 et est placé ici ;
  - `Privacy_exportMine` est rangé dans Notifications (écran Profil, « Notifications et moi » du prompt), pas dans Administration comme dans la liste `PENDING` de L02 ; `Privacy_exportOf` et `Privacy_erase` restent dans Administration ;
  - colonne « Droit projet » : `responsable du projet` pour les opérations qui appellent `requireManager` (membres, règles d'automatisation, phases et passage de gate, allocations, méta du projet, notes de statut). `ProjectTemplate_checkCriterion` n'a pas de contrôle de ce type dans le contrôleur : « — ».
- Décisions : aucune nouvelle. Les noms de sections des écrans « Paramètres du projet » (Général, Membres, Accès, Gabarit, Approbations, Automatisations, Intégrations, Import) et « Administration » (Cycle de vie, Gabarits de projet, Gabarits de tableau de bord, Modules, Calendrier, Apparence, Réglages PPM, Équipes, Plugins, Webhooks, État de la plateforme, RGPD) sont des noms de travail tirés du § 4 et du § 9 (R10) du prompt ; L04 et L10 et suivants les confirment.
- Points à vérifier :
  - rôles : la colonne « Rôles » montre des trous probables, à confirmer avec le jeu réel de Keycloak avant de filtrer l'interface. Un chef de projet (`pm`) sans `athena-team-member` n'a ni les notifications, ni les favoris, ni les abonnements ; un rôle `finance` seul n'a ni notifications, ni favoris, ni préférences, ni apparence, ni lecture du calendrier ; un directeur ne peut pas enregistrer ses préférences (`PUT` sans lui) . À consigner dans `besoins-api.md` si confirmé ;
  - le prompt prévoit l'archivage des notifications ; l'API n'expose que lu et non lu (`Notify_read`). Pas de ligne « archiver » : à trancher en L06 (boîte de réception) ou à demander dans `besoins-api.md` ;
  - `OpenApi_spec`, `Graphql_get` et `Graphql_post` sont placés en « Aucun écran » : le prompt ne prévoit pas de lien vers la description de l'API ni de console GraphQL. Si l'on veut un lien dans Profil, Jetons d'accès, c'est une décision à prendre ;
  - `Integrations_pluginAction` est rattaché à « Fiche ticket et listes » (menu d'actions) et `Integrations_pluginWidget` / `listWidgets` à Mon travail et à la vue d'ensemble du projet : les points d'extension des plugins sont décrits en B-02 (`besoins-api.md`), pas ici ;
  - `ProjectTemplate_advance` accepte aussi le rôle qualité quand le gabarit lui confie la gate : la colonne « Droit projet » ne le dit pas, le texte de la ligne si ;
  - `turbo` complet non relancé : seuls les scripts du paquet `@athena/web-v2` (build, typecheck, lint provisoire, test) et `check-external-urls` ont été exécutés, ce lot ne touche rien d'autre.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L02 : Paquet `apps/web-v2` minimal et test d'inventaire (T-0278)
- Fait :
  - paquet `@athena/web-v2` sans interface : `package.json` (vitest 4.1.12, `@types/node`, mêmes versions que le reste du dépôt), `tsconfig.json`, `vitest.config.ts` ; `build` et `typecheck` = `tsc --noEmit`, `lint` provisoire (message, comme `@athena/api`), branché sur `lint-v2` en L06 ;
  - `docs/ui-v2/inventaire.md` : 143 opérations sur 358 placées, une ligne chacune (identifiant, méthode et chemin, écran ou action, rôles, droit projet, implémenté). Domaines : Tickets 21, Trackers 33, Recherche 10, Agile 28, Planning 5, Traçabilité 27, Baselines 4, Code et livraison 15 ;
  - `apps/web-v2/src/inventory.test.ts` (7 tests) : compare l'inventaire à `openapi.json` (identifiant, méthode, chemin, rôles), exige une seule place par opération, interdit « item » et « artefact », vérifie la synthèse et la liste `PENDING` (215 opérations, 16 domaines en attente, explicite dans le test et dans le fichier). Contrôle fait par mutations : ligne supprimée, rôle, chemin, mot interdit et domaine en attente retiré font échouer le test ;
  - D-03 dans `decisions.md`.
- Écarts au plan :
  - le plan liste 15 domaines pour L03 ; il en manque un : **Projets** (`Core_listProjects`, `Core_createProject`, écran `/projets`), qui ne relève d'aucun domaine du prompt. Ajouté à `PENDING` pour L03 ;
  - `Worklog_plannedVsConsumed` est laissé à « Équipes » (L03), les trois autres opérations Worklog sont dans Tickets ;
  - `ItemApproval_flow` et `ItemApproval_setFlow` (circuit d'un tracker) sont classées dans Trackers, `ItemApproval_state` et `ItemApproval_decide` dans Tickets ;
  - `Integrations_releaseNotes` est dans Agile (écran Versions), pas dans Code et livraison ; les webhooks entrants GitLab et historique (sans rôle, appel machine) sont dans Code et livraison, `receiveInbound` reste en « Automatisation » ;
  - colonne « Droit projet » ajoutée (responsable du projet, administrateur du tracker), relevée dans les contrôleurs et `member.service.ts` ; elle n'est pas dans l'OpenAPI et n'est pas contrôlée par le test (vocabulaire seulement).
- Décisions : D-03. Les rôles de l'inventaire sont les rôles effectifs (`x-athena-roles` plus l'héritage du garde d'authentification), pas la liste brute.
- Points à vérifier :
  - le garde d'authentification donne les droits de membre d'équipe à `qa`, `manager`, `pmo` et au `director` en lecture, mais pas à `pm` : les routes déclarées `athena-team-member, athena-admin` (lecture d'un ticket, commentaires, historique, pièces jointes) excluent donc un chef de projet qui n'aurait pas aussi le rôle `athena-team-member` dans Keycloak. À confirmer avec le jeu de rôles réel avant de filtrer le rail et les actions en L08 et suivants ;
  - la lecture du contrôleur et du garde d'authentification (`apps/api`) n'enfreint pas l'interdit du plan (seuls les fichiers de l'ancienne interface sont interdits) ;
  - `turbo run build` signale « no output files » pour `@athena/web-v2#build` : normal, le paquet ne produit rien avant le lot du socle Vite ;
  - `pnpm-lock.yaml` : ajout de l'importateur `apps/web-v2` seulement.
- Tests de l'ancienne suite e2e remplacés : aucun.

## L01 : Socle du chantier (T-0277, commit 238cad5) : revue OK
- Fait :
  - `design/` (10 planches, runtime, assets, `canvas.json`) et `logo-athena.svg` versionnés ;
  - squelettes `docs/ui-v2/decisions.md` (D-01, D-02), `besoins-api.md` (B-01 clé `ui.v2`, B-02 points d'extension des plugins) et `regles-metier-extraites.md` ;
  - `tools/ui-v2/render-maquettes.mjs` : serveur local sur `design/`, Playwright, feuille Google Fonts et fichiers `woff2` remplacés par interception (Inter et JetBrains Mono locales), toute autre requête externe interrompue et signalée (sortie 1). Produit les 10 PNG `docs/refonte-ihm/maquettes/<Planche>.png` (1440x940, Fondations 1440x1000), lus et contrôlés visuellement (Main, Fondations) ;
  - dépendances racine `@fontsource/inter` et `@fontsource/jetbrains-mono` 5.1.0 (OFL-1.1).
- Écarts au plan :
  - ajout de deux `devDependencies` à la racine (`package.json`, `pnpm-lock.yaml`), non listées dans les livrables mais exigées par le constat C9 ;
  - le Chromium attendu par Playwright 1.55.1 (build 1187) n'est pas installé sur ce poste : le script se rabat sur le plus récent Chromium présent dans `ms-playwright` (ou `CHROMIUM_PATH`).
- Décisions : D-01 et D-02 dans `docs/ui-v2/decisions.md`. PNG nommés d'après le fichier de la planche (`Main.png`, `Tracker.png`, ...).
- Points à vérifier :
  - `turbo run build lint typecheck test --continue` : 25 tâches sur 27 vertes. Deux échecs sans lien avec le lot, aucun fichier de ces paquets n'étant touché :
    - `@athena/sdk#test` : `packages/sdk-ts` déclare `vitest run` sans déclarer `vitest` en dépendance, donc la commande est introuvable. `pnpm install --frozen-lockfile` ne change rien (écart préexistant) ;
    - `@athena/e2e#test` : la suite exige l'infra de développement (Keycloak, PostgreSQL, MinIO) et a été interrompue par mon délai de 500 s (code 143). Non rejouée ici ;
  - `core.hooksPath` n'est pas défini dans ce clone : les hooks `.githooks/` (dont `commit-msg`) ne tournent pas. Les commits des lots doivent donc être vérifiés à la main (auteur unique, aucun `Co-Authored-By`) ou le clone configuré (`git config core.hooksPath .githooks`). **Réglé le 2026-11-23 : `core.hooksPath = .githooks` activé par l'orchestrateur.** ;
  - sont restés non versionnés, hors périmètre du lot : `Logo-Athena.png`, `PROMPT_REFONTE_IHM_ATHENA.md`, `prompt-ppm-athena-v2.md` ;
  - `check-external-urls` vert ; il ignore `design/` et ne scanne pas `tools/` (la couverture de la v2 vient en L09).
- Tests de l'ancienne suite e2e remplacés : aucun.

---
