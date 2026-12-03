# Contrat d’URL de l’interface v2

Les adresses de l’interface actuelle sont un contrat : elles figurent dans des documents et des courriels. La v2 les garde toutes, ajoute les siennes et ne casse aucune adresse existante (prompt § 3.2). Le test `apps/web-v2/src/contract.test.ts` contrôle ce fichier : toutes les adresses du § 3.2 y figurent, chaque redirection mène à une route déclarée sans chaîne, chaque section citée par l’inventaire a son adresse, chaque écran a son entrée du rail.

## Lecture

- Les paramètres suivent le prompt : `:p` (clé du projet), `:clé` (clé d’un portefeuille ou d’un ticket, `SAT1-REQ-0042`), `:tracker`, `:vue`, `:r` (rapport), `:s` (section), `:board`, `:doc`, `:id`.
- **Statut** : `existante` si l’adresse était relevée dans `apps/web/src/App.tsx` de l’ancienne interface (supprimée en L72 ; lecture par Grep sur `path=` et `Navigate`, voir `regles-metier-extraites.md`), `nouvelle` sinon. Une adresse nouvelle ne remplace jamais une existante.
- **Redirection** : côté client, elle remplace l’entrée de l’historique. L’ancienne adresse reste valable sans limite de durée. Elle conserve la requête (`?…`), fusionnée avec celle de la cible. Aucune redirection n’en appelle une autre (pas de chaîne).
- Les segments sont en français, en minuscules, sans accent, séparés par des tirets. Seules les clés (`:p`, `:clé`) gardent leur forme.
- **Préfixe** : depuis le retrait de la v1 (L72), l’application est servie à la racine `/` (base Vite `/`, `basename` du routeur `/`) : toutes les adresses de ce fichier se lisent telles quelles, sans préfixe. L’adresse de retour de Keycloak (`/auth/callback`) ramène à l’adresse demandée telle quelle. La bascule v1/v2 (L22, B-01, D-36) a été retirée avec la v1 : plus d’interrupteur `ui.v2`, plus de « Revenir à l’ancienne interface ».
- **Module** : clé d’un module d’organisation (`ppm.portfolios`, `ppm.roadmap`, `ppm.finance`, `ppm.demand`, liste fermée de `Feature_list`) ou module de projet (`overview`, `trackers`, `planning`, `traceability`, `conformity`, `documents`, `code`, `activity`, `members`, liste de `ProjectOverview_modules`). Un module inactif retire l’entrée du rail ; l’adresse reste valide (voir « Adresse refusée »). `—` : aucune condition. `ppm.capacity` est toujours actif (D-07) : il ne conditionne rien, ni la Capacité, ni les dépendances, ni le temps passé. Les modules de projet `overview`, `trackers`, `planning`, `activity` et `members` existent toujours.
- **Rôles** : calculés dans `inventaire.md` (union des rôles des opérations de la section). Ils disent qui peut ouvrir la section ; les actions d’écriture dépendent en plus du droit projet ou tracker (colonne « Droit projet » de l’inventaire).

## Rail

Le rail est identique partout (plan § 2). Il se lit de haut en bas.

### Rail global

| Entrée | Adresse | Module | Rôles |
|---|---|---|---|
| Mon travail | `/` | — | tous |
| Boîte de réception | `/notifications` | — | admin, pm, pmo, director, manager, qa, team-member |
| Recherche | `/recherche` | — | admin, pm, pmo, director, manager, qa, team-member |
| Projets | `/projets` | — | admin, pm, pmo, director, manager, qa, team-member |
| Portefeuilles | `/portefeuilles` | ppm.portfolios | admin, pm, pmo, director, finance |
| Charge | `/charge` | ppm.portfolios | admin, pm, pmo, director, manager |
| Capacité | `/capacite` | — | admin, pm, pmo, director, manager, qa, team-member |
| Finances | `/finances` | ppm.finance | admin, pm, pmo, director, finance |
| Favoris | — | — | admin, pm, pmo, director, manager, qa, team-member |
| Récents | — | — | admin, pm, pmo, director, manager, qa, team-member |
| Plugins | — | — | emplacement réservé, vide (B-02) |
| Administration | `/admin` | — | admin |

### Rail du projet

Ordre fixe. Un module inactif retire son entrée sans décaler les autres. Les trackers du projet suivent, regroupés par groupe, sous l’entrée Trackers.

| Entrée | Adresse | Module |
|---|---|---|
| Vue d’ensemble | `/p/:p` | overview |
| Backlog | `/p/:p/backlog` | trackers |
| Board | `/p/:p/board` | trackers |
| Planning | `/p/:p/planning` | planning |
| Trackers | `/p/:p/trackers` | trackers |
| Documents | `/p/:p/documents` | documents |
| Rapports | `/p/:p/rapports/avancement` | au moins un rapport accessible |
| Paramètres | `/p/:p/parametres/membres` | — |

## Écrans et entrée du rail

Chaque écran du glossaire de l’inventaire a une adresse et une entrée du rail. « Aucune » : l’écran n’a pas d’entrée propre, la colonne dit comment l’atteindre.

