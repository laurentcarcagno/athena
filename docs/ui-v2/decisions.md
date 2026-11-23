# Décisions de la refonte IHM

Journal des choix de conception et d'outillage de la v2. Une entrée par décision, la plus récente en bas.
Bibliothèques : chaque ajout est justifié ici et passe `tools/check-licenses.mjs`.

Gabarit :

```
## D-nn : titre (lot Lnn)
- Contexte :
- Décision :
- Alternatives écartées :
- Conséquences :
```

---

## D-01 : polices des maquettes livrées en local (lot L01)
- Contexte : les planches de `design/` chargent Inter et JetBrains Mono depuis Google Fonts, ce qui est interdit en réseau isolé.
- Décision : `@fontsource/inter` et `@fontsource/jetbrains-mono` 5.1.0 (licence OFL-1.1, autorisée par `check-licenses`), en `devDependencies` de la racine. `tools/ui-v2/render-maquettes.mjs` intercepte la feuille Google Fonts et les fichiers `woff2`, et les remplace par les fichiers locaux (jeu `latin`, graisses 400 à 700 pour Inter, 400 et 500 pour JetBrains Mono).
- Alternatives écartées : télécharger les polices à l'exécution (réseau) ; copier des `woff2` dans le dépôt (doublon des paquets).
- Conséquences : le rendu des PNG est reproductible hors réseau. Le script interrompt et signale toute autre requête externe.

## D-02 : Playwright résolu depuis `e2e` (lot L01)
- Contexte : Playwright n'est déclaré que dans `e2e/package.json`, et pnpm ne le remonte pas à la racine.
- Décision : le script d'outillage résout `@playwright/test` depuis `e2e/package.json` (`createRequire`), sans ajouter de dépendance à la racine. Si le Chromium attendu par la version de Playwright n'est pas installé, il se rabat sur le plus récent Chromium déjà présent (ou sur `CHROMIUM_PATH`).
- Conséquences : aucun téléchargement de navigateur. Un nouveau paquet d'outillage qui veut Playwright doit passer par le même mécanisme ou déclarer sa propre dépendance.

## D-03 : inventaire contrôlé par un test, rôles calculés (lot L02)
- Contexte : le prompt exige qu'aucune route d'API ne reste sans place dans l'interface, avec ses rôles.
- Décision : `docs/ui-v2/inventaire.md` est un tableau par domaine (identifiant, méthode et chemin, écran ou action, rôles, droit projet, implémenté). `apps/web-v2/src/inventory.test.ts` le compare à `docs/api/openapi.json` : mêmes identifiants, méthodes, chemins et rôles, une seule place par opération, aucun mot « item » ni « artefact ». Les rôles se déduisent de `x-athena-roles` et de la règle du garde d'authentification (qualité, manager et PMO ont aussi les droits d'un membre d'équipe, le directeur en lecture seule). Les 358 opérations sont placées (24 domaines) et le test n'admet aucune exception : tout rôle de `x-athena-roles` doit être connu de l'inventaire, le total de la synthèse doit égaler le nombre d'opérations, et la colonne « Écran ou action » commence par un écran du glossaire (`apps/web-v2/src/screens.ts`) ou par « Aucun écran ». Depuis L04, `contract.test.ts` contrôle en plus que chaque section citée par l'inventaire (« Paramètres du projet, Membres ») est déclarée avec son adresse dans `urls.md`.
- Alternatives écartées : un fichier JSON généré (illisible pour la relecture) ; des rôles saisis à la main sans contrôle (dérive certaine) ; une liste d'opérations en attente tolérée par le test (écartée en L03 : elle laissait passer des opérations sans place).
- Conséquences : un lot d'écran ne modifie que la colonne « Implémenté ». Toute nouvelle opération d'API fait échouer le test tant qu'elle n'est pas placée, et toute nouvelle section d'écran tant qu'elle n'a pas d'adresse.

