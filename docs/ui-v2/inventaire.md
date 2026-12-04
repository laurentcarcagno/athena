# Inventaire des opérations d’API et de leur place dans l’interface v2

Chaque opération de `docs/api/openapi.json` (363) a une ligne ici, avec l’écran ou l’action qui l’expose et les rôles autorisés. Le test `apps/web-v2/src/inventory.test.ts` compare ce fichier à l’OpenAPI : identifiant, méthode, chemin et rôles doivent correspondre, et aucune opération ne reste sans place.

## Lecture

- **Écran ou action** : le nom suit le glossaire (Ticket, Tracker, Backlog, Board, Sprint, Version, Planning, Rapports, Documents, Paramètres du projet, Administration). Les écrans « Paramètres du projet », « Paramètres du tracker », « Rapports », « Administration », « Portefeuille », « Profil », « Finances », « Capacité » et « Planning » sont suivis de leur section, déclarée avec son adresse dans `urls.md` (section « Sections des écrans ») : le test `contract.test.ts` refuse une section absente de ce fichier.
- **Écrans hors projet** : Mon travail (`/`), Boîte de réception (`/notifications`), Projets (`/projets`), Portefeuilles et Portefeuille (`/portefeuilles[/:clé]`, avec ses sections Santé, Roadmap, Jalons, Gates, Risques, Actions, Alertes, Décisions, Instantanés, Revues, Dépendances, Objectifs, Scoring, Scénarios, Valeur acquise et Demandes, et Journal d’usage sur la page Portefeuilles), Charge (`/charge`, L59), Capacité (`/capacite`, avec sa section Équipes, L59), Finances (`/finances`), Profil (`/profil`), Administration (`/admin`). « Coque » et « Connexion » désignent le cadre de l’application (rail, barre haute) et la redirection vers l’identité. « Aucun écran » : appel de machine à machine, sans interface.
- **Rôles** : rôles Keycloak autorisés, calculés d’après `x-athena-roles` de l’OpenAPI et la règle du garde d’authentification (hypothèse de déploiement B-03 : un chef de projet a toujours aussi `athena-team-member`, donc les mêmes droits de membre d’équipe, ce que le test applique ; les trous du rôle finance seul et du directeur sont en B-04 et B-05 de `besoins-api.md`) : un rôle qualité, manager ou PMO a aussi les droits d’un membre d’équipe, et le directeur ceux d’un membre d’équipe en lecture seule (GET). `tous` désigne les huit rôles. `public` : appel sans session (webhook, authentification). Abréviations : `admin`, `pm`, `pmo`, `director`, `manager`, `qa`, `finance`, `team-member` (préfixe `athena-` omis).
- **Droit projet** : droit complémentaire contrôlé dans le service. `responsable du projet` : rôle `manager` dans le projet (hors administrateur). `administrateur du tracker` : administrateur délégué du tracker, responsable du projet ou administrateur. `—` : aucun. Ni le module actif ni le marquage ne figurent ici : ils filtrent l’écran, pas l’opération.
- **Implémenté** : `non` jusqu’à ce qu’un lot d’écran livre la fonction avec ses tests ; ce lot passe alors la cellule à `oui`. Depuis L71, une fonction non livrée passe à `écart` avec sa justification entre parenthèses dans la colonne « Écran ou action » (`(B-nn)` de `besoins-api.md`, `(D-nn)` de `decisions.md` ou `(Lnn)` d’un lot du plan) : plus aucune ligne ne reste `non`. Une opération « Aucun écran » à `oui` est servie par le BFF ou la plateforme (l’adresse des webhooks s’affiche dans Intégrations).
- Une opération n’a qu’une place. Quand elle apparaît à plusieurs endroits (par exemple l’acquittement d’un lien suspect), la ligne les cite tous.

## Synthèse

| Domaine | Opérations | État |
|---|---|---|
| Tickets | 25 | placé (L02, verrou d’édition : L24b) |
| Trackers | 33 | placé (L02) |
| Recherche | 10 | placé (L02) |
| Agile | 28 | placé (L02) |
| Planning | 5 | placé (L02) |
| Traçabilité | 27 | placé (L02) |
| Baselines | 4 | placé (L02) |
| Code et livraison | 15 | placé (L02) |
| Normatif | 26 | placé (L03) |
| Accès | 11 | placé (L03, lecture des noms : L87) |
| Approbations | 3 | placé (L03) |
| Tableaux de bord | 31 | placé (L03) |
| Équipes | 19 | placé (L03) |
| Finances | 11 | placé (L03) |
| Portefeuille | 47 | placé (L03) |
| Notifications | 21 | placé (L03) |
| Automatisation | 20 | placé (L03) |
| Administration | 13 | placé (L03) |
| Projets | 2 | placé (L03) |
| Bff | 5 | placé (L03) |
| Health | 3 | placé (L03) |
| Metrics | 1 | placé (L03) |
| GraphQL | 2 | placé (L03) |
| OpenApi | 1 | placé (L03) |
| **Total** | **363** | toutes les opérations sont placées |

Résolution au lot L71 (objectif du plan « 358 sur 358 », devenu 362 opérations après L07) : **362/362 — 329 « oui », 33 « écart » justifié, 0 « non »**.

Vérification au lot L84 (fin de la phase L, lots L73 à L83) : **362/362 — 359 « oui », 3 « écart », 0 « non »**. Les 3 écarts (`SavedFilter_setDefault`, `Integrations_indexDocs`, `Notify_mentionable`) sont des opérations remplacées par d'autres, la fonction est livrée ; leur acceptation revient à l'utilisateur (D-77).

Lot L85 (décision de l’utilisateur du 2026-12-03) : **362/362 — 361 « oui », 1 « écart » accepté, 0 « non »**. `SavedFilter_setDefault` et `Notify_mentionable` sont livrés ; `Integrations_indexDocs`, contrat de la CI sans saisie possible dans l’interface, reste un écart accepté (D-78).

Lot L87 (accord de l’utilisateur du 2026-12-04 pour modifier l’API, B-26) : **363/363 — 362 « oui », 1 « écart » accepté, 0 « non »**. `Member_names` (`GET /v1/users/names`) nomme, pour tous les rôles, les personnes que les réponses désignent par leur identifiant de compte (D-80).


## Tickets

Source : tags Core (ticket), Attachment, ItemApproval (état et décision), Worklog (saisie), TicketLock (verrou d’édition).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Core_createArtifact` | `POST /v1/projects/{project}/trackers/{tracker}/artifacts` | Création contextuelle (bouton Créer, touche N) : dialogue Nouveau ticket, on reste sur la page — création contextuelle livrée (L30) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Core_getArtifact` | `GET /v1/projects/{project}/artifacts/{key}` | Fiche ticket (panneau de détail et page) : en-tête, champs par sections | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Core_updateArtifact` | `PATCH /v1/projects/{project}/artifacts/{key}` | Fiche ticket, modification en place (version attendue, conflit signalé) ; liste dense, cellule éditable | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Core_transition` | `POST /v1/projects/{project}/artifacts/{key}/transitions` | Fiche ticket, transitions visibles dans l’en-tête (T) ; palette : « passer SAT1-REQ-0042 à… » | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Core_addComment` | `POST /v1/projects/{project}/artifacts/{key}/comments` | Fiche ticket, onglet Discussion : commenter (C), mentionner — onglet Discussion livré (L27) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Core_comments` | `GET /v1/projects/{project}/artifacts/{key}/comments` | Fiche ticket, onglet Discussion : fil des commentaires — onglet Discussion livré (L27) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Core_history` | `GET /v1/projects/{project}/artifacts/{key}/history` | Fiche ticket, onglet Historique : versions Git et diff — onglet Historique livré (L28) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Core_restore` | `POST /v1/projects/{project}/artifacts/{key}/restore` | Fiche ticket, onglet Historique : restaurer une version (aperçu, puis toast Annuler) — onglet Historique livré (L28) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Core_link` | `POST /v1/projects/{project}/artifacts/{key}/links` | Fiche ticket, onglet Liens : Ajouter un lien typé (L) ; palette ; Rapports, Traçabilité (L48) : cellule vide de la matrice | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Core_listLinks` | `GET /v1/projects/{project}/artifacts/{key}/links` | Fiche ticket, onglet Liens : liens entrants et sortants, mini-graphe, liens suspects ; Rapports, Traçabilité (L48) : liens suspects du projet | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `TicketLock_get` | `GET /v1/projects/{project}/artifacts/{key}/lock` | Fiche ticket : qui modifie le ticket et depuis quand (lecture seule « En cours de modification par… ») | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `TicketLock_acquire` | `PUT /v1/projects/{project}/artifacts/{key}/lock` | Fiche ticket : prise du verrou à la première modification d’un champ, renouvelée pendant l’édition | admin, pm, pmo, manager, qa, team-member | — | oui |
| `TicketLock_release` | `DELETE /v1/projects/{project}/artifacts/{key}/lock` | Fiche ticket : verrou rendu à la fermeture du ticket, du tiroir ou de l’onglet | admin, pm, pmo, manager, qa, team-member | — | oui |
| `TicketLock_takeover` | `POST /v1/projects/{project}/artifacts/{key}/lock/takeover` | Fiche ticket : Reprendre la main, avec confirmation (chef de projet et administrateur) | admin, pm | responsable du projet | oui |
| `Core_removeLink` | `DELETE /v1/projects/{project}/links/{id}` | Fiche ticket, onglet Liens : Retirer un lien | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Core_clearSuspect` | `POST /v1/projects/{project}/links/{id}/clear-suspect` | Fiche ticket, onglet Liens ; Rapports, Traçabilité : acquitter un lien suspect | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Attachment_upload` | `POST /v1/projects/{project}/artifacts/{key}/attachments` | Fiche ticket, section Pièces jointes : Ajouter un fichier (glisser ou sélecteur) — pièces jointes de la Discussion livrées (L27) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Attachment_list` | `GET /v1/projects/{project}/artifacts/{key}/attachments` | Fiche ticket, section Pièces jointes : liste — pièces jointes de la Discussion livrées (L27) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Attachment_download` | `GET /v1/projects/{project}/artifacts/{key}/attachments/{id}` | Fiche ticket, section Pièces jointes : télécharger (bandeau de marquage appliqué) — pièces jointes de la Discussion livrées (L27) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Attachment_remove` | `DELETE /v1/projects/{project}/artifacts/{key}/attachments/{id}` | Fiche ticket, section Pièces jointes : Supprimer (confirmation) — pièces jointes de la Discussion livrées (L27) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `ItemApproval_state` | `GET /v1/projects/{project}/artifacts/{key}/approval` | Fiche ticket, onglet Approbation : état, approbateurs et décisions — onglet Approbation livré (L28) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `ItemApproval_decide` | `POST /v1/projects/{project}/artifacts/{key}/approval/decision` | Fiche ticket, onglet Approbation : approuver ou refuser ; Mon travail, carte À approuver : action « Approuver » (L38) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Worklog_add` | `POST /v1/projects/{p}/artifacts/{key}/worklog` | Fiche ticket, onglet Temps : saisir ; chronomètre de la barre haute ; feuille de temps de Mon travail : soumission des cases modifiées (L38) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Worklog_forTicket` | `GET /v1/projects/{p}/artifacts/{key}/worklog` | Fiche ticket, onglet Temps : temps passé par personne ; feuille de temps de Mon travail : saisies de la semaine (L38) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Worklog_remove` | `DELETE /v1/projects/{p}/worklog/{id}` | Fiche ticket, onglet Temps ; feuille de temps de Mon travail : retirer les saisies remplacées (L38) | admin, pm, pmo, manager, qa, team-member | — | oui |