| Écran | Adresse | Entrée du rail |
|---|---|---|
| Mon travail | `/` | Mon travail |
| Boîte de réception | `/notifications` | Boîte de réception |
| Recherche | `/recherche` | Recherche |
| Recherche du projet | `/p/:p/recherche` | Recherche : même page, préfiltrée par le projet courant |
| Projets | `/projets` | Projets : liste des projets visibles et filtre, « Créer un projet » réservé à l’administrateur (livrée L73) |
| Portefeuilles | `/portefeuilles` | Portefeuilles |
| Portefeuille | `/portefeuilles/:clé` | Portefeuilles : sections Santé (L53), Roadmap, Gates et Jalons (L54), Instantanés et Revues (L55), Risques, Actions, Alertes et Décisions (L56), Dépendances, Objectifs, Scoring, Scénarios et Valeur acquise (L57) et Demandes (L58) livrées, ainsi que le journal d’usage de la page Portefeuilles (L58) |
| Charge | `/charge` | Charge : équipes et charge par personne livrées (L59), équipe choisie dans l’adresse (`?equipe=`) |
| Capacité | `/capacite` | Capacité : onglet Capacité livré (L59, fenêtre `?du=&au=`, `?granularite=`, `?equipe=`, personne `?personne=`, projet `?projet=`) et onglet Équipes (`?onglet=equipes`, L59) |
| Finances | `/finances` | Finances : onglets Catégories, Taux et Projet livrés (L60), réels (saisie et import CSV idempotent), prévisions et coût du temps livrés sur l’onglet Projet (L61), projet choisi dans l’adresse (`?projet=`) |
| Profil | `/profil` | Aucune : menu du profil de la barre haute |
| Administration | `/admin` | Administration |
| Vue d’ensemble du projet | `/p/:p` | Vue d’ensemble |
| Backlog | `/p/:p/backlog` | Backlog |
| Page du sprint | `/p/:p/sprints/:id` | Backlog : lien depuis le volet Sprints |
| Board | `/p/:p/board` | Board |
| Planning | `/p/:p/planning` | Planning : vue Gantt par défaut depuis L44 |
| Versions | `/p/:p/planning?vue=versions` | Planning : vue Versions |
| Trackers | `/p/:p/trackers` | Trackers |
| Vues du tracker | `/p/:p/t/:tracker/:vue` | Trackers : le tracker, dans son groupe |
| Vue Arbre du tracker | `/p/:p/t/:tracker/arbre` | Trackers : le tracker, vue Arbre |
| Barre de vues du projet | composant de `/p/:p/t/:tracker/:vue` et de `/p/:p/recherche` | Trackers : le tracker, sous le titre de la page |
| Documents | `/p/:p/documents` | Documents |
| Rapports | `/p/:p/rapports/:r` | Rapports : rapports Avancement (L47), Traçabilité (L48), Conformité (L49), Risques, Activité (L50), Livraison (L51) et Charge (L52) livrés, les autres en squelette |
| Paramètres du projet | `/p/:p/parametres/:s` | Paramètres : sections Membres et Accès livrées en L62, Trackers et Champs partagés en L63, les autres en note de non-livraison |
| Paramètres du tracker | `/p/:p/parametres/trackers/:tracker` | Paramètres : sections Champs (L63), Général, Statuts, Workflow, Disposition de la fiche et Administrateurs (L64) livrées (onglet `?onglet=…`), atteinte par le lien « Configurer » de la section Trackers ; la section Approbation reste en note de non-livraison |
| Fiche ticket | `/p/:p/a/:clé` | Aucune : on l’atteint depuis une liste, la palette ou un lien |
| Fiche projet imprimable | `/p/:p/fiche` | Vue d’ensemble : action de l’en-tête |
| Aide | `/help` | Aucune : menu du profil et touche `?` |
| Page introuvable | toute autre adresse | Aucune : lien de retour vers Mon travail |

Composants de la coque, sans adresse propre : Coque (cadre de l’application), Rail et Rail du projet (ci-dessus), Barre haute (fil d’Ariane, palette, Créer, chronomètre, cloche, profil), Création contextuelle (touche `N` et bouton Créer), Connexion (`/auth/login`, redirection vers l’identité, hors routeur). « Aucun écran » : appels de machine à machine, sans adresse d’interface.

## Routes

