# Besoins d'API de la refonte IHM

Le back-end est figé pendant la refonte (plan § 3, règle 14). Tout besoin d'API manquant est noté ici, puis traité à part dans une tâche back-end nommée. Aucune modification de `apps/api` pour arranger l'interface.

Gabarit :

```
## B-nn : titre
- Écran concerné :
- Besoin :
- Contournement dans la v2 :
- Lot qui le découvre :
- Statut : à traiter | en cours | fait
```

---

## B-01 : clé de bascule `ui.v2` (lot L22)
- Écran concerné : bascule entre la v1 et la v2.
- Besoin : `/v1/admin/features` n'accepte qu'une liste fermée (`apps/api/src/ppm/feature.service.ts`). Il faut y ajouter une clé `ui.v2`.
- Contournement dans la v2 : aucun, la bascule attend cette tâche. L22 est la seule exception à la règle du back-end figé, sur accord explicite.
- Lot qui le découvre : plan, constat C4.
- Statut : fait
- Traité en L22 (accord explicite de l'utilisateur, gel du back-end levé pour ce lot seulement). `apps/api/src/ppm/feature.service.ts` : `FEATURES['ui.v2'] = false` (inactive par défaut, propre à chaque organisation). Aucune autre ligne de l'API ne change : `GET /v1/features` (tous les rôles de l'application) la rend avec les autres clés, `PUT /v1/admin/features/ui.v2` (administrateur) l'écrit, une autre clé ou un corps invalide restent refusés (422). Aucune route ne dépend d'elle. Le contrat OpenAPI n'énumère pas les clés (`Feature_list` et `Feature_set` ne changent pas) : `docs/api/openapi.json` régénéré, sans différence. Test : `core-http.test.ts`, « ui.v2 : bascule de l'interface… ». Voir D-36.
- **Retiré en L72** (retrait de la v1) : la clé `ui.v2` sort de `FEATURES` — absente de `GET /v1/features`, refusée en écriture (422 « fonctionnalité inconnue »), une ancienne ligne `organization_feature` à son nom est ignorée. Test : `core-http.test.ts`, « ui.v2 n'est plus une clé… ».

## B-02 : points d'extension des plugins (lot à préciser)
- Écran concerné : rail, panneaux, onglets de fiche, vues et cartes de tableau de bord.
- Besoin : les points d'extension `menuItem`, `panel`, `artifactTab`, `view` et `dashboardWidget` n'existent pas dans l'API. Seuls `fieldTypes` et `widgets` (modèle JSON) existent. Les contrats (forme, droits, cycle de vie) restent à décrire.
- Contournement dans la v2 : la coque réserve des emplacements stables et vides.
- Livré en L83 (D-76) avec l'API existante : les cartes des plugins (`GET /v1/widgets`, modèle JSON) dans leur propre section de Mon travail et de la vue d'ensemble, l'« Action de plugin » de la fiche et « Appeler un connecteur » des Intégrations. Restent à décrire côté API : la liste des actions et des connecteurs d'un plugin lisible hors administration (leur nom se saisit aujourd'hui), un genre `plugin` dans le classeur du tableau de bord (pour placer une carte de plugin dans un onglet), et les points d'extension d'interface ci-dessus.
- Lot qui le découvre : plan, constat C5.
- Statut : à traiter

## B-03 : hypothèse de déploiement, le chef de projet a aussi `athena-team-member`
- Écran concerné : presque tous les écrans de projet, plus Projets, la boîte de réception et les favoris.
- Constat : le garde d’authentification donne les droits d’un membre d’équipe à `qa`, `manager`, `pmo` et, en lecture, à `director`, mais pas à `pm`. Un compte qui n’aurait que `athena-pm` ne pourrait pas lire un ticket ni lister les projets (97 opérations).
- Décision de l’utilisateur (D-06) : un chef de projet a toujours aussi le rôle `athena-team-member`. Ce n’est plus un besoin d’API mais une hypothèse de déploiement, à rappeler dans le guide d’exploitation et dans la procédure de création de compte. L’inventaire et le test d’inventaire en tiennent compte : `pm` y reçoit les droits de membre d’équipe.
- Vérification : le realm de développement (`deploy/dev/keycloak/athena-realm.json`) donne bien les deux rôles au compte `pm.dev` ; le test `contract.test.ts` le contrôle.
- Lot qui le découvre : L02 (point à vérifier), tranché après la revue de L04.
- Statut : hypothèse retenue

## B-04 : rôle finance seul sans les services de la coque
- Écran concerné : Coque (modules, apparence, marque, projets), Barre haute (cloche), Rail (favoris, récents), Profil (préférences, notifications), Boîte de réception.
- Besoin : un compte qui n’a que `athena-finance` ne peut appeler aucune des opérations suivantes : `Feature_list`, `Appearance_get`, `Brand_list`, `Brand_image`, `Preference_get`, `Preference_put`, `Pin_list`, `Pin_favorite`, `Pin_order`, `Pin_visit`, `Notify_list`, `Notify_read`, `Notify_stream`, `Notify_subscriptions`, `Notify_subscribe`, `Notify_unsubscribe`, `Notify_mentionable`, `Notify_prefs`, `Notify_setPref`, `Notify_digestSettings`, `Notify_setDigest`, `Core_listProjects`, `Calendar_get`, `PpmSettings_get`, `Lifecycle_config`. Le rail ne peut pas connaître les modules actifs, le thème ni la marque ne se chargent pas, et la préférence de thème ne s’enregistre pas.
- Contournement dans la v2 : la coque tolère le refus de ces appels (thème par défaut du navigateur, icône d’Athena, rail construit sans la liste des modules, c’est-à-dire réduit à Mon travail, Portefeuilles et Finances). Aucune cloche ni favori pour ce rôle. Le compte de développement `finance.dev` n’a que ce rôle : il sert de cas d’essai.
- Lot qui le découvre : L03 (revue), confirmé en L04.
- Statut : à traiter

## B-05 : directeur sans écriture de ses préférences personnelles
- Écran concerné : Profil (préférences, notifications), Rail (favoris), Boîte de réception, Fiche ticket (suivre).
- Besoin : le directeur a les droits d’un membre d’équipe en lecture seule (GET). Il ne peut donc pas enregistrer ses préférences (`Preference_put`), ni marquer ses notifications comme lues (`Notify_read`), ni gérer ses abonnements (`Notify_subscribe`, `Notify_unsubscribe`), ses préférences de notification (`Notify_setPref`, `Notify_setDigest`) ou ses favoris (`Pin_favorite`, `Pin_order`, `Pin_visit`). Ces écritures ne touchent que ses propres données ; « lecture seule partout » vise les données du projet.
- Contournement dans la v2 : pour ce rôle, les commandes d’enregistrement sont absentes (et non refusées) ; le thème, le mode et la densité restent locaux au navigateur (`localStorage`, valeur par défaut de l’organisation sinon).
- Lot qui le découvre : L03 (revue), confirmé en L04.
- Statut : à traiter

## B-06 : archivage et pagination des notifications
- Écran concerné : Boîte de réception.
- Besoin : le prompt prévoit les filtres par type, lu et archivage (§ 4). `Notify_list` accepte `unread`, `event` et `limit` (200 au plus) ; il n’y a ni archivage, ni curseur pour remonter au-delà de 200 notifications. `Notify_read` ne fait que marquer lu ou non lu.
- Contournement dans la v2 : la boîte de réception filtre par type et par non lues, propose « Tout marquer comme lu », et affiche les 200 plus récentes. Pas d’action « Archiver ».
- Lot qui le découvre : L03 (revue), confirmé en L04. À reprendre en L06 (boîte de réception).
- Statut : à traiter

## B-07 : module `ppm.capacity` toujours actif
- Écran concerné : Capacité, Rapports (Charge), Portefeuille (Dépendances), Fiche ticket (onglet Temps), chronomètre de la barre haute, feuille de temps de Mon travail.
- Besoin : décision de l’utilisateur (D-07) : le module `ppm.capacity` est toujours actif, donc le temps passé est toujours disponible. Aujourd’hui sa valeur par défaut est `false` (`FEATURES` dans `apps/api/src/ppm/feature.service.ts`) et la ligne de l’organisation (`organization_feature`) l’emporte sur ce défaut. Les contrôleurs de `capacity.controller.ts` (capacité et allocations), `dependency.controller.ts` et `worklog.controller.ts` sont sous `@RequiresFeature('ppm.capacity')` : module inactif, leurs routes répondent 404. Il faut donc, en tâche back-end nommée, passer le défaut à `true` et retirer l’interrupteur (ou ignorer une ligne `enabled = false` existante), et le retirer de la liste de `Feature_set`.
- Contournement dans la v2 : la v2 ne conditionne rien à `ppm.capacity` et n’affiche pas son interrupteur dans Administration, Modules. Plus nécessaire depuis le commit dc9b161 : le module est toujours actif côté API, aucune activation manuelle n’est requise (une ligne `enabled = false` est ignorée).
- Lot qui le découvre : L04 (décision de l’utilisateur).
- Statut : fait

## B-08 : battement immédiat à l'ouverture du flux de notifications
- Écran concerné : Barre haute (cloche, état hors ligne), Boîte de réception, Fiche ticket (changements en direct).
- Besoin (optionnel) : `Notify_stream` n'envoie rien à l'ouverture : le premier battement part 25 s plus tard (`lastBeat` est initialisé à l'ouverture dans l'API). Mesuré en e2e sur un flux calme : ouverture en 11 ms, premier message à 27 067 ms. Le client ne confirme pas l'état `open` à partir d'un message mais à l'ouverture de la connexion, puis remet `resync` à chaque reconnexion : le `resync` qui rafraîchit les listes après une coupure arrive donc 25 à 28 s après la reconnexion. Un battement (commentaire SSE ou événement `ping`) envoyé tout de suite à l'ouverture le ramènerait à quelques millisecondes.
- Contournement dans la v2 : l'état `open` est posé dès l'ouverture, les écrans se rafraîchissent à l'arrivée du `resync`. Le délai est jugé acceptable (D-16) : pendant ces 25 à 28 s, la liste peut ne pas refléter ce qui s'est passé pendant la coupure.
- Lot qui le découvre : L09 (mesure, remarque de la revue L07).
- Statut : à traiter

## B-09 : type de tracker dans la réponse de la recherche (lot L19)
- Écran concerné : Palette de commandes (lettre de type et sa teinte, planche Palette : R, T, A), Recherche globale, Mon travail.
- Besoin : `GET /v1/search` renvoie `tracker` (la clé du tracker, `SRS`) mais ni le nom du tracker ni son type (`typeKey`, `category`). La planche montre une puce de type par ticket (R pour exigence, T pour cas de test, A pour anomalie) et sa teinte, choisies par le tracker. Il faudrait, dans chaque `Hit`, au minimum `trackerName` et `trackerType` (clé de type), de préférence aussi `trackerColor`.
- Contournement dans la v2 : la lettre est la première lettre de la clé du tracker, sans teinte (gris) ; le nom du type est celui du tracker quand le projet de l'adresse le connaît, sinon sa clé.
- Lot qui le découvre : L19.
- Statut : à traiter

## B-10 : marquage propre d'un ticket (lot L19)
- Écran concerné : Palette de commandes (aperçus de tickets), Fiche ticket, listes et exports.
- Besoin : un ticket peut avoir son propre contrôle d'export (`exportControl` : `ITAR`, `EAR`, `dual_use`, présent sur `Artifact`) ; `Hit` (réponse de la recherche) ne le porte pas. Pour que l'aperçu d'un ticket dans la palette porte le marquage du ticket et non seulement celui de l'instance, `Hit` devrait renvoyer `exportControl`.
- Contournement dans la v2 : la palette rappelle le niveau de protection de l'instance (`session.protectionLevel`) en tête de la fenêtre ; le marquage propre d'un ticket n'y figure pas.
- Lot qui le découvre : L19.
- Statut : à traiter

## B-11 : réglage des raccourcis dans le compte (lot L20)
- Écran concerné : Profil (préférences), aide-mémoire des raccourcis.
- Besoin : `Preference_get` n'a que cinq champs (`home`, `locale`, `theme`, `density`, `family`). Le réglage des raccourcis (interrupteur global et touches remappées, WCAG 2.1.4) devrait y figurer pour suivre la personne d'un appareil à l'autre.
- Contournement dans la v2 : réglage gardé dans le navigateur (`localStorage`, `athena.v2.shortcuts`), propre à l'appareil.
- Lot qui le découvre : L20.
- Statut : à traiter


## B-12 : auteur et date de dernière modification d'un ticket (lot L23)
- Écran concerné : Fiche ticket (en-tête : « modifiée il y a 2 h par … », « créée par … »).
- Besoin : `Artifact` ne porte ni auteur, ni date de création, ni date de dernière modification. Seule `Core_history` les donne, révision par révision.
- Contournement dans la v2 : l'en-tête lit l'historique (une lecture de plus par ticket et par version) et n'écrit pas la ligne si la lecture échoue.
- Lot qui le découvre : L23.
- Statut : à traiter

## B-13 : analyse d'impact d'un ticket (lot L23, renvoyée au-delà de L25)
- Écran concerné : Fiche ticket (en-tête, bouton « Analyse d'impact » de la planche Ticket) ; onglets Liens et Tests.
- Besoin : aucune opération ne rend ce qu'un changement de ce ticket touche (descendants des liens, tickets liés par un type qui propage la suspicion, tests, éléments d'une baseline). `Core_listLinks` ne donne que les voisins directs, `Matrix_get` une matrice de projet, `Core_fieldImpact` concerne les champs d'un tracker.
- Contournement dans la v2 : le bouton n'est pas offert (décision de l'utilisateur, revue de L23). L'onglet Liens (L25) montrera les liens directs et le mini-graphe ; une analyse transitive demande une opération (parcours des liens jusqu'à une profondeur donnée, avec les droits de lecture).
- Lot qui le découvre : L23.
- Statut : à traiter
- Revue en L25 : l'onglet Liens livre les liens directs, la suspicion, le type qui propage la suspicion et le mini-graphe (D-41) ; l'analyse transitive reste sans API et le gel du back-end n'a pas été levé pour ce lot. À traiter par une tâche back-end nommée, sur décision de l'utilisateur.

## B-14 : affichage et saisie des types de champ des plugins (lot L24)
- Écran concerné : Fiche ticket (champs), vues en liste, formulaire de création.
- Besoin : un plugin déclare `fieldTypes` dans son manifeste et l'API n'en enregistre que la **validation** (`FieldTypeRegistry`). Aucune opération ne dit comment afficher ni saisir une valeur (forme de la valeur, éditeur, libellé), ni quel plugin apporte un type (`Field.type` est un nom ; `GET /v1/field-types` ne rend que des noms).
- Contournement dans la v2 : la fiche lit la valeur en texte, en lecture seule, avec la marque « · plugin », et réserve l'emplacement `registerFieldType` (`apps/web-v2/src/ticket/field-types.tsx`) ; aucune saisie d'un type inconnu.
- Lot qui le découvre : L24.
- Statut : à traiter

## B-15 : verrou d'édition d'un ticket (lot L24b, décision de l'utilisateur du 2026-11-26)
- Écran concerné : Fiche ticket (page et tiroir), liste dense (cellule éditable), tous les écrans qui modifient un ticket.
- Besoin : interdire les modifications concurrentes d'un ticket. Le premier qui modifie un ticket en prend le verrou ; le verrou porte sur le ticket entier, expire après 5 minutes sans renouvellement, se rend à la fermeture, et le chef de projet du projet ou l'administrateur peut le reprendre de force (journalisé). Tant qu'il est tenu, toute écriture d'une autre personne est refusée par le serveur, quelle que soit sa source. Aucune opération ni aucun événement ne le portait avant ce lot.
- Contournement dans la v2 : aucun. L'édition optimiste sur la version (409) reste le filet, mais ne prévient rien : la v2 attendait ce lot.
- Lot qui le découvre : décision de l'utilisateur, après la revue de L24 (lots insérés L24b, back-end, et L24c, v2).
- Statut : fait
- Traité en L24b (accord explicite de l'utilisateur, gel du back-end levé pour ce lot seulement). Détail et choix : D-39. Contrat pour L24c :
  - `GET /v1/projects/{project}/artifacts/{key}/lock` (`TicketLock_get`) : `{ lock: null }` ou `{ lock: { holder, holderName, since, expiresAt, mine } }` ;
  - `PUT …/lock` (`TicketLock_acquire`) : prend le verrou, ou le renouvelle quand la personne le tient (même réponse, `since` ne bouge pas) ; **à rappeler avant l'expiration** (le serveur compte 5 minutes depuis le dernier appel ou la dernière écriture du titulaire) ;
  - `DELETE …/lock` (`TicketLock_release`) : rend le verrou, `204`, idempotent ; à la fermeture de l'onglet, `fetch` avec `keepalive` (pas `sendBeacon` : le cookie de session exige l'en-tête `X-CSRF-Token`, que `sendBeacon` ne peut pas poser) ;
  - `POST …/lock/takeover` (`TicketLock_takeover`) : reprise forcée, réservée à l'administrateur et au chef du projet (`403` sinon), journalisée ; rend `{ lock, previousHolder }` (la personne qui reprend devient titulaire) ;
  - refus : **`423 Locked`**, corps `{ error: 'locked', message, details: [], lock: { key, holder, holderName, since, expiresAt } }`, sur la prise, sur le rendu du verrou d'un autre, et sur toute écriture couverte (`PATCH` du ticket, transitions, restauration, marquage, liens, acquittement d'un suspect, décalage de planning, replanification) ; la lecture, les commentaires et les pièces restent ouverts ; le contrôle de version (`409`) reste appliqué au titulaire ;
  - flux `GET /v1/me/events` : nouveau type d'événement **`lock`**, `data` = `{ id, event: 'taken' | 'released' | 'expired' | 'taken_over', key, project, holder, holderName, previousHolder?, previousHolderName?, since?, expiresAt? }` ; `taken_over` nomme dans `previousHolder` la personne qui perd le verrou ; aucune valeur de champ ; filtré par les droits de lecture ; seuls les événements postérieurs à l'ouverture du flux sont envoyés (la fiche lit l'état par `GET …/lock` à l'ouverture) ;
  - le verrou est tenu **par personne**, pas par onglet : deux onglets de la même personne partagent le verrou (la fiche le reconnaît par `mine`).