## Trackers

Source : tags Core (tracker), TrackerType, TrackerTemplate, SharedField, Tree ; ItemApproval (circuit). Livrées en L63 : Paramètres du tracker, section Champs (ajout, modification, suppression d’un champ, aperçu d’impact avant validation — `Core_fieldImpact` lu quand l’acteur est admin) et Paramètres du projet, Champs partagés (bibliothèque du projet : liste, création/modification, suppression, aperçu d’impact avant validation). Livrées en L64 : Paramètres du tracker, sections Général (type, mode d’historique), Statuts (ajout/modification, teintes), Workflow (graphe, ajout de transition au clavier), Disposition de la fiche (éditeur) et Administrateurs (délégation) — aperçu d’impact calculé côté client avant validation (B-19).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Core_listTrackers` | `GET /v1/projects/{project}/trackers` | Rail du projet (trackers par groupe), page Trackers, sélecteur du fil d’Ariane, cible de création — rail du projet et sélecteurs | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Core_getTracker` | `GET /v1/projects/{project}/trackers/{tracker}` | Vues du tracker (liste dense, board, arbre) : définition des champs, statuts et transitions — vues du tracker et paramètres (L63/L64) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Core_createTracker` | `POST /v1/projects/{project}/trackers` | Paramètres du projet, Trackers : Créer un tracker (depuis un type ou un gabarit) — « Créer un tracker » : départ d’un gabarit, d’un type ou vierge, aperçu avant validation, `?creer=1` ouvre la fenêtre, le tracker créé ouvre ses paramètres (L74) | admin, pm | responsable du projet | oui |
| `Core_setLayout` | `PATCH /v1/projects/{project}/trackers/{tracker}/layout` | Paramètres du tracker, Disposition de la fiche (livrée L64) : personnaliser/enregistrer, revenir à l’automatique (`null`), aperçu du diff avant validation | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | oui |
| `Core_setType` | `PATCH /v1/projects/{project}/trackers/{tracker}/type` | Paramètres du tracker, Général (livrée L64) : type de tracker, aperçu de→vers avant validation | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | oui |
| `Core_setHistoryMode` | `PATCH /v1/projects/{project}/trackers/{tracker}/history-mode` | Paramètres du tracker, Général (livrée L64) : mode d’historique, aperçu de→vers avant validation | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | oui |
| `Core_addField` | `POST /v1/projects/{project}/trackers/{tracker}/fields` | Paramètres du tracker, Champs (livrée L63) : Ajouter un champ, au besoin depuis un champ partagé | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | oui |
| `Core_updateField` | `PATCH /v1/projects/{project}/trackers/{tracker}/fields/{field}` | Paramètres du tracker, Champs (livrée L63) : modifier, avec aperçu d’impact avant validation | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | oui |
| `Core_removeField` | `DELETE /v1/projects/{project}/trackers/{tracker}/fields/{field}` | Paramètres du tracker, Champs (livrée L63) : Supprimer, avec aperçu d’impact et confirmation (purge) | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | oui |
| `Core_fieldImpact` | `GET /v1/projects/{project}/trackers/{tracker}/fields/{field}/impact` | Paramètres du tracker, Champs (livrée L63) : aperçu d’impact (tickets touchés) avant modification ou suppression, lu par l’interface quand l’acteur est admin (réservée à `athena-admin` ; sinon calculé côté client, B-19) | admin | — | oui |
| `Core_addStatus` | `POST /v1/projects/{project}/trackers/{tracker}/statuses` | Paramètres du tracker, Statuts (livrée L64) : Créer un statut, choisir sa teinte (12), aperçu d’impact avant validation | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | oui |
| `Core_patchStatus` | `PATCH /v1/projects/{project}/trackers/{tracker}/statuses/{status}` | Paramètres du tracker, Statuts (livrée L64) : renommer, changer de catégorie ou de teinte (clé immuable), aperçu de→vers avant validation | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | oui |
| `Core_addTransition` | `POST /v1/projects/{project}/trackers/{tracker}/transitions` | Paramètres du tracker, Workflow (livrée L64) : Créer une transition au clavier (flèches, Entrée), aperçu avant validation ; pas de conditions/validateurs saisis | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | oui |
| `Core_trackerAdmins` | `GET /v1/projects/{project}/trackers/{tracker}/admins` | Paramètres du tracker, Administrateurs (livrée L64) : liste des administrateurs délégués ; aussi lu en L63+ pour calculer le droit d’écriture des sections | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Core_grantTrackerAdmin` | `PUT /v1/projects/{project}/trackers/{tracker}/admins/{subject}` | Paramètres du tracker, Administrateurs (livrée L64) : désigner un administrateur délégué, aperçu avant validation | admin, pm | responsable du projet | oui |
| `Core_revokeTrackerAdmin` | `DELETE /v1/projects/{project}/trackers/{tracker}/admins/{subject}` | Paramètres du tracker, Administrateurs (livrée L64) : retirer un administrateur délégué, confirmation avec aperçu | admin, pm | responsable du projet | oui |
| `ItemApproval_flow` | `GET /v1/projects/{project}/trackers/{tracker}/approval-flow` | Paramètres du tracker, Approbation : circuit en lecture — état, étapes dans l’ordre, personnes et rôle qualité (L77) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `ItemApproval_setFlow` | `PUT /v1/projects/{project}/trackers/{tracker}/approval-flow` | Paramètres du tracker, Approbation : définir le circuit — activation, étapes réordonnées au clavier, personnes nommées ou rôle qualité, aperçu qui annonce l’invalidation des décisions en cours (L77) | admin, pm | — | oui |
| `Tree_children` | `GET /v1/projects/{project}/trackers/{tracker}/tree` | Vue Arbre du tracker : enfants d’un nœud, chargés au déploiement — vue Arbre livrée (L32) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `TrackerType_list` | `GET /v1/tracker-types` | Administration, Types de tracker : liste ; sélecteur de type à la création (L74) ; aussi lu dans Paramètres du tracker, Général (L64) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `TrackerType_create` | `POST /v1/tracker-types` | Administration, Types de tracker : Créer (L67) | admin | — | oui |
| `TrackerType_update` | `PUT /v1/tracker-types/{key}` | Administration, Types de tracker : modifier (L67) | admin | — | oui |
| `TrackerType_remove` | `DELETE /v1/tracker-types/{key}` | Administration, Types de tracker : Supprimer (confirmation) (L67) | admin | — | oui |
| `TrackerTemplate_list` | `GET /v1/tracker-templates` | Administration, Gabarits de tracker : liste ; choix à la création d’un tracker (L67, L74) | admin, pm | — | oui |
| `TrackerTemplate_create` | `POST /v1/tracker-templates` | Administration, Gabarits de tracker : Créer (L67) | admin | — | oui |
| `TrackerTemplate_update` | `PUT /v1/tracker-templates/{key}` | Administration, Gabarits de tracker : modifier (L67) | admin | — | oui |
| `TrackerTemplate_remove` | `DELETE /v1/tracker-templates/{key}` | Administration, Gabarits de tracker : Supprimer (confirmation) (L67) | admin | — | oui |
| `SharedField_listOrg` | `GET /v1/shared-fields` | Administration, Champs partagés : liste ; sélecteur dans Paramètres du tracker, Champs (livrée L63, via la liste du projet) (L67) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `SharedField_putOrg` | `PUT /v1/shared-fields/{key}` | Administration, Champs partagés : Créer ou modifier un champ d’organisation (L67) | admin | — | oui |
| `SharedField_deleteOrg` | `DELETE /v1/shared-fields/{key}` | Administration, Champs partagés : Supprimer (confirmation) (L67) | admin | — | oui |
| `SharedField_listProject` | `GET /v1/projects/{project}/shared-fields` | Paramètres du projet, Champs partagés (livrée L63) : liste du projet et de l’organisation ; sélecteur « depuis un champ partagé » de Paramètres du tracker, Champs | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `SharedField_putProject` | `PUT /v1/projects/{project}/shared-fields/{key}` | Paramètres du projet, Champs partagés (livrée L63) : Créer ou modifier un champ de projet, aperçu d’impact avant validation | admin, pm | responsable du projet | oui |
| `SharedField_deleteProject` | `DELETE /v1/projects/{project}/shared-fields/{key}` | Paramètres du projet, Champs partagés (livrée L63) : Supprimer (confirmation avec aperçu d’impact) | admin, pm | responsable du projet | oui |

## Recherche

Source : tags Search, SavedFilter ; Core (recherche du projet).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Search_search` | `GET /v1/search` | Recherche : texte libre ou ATQL, tous projets sous les droits (L34) ; palette Ctrl K ; cartes liste du tableau de bord (L36) ; Mon travail : mes tickets de la feuille de temps et compte des liens suspects qui me concernent (L38) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Search_facets` | `GET /v1/search/facets` | Recherche : panneau de facettes (L34) ; cartes graphiques du tableau de bord : anneau, barres, indicateur (L36) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Search_list` | `GET /v1/searches` | Recherche : recherches enregistrées (L34) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Search_create` | `POST /v1/searches` | Recherche : Enregistrer la recherche (L34) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Search_remove` | `DELETE /v1/searches/{id}` | Recherche : Supprimer une recherche enregistrée (L34) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Core_search` | `GET /v1/projects/{project}/search` | Recherche du projet (même page, préfiltrée, L34) ; listes et vues de trackers (L29) ; cartes liste bornées au projet (L36) ; Backlog : lien « Voir dans la recherche » en ATQL figée (L42) ; Rapports, Traçabilité (L48) : tickets à lien suspect (`suspect()`) ; Rapports, Risques (L50) : registre (`type = risk ORDER BY criticality DESC`) ; Rapports, Livraison (L51) : balayage des tickets pour les rétroportages (`ORDER BY updated DESC`) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `SavedFilter_list` | `GET /v1/projects/{project}/filters` | Barre de vues du projet : filtres enregistrés — barre de vues du tracker livrée | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `SavedFilter_create` | `POST /v1/projects/{project}/filters` | Barre de vues du projet : Enregistrer le filtre — barre de vues du tracker livrée | admin, pm, pmo, manager, qa, team-member | — | oui |
| `SavedFilter_setDefault` | `PATCH /v1/projects/{project}/filters/{id}` | Barre de vues du projet : vue partagée ouverte dans la liste du tracker, « Définir par défaut » et « Retirer le défaut » (chef de projet, administrateur), aperçu qui nomme la vue remplacée (L85) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `SavedFilter_remove` | `DELETE /v1/projects/{project}/filters/{id}` | Barre de vues du projet : Supprimer un filtre enregistré — barre de vues du tracker livrée | admin, pm, pmo, manager, qa, team-member | — | oui |