| Adresse | Statut | Écran | Module ou rôle |
|---|---|---|---|
| `/` | existante | Mon travail | compte connecté |
| `/projets` | existante | Projets (livrée L73 : liste filtrable, création d’un projet depuis un gabarit, aperçu avant validation ; le projet créé s’ouvre sur `/p/:p`) | compte connecté |
| `/recherche` | existante | Recherche | compte connecté |
| `/notifications` | existante | Boîte de réception | compte connecté |
| `/profil` | existante | Profil | compte connecté |
| `/help` | existante | Aide : aide-mémoire des raccourcis (touche `?`) | compte connecté |
| `/admin` | existante | Administration | admin |
| `/admin/:s` | nouvelle | Administration, section `:s` | rôles de la section |
| `/charge` | existante | Charge (livrée L59 : équipes, charge par personne, `?equipe=`) | ppm.portfolios |
| `/capacite` | existante | Capacité (livrée L59 ; section Équipes : `?onglet=equipes`) | compte connecté |
| `/finances` | existante | Finances (livrée L60 : onglets Catégories, Taux et Projet, `?onglet=` ; `?projet=` pour l’onglet Projet ; L61 : réels, import CSV, prévisions et coût du temps sur l’onglet Projet) | ppm.finance |
| `/portefeuilles` | existante | Portefeuilles ; « Créer un portefeuille » (admin, pmo, L79) | ppm.portfolios |
| `/portefeuilles/:clé` | existante | Portefeuille, section Santé (L53), avec les actions « Figer un instantané » et « Préparer la revue » (L55) et « Gérer les projets » (admin, pmo, pm, L79) ; l’en-tête porte « Modifier » et « Supprimer le portefeuille » (admin, pmo, L79) | ppm.portfolios |
| `/portefeuilles/:clé/roadmap` | existante | Portefeuille, section Roadmap (L54) : frise, projets et jalons (`?vue=`), baseline comparée (`?baseline=`), projets clos inclus (`?clos=1`) | ppm.portfolios |
| `/portefeuilles/:clé/instantanes` | nouvelle | Portefeuille, section Instantanés (L55) : liste, détail (`?id=`), comparaison (`?a=&b=`), prise d’un instantané manuel, rétention | ppm.portfolios |
| `/portefeuilles/:clé/revues` | nouvelle | Portefeuille, section Revues (L55) : liste et préparation d’une revue, dossier à `/revues/:id` | ppm.portfolios |
| `/portefeuilles/:clé/revues/:id` | existante | Portefeuille, dossier de revue imprimable (L55) : impression par le navigateur (A4, marquage en tête), lu par `GET …/reviews/:id` | ppm.portfolios |
| `/portefeuilles/:clé/:s` | nouvelle | Portefeuille, section `:s` — risques, actions, alertes et décisions livrées en L56 (D-51), dépendances, objectifs, scoring, scénarios et valeur acquise livrées en L57 (D-52), demandes livrées en L58 (D-53) ; « Créer un scénario » dans la section Scénarios (admin, pmo, L80, D-73) | ppm.portfolios, ou ppm.demand selon la section |
| `/p/:p` | existante | Vue d’ensemble du projet | overview |
| `/p/:p/fiche` | existante | Fiche projet imprimable (action de l’en-tête de la vue d’ensemble) | overview |
| `/p/:p/backlog` | existante | Backlog | trackers |
| `/p/:p/sprints/:id` | nouvelle | Page du sprint | trackers |
| `/p/:p/board` | existante | Board : index des boards du projet (configurés, plus un board virtuel `~<tracker>` par tracker) | trackers |
| `/p/:p/board/:board` | existante | Board (`:board` = clé d’un board configuré, ou `~<tracker>` pour le board d’un tracker) | trackers |
| `/p/:p/planning` | existante | Planning | planning |
| `/p/:p/trackers` | existante | Trackers | trackers |
| `/p/:p/t/:tracker/:vue` | existante | Vues du tracker (`:vue` vaut `tableau`, `board`, `arbre`, `matrice`, `document`, `timeline` ou `calendrier`, les vues du type du tracker) | trackers |
| `/p/:p/recherche` | existante | Recherche du projet | compte connecté, droits du projet |
| `/p/:p/documents` | existante | Documents | documents |
| `/p/:p/documents/:doc` | existante | Documents, page d’un document | documents |
| `/p/:p/rapports/:r` | existante | Rapports, rapport `:r` | module du rapport |
| `/p/:p/parametres/:s` | existante | Paramètres du projet, section `:s` (L62 : `membres` et `acces` livrées — listes d’ayants droit, contrôle export, aperçu d’impact avant validation ; L63 : `trackers` et `champs-partages` livrées — liste des trackers avec lien « Configurer », bibliothèque de champs partagés du projet, aperçu d’impact avant validation ; L65 : `boards`, `automatisations`, `baselines` et `approbations` livrées — création de board, 3 modèles d’automatisation + activation + exécutions, baselines (créer, comparer, exporter), approbations requises et décisions, aperçu d’impact avant validation ; les autres sections en note de non-livraison) | rôles de la section |
| `/p/:p/parametres/:s/:tracker` | existante | Paramètres du tracker (`:s` vaut `trackers`, onglet `?onglet=` ; L63 : `champs` livré — champs avec aperçu d’impact avant validation, les autres onglets en note de non-livraison) | administrateur du tracker pour écrire |
| `/p/:p/a/:clé` | existante | Fiche ticket (page complète) ; L78 : bloc Sprint (lien vers `/p/:p/sprints/:id`) et « Ajouter une citation » dans l’onglet Liens | droits du projet et du tracker |

Toute autre adresse affiche l’écran « Page introuvable » avec un lien de retour (existant : `*` et `/p/:p/*`).

**Accueil** : `/` affiche Mon travail. Si la préférence « accueil » vaut `projects` (valeurs de l’API : `work`, `projects`, aucune), l’arrivée sur `/` depuis l’extérieur (connexion, adresse sans chemin) ouvre `/projets`, la liste des projets, en remplaçant l’entrée de l’historique (relevé sur l’ancienne interface réelle en L22 : `projects` ouvre `/projets`, `work` et aucune préférence ouvrent Mon travail ; la préférence ne désigne pas un projet) ; un clic sur Mon travail dans le rail ouvre toujours `/` (D-04).

## Redirections

Toutes les lignes sont relevées dans `App.tsx`. Là où la cible d’origine était elle-même une redirection (`parametres`), la v2 vise directement la destination finale (`parametres/general`) pour éviter toute chaîne.

