# Refonte IHM d'Athena : plan d'exécution

Branche : `feature/refonte-ihm` (depuis `develop`, commit `7dbf9fe`).
Fond : `PROMPT_REFONTE_IHM_ATHENA.md` (le quoi). Organisation : ce plan (le comment).
Référence visuelle : `design/` (export Claude Design, 10 planches). Icône : `logo-athena.svg` (seule marque valide).
Relais entre agents : `docs/refonte-ihm/PROGRESS.md`. Livrables exigés par le prompt : `docs/ui-v2/`.

> État : **plan validé le 2026-11-23** (réponses aux questions du § 8 : Q1 oui, Q2 dériver des motifs, Q3 à Q6 oui). Phases A à K terminées (L72, 2026-12-02). **Phase L (parité fonctionnelle, L73 à L84) ajoutée le 2026-12-03**, en cours.

---

## 1. Constats qui structurent le plan

| # | Constat (vérifié dans le dépôt) | Conséquence |
|---|---|---|
| C1 | `docs/api/openapi.json` compte **358 `operationId`**, pas 280 comme l'écrit le prompt. | L'inventaire et son test portent sur 358 opérations. |
| C2 | Le BFF ne connaît qu'**une origine** (`WEB_ORIGIN`). Il refuse en 403 toute écriture d'une autre origine et ne redirige qu'elle après connexion. Keycloak de dev n'autorise que `localhost:3000`. | La v2 est servie **sous la même origine**, sur le sous-chemin `/v2/` pendant la refonte (`base` Vite et `basename` du routeur configurables), puis à la racine `/` au retrait de la v1. Les URL du contrat restent identiques sous ce préfixe. |
| C3 | CSP de production : `style-src 'self'`, sans nonce (`deploy/docker/headers.inc`). | Aucune bibliothèque qui injecte une balise `<style>`. `style={…}` n'est permis que pour des **propriétés personnalisées CSS** de géométrie (lignes virtuelles, barres de Gantt). Un lint le vérifie et un e2e tourne sous les en-têtes de production. |
| C4 | `/v1/admin/features` n'accepte qu'une **liste fermée** (`apps/api/src/ppm/feature.service.ts`). | La bascule v1/v2 demande une ligne côté API, donc une tâche back-end nommée (B-01, voir L22) inscrite dans `besoins-api.md`. |
| C5 | Les points d'extension `menuItem`, `panel`, `artifactTab`, `view` et `dashboardWidget` **n'existent pas dans l'API**. Seuls `fieldTypes` et `widgets` (modèle JSON) existent. | La coque réserve des emplacements stables et vides. Les contrats manquants vont dans `besoins-api.md`, sans modifier l'API. |
| C6 | Un seul flux SSE (`/v1/me/events`), **limité à 3 connexions par personne**. | La v2 ouvre une seule connexion, partagée (notifications, non lus, événements `ticket`). |
| C7 | `api.ts`, `hooks.ts`, `status.ts` et `create-target.ts` dépendent de `@athena/ui` ou de fichiers interdits (`lib/layout`, `lib/navigation`). | Les modules sans rendu sont **copiés** dans `packages/web-core`, sans ces dépendances, avec leurs tests. La v2 n'importe jamais `apps/web` ni `packages/ui*`. |
| C8 | `tools/check-external-urls.mjs` a des cibles codées en dur. Il ignore tout dossier nommé `design`. | L09 ajoute `apps/web-v2`, `packages/ui-v2`, `packages/tokens-v2` et `packages/web-core` aux cibles. Aucun dossier de la v2 ne s'appelle `design`. |
| C9 | Les maquettes chargent Inter et JetBrains Mono depuis Google Fonts. | Polices livrées par `@fontsource/inter` et `@fontsource/jetbrains-mono` (OFL-1.1, licence autorisée). Le rendu des maquettes en PNG intercepte la requête et sert les polices locales. |
| C10 | Préférences du compte : `theme` ∈ `system\|light\|dark` (mode), `family` libre, `density` ∈ `normal\|compact\|comfortable`. Organisation : `defaultTheme` et `allowedThemes`, noms libres. | Thèmes v2 : familles `encre` et `encre-contraste`, chacune en modes clair et sombre. `comfortable` est lu comme `normal`. Un nom inconnu retombe sur `encre`. |
| C11 | Hook `commit-msg` : il refuse `Co-Authored-By` et toute mention d'outil. Il impose un auteur unique. | Les agents committent en `Laurent Carcagno <laurent.carcagno@gmail.com>`, sans attribution. |
| C12 | Les e2e (29 specs) démarrent la v1 sur le port 3000. | La v2 a sa propre configuration `e2e/playwright.v2.config.ts`, également sur le port 3000 mais servie sous `/v2/`. Les deux suites ne tournent jamais en même temps. |

## 2. Arbitrages sur la maquette (incohérences entre planches)

Les planches se contredisent sur plusieurs points. Choix proposés, à valider :

| Sujet | Choix canonique | Source |
|---|---|---|
| Rail du projet | Vue d'ensemble, Backlog, Board, Planning, Trackers, Documents, Rapports, Paramètres, puis les trackers par groupe. « Traçabilité » est un onglet de Rapports. | Main et note n3 de `canvas.json` |
| Rail global | Mon travail, Boîte de réception, Recherche, Projets, Portefeuilles, Charge, Capacité, Finances, puis Favoris, Récents, l'emplacement des plugins et Administration en pied. Toujours avec icônes. | MonTravail et prompt § 8.1 |
| Rail replié | Mêmes entrées que le rail déplié, en icônes, avec la bascule visible. 232 px déplié, 56 px replié. | Tracker et Main |
| Barre haute | Toujours complète : fil d'Ariane (racine = portefeuille ou organisation, segments avec sélecteur), recherche de 280 px avec loupe et `Ctrl K`, chronomètre, « Créer » (`N`), cloche, avatar. Un export ou une action de page va dans l'**en-tête de page**, jamais à la place de « Créer ». | Main |
| Libellé de création | « Créer » partout dans la barre. Le dialogue précise le type (« Nouveau ticket · Exigence »). | Prompt § 3.1 |
| Échelle typographique | 28 (KPI), 22 (titre de page), 18 (titre de vue dense), 15 (section), 14 (titre de carte), 13 (corps), 12 (secondaire, mono), 11 (en-tête de colonne, étiquette), 10 (micro). | Planches réunies |
| Rayons | 2, 4, 6, 8, 10, 12, pilule. | Planches réunies |
| Hauteur de ligne | Normale 40, Compacte 32 (en-tête 32 ou 36). Le tableau de Portefeuille (48) est une variante « riche ». Le Gantt suit la densité. | Fondations |
| Tiroir de détail | 480 px par défaut, redimensionnable jusqu'à 720. Le volet latéral de la fiche pleine page fait 340. | Fondations et Ticket |
| Ambre | Le jeton sémantique « à risque » est distinct des **teintes de statut**. « En revue » prend la teinte de son statut (choisie par le tracker), pas le jeton de risque. | Prompt § 7.1 |
| Onglets de la fiche | Liens, Tests, Code, Temps, Discussion, Historique, Approbation, puis les onglets de plugins. Même ordre dans le tiroir et dans la page. | Ticket et prompt R4 |
| Thème selon le profil | Le thème reste un choix de la personne. Les planches sombres (« Fast & Dense ») et claires (« Analytique ») ne sont pas liées au rôle. Chaque écran est livré dans les deux modes. | Prompt § 5.2 |

Les écrans sans planche, une cinquantaine, sont dérivés des **motifs** des 10 planches (voir § 4). Le relecteur les contrôle contre le motif de référence indiqué dans le lot.