## Agile

Source : tag Agile ; Integrations (notes de version).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Agile_backlog` | `GET /v1/projects/{project}/backlog` | Backlog : tickets ordonnés (L42) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_rankBacklog` | `POST /v1/projects/{project}/backlog/rank` | Backlog : réordonner, glisser-déposer ou menu Monter/Descendre au clavier (L42) | admin, pm | responsable du projet | oui |
| `Agile_sprintList` | `GET /v1/projects/{project}/sprints` | Backlog, volet Sprints (L42) ; sélecteur de sprint | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_sprint` | `GET /v1/projects/{project}/sprints/{id}` | Page du sprint : contenu et dates (L42) ; colonne du sprint actif du Backlog (L42) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_createSprint` | `POST /v1/projects/{project}/sprints` | Backlog : Créer un sprint (L42) | admin, pm | responsable du projet | oui |
| `Agile_start` | `POST /v1/projects/{project}/sprints/{id}/start` | Backlog, volet Sprints et page du sprint : Démarrer (L42) | admin, pm | responsable du projet | oui |
| `Agile_close` | `POST /v1/projects/{project}/sprints/{id}/close` | Backlog, volet Sprints et page du sprint : Clôturer, avec report des tickets non terminés (L42) | admin, pm | responsable du projet | oui |
| `Agile_addItem` | `POST /v1/projects/{project}/sprints/{id}/items` | Backlog : Ajouter un ticket au sprint actif, glisser-déposer ou menu (L42) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Agile_removeItem` | `DELETE /v1/projects/{project}/sprints/{id}/items/{key}` | Backlog, colonne du sprint actif et page du sprint : Retirer un ticket du sprint (L42) | admin, pm | responsable du projet | oui |
| `Agile_burndown` | `GET /v1/projects/{project}/sprints/{id}/burndown` | Page du sprint : burndown (L42) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_itemSprint` | `GET /v1/projects/{project}/artifacts/{key}/sprint` | Fiche ticket : bloc Sprint de la colonne des champs — sprint du ticket, lien vers sa page, ajout à un sprint ou changement de sprint par les opérations de sprint (L78) ; lu aussi par le déplacement en masse (L30) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_boardList` | `GET /v1/projects/{project}/boards` | Board : sélecteur de boards du projet — Board livré (L31) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_board` | `GET /v1/projects/{project}/boards/{board}` | Board : colonnes et cartes — Board livré (L31) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_createBoard` | `POST /v1/projects/{project}/boards` | Paramètres du projet, Boards (livrée L65) : Créer un board, aperçu d’impact avant validation | admin, pm | responsable du projet | oui |
| `Agile_move` | `POST /v1/projects/{project}/boards/{board}/cards/{key}/move` | Board : déplacer une carte = transition (glisser ou clavier) — Board livré (L31) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Agile_velocity` | `GET /v1/projects/{project}/velocity` | Rapports, Avancement (L47) : vélocité ; Vue d’ensemble du projet : carte Vélocité du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_flow` | `GET /v1/projects/{project}/flow` | Rapports, Avancement (L47) : flux cumulé (période `?jours=`) ; Vue d’ensemble du projet : cartes Indicateurs et Flux cumulé du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_kpis` | `GET /v1/projects/{project}/kpis` | Rapports, Avancement (L47) : indicateurs ; Vue d’ensemble du projet : cartes Infos générales, Avancement, Indicateurs clés, Santé et Sprint du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_codeQuality` | `GET /v1/projects/{project}/quality` | Rapports, Avancement (L47) : qualité ; Rapports, Livraison : qualité du code ; Vue d’ensemble du projet : cartes Qualité et Badges du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_pipelineRuns` | `GET /v1/projects/{project}/pipelines` | Rapports, Livraison (L51) : pipelines des dépôts reliés ; Vue d’ensemble du projet : cartes Pipelines et Badges du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_dashboard` | `GET /v1/projects/{project}/dashboard` | Rapports, Avancement (L47) : tuiles d’indicateurs ; Vue d’ensemble du projet : cartes d’avancement ; carte Indicateurs du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_roadmap` | `GET /v1/projects/{project}/roadmap` | Planning, onglet Versions : frise de la roadmap (L43) ; Vue d’ensemble du projet : cartes Prochaine version et Feuille de route du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_createRelease` | `POST /v1/projects/{project}/releases` | Versions : Créer une version (L43) | admin, pm | responsable du projet | oui |
| `Agile_releaseItems` | `GET /v1/projects/{project}/releases/{id}/items` | Versions : contenu d’une version (L43) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Agile_assignRelease` | `POST /v1/projects/{project}/releases/{id}/items` | Versions : Ajouter un ticket par sa clé (L43) ; fiche ticket : Ajouter un ticket à une version | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Agile_unassignRelease` | `DELETE /v1/projects/{project}/releases/{id}/items/{key}` | Versions : Retirer un ticket d’une version (L43) | admin, pm | responsable du projet | oui |
| `Agile_publishRelease` | `POST /v1/projects/{project}/releases/{id}/publish` | Versions : Publier, après aperçu des notes (L43) | admin, pm | responsable du projet | oui |
| `Integrations_releaseNotes` | `GET /v1/projects/{project}/releases/{id}/notes` | Versions : notes de version, rendues et exportées en Markdown (L43) | admin, pm, pmo, director, manager, qa, team-member | — | oui |

## Planning

Source : tag Planning.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Planning_get` | `GET /v1/projects/{project}/schedule` | Planning, Gantt (L44) ; Planning, Board (L46) ; Planning, Liste (L46) ; Planning, Versions (L43) : tâches, liens, chemin critique, calque de baseline et écart en jours ouvrés — Gantt, Board et Liste sur le même périmètre, filtres dans l’adresse (`?q=`, `?filtre=`, `?moi=1`) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Planning_baselines` | `GET /v1/projects/{project}/schedule/baselines` | Planning, Gantt (L44) : sélecteur du calque de baseline comparé | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Planning_apply` | `POST /v1/projects/{project}/schedule/apply` | Planning, Gantt (L45) : replanifier en un seul commit, après une liaison | admin, pm | responsable du projet | oui |
| `Planning_editTask` | `PATCH /v1/projects/{project}/schedule/tasks/{key}` | Planning, Gantt (L45) : modifier dates et durée (glisser, étirer, clavier) | admin, pm | responsable du projet | oui |
| `Planning_setLag` | `PATCH /v1/projects/{project}/schedule/links/{id}` | Planning, Gantt (L45) : décalage d’une dépendance ; action « Lier à… » | admin, pm | responsable du projet | oui |

## Traçabilité

Source : tags Coverage, Matrix, LinkType, Doc ; Core (types de lien du projet) ; Integrations (documents).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Coverage_evaluate` | `GET /v1/projects/{project}/coverage` | Rapports, Traçabilité (L48) : score de couverture et règles avec leur taux ; Vue d’ensemble du projet : carte Couverture de traçabilité ; Paramètres du projet, Règles de couverture : règles applicables et leur portée (L76) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Coverage_orgRules` | `GET /v1/coverage-rules` | Administration, Règles de couverture : liste (L67) ; Paramètres du projet, Règles de couverture : règle de l’organisation remplacée ou rendue (L76) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Coverage_createOrg` | `POST /v1/coverage-rules` | Administration, Règles de couverture : Créer (L67) | admin | — | oui |
| `Coverage_updateOrg` | `PUT /v1/coverage-rules/{key}` | Administration, Règles de couverture : modifier (L67) | admin | — | oui |
| `Coverage_removeOrg` | `DELETE /v1/coverage-rules/{key}` | Administration, Règles de couverture : Supprimer (confirmation) (L67) | admin | — | oui |
| `Coverage_createProject` | `POST /v1/projects/{project}/coverage-rules` | Paramètres du projet, Règles de couverture : Créer — une clé de règle de l’organisation la remplace dans le projet, aperçu avant validation (L76) | admin | — | oui |
| `Coverage_updateProject` | `PUT /v1/projects/{project}/coverage-rules/{key}` | Paramètres du projet, Règles de couverture : modifier une règle du projet, aperçu avant validation (L76) | admin | — | oui |
| `Coverage_removeProject` | `DELETE /v1/projects/{project}/coverage-rules/{key}` | Paramètres du projet, Règles de couverture : Supprimer (confirmation) — l’aperçu dit si la règle de l’organisation de même clé revient (L76) | admin | — | oui |
| `Matrix_get` | `GET /v1/projects/{project}/matrix` | Rapports, Traçabilité (L48) : matrice entre deux trackers, cellule vide = créer un lien | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `LinkType_list` | `GET /v1/link-types` | Administration, Types de lien : liste (L67) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `LinkType_create` | `POST /v1/link-types` | Administration, Types de lien : Créer (L67) | admin | — | oui |
| `LinkType_update` | `PUT /v1/link-types/{key}` | Administration, Types de lien : modifier (L67) | admin | — | oui |
| `LinkType_remove` | `DELETE /v1/link-types/{key}` | Administration, Types de lien : Supprimer (confirmation) (L67) | admin | — | oui |
| `Core_listLinkTypes` | `GET /v1/projects/{project}/link-types` | Paramètres du projet, Types de lien (liste et portée, L76 ; sélecteur de la règle de couverture) ; sélecteur de l’onglet Liens de la fiche ticket ; Rapports, Traçabilité (L48) : sélecteur de type de la matrice | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Core_createLinkType` | `POST /v1/projects/{project}/link-types` | Paramètres du projet, Types de lien : Créer — clé normalisée, un type de l’organisation de même clé est remplacé dans le projet, aperçu avant validation (L76) | admin, pm | responsable du projet | oui |
| `Doc_list` | `GET /v1/projects/{project}/docs` | Documents : liste des documents du projet | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Doc_tree` | `GET /v1/projects/{project}/docs/{doc}/tree` | Documents, page d’un document : arbre des nœuds | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Doc_node` | `GET /v1/projects/{project}/docs/nodes/{uid}` | Documents, page d’un document : lecture d’un nœud | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Doc_citations` | `GET /v1/projects/{project}/docs/nodes/{uid}/citations` | Documents, page d’un document : tickets qui citent le nœud | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Doc_search` | `GET /v1/projects/{project}/docs/search` | Documents : recherche dans le texte | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Doc_acknowledge` | `POST /v1/projects/{project}/artifacts/{key}/doc-links/{source}/{uid}/acknowledge` | Fiche ticket, onglet Liens : acquitter une citation devenue suspecte | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Integrations_docLinks` | `GET /v1/projects/{project}/artifacts/{key}/doc-links` | Fiche ticket, onglet Liens : citations de documents | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_docLink` | `POST /v1/projects/{project}/artifacts/{key}/doc-links` | Fiche ticket, onglet Liens : Ajouter une citation de document — lecture et acquittement des citations (L33) (L48) ; « Ajouter une citation » : document, recherche du nœud, aperçu (L78) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Integrations_coverage` | `GET /v1/projects/{project}/docs/{source}/coverage` | Documents, page d’un document : couverture par source | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_indexDocs` | `POST /v1/projects/{project}/docs/{source}/index` | Documents : Indexer une source — contrat de la CI (fichiers bruts poussés par un pipeline), aucune saisie dans l’interface ; la synchronisation `POST …/docs/:source/sync` (L33) indexe par le même service ; écart accepté par l’utilisateur le 2026-12-03 (D-78) | admin | — | écart |
| `Integrations_syncDocs` | `POST /v1/projects/{project}/docs/{source}/sync` | Documents : Synchroniser une source | admin | — | oui |
| `Integrations_writebackDocs` | `POST /v1/projects/{project}/docs/{source}/writeback` | Documents : Réécrire dans la source (selon les droits) | admin | — | oui |

## Baselines

Source : tag Integrations (baselines du projet).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Integrations_listBaselines` | `GET /v1/projects/{project}/baselines` | Paramètres du projet, Baselines (livrée L65) : liste ; sélecteurs de comparaison | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_createBaseline` | `POST /v1/projects/{project}/baselines` | Paramètres du projet, Baselines (livrée L65) : Figer une baseline, aperçu d’impact avant validation ; Planning, Gantt (L46) : « Figer une baseline » (puis `?baseline=<nom>`) | admin, pm | responsable du projet | oui |
| `Integrations_diffBaselines` | `GET /v1/projects/{project}/baselines-diff` | Paramètres du projet, Baselines (livrée L65) : comparer deux baselines | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_exportBaselineDiff` | `GET /v1/projects/{project}/baselines-diff/export` | Paramètres du projet, Baselines (livrée L65) : exporter la comparaison (CSV marqué, téléchargé) | admin, pm, pmo, director, manager, qa, team-member | — | oui |

