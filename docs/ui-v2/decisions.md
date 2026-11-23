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