| Ancienne adresse | Cible | Origine |
|---|---|---|
| `/me` | `/` | existante |
| `/org` | `/admin` | existante |
| `/p/:p/dashboard` | `/p/:p` | existante |
| `/p/:p/t/:tracker` | `/p/:p/t/:tracker/tableau` | existante |
| `/p/:p/tracabilite` | `/p/:p/rapports/tracabilite` | existante |
| `/p/:p/conformite` | `/p/:p/rapports/conformite` | existante |
| `/p/:p/code` | `/p/:p/rapports/livraison` | existante |
| `/p/:p/activite` | `/p/:p/rapports/activite` | existante |
| `/p/:p/membres` | `/p/:p/parametres/membres` | existante |
| `/p/:p/admin` | `/p/:p/parametres/automatisations` | existante |
| `/p/:p/trackers/:tracker/config` | `/p/:p/parametres/trackers/:tracker` | existante |
| `/p/:p/roadmap` | `/p/:p/planning?vue=versions` | existante |
| `/p/:p/manage` | `/p/:p/parametres/general` | existante, cible adaptée |
| `/p/:p/planification` | `/p/:p/parametres/general` | existante, cible adaptée |
| `/p/:p/parametres` | `/p/:p/parametres/general` | existante, adresse nue |
| `/p/:p/rapports` | `/p/:p/rapports/avancement` | existante, adresse nue |
| `/p/:p/trackers/new` | `/p/:p/parametres/trackers?creer=1` | existante, ouvre le dialogue Créer un tracker |
| `/widgets-test` | `/` | existante, page de test interne non reprise |

Le prompt (§ 3.2) cite ces redirections sans leur préfixe : `/roadmap`, `/tracabilite`, `/conformite`, `/code`, `/activite`, `/membres`, `/planification`, `/manage` et `/trackers/:t/config` n’existent que sous `/p/:p`, comme le montre l’extraction. `/p/:p/t/:tracker/:vue` avec une valeur de `:vue` inconnue de la v2 mène à `tableau`, requête conservée (voir D-04).

### Adresse refusée

Une adresse valide dont le module est inactif, ou dont le rôle n’ouvre pas l’écran, ne redirige pas en silence : l’écran dit ce qui manque (« Le module Finances est désactivé. Un administrateur peut l’activer dans Administration, Modules ») et propose le retour à Mon travail. Aucune entrée du rail ne mène à cet état (prompt § 5.1).

## Paramètres de requête

L’état d’une vue est dans l’adresse (prompt § 3.3). Les noms ci-dessous sont réservés ; tout autre filtre de liste est un paramètre nommé comme son champ.