## Code et livraison

Source : tag Integrations (code, GitLab, historique, rétroportages, DORA).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Integrations_codeRepos` | `GET /v1/projects/{project}/code-repos` | Rapports, Livraison (L51) : dépôts reliés (503 « GitLab non configuré » dit « indisponible ») ; fiche ticket, onglet Code (L26) : choix du dépôt ; Paramètres du projet, Intégrations (livrée L66) : dépôts reliés ; Paramètres du projet, Code : dépôts reliés | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_addCodeRepo` | `POST /v1/projects/{project}/code-repos` | Paramètres du projet, Intégrations (livrée L66) : Ajouter un dépôt (aperçu d’impact avant validation) ; Paramètres du projet, Code : Ajouter un dépôt | admin | — | oui |
| `Integrations_codeRefs` | `GET /v1/projects/{project}/artifacts/{key}/code-refs` | Fiche ticket, onglet Code : commits et merge requests liés — onglet Code de la fiche livré | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_createBranch` | `POST /v1/projects/{project}/artifacts/{key}/branch` | Fiche ticket, onglet Code : Créer une branche — onglet Code de la fiche livré | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Integrations_createMergeRequest` | `POST /v1/projects/{project}/artifacts/{key}/merge-request` | Fiche ticket, onglet Code : Créer une merge request — onglet Code de la fiche livré | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Integrations_backports` | `GET /v1/projects/{project}/artifacts/{key}/backports` | Fiche ticket, onglet Code (L26) : suivi des rétroportages ; Rapports, Livraison (L51) : balayage des rétroportages du projet (50 derniers tickets modifiés) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_planBackports` | `POST /v1/projects/{project}/artifacts/{key}/backports` | Fiche ticket, onglet Code : Créer des rétroportages — onglet Code et rapport Livraison (L51) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Integrations_cancelBackport` | `POST /v1/projects/{project}/artifacts/{key}/backports/cancel` | Fiche ticket, onglet Code : annuler un rétroportage — onglet Code de la fiche livré | admin | — | oui |
| `Integrations_dora` | `GET /v1/projects/{project}/dora` | Rapports, Livraison (L51) : indicateurs DORA en tableau (fenêtre `?jours=`, tracker d’incidents `?incident=`) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_gitlabIntegration` | `POST /v1/projects/{project}/integrations/gitlab` | Paramètres du projet, Intégrations (livrée L66) : relier GitLab (adresse du webhook et secret affichés une seule fois, aperçu d’impact avant validation) | admin | — | oui |
| `Integrations_historyIntegration` | `POST /v1/projects/{project}/integrations/history` | Paramètres du projet, Intégrations (livrée L66) : source d’historique (adresse du webhook et secret affichés une seule fois, aperçu d’impact avant validation) | admin | — | oui |
| `Integrations_migrateKeys` | `POST /v1/projects/{project}/history/migrate-keys` | Paramètres du projet, Intégrations (livrée L66) : migrer les clés (aperçu, puis confirmation, résultat affiché) | admin | — | oui |
| `Integrations_rebuild` | `POST /v1/projects/{project}/rebuild` | Paramètres du projet, Intégrations (livrée L66) : reconstruire depuis Git (aperçu, puis confirmation, résultat affiché) | admin | — | oui |
| `Integrations_receiveGitlab` | `POST /hooks/in/gitlab/{org}/{project}` | Aucun écran : appelé par GitLab ; l’adresse s’affiche dans Paramètres du projet, Intégrations (livrée L66) — webhook servi par le BFF ; adresse affichée dans Intégrations (L66) | public | — | oui |
| `Integrations_receiveHistory` | `POST /hooks/in/history/{org}/{project}` | Aucun écran : appelé par la source d’historique ; l’adresse s’affiche dans Paramètres du projet, Intégrations (livrée L66) — webhook servi par le BFF ; adresse affichée dans Intégrations (L66) | public | — | oui |

## Normatif

Source : tags Normative, Lifecycle, ProjectTemplate, Template.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Normative_importClauses` | `POST /v1/projects/{project}/clauses/import` | Rapports, Conformité (L49) : Importer des clauses (fichier), rapport ligne par ligne | admin, pm | — | oui |
| `Normative_conformity` | `GET /v1/projects/{project}/conformity` | Rapports, Conformité (L49) : taux de conformité par clause et par catégorie ; vue d’ensemble du projet | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Normative_conformityExport` | `GET /v1/projects/{project}/conformity/export` | Rapports, Conformité (L49) : Exporter la conformité (fichier CSV marqué) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Normative_tailoring` | `GET /v1/projects/{project}/tailoring` | Rapports, Conformité (L49) : matrice de tailoring (clause par catégorie) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Normative_setTailoring` | `PUT /v1/projects/{project}/tailoring` | Rapports, Conformité (L49) : décider un tailoring sur une clause, avec sa justification | admin, pm | — | oui |
| `Normative_clearTailoring` | `DELETE /v1/projects/{project}/tailoring/{category}/{clause}` | Rapports, Conformité (L49) : Retirer un tailoring (la clause redevient applicable) | admin, pm | — | oui |
| `Lifecycle_config` | `GET /v1/lifecycle` | Administration, Cycle de vie (L68) : états regroupés en catégories, transitions et historique des changements ; lu aussi par Projets (état et filtre par catégorie), Vue d’ensemble du projet (libellé et couleur de l’état, transitions permises) et Portefeuille, Santé et Roadmap (catégorie : les projets en amont s’affichent en pointillés, les états masqués sont écartés) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Lifecycle_put` | `PUT /v1/admin/lifecycle` | Administration, Cycle de vie (L68) : modifier les états et les transitions, avec aperçu d’impact avant validation | admin | — | oui |
| `Lifecycle_reset` | `DELETE /v1/admin/lifecycle` | Administration, Cycle de vie (L68) : Rétablir la configuration d’origine (confirmation + aperçu avant Valider) | admin | — | oui |
| `Lifecycle_forProject` | `GET /v1/projects/{p}/lifecycle` | Vue d’ensemble du projet : état du cycle de vie et historique des passages — fiche projet et vue d’ensemble (L68), état et « Changer l’état » de l’en-tête (L75) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Lifecycle_transition` | `POST /v1/projects/{p}/lifecycle/transition` | Vue d’ensemble du projet : changer l’état du cycle de vie (confirmation) — « Changer l’état » dans l’en-tête : transitions permises seules, motif obligatoire vers une annulation, aperçu avant validation (L75) | admin, pm, pmo | — | oui |
| `ProjectTemplate_status` | `GET /v1/projects/{project}/template` | Paramètres du projet, Gabarit : phases datées, critères d’entrée et de sortie, version du gabarit appliquée (tableau des phases et de leurs dates, L75) ; Vue d’ensemble du projet : cartes Phase et prochaine revue et Feuille de route du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `ProjectTemplate_phaseDates` | `PUT /v1/projects/{project}/template/phases/{phase}` | Paramètres du projet, Gabarit : dates prévues d’une phase (début, fin, revue) — « Modifier les dates » par phase de la version épinglée, aperçu avant validation (L75) | admin, pm | responsable du projet | oui |
| `ProjectTemplate_checkCriterion` | `PUT /v1/projects/{project}/template/phase/criteria` | Rapports, Conformité (L49) : confirmer ou annuler un critère manuel de la gate en cours ; Paramètres du projet, Gabarit | admin, pm | — | oui |
| `ProjectTemplate_advance` | `POST /v1/projects/{project}/template/phase/advance` | Rapports, Conformité (L49) : Passer la gate (décision nominative) ; la qualité décide quand le gabarit le prévoit pour la phase ; Paramètres du projet, Gabarit | admin, pm, qa | responsable du projet | oui |
| `ProjectTemplate_preview` | `POST /v1/projects/{project}/template/upgrade-preview` | Administration, Gabarits de projet (`?projet=`) : aperçu d’une montée de version d’un projet (L67, rapport d’impact affiché avant « Appliquer ») ; aussi lu par Paramètres du projet, Gabarit | admin | — | oui |
| `ProjectTemplate_upgrade` | `POST /v1/projects/{project}/template/upgrade` | Administration, Gabarits de projet (`?projet=`) : monter de version un projet (L67, après l’aperçu) ; aussi Paramètres du projet, Gabarit | admin | — | oui |
| `Template_list` | `GET /v1/project-templates` | Administration, Gabarits de projet : liste (L67) ; Projets, Créer un projet : choix du gabarit, de sa version et de la criticité (L73) | admin | — | oui |
| `Template_create` | `POST /v1/project-templates` | Administration, Gabarits de projet : Créer un gabarit (L67) | admin | — | oui |
| `Template_update` | `PUT /v1/project-templates/{key}` | Administration, Gabarits de projet : modifier le brouillon (L67) | admin | — | oui |
| `Template_remove` | `DELETE /v1/project-templates/{key}` | Administration, Gabarits de projet : Supprimer (confirmation) (L67) | admin | — | oui |
| `Template_publish` | `POST /v1/project-templates/{key}/publish` | Administration, Gabarits de projet : Publier une version (L67) | admin | — | oui |
| `Template_versions` | `GET /v1/project-templates/{key}/versions` | Administration, Gabarits de projet : versions publiées (L67) | admin | — | oui |
| `Template_resolved` | `GET /v1/project-templates/{key}/resolved` | Administration, Gabarits de projet : version résolue (héritage appliqué) (L67) | admin | — | oui |
| `Template_exportYaml` | `GET /v1/project-templates/{key}/export` | Administration, Gabarits de projet : Exporter en YAML (L67) | admin | — | oui |
| `Template_importYaml` | `POST /v1/project-templates/import` | Administration, Gabarits de projet : Importer un fichier YAML, aperçu avant validation (L67) | admin | — | oui |