## 3. Règles communes à tous les lots (définition de « fait »)

1. **Vérifications vertes** : `pnpm --filter <paquets touchés> build lint typecheck test`, puis `node tools/check-external-urls.mjs` (à partir de L09).
2. **Jetons seulement** : aucune couleur, taille, espace, rayon, ombre ni durée littérale hors de `packages/tokens-v2`. Le lint `lint-v2` le vérifie à partir de L06.
3. **CSP** : aucun `style={…}` en dehors des propriétés personnalisées CSS. Aucune bibliothèque qui injecte une balise `<style>`.
4. **i18n** : FR et EN dans le dictionnaire de la v2, aucun texte en dur. Le test de vocabulaire s'applique (« Ticket », verbes Créer, Ajouter, Retirer, Supprimer).
5. **Accessibilité** :
   - tests axe des composants ou écrans touchés ;
   - focus visible ;
   - tout glisser-déposer a son équivalent au clavier ;
   - cibles de 44 px au doigt.
6. **États** : chaque écran gère les 7 états (chargement, prêt, vide, erreur, interdit, hors ligne, partiel).
7. **Droits** : aucune entrée visible ne mène à un refus. Les actions sont filtrées par rôle, par module et par droit projet ou tracker.
8. **Conformité visuelle** :
   - le lot dépose dans `docs/refonte-ihm/captures/Lnn/` ses captures en clair et en sombre (1440×940, plus 390 px pour les écrans mobiles), produites par `pnpm --filter @athena/web-v2 captures` ;
   - le relecteur les compare aux PNG des planches (`docs/refonte-ihm/maquettes/`) ou au motif de référence.
   - seules les captures relues par l'agent sont versionnées ; les autres sont produites à la demande (règle du 2026-11-24).
9. **e2e** : chaque lot d'écran ajoute les specs Playwright de ses parcours dans `e2e/tests-v2/`. Il note dans PROGRESS.md quels tests de l'ancienne suite il remplace.
10. **Inventaire** : chaque lot d'écran met à jour la colonne « Implémenté » de `docs/ui-v2/inventaire.md` pour les opérations qu'il expose.
11. **Interdits** (prompt § 1.3) : ne jamais ouvrir les fichiers de l'ancienne interface. Une règle métier qui n'y existe que là est notée dans `docs/ui-v2/regles-metier-extraites.md`.
12. **Commit** : un commit conventionnel par lot, avec l'auteur unique et sans `Co-Authored-By`. Le hook `commit-msg` le refuse, et `--no-verify` est interdit. Pas de push.
13. **Relais** : PROGRESS.md est mis à jour (fait, écarts au plan, décisions, points à vérifier), puis un résumé de 15 lignes au plus est rendu. Pour la refonte, PROGRESS.md remplace les fichiers `docs/dev/tasks/T-xxxx/CONTEXT.md`. Le lot `Lnn` porte le numéro de tâche `T-(0276+nn)`.
14. **Back-end figé** : un besoin d'API va dans `docs/ui-v2/besoins-api.md`, jamais dans le code de `apps/api`. Seule exception : L22, sur accord explicite.

## 4. Maquettes et motifs de référence

| Planche | Fichier | Motif qu'elle fixe pour les écrans sans planche |
|---|---|---|
| Fondations | `Fondations.dc.html` | Jetons, boutons, puces, toast, densités, bandeau de marquage |
| Vue d'ensemble projet (sombre) | `Main.dc.html` | **M-Bento** : tableaux de bord, cartes KPI, rail déplié, barre haute complète |
| Tracker (sombre) | `Tracker.dc.html` | **M-Liste** : liste dense, filtres, barre de vues, tiroir, et toute liste d'administration |
| Palette (sombre) | `Palette.dc.html` | **M-Dialogue** : palette, modales, sélecteurs riches |
| Board (clair) | `Board.dc.html` | **M-Colonnes** : board, backlog en colonnes, actions de masse |
| Traçabilité (clair) | `Tracabilite.dc.html` | **M-Analyse** : rapports, matrices (tailoring, risques, conformité), jauges de règles |
| Portefeuille (clair) | `Portefeuille.dc.html` | **M-Synthèse** : écrans PPM, tableaux riches, frises multi-projets, alertes |
| Mon travail (sombre) | `MonTravail.dc.html` | **M-Bento** avec saisie (feuille de temps, approbations, boîte de réception) |
| Planning (clair) | `Planning.dc.html` | **M-Temps** : Gantt, roadmap consolidée, MTA, calendriers |
| Fiche ticket (sombre) | `Ticket.dc.html` | **M-Fiche** : fiches d'objet (ticket, projet, revue, demande), formulaires de paramètres en volet |

## 5. Phases et lots