| Paramètre | Écrans | Valeurs |
|---|---|---|
| `onglet` | Fiche ticket | `liens`, `tests`, `code`, `temps`, `discussion`, `historique`, `approbation`, `plugin-<id>` |
| `ticketOnglet` | Tiroir de détail d’un ticket (avec `ticket`) | mêmes valeurs que `onglet` ; propre au tiroir pour ne pas écraser `onglet` de l’écran dessous, il part avec `ticket` à la fermeture |
| `onglet` | Paramètres du tracker, Profil, Finances, Boîte de réception, Capacité, Portefeuilles, Administration (Gabarits de tableau de bord : `defauts`) | identifiants de la colonne Adresse des sections ci-dessous |
| `tab` | Mon travail, Vue d’ensemble du projet, Rapports (Avancement), Portefeuille ; Administration (aperçu d’un gabarit de tableau de bord) | identifiant de l’onglet de tableau de bord (8 au plus par portée) ; un seul moteur pour ces quatre portées ; dans l’aperçu d’administration, nom de l’onglet résolu du gabarit |
| `vue` | Planning | `gantt`, `board`, `liste`, `versions` ; défaut `gantt` depuis L44 (avant : `versions` tant que le Gantt n’était pas livré) ; `board` et `liste` livrées en L46 |
| `zoom` | Planning, vue Gantt | `jours`, `semaines` (défaut), `mois` : échelle de temps du diagramme |
| `baseline` | Planning, vue Gantt | nom d’une baseline figée (`GET …/schedule/baselines`) ; le Gantt la compare (`GET …/schedule?baseline=…`, écart en jours ouvrés) ; absent : pas de calque ; « Figer une baseline » (L46, responsable du projet) pose ce paramètre après `POST …/baselines` |
| `critique` | Planning, vue Gantt | `0` : masque la mise en évidence du chemin critique (barres plus hautes + puce « Critique ») ; absent ou `1` : affichée (défaut, L45 — arbitrage revue L44 : la bascule rejoint l’adresse comme `zoom` et `baseline`) |
| `ticket` | listes, Board, Recherche, Backlog ; la coque l'accepte sur toute route (D-34) | clé du ticket ouvert dans le panneau de détail |
| `q`, `atql` | Recherche, Recherche du projet ; `atql` aussi Vues du tracker ; `q` aussi Board, Planning (vues Gantt/Board/Liste) et Administration (Gabarits de tableau de bord) | texte libre ; requête avancée (dans la vue du tracker : fragment sans la clause `tracker = …` ni `ORDER BY`, lu en puces de filtre) ; dans le Planning, `q` cherche la clé ou le titre des tâches du périmètre (L46) |
| `moi`, `bloques` | Board ; `moi` aussi Planning (vues Gantt/Board/Liste, L46) | `1` : « assigné à moi », « bloqués seulement » (filtres rapides du board, comme en v1) |
| `couloir` | Board | `assignee` ou `tracker` : couloirs du board ; absent ou `none` : aucun couloir |
| `filtre` | Recherche, Recherche du projet, Vues du tracker ; Planning (vues Gantt/Board/Liste, L46) | identifiant d’une recherche ou d’un filtre enregistré (dans la vue du tracker, une **vue enregistrée** est un filtre enregistré rattaché au tracker) ; l’alias de la v1 `v` est accepté sur les Vues du tracker (`?v=<id>`, favoris et adresses déjà citées) puis remplacé par `filtre` — retiré de l’adresse même quand `?filtre=` est déjà présent (L30) ; dans le Planning, `filtre` est le **critère** du périmètre : `retard`, `critique`, `jalons` ; absent : toutes les tâches |
| `q`, `filtre`, `moi` | Planning, vues Gantt/Board/Liste | filtres communs aux trois vues du même périmètre (L46) : gardés en passant d’un onglet à l’autre et au retour arrière ; la vue Versions ne les lit pas |
| `jours` | Rapports, Avancement ; Rapports, Livraison | période du flux cumulé (L47, `GET …/flow?days=…`) et fenêtre DORA (L51, `GET …/dora?days=…`) : `7`, `30` (défaut), `90`, `180` jours ; toute autre valeur retombe sur le défaut |
| `incident` | Rapports, Livraison | tracker d’incidents du MTTR DORA (L51, `GET …/dora?incident=…`) : clé `^[A-Z][A-Z0-9]{1,9}$` ; absent ou illisible : aucun (MTTR non mesuré) |
| `t`, `a`, `k` | Rapports, Activité | filtres du flux d’activité (L50) : tracker (clé `^[A-Z][A-Z0-9]{1,9}$`), personne (sujet du compte), type d’événement (`created`, `updated`, `transition`, `comment`), lus par `GET …/activity?tracker=…&actor=…&kind=…` ; toute valeur illisible retombe sur « aucun filtre » |
| `facette` | Recherche, Recherche du projet | champ du panneau de facettes (`status`, `category`, `tracker`, `project` ou clé d’un champ) ; absent : `status` (L34) |
| `tri` | listes, Vues du tracker | `champ` ou `-champ` |
| `groupe` | Vues du tracker | `status` ou clé d’un champ du tracker ; absent : aucun regroupement |
| `type` | Boîte de réception, Administration (Gabarits de tableau de bord) | type d’événement ; type de tableau de bord du gabarit (`home`, `project`, `progress`, `portfolio`) |
| `etat` | Boîte de réception | `nonlues` |
| `projet` | Finances, Boîte de réception (onglet Abonnements), Administration (aperçu d’un gabarit de projet) | clé du projet |
| `creer` | Paramètres du projet | `1` : ouvre le dialogue de création de la section |
| `sante` | Portefeuille, Santé | `risque` : ne garde que les projets dont la santé n’est pas « nominal » (L53) ; absent ou toute autre valeur : tous les projets |
| `vue` | Portefeuille, Roadmap | `frise` (défaut), `projets`, `jalons` (L54) ; toute autre valeur retombe sur la frise |
| `baseline` | Portefeuille, Roadmap | nom d’une baseline proposée par l’API (`baselines` de `GET …/roadmap`) ; la roadmap la compare à tous les projets (`GET …/roadmap?baseline=…`) ; absent : la plus récente de chaque projet (L54) |
| `clos` | Portefeuille, Roadmap | `1` : inclut les projets clos, annulés ou archivés (`GET …/roadmap?includeClosed=1`, L54) ; absent : exclus, comptés dans le sous-titre |
| `projet` | Portefeuille, Jalons | clé du projet dont la tendance des jalons (MTA) est tracée (`GET …/milestone-trend/:projet`, L54) ; absent : le premier projet de la roadmap ; inconnu : retombe sur le premier |
| `id` | Portefeuille, Instantanés | identifiant de l’instantané ouvert (`GET …/snapshots/:id`, L55) ; absent : la liste seule |
| `a`, `b` | Portefeuille, Instantanés | les deux instantanés comparés (`GET …/snapshots/compare?a=…&b=…`, L55) ; la comparaison n’est lue que si les deux sont posés et distincts |
| `projet` | Portefeuille, Décisions | clé du projet filtré (`GET …/decisions?project=…`, L56) ; absent : tous les projets |
| `sorte` | Portefeuille, Décisions | sorte de décision filtrée (`continue`, `suspend`, `stop`, `close`, `change` → `GET …/decisions?kind=…`, L56) ; absent ou illisible : toutes les sortes |

### Onglets de la fiche ticket

Même ordre dans le panneau et dans la page (plan § 2). L’onglet Tests n’a pas d’opération propre : il filtre les liens (`Core_listLinks`) vers les tickets d’un tracker de type test. Livrés en L25 : Liens et Tests ; en L26 : Code et Temps ; en L27 : Discussion ; en L28 : Historique et Approbation, plus l’emplacement `artifactTab` des plugins (vide tant qu’aucun plugin ne s’enregistre) ; une valeur de `onglet` non livrée ou inconnue ouvre Liens (D-41).