## Accès

Source : tags Access, Member. Livrées en L62 : Paramètres du projet, sections Membres (ajout, changement de rôle, retrait, aperçu d’impact avant validation) et Accès (listes d’ayants droit du projet et des trackers, contrôle export), et marquage de contrôle export dans l’en-tête de la fiche ticket. Livrées en L65 : Paramètres du projet, sections Boards, Automatisations, Baselines et Approbations (aperçu d’impact calculé côté client avant validation, B-21).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Member_list` | `GET /v1/projects/{project}/members` | Paramètres du projet, Membres (L62) : liste des membres et de leur rôle dans le projet ; Fiche ticket, champ personne : choix d’un membre | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Member_set` | `PUT /v1/projects/{project}/members/{subject}` | Paramètres du projet, Membres (L62) : Ajouter un membre ou changer son rôle (responsable ou membre), aperçu d’impact avant validation | admin, pm | responsable du projet | oui |
| `Member_remove` | `DELETE /v1/projects/{project}/members/{subject}` | Paramètres du projet, Membres (L62) : Retirer un membre (confirmation avec aperçu d’impact) | admin, pm | responsable du projet | oui |
| `Member_users` | `GET /v1/users` | Paramètres du projet, Membres (L62) : choix d’une personne de l’organisation à ajouter ; Capacité, Équipes (L59) : sélecteur d’ajout de membre | admin, pm, pmo | — | oui |
| `Member_names` | `GET /v1/users/names` | Coque, noms des personnes (L87, B-26) : nom affiché des comptes que les réponses désignent par leur identifiant (liste du tracker, backlog, Paramètres du projet, Membres et Administrateurs, Charge, Capacité), par lots de 100 | tous | — | oui |
| `Access_list` | `GET /v1/projects/{project}/access-lists` | Paramètres du projet, Accès (L62) : listes d’ayants droit du projet et de ses trackers | admin, pm | — | oui |
| `Access_set` | `PUT /v1/projects/{project}/access-lists` | Paramètres du projet, Accès (L62) : définir une liste d’ayants droit (projet ou tracker), aperçu d’impact (ajoutés/retirés) avant validation | admin, pm | — | oui |
| `Access_remove` | `DELETE /v1/projects/{project}/access-lists` | Paramètres du projet, Accès (L62) : Retirer une liste d’ayants droit (le tracker revient aux droits du projet), confirmation avec aperçu | admin, pm | — | oui |
| `Access_exportMembers` | `GET /v1/projects/{project}/export-control` | Paramètres du projet, Accès (L62) : personnes autorisées à manipuler des tickets sous contrôle export, et tickets marqués ; lu aussi pour l’aperçu d’impact du marquage de la fiche ticket | admin, pm | — | oui |
| `Access_setExportMembers` | `PUT /v1/projects/{project}/export-control` | Paramètres du projet, Accès (L62) : modifier les personnes autorisées sous contrôle export, aperçu d’impact avant validation | admin, pm | — | oui |
| `Access_setMarking` | `PUT /v1/projects/{project}/artifacts/{key}/marking` | Fiche ticket, en-tête (L62) : marquer ou démarquer le ticket sous contrôle export (audité, aperçu d’impact avant validation) | admin, pm | — | oui |

## Approbations

Source : tag Approval (objets du projet : baselines, jalons, gates). L’approbation d’un ticket est dans Tickets.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Approval_list` | `GET /v1/projects/{project}/approvals` | Paramètres du projet, Approbations (livrée L65) : approbations requises et décisions rendues, par objet | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Approval_setRequired` | `PUT /v1/projects/{project}/approvals/{type}/{ref}/required` | Paramètres du projet, Approbations (livrée L65) : exiger ou non une approbation, aperçu d’impact avant validation | admin, pm | — | oui |
| `Approval_decide` | `POST /v1/projects/{project}/approvals/{type}/{ref}/decision` | Paramètres du projet, Approbations (livrée L65) : approuver ou refuser (décision nominative et horodatée, aperçu d’impact avant validation) ; Mon travail, carte À approuver | qa | — | oui |

## Tableaux de bord

Source : tags Dashboard, DashboardTemplate, ProjectOverview, StatusNote, ProjectMeta, ProjectRisk.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Dashboard_get` | `GET /v1/me/dashboard` | Mon travail et Vue d’ensemble du projet (moteur L35) : cartes de l’onglet courant (aussi l’avancement et le portefeuille, même moteur) | tous | — | oui |
| `Dashboard_put` | `PUT /v1/me/dashboard` | Mon travail et Vue d’ensemble du projet (moteur L35) : enregistrer l’organisation des cartes (glisser, clavier, largeur) | tous | — | oui |
| `Dashboard_reset` | `DELETE /v1/me/dashboard` | Mon travail et Vue d’ensemble du projet (moteur L35) : Rétablir la disposition par défaut (confirmation) | tous | — | oui |
| `Dashboard_catalog` | `GET /v1/me/dashboard/catalog` | Mon travail et Vue d’ensemble du projet (moteur L35), mode « Organiser » : catalogue des cartes selon le rôle | tous | — | oui |
| `Dashboard_tabs` | `GET /v1/me/dashboard/tabs` | Mon travail et Vue d’ensemble du projet (moteur L35) : onglets personnels (8 au plus par portée) | tous | — | oui |
| `Dashboard_createTab` | `POST /v1/me/dashboard/tabs` | Mon travail et Vue d’ensemble du projet (moteur L35) : Créer un onglet | tous | — | oui |
| `Dashboard_renameTab` | `PATCH /v1/me/dashboard/tabs/{id}` | Mon travail et Vue d’ensemble du projet (moteur L35) : renommer un onglet | tous | — | oui |
| `Dashboard_deleteTab` | `DELETE /v1/me/dashboard/tabs/{id}` | Mon travail et Vue d’ensemble du projet (moteur L35) : Supprimer un onglet (confirmation) | tous | — | oui |
| `Dashboard_proposed` | `GET /v1/me/dashboard/templates` | Mon travail : « Gabarits proposés » dans la barre du tableau de bord (toutes les portées : Mon travail, vue d’ensemble, avancement, portefeuille), gabarits avec leurs onglets et cartes (L82) | tous | — | oui |
| `Dashboard_apply` | `POST /v1/me/dashboard/templates/{key}/apply` | Mon travail : « Gabarits proposés », ajouter ses onglets ou remplacer tout le tableau de bord, aperçu avant « Valider », onglet ajouté ouvert (L82) | tous | — | oui |
| `Dashboard_portfolios` | `GET /v1/me/dashboard/portfolios` | Mon travail, carte Portefeuille : portefeuilles que je peux choisir ; cartes de portefeuille du tableau de bord (finances, L37) | tous | — | oui |
| `Dashboard_awaiting` | `GET /v1/me/approvals` | Mon travail, carte À approuver : approbations qui m’attendent (tableau de bord, L37) | tous | — | oui |
| `DashboardTemplate_list` | `GET /v1/dashboard-templates` | Administration, Gabarits de tableau de bord : liste des gabarits livrés et d’organisation, avec les défauts (L40) | admin | — | oui |
| `DashboardTemplate_catalog` | `GET /v1/dashboard-templates/catalog` | Administration, Gabarits de tableau de bord : éditeur, cartes à ajouter tirées du catalogue des rôles choisis, relu quand les rôles changent ; carte non permise signalée (L82) | admin | — | oui |
| `DashboardTemplate_one` | `GET /v1/dashboard-templates/{key}` | Administration, Gabarits de tableau de bord : « Modifier » (gabarit d’organisation) relit le gabarit dans l’éditeur (L82) | admin | — | oui |
| `DashboardTemplate_create` | `POST /v1/dashboard-templates` | Administration, Gabarits de tableau de bord : Créer un gabarit (un onglet vide ; L40) | admin | — | oui |
| `DashboardTemplate_update` | `PUT /v1/dashboard-templates/{key}` | Administration, Gabarits de tableau de bord : éditeur — nom, description, rôles, onglets (ajouter, renommer, retirer) et cartes (ajouter, retirer), aperçu des changements avant « Valider » (L82) | admin | — | oui |
| `DashboardTemplate_duplicate` | `POST /v1/dashboard-templates/{key}/duplicate` | Administration, Gabarits de tableau de bord : Dupliquer un gabarit (L40) | admin | — | oui |
| `DashboardTemplate_remove` | `DELETE /v1/dashboard-templates/{key}` | Administration, Gabarits de tableau de bord : Supprimer un gabarit d’organisation (confirmation, L40) | admin | — | oui |
| `DashboardTemplate_hidden` | `PUT /v1/dashboard-templates/{key}/hidden` | Administration, Gabarits de tableau de bord : masquer ou réafficher un gabarit livré (L40) | admin | — | oui |
| `DashboardTemplate_preview` | `POST /v1/dashboard-templates/{key}/preview` | Administration, Gabarits de tableau de bord : aperçu « voir comme » résolu sur un projet ou un portefeuille (L40) | admin | — | oui |
| `DashboardTemplate_setDefault` | `PUT /v1/dashboard-templates/defaults/{type}/{role}` | Administration, Gabarits de tableau de bord : définir le gabarit par défaut d’un type et d’un rôle, onglet « Par défaut » (L40) | admin | — | oui |
| `DashboardTemplate_clearDefault` | `DELETE /v1/dashboard-templates/defaults/{type}/{role}` | Administration, Gabarits de tableau de bord : retirer le gabarit par défaut d’un type et d’un rôle, onglet « Par défaut » (L40) | admin | — | oui |
| `ProjectOverview_overviewOf` | `GET /v1/projects/{project}/overview` | Vue d’ensemble du projet : synthèse (santé, avancement, échéances) ; cartes Trackers et Trackers par statut du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `ProjectOverview_modules` | `GET /v1/projects/{project}/modules` | Vue d’ensemble du projet : modules actifs, qui filtrent le rail du projet | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `ProjectOverview_activity` | `GET /v1/projects/{project}/activity` | Vue d’ensemble du projet : carte Activité récente du tableau de bord (L36) ; Rapports, Activité (L50) : flux filtrable (`?t=`/`?a=`/`?k=`) et paginé par curseur | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `ProjectMeta_get` | `GET /v1/projects/{p}/meta` | Vue d’ensemble du projet (L41) : dates de référence, sponsor, description ; Paramètres du projet, Général (L75) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `ProjectMeta_patch` | `PATCH /v1/projects/{p}/meta` | Paramètres du projet, Général : modifier les dates de référence, le sponsor, la description et la granularité de la capacité — seuls les champs changés sont envoyés, aperçu avant validation (L75) | admin, pm | responsable du projet | oui |
| `StatusNote_list` | `GET /v1/projects/{p}/status-notes` | Vue d’ensemble du projet (L41) : notes de statut (météo du projet), la dernière fait foi | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `StatusNote_write` | `POST /v1/projects/{p}/status-notes` | Vue d’ensemble du projet (L41) : Écrire une note de statut (ajout seul, POST consigné en e2e) | admin, pm | responsable du projet | oui |
| `ProjectRisk_matrix` | `GET /v1/projects/{p}/risk-matrix` | Rapports, Risques (L50) : matrice 5 par 5, score écrit dans chaque case, 4 paliers nommés ; Vue d’ensemble du projet : carte Risques consolidés du tableau de bord (L37) | admin, pm, pmo, director, qa | — | oui |

## Équipes

Source : tags Team, Capacity, Allocation ; Worklog (planifié contre consommé).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Team_list` | `GET /v1/teams` | Capacité, Équipes (L59) : liste (le manager voit les équipes qu’il dirige) ; Charge (L59) : sélecteur d’équipe `?equipe=` | admin, pm, pmo, director, manager | — | oui |
| `Team_get` | `GET /v1/teams/{key}` | Capacité, Équipes (L59) : fiche d’une équipe et de ses membres | admin, pm, pmo, director, manager | — | oui |
| `Team_create` | `POST /v1/teams` | Capacité, Équipes (L59) : Créer une équipe | admin, pmo | — | oui |
| `Team_update` | `PATCH /v1/teams/{key}` | Capacité, Équipes (L59) : modifier une équipe | admin, pmo | — | oui |
| `Team_remove` | `DELETE /v1/teams/{key}` | Capacité, Équipes (L59) : Supprimer une équipe (confirmation) | admin, pmo | — | oui |
| `Team_setMember` | `PUT /v1/teams/{key}/members/{subject}` | Capacité, Équipes (L59) : Ajouter un membre ou changer son rôle (manager ou membre) | admin, pmo | — | oui |
| `Team_removeMember` | `DELETE /v1/teams/{key}/members/{subject}` | Capacité, Équipes (L59) : Retirer un membre | admin, pmo | — | oui |
| `Team_load` | `GET /v1/teams/{key}/load` | Charge (L59) : charge par personne et par équipe (`?equipe=`) | admin, pm, pmo, director, manager | — | oui |
| `Capacity_view` | `GET /v1/capacity` | Capacité (L59) : capacité par équipe et par période (`?du=&au=&granularite=&equipe=`), disponibilités et absences déduites ; Mon travail et Portefeuille : carte Charge et capacité du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Capacity_availability` | `GET /v1/capacity/availability` | Capacité (L59) : disponibilités déclarées de la personne choisie (`?personne=`) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Capacity_addAvailability` | `POST /v1/capacity/availability` | Capacité (L59) : Ajouter une disponibilité | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Capacity_removeAvailability` | `DELETE /v1/capacity/availability/{id}` | Capacité (L59) : Retirer une disponibilité | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Capacity_absences` | `GET /v1/capacity/absences` | Capacité (L59) : absences déclarées de la personne choisie (`?personne=`) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Capacity_addAbsence` | `POST /v1/capacity/absences` | Capacité (L59) : Ajouter une absence | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Capacity_removeAbsence` | `DELETE /v1/capacity/absences/{id}` | Capacité (L59) : Retirer une absence | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Allocation_list` | `GET /v1/projects/{p}/allocations` | Rapports, Charge (L52) : allocations en ETP du projet ; Capacité (L59) : panneau Allocations du projet choisi (`?projet=`) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Allocation_add` | `POST /v1/projects/{p}/allocations` | Rapports, Charge (L52) et Capacité (L59, `?projet=`) : Ajouter une allocation (personne ou besoin générique, en ETP) | admin, pm | responsable du projet | oui |
| `Allocation_remove` | `DELETE /v1/projects/{p}/allocations/{id}` | Rapports, Charge (L52) et Capacité (L59, `?projet=`) : Retirer une allocation | admin, pm | responsable du projet | oui |
| `Worklog_plannedVsConsumed` | `GET /v1/projects/{p}/planned-vs-consumed` | Rapports, Charge (L52) : temps planifié contre temps consommé du projet, par période et par personne | admin, pm, pmo, director, manager, qa, team-member | — | oui |