## B-16 : titre, statut et type des tickets reliés, version citée d'un nœud de document (lot L25)
- Écran concerné : Fiche ticket, onglets Liens et Tests, bandeau « Citation suspecte » (« Voir l'écart » de la planche Ticket).
- Besoin : (1) `Core_listLinks` ne rend que la clé de l'autre ticket : titre, statut (nom, teinte, catégorie) et clé du type de tracker demandent une lecture par ticket relié plus la définition de son tracker. (2) `Integrations_docLinks` rend l'état actuel du nœud cité (titre, statut, `suspect`) mais ni la date de son changement ni le texte tel qu'il était au moment de la citation : l'écart ne peut pas être montré. (3) Aucune opération ne rend de résultat d'exécution d'un test.
- Contournement dans la v2 : (1) une lecture par ticket relié, six en parallèle, les liens s'affichant d'abord ; (2) le bandeau dit quel nœud a changé, sans écart ni date, et « Voir l'écart » n'est pas offert ; (3) le résultat d'un test est le statut de son ticket dans le workflow de son tracker.
- Lot qui le découvre : L25.
- Statut : à traiter

## B-17 : lecture de la rétention des instantanés propre à un portefeuille (lot L55)
- Écran concerné : Portefeuille, section Instantanés (modale « Rétention »).
- Besoin : `PUT /v1/portfolios/{key}/snapshot-retention` (`Portfolio_retention`) écrit la rétention propre au portefeuille, mais aucune opération ne la relit (`retentionOf` existe dans le service sans contrôleur) : la modale ne peut pas préremplir la valeur propre au portefeuille (un `null` signifiant « réglage de l'organisation »).
- Contournement dans la v2 : le formulaire est prérempli du réglage de l'organisation (`GET /v1/ppm-settings`, `PpmSettings_get`) et l'écho du `PUT` confirme l'enregistrement (D-50).
- Lot qui le découvre : L55.
- Statut : à traiter

## B-18 : lecture des catégories de dépenses pour le formulaire de décision de portefeuille (lot L56)
- Écran concerné : Portefeuille, section Décisions (modale « Enregistrer une décision »).
- Besoin : `POST /v1/portfolios/{key}/decisions/{id}/apply` écrit l'avenant dans `budget_line`, dont la catégorie a une clé étrangère vers `expense_category` : une catégorie inconnue de l'organisation fait échouer l'application (422 « Données invalides. »). Le formulaire de décision demande la catégorie en texte libre (comme la v1) et ne peut pas proposer les catégories existantes : `GET /v1/finance/categories` est réservée au module `ppm.finance` et à ses rôles, que les rôles de la décision (admin, pmo) n'ont pas forcément.
- Contournement dans la v2 : saisie libre, comme la v1 ; en cas d'échec, l'erreur est dite dans la modale d'application.
- Lot qui le découvre : L56.
- Statut : à traiter

## B-19 : aperçu d'impact des modifications de configuration de la phase J (lot L62)

- Écrans concernés : Paramètres du projet, sections Membres et Accès (`/p/:p/parametres/membres`, `/p/:p/parametres/acces`) ; en-tête de la fiche ticket (marquage de contrôle export).
- Besoin : la règle de la phase J exige que toute modification de configuration affiche l'aperçu d'impact **avant** validation. L'API n'a d'opération d'aperçu que pour les champs de tracker (`Core_fieldImpact`), la montée de version du gabarit (`ProjectTemplate_preview`) et le gabarit du tableau de bord (`DashboardTemplate_preview`) : rien pour les membres du projet, les listes d'ayants droit, les ayants droit du contrôle export ni le marquage d'un ticket.
- Contournement dans la v2 : l'aperçu est calculé côté client depuis les lectures existantes (`GET …/members`, `GET …/access-lists`, `GET …/export-control` — `diffSubjects` pour les ajoutés/retirés, compte de tickets marqués) et rendu dans la fenêtre avant le bouton « Valider » (D-57). En L63, pour les champs de tracker l'aperçu de l'API (`Core_fieldImpact`) est lu quand l'acteur est `athena-admin` et calculé côté client sinon ; pour l'ajout d'un champ et pour les champs partagés du projet (aucune opération d'aperçu), il est calculé côté client (D-58). En L64, pour les statuts, les transitions, la disposition, le type, le mode d'historique et les administrateurs délégués du tracker (aucune opération d'aperçu), il est calculé côté client depuis la définition du tracker et la liste des trackers (compteur de tickets), rendu dans la fenêtre avant « Valider » (D-59).
- Lot qui le découvre : L62 (étendu en L63, L64).
- Statut : à traiter

## B-20 : statuts et transitions du tracker — pas de suppression ni de modification côté API (lot L64)

- Écrans concernés : Paramètres du tracker, sections Statuts (`/p/:p/parametres/trackers/:tracker?onglet=statuts`) et Workflow (`?onglet=workflow`).
- Besoin : la v1 proposait de supprimer un statut sans artefact et de modifier/supprimer des transitions ; l'API figée n'expose que `POST …/statuses`, `PATCH …/statuses/{status}` (clé immuable) et `POST …/transitions` — aucune suppression de statut, aucune modification ni suppression de transition.
- Contournement dans la v2 : la section Statuts n'offre que l'ajout et la modification (la clé ne se modifie pas, le texte de l'aperçu le rappelle) ; la section Workflow n'offre que l'ajout d'une transition (le texte de l'aperçu le rappelle). Le service interne (`TrackerService`) sait supprimer un statut sans artefact, mais aucune route ne l'expose.
- Lot qui le découvre : L64.
- Statut : à traiter

## B-21 : aperçu d'impact des sections Boards, Automatisations, Baselines et Approbations de la phase J (lot L65)

- Écrans concernés : Paramètres du projet, sections Boards (`/p/:p/parametres/boards`), Automatisations (`/p/:p/parametres/automatisations`), Baselines (`/p/:p/parametres/baselines`) et Approbations (`/p/:p/parametres/approbations`).
- Besoin : la règle de la phase J exige que toute modification de configuration affiche l'aperçu d'impact **avant** validation. L'API n'a d'opération d'aperçu que pour les champs de tracker (`Core_fieldImpact`), la montée de version du gabarit (`ProjectTemplate_preview`) et le gabarit du tableau de bord (`DashboardTemplate_preview`) : rien pour les boards, les règles d'automatisation, les baselines ni les approbations.
- Contournement dans la v2 : l'aperçu est calculé côté client depuis les lectures existantes et le formulaire (`boardImpactOf`, `ruleImpactOf`, `toggleImpactOf`, `baselineImpactOf`, `approvalRequiredImpactOf`, `approvalDecisionImpactOf`) et rendu dans la fenêtre avant le bouton « Valider » (D-60).
- Lot qui le découvre : L65.
- Statut : à traiter

## B-22 : aperçu d'impact de la section Intégrations de la phase J (lot L66)

- Écrans concernés : Paramètres du projet, section Intégrations (`/p/:p/parametres/integrations`).
- Besoin : la règle de la phase J exige que toute modification de configuration affiche l'aperçu d'impact **avant** validation. L'API n'a d'opération d'aperçu que pour les champs de tracker (`Core_fieldImpact`), la montée de version du gabarit (`ProjectTemplate_preview`) et le gabarit du tableau de bord (`DashboardTemplate_preview`) : rien pour les dépôts reliés (`POST …/code-repos`), les branchements de webhook (`POST …/integrations/gitlab|history`), la reconstruction depuis Git (`POST …/rebuild`) ni la migration des clés (`POST …/history/migrate-keys`).
- Contournement dans la v2 : l'aperçu est calculé côté client depuis les lectures existantes et le formulaire (`codeRepoImpactOf`, `hookImpactOf`, `rebuildImpactOf`, `migrateKeysImpactOf`) et rendu dans la fenêtre avant le bouton « Valider » (D-61).
- Lot qui le découvre : L66.
- Statut : à traiter

## B-23 : aperçu d'impact des six sections d'organisation de l'Administration (lot L67)

- Écrans concernés : Administration, sections Types de tracker, Gabarits de tracker, Gabarits de projet, Types de lien, Règles de couverture et Champs partagés (`/admin/:s`).
- Besoin : la règle de la phase J exige que toute modification de configuration affiche l'aperçu d'impact **avant** validation. L'API n'a d'opération d'aperçu que pour les champs de tracker (`Core_fieldImpact`), la montée de version du gabarit d'un projet (`ProjectTemplate_preview`) et le gabarit de tableau de bord (`DashboardTemplate_preview`) : rien pour les types de tracker, les gabarits de tracker, les gabarits de projet (création/modification/suppression/publication/import), les types de lien, les règles de couverture ni les champs partagés de l'organisation.
- Contournement dans la v2 : l'aperçu est calculé côté client depuis les lectures existantes et le formulaire (`trackerTypeImpactOf`, `trackerTemplateImpactOf`, `projectTemplateImpactOf`, `linkTypeImpactOf`, `coverageRuleImpactOf`, `diffSharedField`) et rendu dans la fenêtre avant le bouton « Valider » (D-62) ; seule la montée de version d'un projet utilise l'aperçu de l'API (`POST …/template/upgrade-preview`, rendu avant « Appliquer »).
- Lot qui le découvre : L67.
- Statut : à traiter

## B-24 : aperçu d'impact des cinq sections de configuration de l'Administration, deuxième partie (lot L68)

- Écrans concernés : Administration, sections Modules, Calendrier, Apparence (thèmes et icône de marque), Cycle de vie et Réglages PPM (`/admin/:s`).
- Besoin : la règle de la phase J exige que toute modification de configuration affiche l'aperçu d'impact **avant** validation. L'API n'a d'opération d'aperçu que pour les champs de tracker (`Core_fieldImpact`), la montée de version du gabarit (`ProjectTemplate_preview`) et le gabarit du tableau de bord (`DashboardTemplate_preview`) : rien pour les interrupteurs de modules (`PUT /v1/admin/features/:key`), le calendrier ouvré (`PUT /v1/admin/calendar`), l'apparence (`PUT /v1/admin/appearance`), l'icône de marque (`PUT/DELETE /v1/admin/brand/:theme/:kind`), le cycle de vie (`PUT/DELETE /v1/admin/lifecycle`) ni les réglages PPM (`PUT /v1/admin/ppm-settings`).
- Contournement dans la v2 : l'aperçu est calculé côté client depuis les lectures existantes et le formulaire (`moduleImpactOf`, `calendarImpactOf`, `appearanceImpactOf`, `brandImpactOf`, `lifecycleImpactOf`, `lifecycleResetImpactOf`, `ppmImpactOf`) et rendu dans la fenêtre avant le bouton « Valider » (D-63).
- Lot qui le découvre : L68.
- Statut : à traiter

## B-25 : aperçu d'impact des sections de l'Administration, troisième partie, et de la source entrante / l'import (lot L69)

- Écrans concernés : Administration, sections Plugins, Webhooks, RGPD (`/admin/:s`) ; Paramètres du projet, sections Intégrations (source entrante) et Import (`/p/:p/parametres/import`).
- Besoin : la règle de la phase J exige que toute modification affiche l'aperçu d'impact **avant** validation. L'API n'a d'opération d'aperçu que pour les champs de tracker (`Core_fieldImpact`), la montée de version du gabarit (`ProjectTemplate_preview`) et le gabarit de tableau de bord (`DashboardTemplate_preview`) : rien pour les plugins (`POST /v1/plugins`, `POST /v1/plugins/:id/:state`, `DELETE /v1/plugins/:id`), les webhooks (`POST /v1/webhooks`, `POST /v1/webhooks/deliveries/:id/replay`), la source entrante (`POST …/inbound-sources`) ni l'effacement RGPD (`POST /v1/admin/users/:subject/erase`).
- Contournement dans la v2 : l'aperçu est calculé côté client depuis les lectures et le formulaire (`webhookImpactOf`, `replayImpactOf`, `pluginInstallImpactOf`, `pluginToggleImpactOf`, `pluginUninstallImpactOf`, `inboundImpactOf`, `eraseImpactOf`) et rendu dans la fenêtre avant le bouton « Valider » (D-64) ; pour l'import (`POST …/import`), l'aperçu est la simulation `dryRun` elle-même de l'API (rapport sans écriture), affichée avant « Importer ».
- Lot qui le découvre : L69.
- Statut : à traiter

## B-26 : nom des personnes hors du projet pour les rôles sans annuaire (lot L86)

- Écrans concernés : liste du tracker (colonnes et regroupement des champs « personne »), backlog, Paramètres › Membres (« Ajouté par »), rapport Charge, Capacité.
- Besoin : la recherche (`GET /v1/projects/:p/search`), le backlog, les membres (`addedBy`), les allocations et les taux rendent l'identifiant de compte (`subject`) des personnes, sans leur nom. L'interface les nomme par `GET /v1/projects/:p/members` (tous les rôles du projet) et `GET /v1/users` (admin, pmo, pm seulement). Une personne qui n'est pas membre du projet (responsable d'un ticket ajouté puis retiré du projet, compte d'amorçage) reste sans nom pour `team-member`, `qa`, `manager` et `director`. Deux réponses possibles : un dictionnaire `userNames` (identifiant vers nom affiché) dans les réponses qui portent des identifiants de compte, comme le fait déjà `GET …/artifacts/:clé` ; ou une lecture des noms (`GET /v1/users/names?subjects=…`, nom affiché seulement) ouverte à tous les rôles du projet.
- Contournement dans la v2 : le résolveur `usePeopleNames` (D-79) affiche « Personne hors du projet » à la place de l'identifiant ; un avatar ne tire pas d'initiales de ce libellé.
- Lot qui le découvre : L86.
- Réponse : L87 (décision de l'utilisateur du 2026-12-04) : `GET /v1/users/names?subjects=` (`Member_names`), lisible par tous les rôles, nom affiché seulement, 100 identifiants au plus ; l'interface ne lit plus les membres ni l'annuaire pour nommer (D-80).
- Statut : fait