| Onglet | Valeur de `onglet` | Condition |
|---|---|---|
| Liens | `liens` | — |
| Tests | `tests` | — |
| Code | `code` | module code |
| Temps | `temps` | — |
| Discussion | `discussion` | — |
| Historique | `historique` | — |
| Approbation | `approbation` | circuit défini sur le tracker |
| Plugins | `plugin-<id>` | plugin actif (emplacement réservé, B-02) |

## Sections des écrans

Chaque section nommée par une ligne de `inventaire.md` est déclarée ici avec son adresse. Les sections ont un nom de travail jusqu’au lot qui les livre (L10 pour Paramètres et Administration : Membres et Accès livrées en L62, les six sections d’organisation livrées en L67, Gabarits de tableau de bord livrée en L40, les autres en note de non-livraison ; L53 pour Portefeuille : Santé livrée, L54 : Roadmap, Gates et Jalons livrées, L55 : Instantanés et Revues livrées, les autres en note de non-livraison).

### Paramètres du projet

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Paramètres du projet | Général | `/p/:p/parametres/general` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L75 : dates de référence, sponsor, description et granularité de la capacité ; modification par admin et pm, aperçu d’impact avant validation ; lecture seule pour les autres rôles) |
| Paramètres du projet | Membres | `/p/:p/parametres/membres` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L62) |
| Paramètres du projet | Accès | `/p/:p/parametres/acces` | — | admin, pm (livrée L62) |
| Paramètres du projet | Trackers | `/p/:p/parametres/trackers` | — | admin, pm (livrée L63 : liste des trackers et lien « Configurer » ; L74 : « Créer un tracker », `?creer=1` ouvre la fenêtre et se retire à sa fermeture) |
| Paramètres du projet | Boards | `/p/:p/parametres/boards` | — | admin, pm (livrée L65 : liste des boards et lien « Ouvrir », création avec aperçu d’impact avant validation ; pas de modification ni de suppression, l’API ne le prévoit pas) |
| Paramètres du projet | Champs partagés | `/p/:p/parametres/champs-partages` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L63 : bibliothèque du projet, aperçu d’impact avant validation) |
| Paramètres du projet | Types de lien | `/p/:p/parametres/types-de-lien` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L76 : types du projet et de l’organisation avec leur portée ; création par admin et pm, aperçu d’impact avant validation ; ni modification ni suppression, l’API ne le prévoit pas) |
| Paramètres du projet | Règles de couverture | `/p/:p/parametres/regles-de-couverture` | — | admin (livrée L76 : règles du projet et celles reprises de l’organisation ; créer, modifier, supprimer (confirmation) une règle du projet, aperçu d’impact avant validation) |
| Paramètres du projet | Gabarit | `/p/:p/parametres/gabarit` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L75 : gabarit et version appliqués, tableau des phases avec dates prévues, revue tenue et décision ; « Modifier les dates » par admin et pm sur une version épinglée, aperçu d’impact avant validation) |
| Paramètres du projet | Approbations | `/p/:p/parametres/approbations` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L65 : objets et états, exigence d’approbation (admin, pm) et décision nominative (qa), aperçu d’impact avant validation) |
| Paramètres du projet | Baselines | `/p/:p/parametres/baselines` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L65 : liste, création (figer), comparaison de deux baselines et export CSV, aperçu d’impact avant validation ; 503 « Historique GitLab non configuré » dit tel quel en live sans dépôt GitLab) |
| Paramètres du projet | Automatisations | `/p/:p/parametres/automatisations` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L65 : liste des règles, création depuis les 3 modèles ou « quand / si / alors », activation/désactivation et historique des exécutions, aperçu d’impact avant validation) |
| Paramètres du projet | Intégrations | `/p/:p/parametres/integrations` | — | admin, pm, pmo, manager, qa, team-member (livrée L66 : webhook GitLab (adresse + secret affichés une seule fois), dépôts reliés (liste, ajout), source d’historique, reconstruction depuis Git, migration des clés — aperçu d’impact avant validation ; L69 : source entrante (mappage déclaratif, adresse d’appel + secret affichés une seule fois) ; écritures réservées à admin ; 503 « GitLab non configuré » / « Historique GitLab non configuré » dites telles quelles en live sans GitLab, hors lot) |
| Paramètres du projet | Code | `/p/:p/parametres/code` | code | admin, pm, pmo, director, manager, qa, team-member |
| Paramètres du projet | Import | `/p/:p/parametres/import` | — | admin (livrée L69 : import Jira (CSV) ou Tuleap (JSON), simulation `dryRun` affichée comme aperçu d’impact avant « Importer », rapport d’import rendu ; écriture réservée à admin) |