## D-04 : contrat d'URL et redirections (lot L04)
- Contexte : les adresses actuelles sont citées dans des documents et des courriels (prompt § 3.2). La v2 est servie sous `/v2/` pendant la refonte (plan, constat C2). Le contrat est extrait de `apps/web/src/App.tsx` par Grep sur `path=` et `Navigate` seulement.
- Décision :
  - toutes les adresses existantes sont conservées avec le même sens ; les nouvelles sont additives (`/admin/:s`, `/portefeuilles/:clé/:s`, `/p/:p/sprints/:id`) ; l'état d'une vue passe par des paramètres de requête réservés (`onglet`, `tab`, `vue`, `ticket`, `q`, `atql`, `filtre`, `tri`) ;
  - une section d'écran est un segment d'adresse quand c'est une destination du rail ou de la palette (Paramètres, Rapports, Administration, Portefeuille), un paramètre `onglet` sinon (Profil, Finances, Boîte de réception, Capacité, Paramètres du tracker, Fiche ticket) ;
  - toute redirection vise la destination finale, sans chaîne (`/p/:p/manage` mène à `/p/:p/parametres/general`, pas à `/p/:p/parametres`) ;
  - une adresse dont le module est inactif, ou que le rôle n'ouvre pas, affiche un écran qui dit qui peut agir, au lieu du repli silencieux vers `/` de la v1 (prompt § 5.1) ;
  - `:vue` vaut `tableau` (liste dense, valeur de la redirection d'origine), `board` ou `arbre` ; toute autre valeur mène à `tableau` ;
  - `/help` est conservée ; `/widgets-test` (page de test de la v1) redirige vers `/` ;
  - la préférence « projet comme accueil » ne s'applique qu'à l'arrivée sur `/` depuis l'extérieur ; le rail Mon travail ouvre toujours `/`.
- Alternatives écartées : un préfixe de version dans toutes les adresses de façon permanente (casse les adresses citées) ; Mon travail à une autre adresse que `/` (casse l'accueil) ; des sections de Portefeuille en paramètre `onglet` (les adresses `roadmap` et `revues/:id` existent déjà en segments).
- Conséquences : `urls.md` est contrôlé par `contract.test.ts` (adresses du § 3.2, redirections sans chaîne ni collision, rail, sections, rôles promis ⊆ rôles de l'API). L'écran « Trackers » entre dans le glossaire des écrans (`screens.ts`). Deux points restent à confirmer par les e2e du lot qui livre la coque : les valeurs de `:vue` autres que `tableau` que la v1 acceptait, et la route index de `/p/:p/…` (non relevées par le Grep).

## D-05 : parcours chiffrés par profil (lot L04)
- Contexte : le prompt (§ 5.2) fixe six profils et quatre objectifs mesurables, mais ni la façon de compter une action ni le rattachement de tous les rôles Keycloak.
- Décision :
  - une action est un geste distinct : un clic, une touche ou un accord de touches, ou une saisie de texte avec sa validation ; un choix au clavier dans une liste (flèches puis `Entrée`) vaut une action ; lire ne compte pas. Le test recalcule le nombre d'actions de chaque ligne à partir de ses étapes ;
  - rattachement : `team-member` aux deux profils d'ingénierie, `pm` au chef de projet, `pmo` et `director` au profil PMO et directeur, `qa` à l'assurance qualité, `admin` à l'administrateur, `finance` et `manager` à leurs profils dédiés (D-09) ; le test exige que les huit rôles soient rattachés ;
  - un objectif se mesure sur des chemins que le test recalcule : l'objectif 1 ne suppose pas le premier résultat de la palette, l'objectif 3 compte les entrées du rail dont l'adresse est `/p/:p/…`, l'objectif 4 compte les actions une fois dans le projet (l'arrivée est comptée à part).
- Alternatives écartées : compter la saisie et sa validation comme deux actions (gonfle tous les chemins sans rien dire de l'effort). (Profils « manager » et « finance » : d'abord écartés, puis créés à la demande de l'utilisateur, voir D-09.)
- Conséquences : `parcours.md` est contrôlé par `contract.test.ts`.

## D-06 : le chef de projet a toujours aussi le rôle membre d'équipe (lot L04, revue)
- Contexte : le garde d'authentification donne les droits d'un membre d'équipe à qa, manager, pmo et, en lecture, director, mais pas à pm. Un compte qui n'aurait que `athena-pm` ne lirait aucun ticket.
- Décision (utilisateur) : tout chef de projet porte aussi `athena-team-member`. B-03 devient une hypothèse de déploiement, plus un besoin d'API. L'inventaire donne `pm` à toute opération ouverte au membre d'équipe (97 lignes) et `inventory.test.ts` applique la même règle. Le realm de développement la respecte : `pm.dev` a `athena-pm` et `athena-team-member`, ce que `contract.test.ts` vérifie.
- Alternatives écartées : ajouter `pm` à la règle du garde (modification d'API).
- Conséquences : la procédure de création de compte et le guide d'exploitation doivent le dire.

## D-07 : le module ppm.capacity est toujours actif (lot L04, revue)
- Contexte : le temps passé (onglet Temps, chronomètre, feuille hebdomadaire), les allocations, la capacité et les dépendances entre projets sont sous `ppm.capacity`, dont la valeur par défaut est `false` dans `feature.service.ts`.
- Décision (utilisateur) : le module est toujours actif. La v2 n'y conditionne ni écran, ni onglet, ni entrée du rail, et n'affiche pas son interrupteur. Activer toujours le module demande une modification d'API : B-07.
- Alternatives écartées : garder l'interrupteur et masquer le temps quand il est inactif.
- Conséquences : tant que B-07 n'est pas traité, un administrateur doit activer le module à la main, sinon les routes de temps répondent 404.

## D-08 : la touche H saisit du temps (lot L04, revue)
- Contexte : le prompt (§ 8.2) liste N, E, C, L, T, A, M, J/K, X, G puis une lettre, /, Ctrl+K et ?, sans raccourci pour le temps, alors que la saisie de temps doit se faire sans souris.
- Décision (utilisateur) : `H` (heures), libre parmi ces raccourcis. Saisir du temps vaut 2 actions : `H`, puis la durée avec `Entrée`. Le tableau « Raccourcis » de `parcours.md` est contrôlé : touches uniques, celles du prompt toutes présentes, `H` seule touche ajoutée, toute touche employée dans un parcours déclarée.
- Alternatives écartées : une commande de la palette (« temps 2h »), 3 frappes au lieu de 2 et un chemin différent de celui des autres actions.

## D-09 : profils dédiés pour finance et manager (lot L04, revue)
- Contexte : le prompt ne fixe que six profils ; finance (coûts et budgets) et manager (charge des équipes qu'il dirige) n'y ont pas leur place.
- Décision (utilisateur) : `parcours.md` compte huit profils : les six du prompt, plus Finance et Manager, chacun avec son besoin dominant, ses écrans prioritaires et ses tâches chiffrées. Le profil Finance suit B-04 (pas de projet ouvert, rail réduit).
- Alternatives écartées : rattacher finance à PMO et directeur, et manager au chef de projet (décision D-05 d'origine).

## D-10 : Équipes sort de l'Administration, l'Administration est réservée à l'administrateur (lot L04, revue)
- Contexte : Équipes était rangé dans Administration, que le rail promettait aussi à pm, pmo, director et manager, alors que `/admin` est réservé à `athena-admin`.
- Décision (utilisateur) : Équipes devient la section `/capacite?onglet=equipes` de la page Capacité (`ppm.portfolios` reste son module). L'entrée Administration du rail et toutes ses sections sont réservées à `athena-admin`. L'inventaire passe de « Administration, Équipes » à « Capacité, Équipes » (8 lignes) et `contract.test.ts` exige `admin` seul pour chaque section d'Administration et pour l'entrée du rail.
- Alternatives écartées : Équipes sous un autre écran (Charge), Administration ouverte en lecture à d'autres rôles.

## D-11 : format et outillage des jetons (lot L05)
- Contexte : le prompt (§ 7.2) demande un modèle de jetons propre en trois niveaux (primitives, sémantiques, composants), des thèmes clair, sombre et contraste élevé, et un contrôle de contraste en CI. Le plan (L05) fixe le format DTCG et un générateur maison sans dépendance. Les thèmes de la v1 (`@nuance/themes`) ne s'appliquent pas à la refonte (prompt § 1.3).
- Décision :
  - paquet `packages/tokens-v2` (`@athena/tokens-v2`). Sources au format DTCG (JSON : `$value`, `$type`, `$description`, alias `{chemin.du.jeton}`, composites `typography` et `shadow`) rangées par niveau : `tokens/primitives/` (littéraux, racine `core`), `tokens/themes/<thème>/` (sémantique : `base.json`, `light.json`, `dark.json`, `density-normal.json`, `density-compact.json`) et `tokens/components/` ;
  - règles du modèle, vérifiées à la compilation : seules les primitives portent un littéral ; un jeton sémantique est un alias vers une primitive ou un jeton sémantique ; un jeton de composant est un alias vers un jeton sémantique ou de composant, jamais vers une primitive ; types concordants, pas de cycle ; mêmes jetons dans les deux modes, les deux densités et tous les thèmes ;
  - générateur en Node sans dépendance (`scripts/lib/model.mjs`, `emit.mjs`, `scripts/build.mjs`), typé par JSDoc et `tsc --checkJs`. Sortie dans `dist/` : `tokens.css`, `fonts.css` et `fonts/*.woff2` (Inter et JetBrains Mono, jeu latin, avec leur licence OFL), `index.js` et `index.d.ts` (types `ThemeId`, `Mode`, `Density`, `TokenName`, table des valeurs finales par contexte, pour les tests de contraste du lot L06 et la galerie du lot L08) ;
  - CSS : `[data-theme="x"]` (jetons statiques et de composant), `[data-theme="x"][data-mode="light|dark"]` (couleurs, élévations, `color-scheme`), `[data-theme="x"][data-density="normal|compact"]` (hauteurs de ligne et texte de cellule), puis un bloc `prefers-reduced-motion` qui ramène les durées à 1 ms. Les trois attributs se posent sur le même élément (`<html>`, ou la racine d'un aperçu). Les primitives ne sont pas émises : aucun composant ne peut les lire. Un jeton de composant est émis comme renvoi `var(--ath-…)` vers un jeton sémantique, qui se résout sur l'élément ;
  - une typographie est développée en une variable par membre (`-family`, `-size`, `-weight`, `-letter-spacing`, `-line-height`) ; une ombre est une seule variable ; les tailles de police sont émises en `rem` (le texte suit le réglage du navigateur), les autres dimensions en `px`.
- Écarts au format DTCG, assumés : unité `em` acceptée pour l'interlettrage ; type `string` pour la casse des étiquettes et les chiffres tabulaires ; extensions `$extensions.athena.emit` (`rem`) et `$extensions.athena.reduced` (valeur sous mouvement réduit) ; clés limitées aux minuscules, chiffres et tirets (une clé ne peut pas contenir de point, d'où les pas d'espacement nommés en px).
- Alternatives écartées : Style Dictionary (une dépendance et ses transformations pour trois sorties, sans contrôle des niveaux) ; `@nuance/theming` (moteur de la v1, lié à ses thèmes et sans niveau composant) ; CSS écrit à la main (aucune parité contrôlée, aucun type) ; `@media (prefers-color-scheme)` dans le CSS (le mode système est résolu par l'exécution des thèmes au lot L08, qui pose `data-mode`).
- Conséquences : un nouveau thème (`encre-contraste`, lot L06) est un dossier de plus sous `tokens/themes/` ; le générateur refuse tout thème qui n'a pas exactement les mêmes jetons. Le lint du lot L06 interdit la lecture d'une variable de primitive : elle n'existe pas dans le CSS.

## D-12 : valeurs des jetons, relevés et écarts aux planches (lot L05)
- Contexte : les planches (`design/`) ne fixent qu'une partie des valeurs ; certaines se contredisent ou ne respectent pas le contraste AA exigé par le plan.
- Décision :
  - **relevés tels quels** : neutres, cinq états (validé, en cours, à risque, bloquant, suspect), 5 teintes de statut qui coïncident avec ces états, échelle de 28 à 10 px, rayons, hauteurs de ligne (40 et 32), dimensions de la coque, élévations de la palette et de la barre de masse ;
  - **fusion de valeurs voisines** (une à deux unités d'écart) : `#EEF0F3` dans `#EEF0F4`, `#E9ECF3` dans `#E9ECF1`, `#C9CED8` dans `#C9CFDB`, `#2A3042` dans `#2A3040`, `#FAFBFC` dans `#FBFBFC`, `#1F2638` dans `#1C2232` ; `#2B3345` (bordure de la palette) devient la bordure de contrôle ; `#23384A` (pastille de type) et `#1E2431` (séparateur) ne deviennent pas des jetons ;
  - **texte tertiaire** : `#6B7385` (clair) et `#7C859A` (sombre) n'atteignent pas 4,5:1 sur le survol, la sélection ou les puces (4,0 à 4,4:1). Le jeton `text.subtle` prend `#636B7D` en clair et `#848DA2` en sombre, ce qui donne au moins 4,5:1 sur tous les fonds de la coque. Les teintes originales restent des primitives (`neutral.350`, par exemple, sert au trait de la teinte grise) ;
  - **bordure de champ** : `#D3D8E1` (clair) et `#262D3D` (sombre) font 1,3 à 1,4:1, alors que la bordure est la seule limite du champ (WCAG 1.4.11, 3:1). `border.field` prend `#7C859A` en clair et `#636B7D` en sombre : au moins 3:1 sur le champ, la surface et le fond de page dans les deux modes. La bordure des boutons secondaires et des touches (`border.control`) reste à la valeur des planches : le libellé porte la limite de ces contrôles ;
  - **anneau de focus sur surface inversée** : `color.focus.ring` (encre en clair) se confond avec le fond du toast et de la barre de masse (1:1). `color.focus.ring-inverse` (papier en clair, encre en sombre, 16:1 sur `inverse.bg`) alimente `toast.focus` et `bulk-bar.focus` ;
  - **coque** : le rail déplié fait 232 px (Main, plan § 2) alors que Fondations écrit 240 px ; le champ de recherche de la barre haute fait 280 px (Main, plan § 2) alors que 6 planches sur 7 dessinent 240 px. Le plan fait foi dans les deux cas ;
  - **mouvement réduit** : les durées passent à 1 ms et non à 0 ms, pour que `transitionend` et `animationend` restent émis (primitive `core.duration.reduced`) ;
  - **polices** : chaque `@font-face` porte le `unicode-range` du jeu `latin` de Fontsource ;
  - **paires connues sous 3:1**, à traiter au lot L06 : `color.data.neutral` sur la surface (2,57 en clair, 1,74 en sombre) et le trait « à risque » sur `bg-track` en clair (2,85). Parade : un libellé (« À faire », « À risque ») porte déjà le sens, la couleur n'est jamais seule. `test/encre.test.mjs` fige ces trois mesures pour que la correction les retire du test ;
  - **espacement** : grille de 4 px avec les demi-pas 2, 6, 10 et 14 (et 18), que les planches emploient plus de 200 fois ; **rayons** : le rayon de 3 px des planches est ramené à 2 ou 4 px, ceux de 9 et 13 px à la pilule ; **tailles de texte** absentes de l'échelle du plan (9, 17, 20 et 30 px) : non retenues, ce sont des variantes locales des planches, le plan fait foi ;
  - **casse** : les planches mettent en capitales les en-têtes de colonne et les titres de bloc. La casse est le jeton `font.transform.label` (`uppercase` ; `none` la ramène en casse de phrase) : la charte de la v1 (casse de phrase) est suspendue par le prompt, à confirmer à la revue ;
  - **teintes de statut** : les 12 noms de l'API (gray, slate, blue, sky, teal, green, lime, yellow, orange, red, pink, purple), chacune avec fond, texte, bordure et trait. Blue, green, red et purple reprennent les planches ; gray et slate, sky, teal, lime, yellow, orange et pink sont dérivées avec les mêmes profils de luminosité ; « à risque » (ambre) est un état distinct de `yellow` et `orange`. Le test vérifie que les noms sont ceux de `apps/api/src/core/hues.ts`, que les 12 fonds sont distincts, le texte à 4,5:1 sur son fond et le trait à 3:1 sur la surface, dans les deux modes ;
  - **palette de données** : 8 teintes à ordre fixe, validées par le script de la compétence `dataviz` sur les surfaces `#FFFFFF` (clair) et `#151A24` (sombre) : lumière et chroma dans la bande, séparation entre voisines pour les daltoniens 8,3 (clair) et 8,4 (sombre) pour 8 requis, distinction en vision normale 18,5 et 19,3 pour 15 requis, contraste d'au moins 3:1. Les teintes 2 à 5 du clair sont assombries par rapport à la palette de référence pour atteindre 3:1 ; la valeur « à faire » (`data.neutral`) est un neutre hors palette ;
  - **valeurs dérivées** (absentes des planches) : mouvement (100, 160, 240 ms ; courbes standard, entrée, sortie ; durées à 1 ms sous mouvement réduit), anneau de focus (encre ou papier, décalé de 2 px), surface inversée en mode sombre, voile en mode clair, ombres du mode opposé, ligne ajoutée et retirée en clair, fonds discrets (`state.*.subtle`) en sombre, bordures bleue, ambre et rouge en sombre, bordure du chronomètre, états désactivés, empilement (`layer`).
- Alternatives écartées : garder `#6B7385` et `#7C859A` en limitant leur emploi (le contrôle du lot L06 devrait connaître chaque emploi) ; une teinte de marque dérivée de l'icône (interdit par le prompt § 7.1).
- Conséquences : le lot L06 reprend `tests de contraste de base` de `packages/tokens-v2/test/encre.test.mjs` (texte, états, teintes, palette de données, focus) et les étend à toutes les paires et au contraste élevé.

## D-13 : contraste élevé, contrôle des contrastes et lint-v2 (lot L06)
- Contexte : le prompt (§ 7.2) demande un thème à contraste élevé et un contrôle automatique des contrastes pour chaque thème et chaque mode ; le plan (L06) ajoute un lint des littéraux. Le contraste élevé n'a pas de planche (plan, Q5) : il est dérivé par règles.
- Décision :
  - **thème `encre-contraste`** : un dossier de plus sous `tokens/themes/` (mêmes cinq fichiers que `encre`, mêmes modes et mêmes densités, 984 jetons contrôlés au total). Règles de dérivation : texte à 7:1 au moins sur toutes les surfaces (AAA 1.4.6) ; repères, traits d'état et palette de données à 4,5:1 ; bordures de carte, de contrôle et de champ à 4,5:1 ; filets à 3:1 ; surfaces aplaties (clair : papier et gris très clair ; sombre : noir `#000000` et `#0B0E14`) ; marquage rouge assombri (`red.750`, 8,8:1) dans les deux modes ; filet de 2 px (`size.border`) et anneau de focus de 3 px (`size.focus-ring`), seuls écarts de `base.json` ; densités identiques (test) ;
  - **primitives ajoutées** (`tokens/primitives/color-contrast.json`, toutes « Dérivé ») : `neutral.850` et `neutral.900` ; par teinte, `150` et `350` (texte et trait en sombre), `750` et `675` (texte et trait en clair) seulement quand l'échelon existant ne tient pas le seuil ; `chart.contrast-light.1` à `8` ; `core.size.3`. Chaque valeur est la couleur de même teinte et de même chroma (OKLCH) la plus proche de l'échelon d'origine qui tient le seuil sur tous ses fonds ;
  - **palette de données** : en sombre, la palette de `encre` tient déjà 4,5:1 et est reprise telle quelle ; en clair, 5 des 8 teintes sont assombries. Validation avec le script `dataviz` : clair (surfaces `#FFFFFF` et `#F5F6F8`, la palette se pose aussi sur le fond de page) CVD 8,1 pour 8 requis, vision normale 15,8 pour 15 requis ; sombre (surface `#0B0E14`) CVD 8,4, vision normale 19,3 ; bande de clarté, chroma et contraste : réussis. La valeur « à faire » (`data.neutral`) est `neutral.400` (clair) et `neutral.340` (sombre) ;
  - **seuils non-texte** : WCAG n'a pas de critère AAA pour les composants graphiques. Le projet fixe 4,5:1 pour les repères et les bordures (sortes `ui` et `edge`) et 3:1 pour les filets (`separator`) en contraste élevé. En AA, les bordures de carte, de panneau et de puce et les filets sont **mesurés mais non exigés** (la surface et le libellé portent la limite, comme en D-12) ; la bordure de champ reste à 3:1 (1.4.11) ;
  - **contrôle** (`scripts/check-contrast.mjs`, `contrast/pairs.json`) : 255 paires par thème et par mode (1 020 mesures), lues dans les sources et non dans `dist/` ; une couleur qui varie avec la densité est une erreur (le contrôle ne lit qu'une densité). Il couvre les 12 teintes (texte, trait, bordure), les 5 états, la palette de données (8 et la valeur « à faire »), le focus (y compris sur surface inversée), les composants. Il échoue si une paire est sous son seuil, si un jeton de couleur n'est ni dans une paire ni exempté (5 exemptions motivées : texte et fond inactifs, transparent, voile, `bg.strong`), si une paire vise un jeton absent ou translucide, ou si un thème n'a pas de niveau ;
  - **corrections de `encre`** (les trois paires de D-12) : le trait « à risque » en clair passe de `amber.600` à `amber.650` (`#BE7614`, 3,06:1 sur la piste, d'un cran plus sombre) ; la valeur « à faire » passe à `neutral.350` (3,7:1, clair) et `neutral.375` (3,3:1, sombre). Ces trois teintes sont dérivées, pas relevées des planches. La paire `border.field` sur `bg.hover` en sombre (3,04:1) est déclarée dans le contrôle ;
  - **lint-v2** (`scripts/lint-v2.mjs`, `scripts/lib/lint-v2.mjs`), dans `@athena/tokens-v2` car il lit la liste des variables émises : `no-color-literal`, `no-size-literal`, `no-duration-literal`, `no-style-prop`, `no-dom-style`, `no-primitive-read`, `unknown-token`, `disable-sans-raison`. CSS lu par un découpeur sans dépendance, scripts par l'arbre de `typescript`. Une requête de média n'accepte que la valeur d'un jeton `breakpoint` (une variable CSS ne s'y emploie pas). `0`, `%`, `fr` et `100dvh` restent permis. Désactivation locale : `lint-v2-disable-next-line <règle> : <raison>`, raison obligatoire. Tests et `.d.ts` exclus ;
  - **branchement** : `pnpm lint` du paquet enchaîne Prettier et le contrôle des contrastes ; `lint` de `apps/web-v2` appelle lint-v2 (`pnpm check` les exécute par `turbo run lint`). Turbo ne hashait pas les jetons pour le lint de `apps/web-v2` : `@athena/tokens-v2` est déclaré en devDependency et `apps/web-v2/turbo.json` ajoute `tokens/`, `scripts/` et `package.json` du paquet aux entrées du lint (contrôlé par `turbo run lint --dry=json` : 24 fichiers de `tokens-v2` dans le hash, qui change quand un jeton change). Les fichiers fautifs sont dans `packages/tokens-v2/fixtures/lint-v2/`, hors des dossiers contrôlés.
- Alternatives écartées : un paquet `lint-v2` séparé (il dupliquerait la lecture des jetons) ; ESLint et stylelint (deux dépendances et des règles de plugin pour trois contrôles propres au dépôt) ; contrôler le contraste sur `dist/` (impose un build avant le lint) ; une règle de lint sur les nombres passés à des bibliothèques (`size={16}`), non vérifiable sans connaître l'API de chaque composant.
- Conséquences : un composant de la v2 qui lit une variable absente de `tokens.css` échoue au lint ; un jeton de couleur ajouté sans paire fait échouer le contrôle des contrastes ; `packages/ui-v2` (L10) branche lint-v2 dans son `lint`.