## Finances

Source : tag Finance (rôle athena-finance, avec administrateur et PMO). Livrées en L60 : Catégories, Taux et Projet (budget et engagements) ; livrées en L61 sur l'onglet Projet : réels (saisie et import CSV idempotent), prévisions et coût du temps.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Finance_categories` | `GET /v1/finance/categories` | Finances, Catégories (L60) : liste des catégories de coût | admin, pmo, director, finance | — | oui |
| `Finance_category` | `PUT /v1/finance/categories` | Finances, Catégories (L60) : créer ou modifier une catégorie | admin, pmo, finance | — | oui |
| `Finance_rates` | `GET /v1/finance/rates` | Finances, Taux (L60) : taux en vigueur, par personne ou par profil | admin, pmo, finance | — | oui |
| `Finance_rate` | `POST /v1/finance/rates` | Finances, Taux (L60) : définir un taux par personne ou par profil | admin, pmo, finance | — | oui |
| `Finance_project` | `GET /v1/finance/projects/{p}` | Finances, Projet (L60) ; Rapports, Finances ; Rapports, Charge (L52, section selon les rôles) : budget, engagé, réel, prévision, EAC et alertes du projet ; Vue d’ensemble du projet : carte Finances du projet du tableau de bord (L37) ; Portefeuille : carte Finances du portefeuille du tableau de bord (L37) | admin, pm, pmo, director, finance | — | oui |
| `Finance_budget` | `POST /v1/finance/budget` | Finances, Projet (L60) : saisir le budget | admin, pmo, finance | — | oui |
| `Finance_commitment` | `POST /v1/finance/commitments` | Finances, Projet (L60) : ajouter un engagement | admin, pmo, finance | — | oui |
| `Finance_actual` | `POST /v1/finance/actuals` | Finances, Projet (L61) : ajouter un réel | admin, pmo, finance | — | oui |
| `Finance_importActuals` | `POST /v1/finance/actuals/import` | Finances, Projet (L61) : importer des réels (CSV, import idempotent), compte rendu des lignes retenues et refusées | admin, pmo, finance | — | oui |
| `Finance_forecast` | `PUT /v1/finance/forecasts` | Finances, Projet (L61) : saisir la prévision | admin, pmo, finance | — | oui |
| `Finance_timeCost` | `GET /v1/finance/projects/{p}/time-cost` | Finances, Projet (L61) ; Rapports, Finances ; Rapports, Charge (L52, finance seule) : coût du temps passé du projet | admin, pmo, finance | — | oui |

## Portefeuille