### Paramètres du tracker

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Paramètres du tracker | Général | `/p/:p/parametres/trackers/:tracker?onglet=general` | — | admin, pm, pmo, manager, qa, team-member (livrée L64 : type et mode d'historique, aperçu d'impact avant validation) |
| Paramètres du tracker | Champs | `/p/:p/parametres/trackers/:tracker?onglet=champs` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L63 : champs avec aperçu d’impact avant validation) |
| Paramètres du tracker | Statuts | `/p/:p/parametres/trackers/:tracker?onglet=statuts` | — | admin, pm, pmo, manager, qa, team-member (livrée L64 : statuts et teintes, ajout/modification avec aperçu d'impact) |
| Paramètres du tracker | Workflow | `/p/:p/parametres/trackers/:tracker?onglet=workflow` | — | admin, pm, pmo, manager, qa, team-member (livrée L64 : graphe SVG et édition des transitions au clavier, aperçu avant ajout) |
| Paramètres du tracker | Disposition de la fiche | `/p/:p/parametres/trackers/:tracker?onglet=disposition` | — | admin, pm, pmo, manager, qa, team-member (livrée L64 : éditeur de disposition, aperçu du diff avant validation) |
| Paramètres du tracker | Administrateurs | `/p/:p/parametres/trackers/:tracker?onglet=administrateurs` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L64 : administrateurs délégués, aperçu avant désignation/retrait) |
| Paramètres du tracker | Approbation | `/p/:p/parametres/trackers/:tracker?onglet=approbation` | — | admin, pm, pmo, director, manager, qa, team-member (livrée L77 : circuit en lecture pour tous ; admin et pm responsables le définissent — activation, étapes réordonnées au clavier, personnes nommées ou rôle qualité, décisions requises — aperçu d’impact avant validation) |

### Rapports

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Rapports | Avancement | `/p/:p/rapports/avancement` | — | admin, pm, pmo, director, manager, qa, team-member |
| Rapports | Traçabilité | `/p/:p/rapports/tracabilite` | traceability | admin, pm, pmo, director, manager, qa, team-member |
| Rapports | Conformité | `/p/:p/rapports/conformite` | conformity | admin, pm, pmo, director, manager, qa, team-member |
| Rapports | Risques | `/p/:p/rapports/risques` | — | admin, pm, pmo, director, qa |
| Rapports | Livraison | `/p/:p/rapports/livraison` | code | admin, pm, pmo, director, manager, qa, team-member |
| Rapports | Activité | `/p/:p/rapports/activite` | activity | admin, pm, pmo, director, manager, qa, team-member |
| Rapports | Charge | `/p/:p/rapports/charge` | — | admin, pm, pmo, director, manager, qa, team-member |
| Rapports | Finances | `/p/:p/rapports/finances` | ppm.finance | admin, pm, pmo, director, finance |

### Administration

L’Administration est réservée à `athena-admin` : toutes ses sections le sont. L’écran Équipes n’en fait pas partie, il vit dans Capacité.

Livrées en L67 (aperçu d’impact avant validation, règle de la phase J) : Types de tracker, Gabarits de tracker, Gabarits de projet (brouillon, publication, versions publiées, aperçu résolu, export/import YAML, montée de version d’un projet via `?projet=`), Champs partagés, Types de lien et Règles de couverture. Livrées en L68 (aperçu d’impact avant validation, règle de la phase J) : Modules, Calendrier (calendrier ouvré), Apparence (thèmes de la v2, thème par défaut, thèmes autorisés, icône de marque), Cycle de vie et Réglages PPM (section lisible même avec `ppm.portfolios` éteint, réglages désactivés avec renvoi vers Modules). Livrées en L69 (dernier lot de la phase J, aperçu d’impact avant validation) : Plugins (liste, installation d’un paquet signé, activer/désactiver, désinstaller, et liste des types de champ natifs vs « · plugin »), Webhooks (liste, création avec secret affiché une seule fois, livraisons d’un abonnement et rejeu d’une livraison), État de la plateforme (lecture seule) et RGPD (export des données d’un compte, effacement avec confirmation renforcée). Livrée en L40 : Gabarits de tableau de bord. Le deliverable « équipes » du lot L68 est couvert hors Administration : l’écran Équipes vit dans Capacité (`/capacite?onglet=equipes`, livré L59 derrière `ppm.portfolios`), aucune section Équipes n’est ajoutée à `/admin`. Les 16 sections du contrat sont livrées après L69.

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Administration | Modules | `/admin/modules` | — | admin |
| Administration | Calendrier | `/admin/calendrier` | — | admin |
| Administration | Apparence | `/admin/apparence` | — | admin |
| Administration | Types de tracker | `/admin/types-de-tracker` | — | admin |
| Administration | Gabarits de tracker | `/admin/gabarits-de-tracker` | — | admin |
| Administration | Champs partagés | `/admin/champs-partages` | — | admin |
| Administration | Types de lien | `/admin/types-de-lien` | — | admin |
| Administration | Règles de couverture | `/admin/regles-de-couverture` | — | admin |
| Administration | Cycle de vie | `/admin/cycle-de-vie` | — | admin |
| Administration | Gabarits de projet | `/admin/gabarits-de-projet` | — | admin |
| Administration | Gabarits de tableau de bord | `/admin/gabarits-de-tableau-de-bord` | — | admin |
| Administration | Réglages PPM | `/admin/reglages-ppm` | ppm.portfolios | admin |
| Administration | Plugins | `/admin/plugins` | — | admin |
| Administration | Webhooks | `/admin/webhooks` | — | admin |
| Administration | État de la plateforme | `/admin/etat-de-la-plateforme` | — | admin |
| Administration | RGPD | `/admin/rgpd` | — | admin |

### Capacité