Légende : **[ ]** à faire, **[x]** fait (case cochée par l'orchestrateur après un verdict OK).

Skills affectés :
- `frontend-design:frontend-design` : préchargé par l'agent pour tous les lots d'interface ;
- `theming-system` (TS) ;
- `dataviz` (DV) ;
- `information-architect` (IA) ;
- `auditing-website-usability` (UX).

L'agent de développement charge lui-même, par l'outil Skill, ceux qui sont indiqués pour son lot.

### Phase A : cadrage (R0, R1)
Fin de phase : **arrêt**, validation de l'inventaire et des parcours.

#### L01 [x] Socle du chantier
- **Objectif** : rendre le chantier outillé et traçable.
- **Livrables** :
  - commit de `design/` et de `logo-athena.svg` ;
  - squelettes de PROGRESS.md, `docs/ui-v2/decisions.md`, `besoins-api.md` et `regles-metier-extraites.md` ;
  - script `tools/ui-v2/render-maquettes.mjs` (serveur local et Playwright, polices locales servies par interception, sans réseau), qui produit les 10 PNG dans `docs/refonte-ihm/maquettes/`.
- **Critères** :
  - les 10 PNG existent ;
  - le script tourne hors réseau ;
  - `check-external-urls` reste vert.
- **Skills** : aucun.

#### L02 [x] Paquet `apps/web-v2` minimal et test d'inventaire
- **Objectif** : un paquet de workspace sans interface, qui porte le test d'inventaire.
- **Livrables** :
  - `apps/web-v2/package.json` (vitest) ;
  - `src/inventory.test.ts`, qui lit `openapi.json` et compare ses `operationId` aux lignes de `docs/ui-v2/inventaire.md` ;
  - inventaire des domaines Tickets, Trackers, Recherche, Agile, Planning, Traçabilité, Baselines, Code et livraison.
- **Critères** :
  - le test passe sur ces domaines ;
  - les autres domaines sont listés « en attente » dans une liste explicite du test.
- **Skills** : IA.

#### L03 [x] Inventaire, fin
- **Reprend** les remarques reportées de la revue précédente (voir PROGRESS.md).
- **Objectif** : 358 opérations sur 358 placées, chacune avec son écran ou son action et ses rôles.
- **Livrables** :
  - domaines restants : normatif, accès, approbations, tableaux de bord, équipes, finances, portefeuille, notifications, automatisation, administration, Bff, Health, Metrics, GraphQL, OpenApi ;
  - la liste « en attente » est vidée.
- **Critères** : le test d'inventaire est vert sans exception.
- **Skills** : IA.

#### L04 [x] Parcours et contrat d'URL
- **Reprend** les remarques reportées de la revue précédente (voir PROGRESS.md).
- **Objectif** : fixer les parcours par profil et le contrat d'URL.
- **Livrables** :
  - `docs/ui-v2/parcours.md` : 6 profils, tâches courantes, nombre d'actions, au plus 3 pour atteindre un ticket ;
  - `docs/ui-v2/urls.md` : toutes les routes et redirections permanentes. Elles sont extraites de `apps/web/src/App.tsx` **par Grep sur `path=` et `Navigate` uniquement**, et l'exception est notée dans `regles-metier-extraites.md`.
- **Critères** :
  - chaque tâche des objectifs mesurables du § 5.2 du prompt est chiffrée ;
  - chaque URL du § 3.2 du prompt figure dans `urls.md`.
- **Skills** : IA, UX.

### Phase B : système de design (R2)
Fin de phase : **arrêt**, validation du système de design par l'utilisateur.

#### L05 [x] Jetons et thème `encre`
- **Objectif** : le modèle de jetons et le premier thème, clair et sombre.
- **Livrables** : paquet `packages/tokens-v2` (`@athena/tokens-v2`), qui contient :
  - des sources au format DTCG (JSON) en 3 niveaux : primitives, sémantiques, composants ;
  - un générateur maison en Node, sans dépendance, qui produit du CSS `[data-theme][data-mode][data-density]` et des types TS ;
  - les familles typographiques locales.
- **Valeurs** : neutres, états (validé, en cours, à risque, bloquant, suspect), 12 teintes de statut, palette de données (8), échelle typographique, espacements sur une grille de 4, rayons, élévations (palette, barre de masse), mouvement, dimensions de la coque.
- **Critères** :
  - les valeurs reprennent les planches (Fondations, plus les valeurs relevées dans les autres planches) ;
  - les tests du générateur passent ;
  - la justification du format et de l'outillage est écrite dans `decisions.md`.
- **Maquettes** : Fondations, puis toutes.
- **Skills** : TS, DV (palette de données).

#### L06 [x] Contraste élevé, contrôle des contrastes, lint
- **Reprend** les remarques reportées de la revue précédente (voir PROGRESS.md).
- **Objectif** : le troisième thème et les garde-fous automatiques.
- **Livrables** :
  - famille `encre-contraste`, en clair et en sombre ;
  - script de contrôle des contrastes sur toutes les paires déclarées, pour chaque thème et chaque mode : AA, et AAA pour le contraste élevé. Il couvre les 12 teintes et la palette de données ;
  - lint `lint-v2` : aucun littéral de couleur ou de taille hors des jetons, aucun `style={` hors des propriétés personnalisées, aucune primitive lue par un composant ;
  - branchement dans `pnpm check`.
- **Critères** :
  - le contrôle est vert ;
  - le lint échoue sur un fichier de test fautif.
- **Skills** : TS, DV.

#### L07 [x] Logique partagée `packages/web-core`
- **Reprend** les remarques reportées de la revue précédente (voir PROGRESS.md).
- **Objectif** : réutiliser la logique sans rendu de la v1 sans en hériter les dépendances.
- **Livrables** :
  - copie de `api.ts`, `roles`, `project-role`, `features`, `visibility`, `protection`, `ticket-events`, `filter-query`, `duration`, `schedule`, `create-target` et `origin` ;
  - les dépendances vers `@athena/ui` et `lib/layout` sont coupées (`writeActivity` devient un rappel injecté), et `placeOf` est réécrit d'après le contrat d'URL ;
  - les tests sont repris ;
  - un gestionnaire SSE unique (une connexion, abonnements par type d'événement, reconnexion) ;
  - les messages d'erreur métier sont repris de `i18n.ts`.
- **Critères** :
  - tests verts ;
  - aucun import de `apps/web` ni de `packages/ui*` (test de garde).
- **Skills** : aucun.

#### L08 [x] Application `apps/web-v2`
- **Reprend** les remarques reportées de la revue précédente (voir PROGRESS.md).
- **Objectif** : une application qui démarre, avec ses thèmes et ses langues.
- **Livrables** :
  - Vite et React 18 ;
  - routeur avec `basename` tiré de `BASE_URL` (`/v2/` par défaut) ;
  - polices locales ;
  - exécution des thèmes : préférences du compte, thème par défaut et thèmes autorisés de l'organisation, mode système, densité. Le changement se fait sans rechargement et sans flash au démarrage ;
  - dictionnaires FR et EN de la v2, avec parité imposée par le typage ;
  - test de vocabulaire de la v2 ;
  - page `/_galerie`, disponible en développement seulement ;
  - script `captures` (Playwright, thème × mode × largeur).
- **Critères** :
  - `vite build` passe ;
  - la galerie s'affiche dans les 3 thèmes et les 2 modes ;
  - le test de vocabulaire est vert.
- **Skills** : TS.

#### L09 [x] Déploiement, CI et e2e de la v2
- **Reprend** les remarques reportées de la revue L01 (voir PROGRESS.md).
- **Objectif** : la v2 servie comme en production et contrôlée par la CI.
- **Livrables** :
  - `nginx.conf` et Dockerfile : `/v2/` sert `apps/web-v2/dist`, avec retour sur son `index.html` ;
  - `check-external-urls` étendu aux nouveaux paquets (et à leur `dist`) ;
  - `e2e/playwright.v2.config.ts` et un smoke test sous les **en-têtes CSP de production** (`vite preview` avec `headers.inc`), qui échoue sur toute violation CSP ;
  - le job e2e de la CI est vérifié.
- **Critères** :
  - le smoke e2e est vert ;
  - une violation CSP volontaire le fait échouer ;
  - l'image se construit.
- **Skills** : aucun.

#### L10 [x] Composants : actions et saisie
- **Reprend** les remarques reportées de la revue précédente (voir PROGRESS.md).
- **Paquet** : `packages/ui-v2` (`@athena/ui-v2`), sur React Aria Components (justifié dans `decisions.md`).
- **Composants** : Bouton (principal, secondaire, discret, danger, icône seule), Kbd, Info-bulle avec raccourci, Icônes (SVG locaux, trait de 2 px, 24 px), Logo (`logo-athena.svg` en `currentColor` : encre en clair, inversé en sombre), Champ texte, Zone de texte, Sélecteur, Case, Radio, Interrupteur.
- **Critères** :
  - galerie ;
  - axe ;
  - clavier ;
  - 2 densités, 44 px au doigt.
- **Maquettes** : Fondations.

> **Découpage du 2026-11-24.** L08, L09 et L10 ont chacun dépassé les 80 tours d'un agent. Les lots de composants L11 à L15 sont donc coupés en deux sous-lots (a, b) d'environ 3 à 5 composants. Numéros de tâche : `Lnna` = T-(0276+nn), `Lnnb` = même numéro suffixé `b`.

#### L11a [x] Composants : pastilles et puces
- **Composants** : pastille de statut (12 teintes) et pastille d'état sémantique ; compteur ; puce de clé (mono) ; avatar ; puce de filtre (actif, « + Filtre »).
- **Exigence d'accessibilité** : la couleur ne porte jamais seule l'information (libellé ou motif).
- **Maquettes** : Fondations, Main, Tracker, Board.
- **Reprend** les remarques reportées pour L11 (voir PROGRESS.md).

#### L11b [x] Composants : jauges, toast, marquage
- **Reprend** les remarques reportées pour ce lot (voir PROGRESS.md).
- **Composants** : jauge linéaire ; barre empilée d'états ; anneau de couverture ; toast annulable (région live) ; bandeau de marquage.
- **Exigence d'accessibilité** : la couleur ne porte jamais seule l'information (libellé ou motif).
- **Maquettes** : Fondations, Main, Traçabilité, Planning.
- **Skills** : DV.

#### L11c [x] Reprise des composants de mesure
- **Objectif** : solder les remarques non bloquantes des revues L11a et L11b qui touchent `tokens-v2` et `ui-v2`, avant les couches.
- **Livrables** :
  - export ciblé des durées utilisées en JS (par ex. `@athena/tokens-v2/timing`, généré depuis `motion.delay.*`) ; `Toast.tsx` le lit au lieu de `resolved` ; poids vérifié dans le bundle ;
  - barre empilée au-delà de cinq parts en couleurs forcées (couleur par défaut ou limite documentée et testée) ; rendu de `Mark` vérifié dans Chromium ;
  - relecture des 8 captures `composants-*` de L11b.
- **Règle désormais suivie par l'orchestrateur** : les remarques non bloquantes d'un lot validé qui touchent le même paquet vont dans un lot de reprise, et non dans le lot suivant.

#### L12a [x] Composants : menus et onglets
- **Composants** : menu ; popover ; onglets soulignés, avec compteur et emplacement de plugin ; bascule `aria-pressed` ; navigation de section verticale groupée (Paramètres, Administration, Portefeuille).
- **Critères** : focus restitué ; `Échap` ferme ; aucune injection de `<style>`.
- **Maquettes** : Tracker, Ticket, Planning.
- **Reprend** les remarques reportées pour L12 (voir PROGRESS.md).

#### L12b [x] Composants : fil d'Ariane, tiroir, modale, barre de vues
- **Composants** : fil d'Ariane avec sélecteur de frères ; tiroir redimensionnable de 480 à 720 px ; modale ; barre de vues.
- **Critères** : le focus est piégé puis restitué ; `Échap` ferme ; aucune injection de `<style>`.
- **Maquettes** : Tracker, Ticket, Palette.

#### L13a [x] Composant : tableau virtualisé
- **Reprend** les remarques reportées pour ce lot (voir PROGRESS.md).
- **Composant** : tableau (TanStack Table et TanStack Virtual) : sélection par `X` et par plage, groupes repliables, tri, colonnes redimensionnables, édition en cellule, densités, chiffres tabulaires.
- **Critères** : 10 000 lignes affichées en moins d'1 s, mesuré par un test de performance en navigateur.
- **Maquettes** : Tracker, Portefeuille.

#### L13b [x] Composants : carte et états
- **Composants** : carte de tableau de bord (titre, lien vers la recherche source, largeurs) ; famille d'états : squelette, vide avec action nommée, erreur, interdit avec « qui peut agir », hors ligne, partiel.
- **Maquettes** : Main, MonTravail.

#### L14a [x] Composant : palette de commandes
- **Composant** : palette de commandes (cmdk sans son `Dialog` Radix, dans une modale React Aria) : groupes, surlignage, accords de touches, mode `>`.
- **Critères** :
  - aucun `<style>` injecté (vérifié sous CSP) ;
  - si cmdk injecte des styles, repli sur React Aria Autocomplete, noté dans `decisions.md`.
- **Maquettes** : Palette.

#### L14b [x] Composants : dates et chronomètre
- **Composants** : sélecteur de dates (jours ouvrés, localisé) ; chronomètre (pilule, pause et reprise).
- **Critères** : aucun `<style>` injecté (vérifié sous CSP).
- **Maquettes** : Main, MonTravail, Planning.

#### L15a [x] Composants : éditeur et mini-graphe
- **Composants** : éditeur Markdown (mentions `@`, clés de ticket) ; mini-graphe de liens (SVG).
- **Maquettes** : Ticket, Tracker.

#### L15b [x] Composant : `<Chart>`
- **Composant** : `<Chart>`, qui suit les règles du § 3.3 du prompt : ECharts 5.6 chargé à la demande, rendu SVG ; lecture des jetons ; `aria`, motifs `decal` ; vue tableau équivalente et export CSV marqué ; chaque point est un lien.
- **Critères** : le chunk ECharts est absent du bundle initial ; le graphe se rend sous CSP.
- **Maquettes** : Main, Traçabilité.
- **Skills** : DV.

#### L15c [x] Reprise des composants avant la revue du système de design
- **Objectif** : solder les remarques non bloquantes « Pour la reprise avant L16 » de PROGRESS.md (revues L11c à L15b), dans `tokens-v2` et `ui-v2`.
- **Critères** : chaque remarque listée est traitée ou explicitement renvoyée à L16 avec sa raison.

#### L16 [x] Revue du système de design
- **Objectif** : présenter le système de design complet pour validation.
- **Livrables** :
  - galerie complète (3 thèmes × 2 modes × 2 densités) ;
  - captures dans `docs/refonte-ihm/captures/L16/` ;
  - axe sans violation sur la galerie ;
  - `decisions.md` complet (bibliothèques, licences passées à `check-licenses`, jetons, thèmes).
- **Fin** : **arrêt et validation par l'utilisateur.**
- **Skills** : TS, UX.

### Phase C : coque (R3)

#### L17 [x] Coque et rail
- **Reprend** les remarques reportées pour ce lot (voir PROGRESS.md).
- **Livrables** :
  - mise en page (rail, barre, zone, emplacement du tiroir, bandeaux de marquage haut et bas) ;
  - rail global et rail du projet, filtrés par rôle, module et droit ;
  - favoris et récents ;
  - emplacement `menuItem` ;
  - repli en icônes, superposition sous 1024 px ;
  - squelette de toutes les routes du contrat. Une route pas encore livrée n'a **pas d'entrée visible**.
- **Maquettes** : Main, MonTravail.
- **Skills** : IA.

#### L18 [x] Barre haute
- **Reprend** les remarques reportées de la revue précédente (voir PROGRESS.md).
- **Livrables** :
  - fil d'Ariane avec sélecteurs ;
  - champ qui ouvre la palette ;
  - « Créer » (`N`, branché en L30) ;
  - chronomètre (worklog) ;
  - cloche en direct (SSE, non lus) ;
  - menu du profil.
- **Maquettes** : Main.

#### L19 [x] Palette Ctrl+K branchée
- **Livrables** :
  - projets, trackers, vues, tickets par clé ou par texte sur tous les projets, actions (créer, transition, ouvrir la matrice), commandes avec `>` ;
  - marquage et droits appliqués aux aperçus.
- **Critères** : une clé trouvée en moins de 3 s (e2e chronométré).
- **Maquettes** : Palette.

#### L20 [x] Panneau de détail et clavier
- **Reprend** les remarques reportées de la revue précédente (voir PROGRESS.md).
- **Livrables** :
  - tiroir piloté par l'adresse ;
  - `J` et `K`, `Entrée` pour la page complète, `Échap` ;
  - registre de raccourcis : `N`, `E`, `C`, `L`, `T`, `A`, `M`, `X`, `/`, `G` puis une lettre ;
  - aide-mémoire sur `?` ;
  - raccourcis affichés dans les info-bulles.
- **Maquettes** : Tracker.

#### L21 [x] Mobile, contrat d'URL, états globaux
- **Reprend** les remarques reportées pour ce lot (voir PROGRESS.md).
- **Livrables** :
  - barre basse (Mon travail, Projets, Chercher, Menu) et sélecteur de section ;
  - test exhaustif de `urls.md` (chaque route répond, chaque redirection aboutit) ;
  - écran interdit qui dit qui peut agir ;
  - bandeau hors ligne.
- **Maquettes** : Main, motif mobile.
- **Skills** : UX.

#### L22 [x] Bascule v1/v2 (B-01, back-end)
**Sur accord explicite seulement.**
- **Livrables** :
  - une clé `ui.v2` dans `FEATURES` de l'API, inscrite dans `besoins-api.md` ;
  - la v1 lit la clé et redirige vers `/v2` + chemin ;
  - la v2 propose « Revenir à l'ancienne interface » tant que la v1 existe ;
  - OpenAPI régénéré.
- **Critères** : e2e de bascule dans les deux sens.

Fin de phase : point d'étape.

### Phase D : fiche ticket (R4)
Motif M-Fiche, planches Ticket et Tracker (tiroir).

#### L23 [x] En-tête et champs
- **Livrables** :
  - en-tête : clé à copier, type, version, auteur, protection, titre, statut, transitions visibles, Lier, chronomètre, analyse d'impact ;
  - champs par sections selon la disposition du tracker ;
  - édition en place optimiste, enregistrement automatique annoncé, saisie gardée en cas de conflit ;
  - modes tiroir et page complète.

#### L24 [x] Types de champs
- **Livrables** :
  - éditeurs de chaque type de champ de l'API ;
  - règles de visibilité ;
  - droits par champ ;
  - emplacement `fieldType` des plugins.

#### L24b [x] Verrou d'édition d'un ticket (back-end)
**Décision et accord explicite de l'utilisateur (2026-11-26) : gel du back-end levé pour ce lot seulement.**
- **Règle** : le premier qui modifie un ticket en prend le verrou ; le verrou porte sur le ticket entier ; tant qu'il est tenu, toute écriture d'une autre personne sur ce ticket est refusée par le serveur, quelle que soit sa source (v2, v1, API, jeton, plugin, webhook entrant).
- **Livrables** :
  - poser, renouveler, rendre et lire le verrou d'un ticket (titulaire, depuis, expiration) ; expiration automatique après 5 minutes sans renouvellement ;
  - reprise forcée par le chef de projet du projet et l'administrateur, journalisée (audit) ;
  - refus explicite d'une écriture sous verrou d'autrui (code et corps d'erreur nommant le titulaire), contrôle de version actuel conservé comme filet ;
  - événements en direct sur le flux du ticket : verrou pris, rendu, expiré, repris de force ;
  - migration, tests unitaires et d'intégration, OpenAPI régénéré, besoin inscrit dans `besoins-api.md` (B-15), décision dans `decisions.md` ;
  - effet sur la v1 : ses écritures sous verrou d'autrui reçoivent le refus (aucune autre modification de la v1, noté comme écart).
- **Critères** : tests d'intégration du refus, de l'expiration et de la reprise forcée ; e2e live de deux sessions concurrentes.

#### L24c [x] Verrou d'édition d'un ticket (v2)
- **Reprend** la remarque reportée de la revue L24 (message de secours de la saisie) et les puces « Pour L24c ».
- **Livrables** :
  - la première modification d'un champ prend le verrou ; renouvellement pendant l'édition ; rendu à la fermeture du ticket, du tiroir ou de l'onglet, et après 5 minutes d'inactivité ;
  - pour les autres : fiche en lecture seule avec « En cours de modification par X depuis HH:MM », mise à jour en direct quand le verrou est rendu ;
  - reprise forcée pour le chef de projet et l'administrateur, avec confirmation ; la personne qui perd le verrou est prévenue et garde sa saisie à copier ;
  - message de secours de la saisie : texte entier dans une zone en lecture seule, nommée, de hauteur bornée et défilante, retours à la ligne conservés, sélection au clavier ;
  - D-37 et D-38 mises à jour (l'édition optimiste reste, sous verrou).
- **Critères** : e2e live de deux sessions (prise, refus, lecture seule, libération, reprise forcée, expiration).

#### L25 [x] Onglets Liens et Tests
- **Livrables** :
  - liens typés : créer, retirer, acquitter un suspect ;
  - mini-graphe ;
  - bandeau de citation StrictDoc suspecte ;
  - résultats de test.

#### L26 [x] Onglets Code et Temps
- **Livrables** :
  - Code : références, branche et merge request depuis le ticket, rétroportages (créer, suivre, annuler) ;
  - Temps : saisie, estimé, passé, reste, lien avec le chronomètre.

#### L27 [x] Onglet Discussion et pièces jointes
- **Livrables** : commentaires, mentions, Markdown, pièces jointes (quotas, aperçu marqué).

#### L28 [x] Onglets Historique et Approbation
- **Livrables** :
  - Historique : diff Git par champ, restauration, comparaison, versions incluses dans une baseline ;
  - Approbation : circuit nominatif et horodaté ;
  - emplacement `artifactTab` des plugins.

Fin de phase : point d'étape.

### Phase E : trackers et vues (R5)

#### L29 [x] Liste dense de tracker
- **Livrables** :
  - `/p/:p/t/:tracker/:vue` ;
  - bandeau de workflow ;
  - puces de filtre et ATQL (`filter-query`) dans l'adresse ;
  - filtres enregistrés ;
  - regroupement ;
  - mise à jour en direct (SSE) ;
  - index `/p/:p/trackers`.
- **Maquettes** : Tracker.

#### L30 [x] Création contextuelle et actions de masse
- **Livrables** :
  - création par `N` ou « Créer » : cible déduite de l'adresse, on reste sur la page, toast « Ouvrir <clé> », ouverture dans le tiroir ;
  - barre de masse : assigner, transition, lier, déplacer ;
  - aperçu avant exécution, puis toast « Annuler ».
- **Maquettes** : Board, Tracker.

#### L31 [x] Board
- **Livrables** :
  - `/p/:p/board[/:board]`, plusieurs boards par projet ;
  - colonnes par statut, limite de travail en cours, couloirs ;
  - déplacer une carte déclenche la transition, avec une alternative au clavier ;
  - cartes enrichies (merge request, pipeline, suspect, bloquant).
- **Maquettes** : Board.

#### L32 [x] Arbre parent/enfant
- **Livrables** : vue Arbre, avec réordonnancement et rattachement par glisser-déposer et au clavier.
- **Motif** : M-Liste.

#### L33 [x] Documents StrictDoc
- **Livrables** :
  - `/p/:p/documents[/:doc]` : arbre, nœud, citations ;
  - recherche, couverture par source ;
  - synchronisation, indexation, réécriture (`writeback`) selon les droits.
- **Motif** : M-Liste et M-Fiche.

#### L34 [x] Recherche
- **Livrables** :
  - `/recherche` et `/p/:p/recherche` (préfiltrée) ;
  - texte libre, ATQL avec auto-complétion et erreurs précises ;
  - facettes ;
  - recherches enregistrées de l'organisation.
- **Critères** : p95 inférieur à 500 ms.
- **Motif** : M-Liste.

Fin de phase : point d'étape.

### Phase F : Mon travail et tableaux de bord (R6)

#### L35 [x] Moteur de tableaux de bord
- **Livrables** :
  - grille de 12 colonnes ;
  - onglets (8 par portée au plus) ;
  - organisation des cartes (glisser, clavier, largeur), catalogue par rôle ;
  - chaque carte mène à sa recherche source.
- **Maquettes** : Main, MonTravail.
- **Skills** : DV.

#### L36 [x] Cartes, première série
- **Livrables** : liste, KPI, anneau, barres, indicateur, activité, échéances, mentions.
- **Skills** : DV.

#### L37 [x] Cartes, deuxième série
- **Livrables** : cartes de pilotage (risques, état de la plateforme, finances du projet, portefeuilles, etc.), soit le reste du catalogue des 23 gabarits.
- **Skills** : DV.

#### L38 [x] Mon travail
- **Livrables** :
  - « À approuver » (`/v1/me/approvals`) ;
  - mentions ;
  - liens suspects qui me concernent ;
  - feuille de temps hebdomadaire (saisie au clavier en h:mm, soumission) ;
  - préférence de projet comme accueil.
- **Maquettes** : MonTravail.

#### L39 [x] Boîte de réception
- **Livrables** : `/notifications` (filtres par type, lu, archivage, tri au clavier) et abonnements.
- **Motif** : M-Liste.

#### L40 [x] Gabarits de tableaux de bord (administration)
- **Livrables** : créer, dupliquer, masquer, aperçu, défauts par type × rôle.
- **Motif** : M-Bento et M-Liste.

Fin de phase : point d'étape.

### Phase G : projet (R7)

#### L41 [x] Vue d'ensemble du projet
- **Livrables** :
  - `/p/:p` : méta (dates, sponsor, description), santé, KPI, avancement par tracker, activité, « à traiter », jalons ;
  - notes de statut ;
  - modules actifs.
- **Maquettes** : Main.

#### L42 [x] Backlog et sprints
- **Livrables** :
  - backlog ordonné au clavier ;
  - sprints : créer, démarrer, clôturer avec report ;
  - burndown.
- **Motif** : M-Colonnes et M-Liste.

#### L43 [x] Versions et roadmap
- **Livrables** : contenu, publication, notes de version, roadmap.
- **Motif** : M-Temps.

#### L44 [x] Gantt : lecture
- **Livrables** :
  - lignes virtualisées (fluide à 500) ;
  - échelle de temps ;
  - chemin critique ;
  - calque de baseline avec l'écart en jours ouvrés ;
  - jalons ;
  - légende.
- **Maquettes** : Planning.
- **Skills** : DV.

#### L45 [x] Gantt : édition
- **Livrables** :
  - glisser, étirer, lier, clavier, « Lier à… » ;
  - replanification en un commit, avec toast « Annuler » ;
  - cycle refusé avec un message clair.
- **Maquettes** : Planning.

#### L46 [x] Planning : Board, Liste et Versions
- **Livrables** : onglets Board, Liste et Versions sur le même périmètre, filtres dans l'adresse, « Figer une baseline ».
- **Maquettes** : Planning.

Fin de phase : point d'étape.

### Phase H : rapports du projet (R8)
Motif M-Analyse.

#### L47 [x] Rapports et Avancement
- **Livrables** : `/p/:p/rapports/:r`, vélocité, flux cumulé, indicateurs, qualité.
- **Skills** : DV.

#### L48 [x] Traçabilité
- **Livrables** :
  - score, règles de l'organisation et du projet avec leur taux ;
  - matrice entre deux trackers (une cellule vide sert à créer un lien) ;
  - suspects avec acquittement groupé ;
  - export.
- **Maquettes** : Traçabilité.
- **Skills** : DV.

#### L49 [x] Conformité, tailoring, cycle de vie
- **Livrables** :
  - import de clauses ;
  - matrice de tailoring (clause × catégorie) ;
  - conformité et export ;
  - phases, critères et gates avec décision.

#### L50 [x] Risques et Activité
- **Livrables** :
  - matrice 5 × 5, 4 paliers nommés, score écrit dans chaque case ;
  - liste ;
  - flux d'activité.
- **Skills** : DV.

#### L51 [x] Livraison
- **Livrables** : dépôts, pipelines, DORA, rétroportages.
- **Skills** : DV.

#### L52 [x] Charge et finances du projet, fiche projet imprimable
- **Livrables** :
  - charge et finances du projet, selon les rôles ;
  - fiche projet d'une page en PDF par le navigateur, avec le marquage.

Fin de phase : point d'étape.

### Phase I : portefeuille (R9)
Motifs M-Synthèse et M-Temps. Volume de test : 300 projets.

#### L53 [x] Portefeuilles et page de portefeuille
- **Livrables** :
  - santé (forcée, avec note) et tendance ;
  - filtres ;
  - alertes ;
  - risques majeurs.
- **Maquettes** : Portefeuille.

#### L54 [x] Roadmap consolidée, gates, MTA
- **Livrables** : phases, revues, versions, réel contre baseline.
- **Maquettes** : Planning et Portefeuille.
- **Skills** : DV.

#### L55 [x] Revues, dossier imprimable, instantanés
- **Livrables** : revues et dossier imprimable, instantanés, comparaison, rétention.

#### L56 [x] Risques consolidés, actions, alertes, décisions
- **Livrables** : risques consolidés, actions, centre d'alertes, décisions de portefeuille et leur application.

#### L57 [x] Dépendances, objectifs, scoring, valeur acquise
- **Livrables** :
  - dépendances entre projets et propagation ;
  - objectifs ;
  - modèle de scoring versionné, classement, scénarios en lecture ;
  - valeur acquise.
- **Skills** : DV.

#### L58 [x] Demandes et journal d'usage
- **Livrables** : demandes (conversion en projet, refus) et journal d'usage.

#### L59 [x] Charge et Capacité
- **Livrables** : `/charge` et `/capacite` (équipes, disponibilités, absences, allocations en ETP).
- **Skills** : DV.

#### L60 [x] Finances, première partie
- **Livrables** : `/finances` (rôle `athena-finance` seul) : catégories, taux par profil, budget, engagements.

#### L61 [x] Finances, deuxième partie
- **Livrables** :
  - réels : saisie et import CSV idempotent ;
  - prévisions, coût du temps, EAC et alertes.
- **Skills** : DV.

Fin de phase : point d'étape.

### Phase J : paramètres et administration (R10)
Motifs M-Liste et M-Fiche. Toute modification de configuration affiche l'aperçu d'impact de l'API avant validation.

#### L62 [x] Paramètres du projet : membres et accès
- **Livrables** : `/p/:p/parametres/:s`, Membres, Accès et marquage (listes d'ayants droit, marquage, contrôle export).

#### L63 [x] Configuration des trackers : champs
- **Livrables** : champs avec aperçu d'impact et champs partagés du projet.

#### L64 [x] Configuration des trackers : statuts, workflow, disposition
- **Livrables** :
  - statuts et teintes ;
  - éditeur de transitions au clavier ;
  - disposition de la fiche ;
  - mode d'historique, type, administrateurs délégués.

#### L65 [x] Boards, automatisations, baselines, approbations
- **Livrables** :
  - boards ;
  - automatisations (3 modèles, activation, exécutions) ;
  - baselines (créer, comparer, exporter) ;
  - approbations requises.

#### L66 [x] Intégrations du projet
- **Livrables** : GitLab, dépôts, sources d'historique, reconstruction depuis Git, migration des clés.

#### L67 [x] Administration, première partie
- **Livrables** :
  - `/admin` ;
  - types et gabarits de tracker ;
  - gabarits de projet versionnés (publication, export, import, aperçu, montée de version) ;
  - types de liens, règles de couverture, champs partagés de l'organisation.

#### L68 [x] Administration, deuxième partie
- **Livrables** :
  - cycle de vie ;
  - calendrier ouvré ;
  - apparence : thèmes de la v2, thème par défaut, thèmes autorisés ;
  - icône de marque ;
  - modules ;
  - réglages PPM ;
  - équipes.
- **Skills** : TS.

#### L69 [x] Administration, troisième partie
- **Livrables** :
  - plugins ;
  - webhooks (livraisons, rejeu) ;
  - sources entrantes ;
  - imports Jira et Tuleap avec rapport ;
  - types de champ ;
  - état de la plateforme ;
  - RGPD.

Fin de phase : point d'étape.

### Phase K : profil, parité, retrait (R11)

#### L70 [x] Profil et préférences
- **Livrables** :
  - préférences : thème, mode, densité, accueil, langue ;
  - jetons d'accès personnels ;
  - export de mes données ;
  - préférences de notification (par événement, résumé par courriel) ;
  - favoris (ordre).

#### L71 [x] Vérification de parité
- **Livrables** :
  - inventaire 358 sur 358 « Implémenté » ;
  - correspondance de l'ancienne suite e2e avec `tests-v2` ;
  - mesures de performance (§ 10 du prompt) ;
  - axe sur 3 thèmes × 2 modes × écrans principaux ;
  - `check-external-urls --dist` ;
  - nouvelles références visuelles.
- **Fin** : **arrêt et relecture des références par l'utilisateur.**
- **Skills** : UX.

#### L72 [x] Retrait de l'ancienne interface
**Sur accord explicite seulement.**
- **Livrables** :
  - la v2 passe à la racine `/` ;
  - suppression de `apps/web` ;
  - nettoyage du Dockerfile, de nginx, de la CI et des e2e ;
  - documentation et `STATE.md` mis à jour.

Point en suspens : la génération du thème de la page de connexion Keycloak dépend des anciens paquets de thèmes. Il faut la rebrancher sur `tokens-v2` (voir R5). **Traité en L72.**

### Phase L : parité fonctionnelle (ajoutée le 2026-12-03)

Origine : le tri des remarques reportées (`reste-a-faire.md`, § 1.1). 30 des 33 « écarts » de l'inventaire sont des fonctions que la v1 offrait, que l'API sert, et que la v2 n'a jamais construites ; la v1 étant supprimée (L72), elles n'ont plus d'interface. Décision de l'utilisateur (2026-12-03) : les livrer avant de pousser la branche.

Règles : celles du § 3 (définition de « fait »), sans exception. Back-end figé : toutes les opérations existent ; un manque de l'API va dans `besoins-api.md`. Règle de la phase J reconduite : toute modification de configuration affiche l'aperçu d'impact avant validation. Chaque lot passe ses opérations de « écart » à « oui » dans `docs/ui-v2/inventaire.md`, met à jour `urls.md`, ajoute une décision `D-nn` si un choix le demande, et retire la ligne de `reste-a-faire.md`. Numéros de tâche : `T-(0276+nn)`, comme les autres lots.

#### L73 [x] Projets : liste et création
- **Opérations** : `Core_createProject` (lecture `Core_listProjects`, `Template_list`, `Template_versions`).
- **Livrables** :
  - écran `/projets` : liste des projets visibles (clé en mono, nom, criticité), filtre texte, lien vers la vue d'ensemble ;
  - « Créer un projet » (administrateur) : clé, nom, gabarit de projet publié et sa version, criticité ; aperçu avant validation ; le projet créé s'ouvre ;
  - entrée « Projets » au rail global et à la barre basse mobile ; la préférence d'accueil « Projets » mène à un écran livré.
- **Motif** : M-Liste et M-Dialogue.

#### L74 [x] Créer un tracker
- **Opérations** : `Core_createTracker` (lecture `TrackerType_list`, `TrackerTemplate_list`).
- **Livrables** : dans Paramètres du projet, Trackers, « Créer un tracker » (`?creer=1`, cible de la redirection `/p/:p/trackers/new`) : départ d'un gabarit ou d'un type de tracker, clé et nom, champs, statuts et transitions repris du départ ; aperçu avant validation ; le tracker créé ouvre ses paramètres.
- **Motif** : M-Liste et M-Dialogue.

#### L75 [x] Projet : informations générales, phases, cycle de vie
- **Opérations** : `ProjectMeta_patch`, `ProjectTemplate_phaseDates`, `Lifecycle_transition` (lectures `ProjectMeta_get`, `ProjectTemplate_status`, `Lifecycle_forProject`, `Lifecycle_config`).
- **Livrables** :
  - section `general` des Paramètres du projet : dates de référence, sponsor, description, granularité de la capacité ;
  - section `gabarit` : phases du gabarit et leurs dates prévues (début, fin, revue) ;
  - Vue d'ensemble : changer l'état du cycle de vie du projet (transitions permises, motif, confirmation).
- **Motif** : M-Fiche.

#### L76 [x] Types de lien et règles de couverture du projet
- **Opérations** : `Core_createLinkType`, `Coverage_createProject`, `Coverage_updateProject`, `Coverage_removeProject` (lectures `Core_listLinkTypes` et règles du projet).
- **Livrables** : sections `types-de-lien` (liste, créer) et `regles-de-couverture` (liste, créer, modifier, supprimer avec confirmation) des Paramètres du projet, aperçu avant validation.
- **Motif** : M-Liste.

#### L77 [x] Circuit d'approbation d'un tracker
- **Opérations** : `ItemApproval_flow`, `ItemApproval_setFlow`.
- **Livrables** : onglet `approbation` des Paramètres du tracker : activer le circuit, étapes ordonnées (revue ou approbation, approbateurs nommés ou rôle, nombre minimal) réordonnables au clavier, aperçu avant validation.
- **Motif** : M-Fiche.

#### L78 [x] Fiche ticket : sprint et citation de document
- **Opérations** : `Agile_itemSprint`, `Integrations_docLink`.
- **Livrables** : champ Sprint de la fiche (sprint courant du ticket, lien vers le sprint, déplacement par les opérations de sprint déjà livrées) ; « Ajouter une citation » dans l'onglet Liens (source documentaire et nœud cherchés).
- **Motif** : M-Fiche.

#### L79 [x] Portefeuilles : gestion et rattachement des projets
- **Opérations** : `Portfolio_create`, `Portfolio_update`, `Portfolio_remove`, `Portfolio_setProject`, `Portfolio_removeProject`.
- **Livrables** : créer, modifier et supprimer un portefeuille (confirmation) ; rattacher un projet (type, objet), forcer sa santé avec une note, le retirer.
- **Motif** : M-Synthèse et M-Dialogue.

#### L80 [x] Scénarios de portefeuille
- **Opérations** : `Prioritization_scenarioCreate`.
- **Livrables** : créer un scénario (décalage d'un ticket, réallocation d'ETP, montant budgétaire), puis son évaluation déjà livrée.
- **Motif** : M-Synthèse.

#### L81 [x] Favoris et récents
- **Opérations** : `Pin_favorite`, `Pin_visit`.
- **Livrables** : étoile « Favori » sur un projet, un tracker, une vue et un ticket ; visite enregistrée à l'ouverture d'un projet ou d'un ticket, pour que les « Récents » du rail vivent.
- **Motif** : coque.

#### L82 [x] Gabarits de tableau de bord
- **Opérations** : `DashboardTemplate_one`, `DashboardTemplate_update`, `DashboardTemplate_catalog`, `Dashboard_proposed`, `Dashboard_apply`.
- **Livrables** : Administration : ouvrir et modifier un gabarit (onglets, cartes tirées du catalogue, rôles), aperçu avant validation ; Mon travail : gabarits proposés pour mon rôle, application (ajouter ou remplacer) avec aperçu.
- **Motif** : M-Bento et M-Liste.

#### L83 [x] Extensions des plugins
- **Opérations** : `Integrations_pluginAction`, `Integrations_pluginConnector`, `Integrations_pluginWidget`, `Integrations_listWidgets`.
- **Livrables** : actions de plugins dans le menu de la fiche ; connecteurs dans Intégrations du projet (tester, synchroniser) ; cartes de plugins dans le catalogue de Mon travail et leur rendu.
- **Motif** : M-Fiche et M-Bento.

#### L84 [x] Vérification de la parité fonctionnelle
- **Livrables** : inventaire sans écart de fonction ; `parite-e2e-v1-v2.md` sans écart de parcours ; série complète (`pnpm check`, e2e stub, axe) ; captures des écrans ajoutés ; `reste-a-faire.md` et `STATE.md` à jour.
- **Fin** : **arrêt et compte rendu à l'utilisateur**, puis push de la branche sur son accord.

#### L85 [x] Écarts restants de l'inventaire (ajouté le 2026-12-03 après L84)
- **Origine** : compte rendu de L84. Décision de l'utilisateur (2026-12-03) : `Integrations_indexDocs` est un écart accepté (contrat de la CI, la synchronisation indexe déjà) ; les deux autres écarts sont comblés.
- **Opérations** : `SavedFilter_setDefault`, `Notify_mentionable`.
- **Livrables** :
  - liste du tracker : « Définir par défaut » et « Retirer le défaut » sur la vue partagée ouverte (chef de projet, administrateur), aperçu qui nomme la vue remplacée ;
  - éditeurs Markdown de la fiche (commentaire, texte riche) : personnes proposées après « @ » cherchées par `…/mentionable?q=` (seules celles qui peuvent lire le ticket), repli sur les membres du projet si la recherche échoue ;
  - inventaire (361 « oui », 1 écart accepté), axe dans les 4 contextes et captures des deux étapes, série complète.
- **Motif** : M-Liste et M-Fiche.
- **Fin** : arrêt et compte rendu à l'utilisateur, puis push de la branche sur son accord.

#### L86 [x] Noms des personnes à la place des identifiants de compte (ajouté le 2026-12-04 après L85)
- **Origine** : demande de l'utilisateur (2026-12-04) : « Affiche les noms à la place des identifiants techniques partout où ce n'est pas le cas ». Un parcours des 282 adresses de la base de développement (texte et attributs `aria-label`, `title`, `alt`) a trouvé des identifiants de compte sur 5 écrans.
- **Opérations** : aucune nouvelle ; lectures existantes `Member_list` (`GET /v1/projects/:p/members`) et `Member_users` (`GET /v1/users`).
- **Livrables** :
  - résolveur partagé `shell/people-names.ts` (`usePeopleNames`) : membres du projet, annuaire de l'organisation pour les rôles qui le lisent, utilisateur connecté ; libellé de repli sans identifiant (« Personne hors du projet », « Compte inconnu ») ;
  - liste du tracker : colonnes des champs « personne » et regroupement par ces champs ; backlog : avatar du responsable ; Paramètres › Membres : « Ajouté par » ; Paramètres du tracker › Administrateurs : identifiant retiré ; rapport Charge : personne d'une allocation ; Capacité : légende des disponibilités et absences ; Finances › Taux et Équipes : libellés « nom (identifiant de connexion) » ;
  - besoin d'API B-26 pour les personnes hors du projet que les rôles sans annuaire ne peuvent pas nommer ; série complète.
- **Motif** : M-Liste.
- **Fin** : arrêt et compte rendu à l'utilisateur, puis push de la branche sur son accord.

#### L87 [x] Lecture des noms des comptes pour tous les rôles (ajouté le 2026-12-04 après L86)
- **Origine** : compte rendu de L86. Décision de l'utilisateur (2026-12-04) : modifier l'API pour lever B-26 (exception à la règle 14, comme L22).
- **Opérations** : nouvelle `Member_names` (`GET /v1/users/names?subjects=`), lisible par tous les rôles, 100 identifiants au plus, nom affiché seulement.
- **Livrables** :
  - API : service et route, tests du service et HTTP (rôles, cloisonnement des organisations, plafond) ; contrat OpenAPI et SDK régénérés (363 opérations) ;
  - interface : `usePeopleNames` lit les noms des identifiants rencontrés par lots, sans plus lire les membres ni l'annuaire ; « Personne hors du projet » disparaît ;
  - inventaire (363/363), B-26 fait, D-80 ; série complète.
- **Motif** : M-Liste.
- **Fin** : arrêt et compte rendu à l'utilisateur, puis push de la branche sur son accord.

## 6. Dépendances

- La phase A précède tout.
- Ordre de la phase B :
  - L05 → L06 → L08 ;
  - L07 en parallèle logique de L05 et L06, mais exécuté en séquence ;
  - L08 → L09 → L10 → L11a à L15b → L16.
- La phase C dépend de la phase B validée.
- Les phases D à K suivent l'ordre du § 9 du prompt. Trois lots dépendent de la fiche (phase D) : L29 pour le tiroir, L38 pour le temps, L45 pour la création de lien.
- L22 peut glisser en fin de phase J sans bloquer le reste.
- L72 passe après la validation de L71.

## 7. Risques

| # | Risque | Parade |
|---|---|---|
| R1 | Volume : 72 lots. Durée et coût élevés. | Une instance par lot, PROGRESS.md comme relais, point d'étape tous les 3 lots. |
| R2 | Écrans sans planche (environ 50) : dérive visuelle. | Motifs de référence (§ 4) ; contrôle des captures par le relecteur ; planches supplémentaires possibles (question Q2). |
| R3 | Une dépendance injecte `<style>` (cmdk via Radix, bibliothèques DnD). | e2e sous CSP dès L09 ; React Aria par défaut ; repli documenté. |
| R4 | Le Gantt ne tient pas 500 lignes, ou la liste ne tient pas 10 000 lignes. | Virtualisation dès L13 et L44, avec une mesure dans les critères du lot. |
| R5 | La page de connexion Keycloak et les références visuelles v1 dépendent des anciens thèmes. | Traité en L72, jamais avant. |
| R6 | Quota SSE de 3 connexions. | Une connexion partagée (L07) ; tests v1 et v2 jamais en même temps. |
| R7 | Points d'extension des plugins absents de l'API. | Emplacements vides et contrats décrits dans `besoins-api.md`. |
| R8 | Le dictionnaire de la v1 (1 476 lignes) reflète ses écrans. | Dictionnaire v2 neuf ; seuls le vocabulaire et les messages d'erreur sont repris. |
| R9 | Planches contradictoires. | Arbitrages du § 2, soumis à validation. |

## 8. Questions tranchées le 2026-11-23

Réponses : Q1 oui (L22 autorisé, bascule par `ui.v2`) ; Q2 dériver des motifs, aucune planche supplémentaire ; Q3 arbitrages du § 2 validés ; Q4 arrêts en fin de phase A, fin de phase B, L71 et L72 ; Q5 `encre` et `encre-contraste` ; Q6 PROGRESS.md remplace les CONTEXT.md, STATE.md mis à jour en fin de phase.

Questions d'origine :

- **Q1. Bascule v1/v2.** Elle demande une ligne dans l'API (liste fermée des modules) et une petite redirection dans la v1 (L22). D'accord ? Autre option : la v2 reste accessible sur `/v2/` sans bascule jusqu'au retrait.
- **Q2. Écrans sans planche.** Faut-il dériver des motifs (proposé), ou produirez-vous d'autres planches dans Claude Design ? Les écrans prioritaires seraient alors Backlog, Recherche, Boîte de réception, Risques, Finances, Paramètres de tracker, Administration et mobile.
- **Q3. Arbitrages du § 2.** Les validez-vous, en particulier la barre haute toujours complète et « Traçabilité » rangée sous Rapports ?
- **Q4. Arrêts.** Le prompt demande un arrêt après R0, après R1 et après R2. Je propose deux arrêts : fin de la phase A (inventaire et parcours ensemble) et fin de la phase B (système de design). S'y ajoutent les arrêts de L71 et de L72. Ailleurs, un simple point d'étape.
- **Q5. Noms des thèmes.** `encre` (clair et sombre) et `encre-contraste`. Le contraste élevé n'a pas de planche : il est dérivé par règles.
- **Q6. Relais.** PROGRESS.md remplace les `CONTEXT.md` par tâche pendant la refonte. `STATE.md` est mis à jour à chaque fin de phase. D'accord ?