Source : tags Portfolio, Dependency, Prioritization, PpmSettings.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Portfolio_list` | `GET /v1/portfolios` | Portefeuilles : liste des portefeuilles que je peux voir — liste lue via `GET /v1/portfolios/summary` (L53) | admin, pm, pmo, director, finance | — | oui |
| `Portfolio_create` | `POST /v1/portfolios` | Portefeuilles : « Créer un portefeuille » — clé mise en forme, nom, description, responsable, aperçu, page du portefeuille ouverte (L79) | admin, pmo | — | oui |
| `Portfolio_get` | `GET /v1/portfolios/{key}` | Portefeuille (L53) : en-tête de la page, avec projets rattachés, santé forcée et note | admin, pm, pmo, director, finance | — | oui |
| `Portfolio_update` | `PATCH /v1/portfolios/{key}` | Portefeuille : « Modifier » dans l’en-tête — nom, description, responsable, seuls les changements envoyés (L79) | admin, pmo | — | oui |
| `Portfolio_remove` | `DELETE /v1/portfolios/{key}` | Portefeuille : « Supprimer le portefeuille » dans l’en-tête — confirmation qui dit les projets détachés et ce qui disparaît avec lui (L79) | admin, pmo | — | oui |
| `Portfolio_setProject` | `PUT /v1/portfolios/{key}/projects/{project}` | Portefeuille, Santé : « Gérer les projets » — ajouter un projet (type livraison ou pilotage, objet), forcer sa santé avec une note ou revenir à la santé calculée (L79) | admin, pm, pmo | — | oui |
| `Portfolio_removeProject` | `DELETE /v1/portfolios/{key}/projects/{project}` | Portefeuille, Santé : « Gérer les projets », retirer un projet (confirmation) (L79) | admin, pm, pmo | — | oui |
| `Portfolio_summaries` | `GET /v1/portfolios/summary` | Portefeuilles (L53) : liste des portefeuilles avec synthèse de chacun (santé, avancement) | admin, pm, pmo, director, finance | — | oui |
| `Portfolio_health` | `GET /v1/portfolios/{key}/health` | Portefeuille, Santé (L53) : tableau de santé de chaque projet (forcée avec note, phase, prochaine revue, risque maximal) ; cartes Santé et Tuiles du portefeuille du tableau de bord (L37) | admin, pm, pmo, director, finance | — | oui |
| `Portfolio_trend` | `GET /v1/portfolios/{key}/trend` | Portefeuille, Santé (L53) : instantané précédent, pour la flèche de tendance de chaque projet | admin, pm, pmo, director, finance | — | oui |
| `Portfolio_roadmap` | `GET /v1/portfolios/{key}/roadmap` | Portefeuille, Roadmap (L54) : section livrée — frise, projets, jalons (`?vue=`), baseline comparée (`?baseline=`), clos inclus (`?clos=1`) ; phases, revues, versions, réel contre baseline ; carte Feuille de route du tableau de bord (L37) | admin, pm, pmo, director | — | oui |
| `Portfolio_milestoneTrend` | `GET /v1/portfolios/{key}/milestone-trend/{project}` | Portefeuille, Jalons (L54) : section livrée — graphe MTA du projet choisi (`?projet=`) | admin, pm, pmo, director | — | oui |
| `Portfolio_gates` | `GET /v1/portfolios/{key}/gates` | Portefeuille, Gates (L54) : section livrée — tableau de passage (gate en cours, revue, décision, critères, passage possible) ; carte Portes et décisions du tableau de bord (L37) | admin, pm, pmo, director | — | oui |
| `Portfolio_risks` | `GET /v1/portfolios/{key}/risks` | Portefeuille, Risques (L56) : matrice consolidée et registre des dix plus critiques ; Portefeuille, Santé (L53) : risques majeurs (palier élevé ou critique) et compte par projet ; carte Risques consolidés du tableau de bord (L37) | admin, pm, pmo, director | — | oui |
| `Portfolio_actions` | `GET /v1/portfolios/{key}/actions` | Portefeuille, Actions (L56) : suivi des actions par projet (ouvertes, en retard, closes) et liste des retards | admin, pm, pmo, director | — | oui |
| `Portfolio_alerts` | `GET /v1/portfolios/{key}/alerts` | Portefeuille, Santé (L53) : panneau Alertes ; Portefeuille, Alertes (L56) : centre d’alertes | admin, pm, pmo, director | — | oui |
| `Portfolio_decisionList` | `GET /v1/portfolios/{key}/decisions` | Portefeuille, Décisions (L56) : journal des décisions, filtres `project`/`kind` ; carte Portes et décisions du tableau de bord (L37) | admin, pm, pmo, director | — | oui |
| `Portfolio_decisionCreate` | `POST /v1/portfolios/{key}/decisions` | Portefeuille, Décisions (L56) : Enregistrer une décision (modale) | admin, pmo | — | oui |
| `Portfolio_decisionApply` | `POST /v1/portfolios/{key}/decisions/{id}/apply` | Portefeuille, Décisions (L56) : Appliquer une décision (modale de confirmation, rôle finance compris) | admin, pmo, finance | — | oui |
| `Portfolio_snapshotList` | `GET /v1/portfolios/{key}/snapshots` | Portefeuille, Instantanés (L55) : liste | admin, pm, pmo, director | — | oui |
| `Portfolio_snapshotTake` | `POST /v1/portfolios/{key}/snapshots` | Portefeuille, Instantanés (L55) : « Figer un instantané » (aussi action de la section Santé) | admin, pmo | — | oui |
| `Portfolio_snapshotGet` | `GET /v1/portfolios/{key}/snapshots/{id}` | Portefeuille, Instantanés (L55) : ouvrir un instantané (`?id=`) | admin, pm, pmo, director | — | oui |
| `Portfolio_snapshotCompare` | `GET /v1/portfolios/{key}/snapshots/compare` | Portefeuille, Instantanés (L55) : comparer deux instantanés (`?a=&b=`) | admin, pm, pmo, director | — | oui |
| `Portfolio_retention` | `PUT /v1/portfolios/{key}/snapshot-retention` | Portefeuille, Instantanés (L55) : durée de rétention du portefeuille (préremplie de `PpmSettings_get`) | admin, pmo | — | oui |
| `Portfolio_reviewList` | `GET /v1/portfolios/{key}/reviews` | Portefeuille, Revues (L55) : liste | admin, pm, pmo, director | — | oui |
| `Portfolio_reviewCreate` | `POST /v1/portfolios/{key}/reviews` | Portefeuille, Revues (L55) : « Préparer la revue » (aussi action de la section Santé) — fige un instantané « revue » | admin, pmo | — | oui |
| `Portfolio_reviewGet` | `GET /v1/portfolios/{key}/reviews/{id}` | Portefeuille, Revues (L55) : dossier de revue `/portefeuilles/:clé/revues/:id`, imprimable en PDF par le navigateur (A4, marquage en tête) | admin, pm, pmo, director | — | oui |
| `Portfolio_reviewPatch` | `PATCH /v1/portfolios/{key}/reviews/{id}` | Portefeuille, Revues (L55) : modifier le compte rendu / marquer comme tenue (brouillon seulement) | admin, pmo | — | oui |
| `Portfolio_usageReport` | `GET /v1/portfolios/usage` | Portefeuilles, Journal d’usage (`?onglet=journal-usage`, L58) : onglet livré — compteurs quotidiens par rôle et route (`?jours=` dans l’adresse → `?days=`), synthèse par route, graphique SVG par jour, tableau | admin, pmo | — | oui |
| `Dependency_graph` | `GET /v1/portfolios/{key}/dependencies` | Portefeuille, Dépendances (L57) : section livrée — graphe, matrice, liens avec marge | admin, pm, pmo, director | — | oui |
| `Dependency_add` | `POST /v1/dependencies` | Portefeuille, Dépendances (L57) : section livrée — « Ajouter une dépendance » (modale) | admin, pmo | — | oui |
| `Dependency_remove` | `DELETE /v1/dependencies/{id}` | Portefeuille, Dépendances (L57) : section livrée — suppression par ligne (modale de confirmation) | admin, pmo | — | oui |
| `Dependency_propagate` | `POST /v1/dependencies/propagate` | Portefeuille, Dépendances (L57) : section livrée — « Propager un retard », aperçu des impacts en lecture seule | admin, pm, pmo, director | — | oui |
| `Prioritization_objectiveFlow` | `GET /v1/portfolios/{key}/objectives` | Portefeuille, Objectifs (L57) : section livrée — flux objectifs → projets, projets sans objectif | admin, pm, pmo, director | — | oui |
| `Prioritization_objective` | `POST /v1/objectives` | Portefeuille, Objectifs (L57) : section livrée — « Créer un objectif » (modale) | admin, pmo | — | oui |
| `Prioritization_objectiveLink` | `POST /v1/objectives/{key}/projects` | Portefeuille, Objectifs (L57) : section livrée — « Rattacher un projet » (modale) | admin, pmo | — | oui |
| `Prioritization_model` | `POST /v1/portfolios/{key}/scoring-model` | Portefeuille, Scoring (L57) : section livrée — « Publier une nouvelle version » (modale) | admin, pmo | — | oui |
| `Prioritization_score` | `POST /v1/portfolios/{key}/scores` | Portefeuille, Scoring (L57) : section livrée — « Noter une demande » (modale) | admin, pmo | — | oui |
| `Prioritization_ranking` | `GET /v1/portfolios/{key}/ranking` | Portefeuille, Scoring (L57) : classement ; Portefeuille, Demandes (L58) : liste des demandes ; carte Demandes à instruire du tableau de bord (L37) | admin, pm, pmo, director | — | oui |
| `Prioritization_scenarioList` | `GET /v1/portfolios/{key}/scenarios` | Portefeuille, Scénarios (L57) : section livrée en lecture seule — liste | admin, pm, pmo, director | — | oui |
| `Prioritization_scenarioCreate` | `POST /v1/portfolios/{key}/scenarios` | Portefeuille, Scénarios : « Créer un scénario » — nom et 1 à 30 changements (décaler un ticket, réallouer des ETP, écart budgétaire), aperçu, évaluation du scénario créé ouverte (`?id=`) (L80) | admin, pmo | — | oui |
| `Prioritization_scenarioEvaluate` | `GET /v1/portfolios/{key}/scenarios/{id}/evaluate` | Portefeuille, Scénarios (L57) : section livrée en lecture seule — évaluation `?id=` dans l’adresse | admin, pm, pmo, director | — | oui |
| `Prioritization_earnedValue` | `GET /v1/portfolios/{key}/earned-value` | Portefeuille, Valeur acquise (L57) : section livrée — BAC/VP/VA/CR, CPI, SPI, quadrants, nuage CPI × SPI | admin, pmo, director, finance | — | oui |
| `Prioritization_convert` | `POST /v1/requests/{ticket}/convert` | Portefeuille, Demandes (L58) : section livrée — « Convertir en projet » (modale : clé, nom, gabarit facultatif) sur les demandes ouvertes | admin, pmo | — | oui |
| `Prioritization_refuse` | `POST /v1/requests/{ticket}/refuse` | Portefeuille, Demandes (L58) : section livrée — « Refuser » (modale, motif obligatoire) sur les demandes ouvertes | admin, pmo | — | oui |
| `PpmSettings_get` | `GET /v1/ppm-settings` | Administration, Réglages PPM (L68) ; seuils lus par les écrans de portefeuille ; Mon travail : durée de la journée en en-tête de la feuille de temps (L38) ; Portefeuille, Instantanés (L55) : préremplissage de la rétention | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `PpmSettings_put` | `PUT /v1/admin/ppm-settings` | Administration, Réglages PPM (L68) : modifier les seuils et paramètres (correctif partiel, aperçu d’impact avant validation) | admin | — | oui |

## Notifications

Source : tags Notify, Pin, Preference, Pat ; Privacy (export de mes données).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Notify_list` | `GET /v1/me/notifications` | Barre haute (cloche, L18) ; carte Mentions du tableau de bord, filtre `event=mention` (L36) ; Boîte de réception : liste filtrée par type et par lu ou non lu, 200 au plus (L39) ; l’archivage n’existe pas dans l’API (B-06) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Notify_read` | `POST /v1/me/notifications/read` | Barre haute (cloche, L18) ; Boîte de réception : marquer comme lu ou non lu, tout marquer comme lu (L39) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Notify_stream` | `GET /v1/me/events` | Barre haute : notifications en direct (cloche et compteur) — flux SSE partagé (L07) : cloche, boîte de réception (L39), mises à jour en direct | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Notify_subscriptions` | `GET /v1/projects/{project}/subscriptions` | Boîte de réception, Abonnements : abonnements du projet (ticket, tracker, vue enregistrée, L39) ; Fiche ticket, en-tête : état du suivi | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Notify_subscribe` | `POST /v1/projects/{project}/subscriptions` | Boîte de réception, Abonnements : ajouter un abonnement (L39) ; Fiche ticket, en-tête : Suivre ; Vues du tracker et Barre de vues du projet : suivre un tracker ou une vue enregistrée | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Notify_unsubscribe` | `DELETE /v1/subscriptions/{id}` | Boîte de réception, Abonnements : retirer un abonnement (L39) ; Fiche ticket, en-tête : Ne plus suivre | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Notify_mentionable` | `GET /v1/projects/{project}/artifacts/{key}/mentionable` | Fiche ticket, éditeurs Markdown (commentaire, texte riche) : personnes proposées après « @ », seules celles qui peuvent lire le ticket, cherchées pendant la saisie ; repli sur les membres du projet si la recherche échoue (L85) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Notify_prefs` | `GET /v1/me/notification-prefs` | Profil, Notifications : préférences par événement (L70) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Notify_setPref` | `PUT /v1/me/notification-prefs/{event}` | Profil, Notifications : modifier la préférence d’un événement (L70) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Notify_digestSettings` | `GET /v1/me/notification-digest` | Profil, Notifications : résumé par courriel (L70) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Notify_setDigest` | `PUT /v1/me/notification-digest` | Profil, Notifications : modifier le résumé par courriel (L70) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Pin_list` | `GET /v1/me/pins` | Rail : Favoris et Récents ; Mon travail : cartes Favoris et Récents du tableau de bord (L37) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Pin_favorite` | `PUT /v1/me/pins/favorite` | Rail, Favoris : étoile « Favori » (bouton à bascule) dans l’en-tête de la vue d’ensemble d’un projet, d’un tracker et d’un ticket, et à côté du filtre enregistré ouvert (une « vue ») ; le rail se met à jour aussitôt (L81) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Pin_order` | `PUT /v1/me/pins/order` | Profil, Préférences : ordre des favoris (L70) ; Rail, Favoris : réordonner (glisser, clavier) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Pin_visit` | `POST /v1/me/pins/visit` | Rail, Récents : visite enregistrée à l’ouverture de la vue d’ensemble d’un projet et d’un ticket (page ou tiroir), une fois par cible, puis récents relus (L81) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Preference_get` | `GET /v1/me/preferences` | Profil, Préférences : thème, mode, densité, accueil, langue (L70) ; coque : apparence ; Mon travail : redirection d’accueil d’après « home » (L38) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Preference_put` | `PUT /v1/me/preferences` | Profil, Préférences : modifier thème, mode, densité, accueil et langue (L70) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Pat_list` | `GET /v1/me/tokens` | Profil, Jetons d’accès : liste de mes jetons (L70) | tous | — | oui |
| `Pat_create` | `POST /v1/me/tokens` | Profil, Jetons d’accès : Créer un jeton, affiché une seule fois (L70) | tous | — | oui |
| `Pat_revoke` | `DELETE /v1/me/tokens/{id}` | Profil, Jetons d’accès : Révoquer un jeton, avec confirmation (L70) | tous | — | oui |
| `Privacy_exportMine` | `GET /v1/me/data-export` | Profil, Mes données : Exporter mes données (L70) | tous | — | oui |

## Automatisation

Source : tag Integrations (règles, webhooks, sources entrantes, import, plugins, types de champ).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Integrations_listRules` | `GET /v1/projects/{project}/automations` | Paramètres du projet, Automatisations (livrée L65) : liste des règles | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_createRule` | `POST /v1/projects/{project}/automations` | Paramètres du projet, Automatisations (livrée L65) : Créer une règle depuis l’un des 3 modèles ou « quand / si / alors », aperçu d’impact avant validation | admin, pm | responsable du projet | oui |
| `Integrations_toggleRule` | `POST /v1/automations/{id}/{state}` | Paramètres du projet, Automatisations (livrée L65) : activer ou désactiver une règle, aperçu d’impact avant validation | admin, pm | responsable du projet | oui |
| `Integrations_ruleRuns` | `GET /v1/automations/{id}/runs` | Paramètres du projet, Automatisations (livrée L65) : historique des exécutions d’une règle | admin, pm | responsable du projet | oui |
| `Integrations_listWebhooks` | `GET /v1/webhooks` | Administration, Webhooks : liste (L69) | admin | — | oui |
| `Integrations_createWebhook` | `POST /v1/webhooks` | Administration, Webhooks : Créer (secret affiché une seule fois, aperçu d’impact avant validation, L69) | admin | — | oui |
| `Integrations_deliveries` | `GET /v1/webhooks/{id}/deliveries` | Administration, Webhooks : livraisons d’un webhook (L69) | admin | — | oui |
| `Integrations_replay` | `POST /v1/webhooks/deliveries/{id}/replay` | Administration, Webhooks : rejouer une livraison (aperçu avant validation, L69) | admin | — | oui |
| `Integrations_createInbound` | `POST /v1/projects/{project}/inbound-sources` | Paramètres du projet, Intégrations : Créer une source entrante (adresse d’appel + secret affichés une seule fois, aperçu avant validation, L69) | admin | — | oui |
| `Integrations_receiveInbound` | `POST /hooks/in/source/{org}/{project}/{name}` | Aucun écran : appelé par la source entrante ; l’adresse s’affiche dans Paramètres du projet, Intégrations — webhook servi par le BFF ; adresse affichée dans Intégrations (L69) | public | — | oui |
| `Integrations_importData` | `POST /v1/projects/{project}/import` | Paramètres du projet, Import (livrée L69) : importer depuis Jira ou Tuleap ; simulation `dryRun` = aperçu d’impact avant « Importer », rapport d’import rendu | admin | — | oui |
| `Integrations_listPlugins` | `GET /v1/plugins` | Administration, Plugins : liste (L69) | admin | — | oui |
| `Integrations_installPlugin` | `POST /v1/plugins` | Administration, Plugins : Installer un paquet signé (aperçu avant validation, L69) | admin | — | oui |
| `Integrations_togglePlugin` | `POST /v1/plugins/{id}/{state}` | Administration, Plugins : activer ou désactiver (aperçu avant validation, L69) | admin | — | oui |
| `Integrations_uninstallPlugin` | `DELETE /v1/plugins/{id}` | Administration, Plugins : Désinstaller (confirmation + aperçu, option `keepData`, L69) | admin | — | oui |
| `Integrations_pluginAction` | `POST /v1/plugins/{id}/actions/{name}` | Fiche ticket : « Action de plugin » dans la barre d’actions de l’en-tête — identifiant du plugin et nom de l’action saisis (l’API ne les liste pas, B-02), aperçu de ce qui est transmis (clé et version, jamais les valeurs), résultat rendu en tableau, valeurs ou texte (L83) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Integrations_pluginConnector` | `POST /v1/projects/{project}/plugins/{id}/connectors/{name}` | Paramètres du projet, Intégrations : « Appeler un connecteur » — identifiant du plugin, nom du connecteur (saisis, B-02) et charge externe en JSON contrôlée, aperçu, tickets créés listés avec leur lien (L83) | admin, pm, pmo, manager, qa, team-member | — | oui |
| `Integrations_pluginWidget` | `GET /v1/plugins/{id}/widgets/{name}` | Mon travail et Vue d’ensemble du projet : section « Cartes des plugins » sous le tableau de bord, une carte par widget déclaré, modèle `table` ou valeurs simples rendu par l’interface, panne avec « Réessayer » (L83) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_listWidgets` | `GET /v1/widgets` | Mon travail et Vue d’ensemble du projet : section « Cartes des plugins », absente quand aucun plugin n’en déclare ; plugins connus rappelés dans les fenêtres d’action et de connecteur — pas dans le catalogue « Organiser », le classeur n’a pas de genre `plugin` (B-02) (L83) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Integrations_fieldTypeNames` | `GET /v1/field-types` | Paramètres du tracker, Champs (livrée L63) : types de champ proposés (dont ceux des plugins) ; aussi listés dans Administration, Plugins (natif vs « · plugin », L69) | admin, pm, pmo, director, manager, qa, team-member | — | oui |

