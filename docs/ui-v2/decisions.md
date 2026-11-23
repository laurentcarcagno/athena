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
  - une section d'écran est un segment d'adresse quand c'est une destination du rail ou de la palette (Paramètres, Rapports, Administration, Portefeuille), un paramètre `onglet` sinon (Profil, Finances, Boîte de réception, Paramètres du tracker, Fiche ticket) ;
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
  - rattachement : `team-member` aux deux profils d'ingénierie, `pm` et `manager` au chef de projet, `pmo`, `director` et `finance` au profil PMO et directeur, `qa` à l'assurance qualité, `admin` à l'administrateur ; le test exige que les huit rôles soient rattachés ;
  - le prompt ne définit aucun raccourci pour le temps : la saisie se fait par la palette (« temps 2h » sur le ticket en contexte) tant que l'utilisateur n'a pas tranché ;
  - les chemins du chef de projet supposent qu'il a aussi le rôle `team-member` (B-03).
- Alternatives écartées : compter la saisie et sa validation comme deux actions (gonfle tous les chemins sans rien dire de l'effort) ; créer un profil « manager » ou « finance » (le prompt n'en fixe que six).
- Conséquences : `parcours.md` est contrôlé par `contract.test.ts`. Le temps passé dépend du module `ppm.capacity` (`WorklogController`), désactivé par défaut : sans lui, l'onglet Temps, le chronomètre et la feuille de temps n'existent pas.