Équipes (liste, fiche et membres des équipes, livrée L59 : écritures admin et pmo) est la seule section de la page Capacité qui ait des lignes propres dans l’inventaire.

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Capacité | Équipes | `/capacite?onglet=equipes` | ppm.portfolios | admin, pm, pmo, director, manager |

### Portefeuille

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Portefeuille | Santé | `/portefeuilles/:clé` | ppm.portfolios | admin, pm, pmo, director, finance |
| Portefeuille | Roadmap | `/portefeuilles/:clé/roadmap` | ppm.portfolios | admin, pm, pmo, director |
| Portefeuille | Jalons | `/portefeuilles/:clé/jalons` | ppm.portfolios | admin, pm, pmo, director |
| Portefeuille | Gates | `/portefeuilles/:clé/gates` | ppm.portfolios | admin, pm, pmo, director |
| Portefeuille | Risques | `/portefeuilles/:clé/risques` | ppm.portfolios | admin, pm, pmo, director |
| Portefeuille | Actions | `/portefeuilles/:clé/actions` | ppm.portfolios | admin, pm, pmo, director |
| Portefeuille | Alertes | `/portefeuilles/:clé/alertes` | ppm.portfolios | admin, pm, pmo, director |
| Portefeuille | Décisions | `/portefeuilles/:clé/decisions` | ppm.portfolios | admin, pm, pmo, director, finance |
| Portefeuille | Instantanés | `/portefeuilles/:clé/instantanes` | ppm.portfolios | admin, pm, pmo, director |
| Portefeuille | Revues | `/portefeuilles/:clé/revues` | ppm.portfolios | admin, pm, pmo, director |
| Portefeuille | Dépendances | `/portefeuilles/:clé/dependances` | — | admin, pm, pmo, director |
| Portefeuille | Objectifs | `/portefeuilles/:clé/objectifs` | ppm.demand | admin, pm, pmo, director |
| Portefeuille | Scoring | `/portefeuilles/:clé/scoring` | ppm.demand | admin, pm, pmo, director |
| Portefeuille | Scénarios | `/portefeuilles/:clé/scenarios` | ppm.demand | admin, pm, pmo, director |
| Portefeuille | Valeur acquise | `/portefeuilles/:clé/valeur-acquise` | ppm.demand | admin, pmo, director, finance |
| Portefeuille | Demandes | `/portefeuilles/:clé/demandes` | ppm.demand | admin, pmo |
| Portefeuilles | Journal d’usage | `/portefeuilles?onglet=journal-usage` | ppm.portfolios | admin, pmo |

### Profil

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Profil | Préférences | `/profil?onglet=preferences` | — | admin, pm, pmo, director, manager, qa, team-member |
| Profil | Notifications | `/profil?onglet=notifications` | — | admin, pm, pmo, director, manager, qa, team-member |
| Profil | Jetons d’accès | `/profil?onglet=jetons` | — | tous |
| Profil | Mes données | `/profil?onglet=donnees` | — | tous |

Les quatre onglets sont livrés (L70, D-65) : Préférences (thème, mode, densité, langue, accueil — `PUT /v1/me/preferences` — et ordre des favoris — `PUT /v1/me/pins/order`), Notifications (par événement — `PUT /v1/me/notification-prefs/{event}` — et résumé par courriel — `PUT /v1/me/notification-digest`), Jetons d’accès (`GET/POST/DELETE /v1/me/tokens`, jeton en clair affiché une seule fois) et Mes données (export par lien brut `GET /v1/me/data-export`). L’onglet par défaut (`preferences`) n’est pas écrit dans l’adresse.

### Finances

Les trois onglets sont livrés (L60) : Catégories (liste, création et modification par `PUT`), Taux (taux en vigueur, définition d’un taux par `POST` par personne ou par profil) et Projet (`?projet=`, finances du projet, courbe en S, budget `POST /v1/finance/budget` et engagement `POST /v1/finance/commitments`). L61 ajoute sur l’onglet Projet : réels (saisie `POST /v1/finance/actuals`, import CSV idempotent `POST /v1/finance/actuals/import` avec compte rendu), prévisions (`PUT /v1/finance/forecasts`) et coût du temps passé (`GET /v1/finance/projects/:p/time-cost`).

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Finances | Catégories | `/finances?onglet=categories` | ppm.finance | admin, pmo, finance |
| Finances | Taux | `/finances?onglet=taux` | ppm.finance | admin, pmo, finance |
| Finances | Projet | `/finances?onglet=projet` | ppm.finance | admin, pmo, finance |

### Boîte de réception

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Boîte de réception | Abonnements | `/notifications?onglet=abonnements` | — | admin, pm, pmo, director, manager, qa, team-member |

### Planning

| Écran | Section | Adresse | Module | Rôles |
|---|---|---|---|---|
| Planning | Gantt | `/p/:p/planning?vue=gantt` | planning | admin, pm, pmo, director, manager, qa, team-member |
| Planning | Board | `/p/:p/planning?vue=board` | planning | admin, pm, pmo, director, manager, qa, team-member |
| Planning | Liste | `/p/:p/planning?vue=liste` | planning | admin, pm, pmo, director, manager, qa, team-member |
| Planning | Versions | `/p/:p/planning?vue=versions` | planning | admin, pm, pmo, director, manager, qa, team-member |