## Administration

Source : tags Feature, Calendar, Appearance, Brand, PlatformStatus ; Privacy (administrateur).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Feature_list` | `GET /v1/features` | Administration, Modules ; rail et routes : modules actifs (la bascule d'interface `ui.v2`, retirée en L72 avec la v1, n'est plus une clé) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Feature_set` | `PUT /v1/admin/features/{key}` | Administration, Modules (L68) : activer ou désactiver un module (masque rail et routes, aperçu d’impact avant Valider) | admin | — | oui |
| `Calendar_get` | `GET /v1/calendar` | Administration, Calendrier (L68) ; Planning, Gantt (L44) : légende du calendrier ouvré | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Calendar_put` | `PUT /v1/admin/calendar` | Administration, Calendrier (L68) : modifier le calendrier ouvré (jours ouvrés, jours fériés, aperçu d’impact avant validation) | admin | — | oui |
| `Appearance_get` | `GET /v1/appearance` | Administration, Apparence (L68) : thèmes de la v2, thème par défaut et thèmes autorisés ; Profil, Préférences : thèmes autorisés et thème par défaut de l’organisation | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Appearance_put` | `PUT /v1/admin/appearance` | Administration, Apparence (L68) : choisir le thème par défaut et les thèmes autorisés (aperçu d’impact avant validation) | admin | — | oui |
| `Brand_list` | `GET /v1/brand` | Administration, Apparence (L68) : liste des icônes de marque par portée et kind ; Coque : icônes de marque par thème | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Brand_image` | `GET /v1/brand/{theme}/{kind}` | Administration, Apparence (L68) : aperçu de l’image (URL avec `?v=` anti-cache) ; Coque : image de marque d’un thème (logo, icône) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Brand_upload` | `PUT /v1/admin/brand/{theme}/{kind}` | Administration, Apparence (L68) : Envoyer une icône de marque (octets bruts, ≤ 64 Ko, aperçu avant Valider) | admin | — | oui |
| `Brand_remove` | `DELETE /v1/admin/brand/{theme}/{kind}` | Administration, Apparence (L68) : Retirer une icône de marque (retour à l’icône livrée du thème, aperçu avant Valider) | admin | — | oui |
| `PlatformStatus_get` | `GET /v1/admin/platform-status` | Administration, État de la plateforme : services, files et versions, lecture seule (L69) ; Mon travail : carte État de la plateforme du tableau de bord (L37) | admin | — | oui |
| `Privacy_exportOf` | `GET /v1/admin/users/{subject}/data-export` | Administration, RGPD : Exporter les données d’un compte (lien de téléchargement, L69) | admin | — | oui |
| `Privacy_erase` | `POST /v1/admin/users/{subject}/erase` | Administration, RGPD : Supprimer un compte (confirmation renforcée « effacer » + aperçu d’impact avant validation, audité, L69) | admin | — | oui |

## Projets

Source : tag Core (liste et création de projets).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Core_listProjects` | `GET /v1/projects` | Projets : liste des projets que je peux voir ; rail ; sélecteur du fil d’Ariane ; palette Ctrl K ; Boîte de réception, Abonnements : sélecteur de projet (L39) — écran /projets : liste filtrable, nom en lien vers la vue d’ensemble (L73) ; rail, palette Ctrl K, sélecteurs (fil d’Ariane, abonnements L39) | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Core_createProject` | `POST /v1/projects` | Projets : Créer un projet (depuis un gabarit de projet) — écran /projets, « Créer un projet » : clé, nom, gabarit, version, criticité, aperçu avant validation, le projet créé s’ouvre (L73) | admin | — | oui |

## Bff

Source : tag Bff (session et authentification, sans jeton d’API).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Bff_login` | `GET /auth/login` | Connexion : redirection vers Keycloak — redirection vers Keycloak par le BFF (web-core) | public | — | oui |
| `Bff_callback` | `GET /auth/callback` | Aucun écran : retour de Keycloak, ouvre la session puis revient à l’adresse demandée — retour Keycloak servi par le BFF, aucun écran | public | — | oui |
| `Bff_session` | `GET /auth/session` | Coque : état de la session (profil, rôles) lu au chargement — session lue au chargement (web-core) | public | — | oui |
| `Bff_logout` | `POST /auth/logout` | Barre haute, menu du profil : Se déconnecter — menu du profil (web-core) | public | — | oui |
| `Bff_backchannelLogout` | `POST /auth/backchannel-logout` | Aucun écran : déconnexion demandée par Keycloak — déconnexion Keycloak servie par le BFF, aucun écran | public | — | oui |

## Health

Source : tag Health.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Health_health` | `GET /healthz` | Aucun écran : sonde de disponibilité, lue par l’infrastructure — sonde servie par la plateforme, aucun écran | public | — | oui |
| `Health_me` | `GET /v1/me` | Coque : compte connecté et rôles, pour filtrer le rail et les actions — compte et rôles lus via `/auth/session` (BFF) | compte connecté | — | oui |
| `Health_adminPing` | `GET /v1/admin/ping` | Aucun écran : contrôle d’accès administrateur (diagnostic, utilisé par les tests) — diagnostic utilisé par les tests, servi par le BFF | admin | — | oui |

## Metrics

Source : tag Metrics.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Metrics_scrape` | `GET /metrics` | Aucun écran : mesures lues par la supervision (Prometheus) — mesures lues par la supervision, aucun écran | public | — | oui |

## GraphQL

Source : tag Graphql.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Graphql_get` | `GET /v1/graphql` | Aucun écran : requêtes GraphQL en lecture (outils, jetons d’accès personnels) — requêtes des outils et jetons d’accès, servies par le BFF | admin, pm, pmo, director, manager, qa, team-member | — | oui |
| `Graphql_post` | `POST /v1/graphql` | Aucun écran : requêtes GraphQL (outils, jetons d’accès personnels) — requêtes des outils et jetons d’accès, servies par le BFF | admin, pm, pmo, manager, qa, team-member | — | oui |

## OpenApi

Source : tag OpenApi.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `OpenApi_spec` | `GET /v1/openapi.json` | Aucun écran : description de l’API, lue par les outils — description de l’API lue par les outils, aucun écran | admin, pm, pmo, director, manager, qa, team-member | — | oui |
