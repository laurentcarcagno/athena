# Inventaire des opérations d’API et de leur place dans l’interface v2

Chaque opération de `docs/api/openapi.json` (358) a une ligne ici, avec l’écran ou l’action qui l’expose et les rôles autorisés. Le test `apps/web-v2/src/inventory.test.ts` compare ce fichier à l’OpenAPI : identifiant, méthode, chemin et rôles doivent correspondre, et aucune opération ne reste sans place.

## Lecture

- **Écran ou action** : le nom suit le glossaire (Ticket, Tracker, Backlog, Board, Sprint, Version, Planning, Rapports, Documents, Paramètres du projet, Administration). Les écrans « Paramètres du projet » et « Rapports » sont ceux des routes `/p/:p/parametres/:s` et `/p/:p/rapports/:r`.
- **Rôles** : rôles Keycloak autorisés, calculés d’après `x-athena-roles` de l’OpenAPI et la règle du garde d’authentification : un rôle qualité, manager ou PMO a aussi les droits d’un membre d’équipe, et le directeur ceux d’un membre d’équipe en lecture seule (GET). `tous` désigne les huit rôles. `public` : appel sans session (webhook, authentification). Abréviations : `admin`, `pm`, `pmo`, `director`, `manager`, `qa`, `finance`, `team-member` (préfixe `athena-` omis).
- **Droit projet** : droit complémentaire contrôlé dans le service. `responsable du projet` : rôle `manager` dans le projet (hors administrateur). `administrateur du tracker` : administrateur délégué du tracker, responsable du projet ou administrateur. `—` : aucun. Ni le module actif ni le marquage ne figurent ici : ils filtrent l’écran, pas l’opération.
- **Implémenté** : `non` jusqu’à ce qu’un lot d’écran livre la fonction avec ses tests ; ce lot passe alors la cellule à `oui`.
- Une opération n’a qu’une place. Quand elle apparaît à plusieurs endroits (par exemple l’acquittement d’un lien suspect), la ligne les cite tous.

## Synthèse

| Domaine | Opérations | État |
|---|---|---|
| Tickets | 21 | placé (L02) |
| Trackers | 33 | placé (L02) |
| Recherche | 10 | placé (L02) |
| Agile | 28 | placé (L02) |
| Planning | 5 | placé (L02) |
| Traçabilité | 27 | placé (L02) |
| Baselines | 4 | placé (L02) |
| Code et livraison | 15 | placé (L02) |

Les domaines en attente sont listés en fin de fichier.

## Tickets

Source : tags Core (ticket), Attachment, ItemApproval (état et décision), Worklog (saisie).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Core_createArtifact` | `POST /v1/projects/{project}/trackers/{tracker}/artifacts` | Création contextuelle (bouton Créer, touche N) : dialogue Nouveau ticket, on reste sur la page | admin, pmo, manager, qa, team-member | — | non |
| `Core_getArtifact` | `GET /v1/projects/{project}/artifacts/{key}` | Fiche ticket (panneau de détail et page) : en-tête, champs par sections | admin, pmo, director, manager, qa, team-member | — | non |
| `Core_updateArtifact` | `PATCH /v1/projects/{project}/artifacts/{key}` | Fiche ticket, modification en place (version attendue, conflit signalé) ; liste dense, cellule éditable | admin, pmo, manager, qa, team-member | — | non |
| `Core_transition` | `POST /v1/projects/{project}/artifacts/{key}/transitions` | Fiche ticket, transitions visibles dans l’en-tête (T) ; palette : « passer SAT1-REQ-0042 à… » | admin, pmo, manager, qa, team-member | — | non |
| `Core_addComment` | `POST /v1/projects/{project}/artifacts/{key}/comments` | Fiche ticket, onglet Discussion : commenter (C), mentionner | admin, pmo, manager, qa, team-member | — | non |
| `Core_comments` | `GET /v1/projects/{project}/artifacts/{key}/comments` | Fiche ticket, onglet Discussion : fil des commentaires | admin, pmo, director, manager, qa, team-member | — | non |
| `Core_history` | `GET /v1/projects/{project}/artifacts/{key}/history` | Fiche ticket, onglet Historique : versions Git et diff | admin, pmo, director, manager, qa, team-member | — | non |
| `Core_restore` | `POST /v1/projects/{project}/artifacts/{key}/restore` | Fiche ticket, onglet Historique : restaurer une version (aperçu, puis toast Annuler) | admin, pmo, manager, qa, team-member | — | non |
| `Core_link` | `POST /v1/projects/{project}/artifacts/{key}/links` | Fiche ticket, onglet Liens : Ajouter un lien typé (L) ; palette | admin, pmo, manager, qa, team-member | — | non |
| `Core_listLinks` | `GET /v1/projects/{project}/artifacts/{key}/links` | Fiche ticket, onglet Liens : liens entrants et sortants, mini-graphe, liens suspects | admin, pmo, director, manager, qa, team-member | — | non |
| `Core_removeLink` | `DELETE /v1/projects/{project}/links/{id}` | Fiche ticket, onglet Liens : Retirer un lien | admin, pmo, manager, qa, team-member | — | non |
| `Core_clearSuspect` | `POST /v1/projects/{project}/links/{id}/clear-suspect` | Fiche ticket, onglet Liens ; Rapports, Traçabilité : acquitter un lien suspect | admin, pmo, manager, qa, team-member | — | non |
| `Attachment_upload` | `POST /v1/projects/{project}/artifacts/{key}/attachments` | Fiche ticket, section Pièces jointes : Ajouter un fichier (glisser ou sélecteur) | admin, pmo, manager, qa, team-member | — | non |
| `Attachment_list` | `GET /v1/projects/{project}/artifacts/{key}/attachments` | Fiche ticket, section Pièces jointes : liste | admin, pmo, director, manager, qa, team-member | — | non |
| `Attachment_download` | `GET /v1/projects/{project}/artifacts/{key}/attachments/{id}` | Fiche ticket, section Pièces jointes : télécharger (bandeau de marquage appliqué) | admin, pmo, director, manager, qa, team-member | — | non |
| `Attachment_remove` | `DELETE /v1/projects/{project}/artifacts/{key}/attachments/{id}` | Fiche ticket, section Pièces jointes : Supprimer (confirmation) | admin, pmo, manager, qa, team-member | — | non |
| `ItemApproval_state` | `GET /v1/projects/{project}/artifacts/{key}/approval` | Fiche ticket, onglet Approbation : état, approbateurs et décisions | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `ItemApproval_decide` | `POST /v1/projects/{project}/artifacts/{key}/approval/decision` | Fiche ticket, onglet Approbation : approuver ou refuser ; Mon travail, carte À approuver | admin, pmo, manager, qa, team-member | — | non |
| `Worklog_add` | `POST /v1/projects/{p}/artifacts/{key}/worklog` | Fiche ticket, onglet Temps : saisir ; chronomètre de la barre haute ; feuille de temps de Mon travail | admin, pm, pmo, manager, qa, team-member | — | non |
| `Worklog_forTicket` | `GET /v1/projects/{p}/artifacts/{key}/worklog` | Fiche ticket, onglet Temps : temps passé par personne | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Worklog_remove` | `DELETE /v1/projects/{p}/worklog/{id}` | Fiche ticket, onglet Temps ; feuille de temps : Supprimer une saisie | admin, pm, pmo, manager, qa, team-member | — | non |

## Trackers

Source : tags Core (tracker), TrackerType, TrackerTemplate, SharedField, Tree ; ItemApproval (circuit).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Core_listTrackers` | `GET /v1/projects/{project}/trackers` | Rail du projet (trackers par groupe), page Trackers, sélecteur du fil d’Ariane, cible de création | admin, pmo, director, manager, qa, team-member | — | non |
| `Core_getTracker` | `GET /v1/projects/{project}/trackers/{tracker}` | Vues du tracker (liste dense, board, arbre) : définition des champs, statuts et transitions | admin, pmo, director, manager, qa, team-member | — | non |
| `Core_createTracker` | `POST /v1/projects/{project}/trackers` | Paramètres du projet, Trackers : Créer un tracker (depuis un type ou un gabarit) | admin, pm | responsable du projet | non |
| `Core_setLayout` | `PATCH /v1/projects/{project}/trackers/{tracker}/layout` | Paramètres du tracker, Disposition de la fiche | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | non |
| `Core_setType` | `PATCH /v1/projects/{project}/trackers/{tracker}/type` | Paramètres du tracker, Général : type de tracker | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | non |
| `Core_setHistoryMode` | `PATCH /v1/projects/{project}/trackers/{tracker}/history-mode` | Paramètres du tracker, Général : mode d’historique | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | non |
| `Core_addField` | `POST /v1/projects/{project}/trackers/{tracker}/fields` | Paramètres du tracker, Champs : Créer un champ | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | non |
| `Core_updateField` | `PATCH /v1/projects/{project}/trackers/{tracker}/fields/{field}` | Paramètres du tracker, Champs : modifier, avec aperçu d’impact avant validation | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | non |
| `Core_removeField` | `DELETE /v1/projects/{project}/trackers/{tracker}/fields/{field}` | Paramètres du tracker, Champs : Supprimer, avec aperçu d’impact et confirmation | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | non |
| `Core_fieldImpact` | `GET /v1/projects/{project}/trackers/{tracker}/fields/{field}/impact` | Paramètres du tracker, Champs : aperçu d’impact (tickets touchés) avant modification ou suppression | admin | — | non |
| `Core_addStatus` | `POST /v1/projects/{project}/trackers/{tracker}/statuses` | Paramètres du tracker, Statuts : Créer un statut, choisir sa teinte (12) | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | non |
| `Core_patchStatus` | `PATCH /v1/projects/{project}/trackers/{tracker}/statuses/{status}` | Paramètres du tracker, Statuts : renommer, changer de catégorie ou de teinte | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | non |
| `Core_addTransition` | `POST /v1/projects/{project}/trackers/{tracker}/transitions` | Paramètres du tracker, Workflow : Créer une transition (conditions, validateurs) | admin, pm, pmo, manager, qa, team-member | administrateur du tracker | non |
| `Core_trackerAdmins` | `GET /v1/projects/{project}/trackers/{tracker}/admins` | Paramètres du tracker, Administrateurs : liste | admin, pmo, director, manager, qa, team-member | — | non |
| `Core_grantTrackerAdmin` | `PUT /v1/projects/{project}/trackers/{tracker}/admins/{subject}` | Paramètres du tracker, Administrateurs : Ajouter un administrateur délégué | admin, pm | responsable du projet | non |
| `Core_revokeTrackerAdmin` | `DELETE /v1/projects/{project}/trackers/{tracker}/admins/{subject}` | Paramètres du tracker, Administrateurs : Retirer un administrateur délégué | admin, pm | responsable du projet | non |
| `ItemApproval_flow` | `GET /v1/projects/{project}/trackers/{tracker}/approval-flow` | Paramètres du tracker, Approbation : circuit en lecture | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `ItemApproval_setFlow` | `PUT /v1/projects/{project}/trackers/{tracker}/approval-flow` | Paramètres du tracker, Approbation : définir le circuit | admin, pm | — | non |
| `Tree_children` | `GET /v1/projects/{project}/trackers/{tracker}/tree` | Vue Arbre du tracker : enfants d’un nœud, chargés au déploiement | admin, pmo, director, manager, qa, team-member | — | non |
| `TrackerType_list` | `GET /v1/tracker-types` | Administration, Types de tracker : liste ; sélecteur de type à la création | admin, pmo, director, manager, qa, team-member | — | non |
| `TrackerType_create` | `POST /v1/tracker-types` | Administration, Types de tracker : Créer | admin | — | non |
| `TrackerType_update` | `PUT /v1/tracker-types/{key}` | Administration, Types de tracker : modifier | admin | — | non |
| `TrackerType_remove` | `DELETE /v1/tracker-types/{key}` | Administration, Types de tracker : Supprimer (confirmation) | admin | — | non |
| `TrackerTemplate_list` | `GET /v1/tracker-templates` | Administration, Gabarits de tracker : liste ; choix à la création d’un tracker | admin, pm | — | non |
| `TrackerTemplate_create` | `POST /v1/tracker-templates` | Administration, Gabarits de tracker : Créer | admin | — | non |
| `TrackerTemplate_update` | `PUT /v1/tracker-templates/{key}` | Administration, Gabarits de tracker : modifier | admin | — | non |
| `TrackerTemplate_remove` | `DELETE /v1/tracker-templates/{key}` | Administration, Gabarits de tracker : Supprimer (confirmation) | admin | — | non |
| `SharedField_listOrg` | `GET /v1/shared-fields` | Administration, Champs partagés : liste ; sélecteur dans Paramètres du tracker, Champs | admin, pmo, director, manager, qa, team-member | — | non |
| `SharedField_putOrg` | `PUT /v1/shared-fields/{key}` | Administration, Champs partagés : Créer ou modifier un champ d’organisation | admin | — | non |
| `SharedField_deleteOrg` | `DELETE /v1/shared-fields/{key}` | Administration, Champs partagés : Supprimer (confirmation) | admin | — | non |
| `SharedField_listProject` | `GET /v1/projects/{project}/shared-fields` | Paramètres du projet, Champs partagés : liste | admin, pmo, director, manager, qa, team-member | — | non |
| `SharedField_putProject` | `PUT /v1/projects/{project}/shared-fields/{key}` | Paramètres du projet, Champs partagés : Créer ou modifier un champ de projet | admin, pm | responsable du projet | non |
| `SharedField_deleteProject` | `DELETE /v1/projects/{project}/shared-fields/{key}` | Paramètres du projet, Champs partagés : Supprimer (confirmation) | admin, pm | responsable du projet | non |

## Recherche

Source : tags Search, SavedFilter ; Core (recherche du projet).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Search_search` | `GET /v1/search` | Recherche : texte libre ou ATQL, tous projets sous les droits ; palette Ctrl K | admin, pmo, director, manager, qa, team-member | — | non |
| `Search_facets` | `GET /v1/search/facets` | Recherche : panneau de facettes | admin, pmo, director, manager, qa, team-member | — | non |
| `Search_list` | `GET /v1/searches` | Recherche : recherches enregistrées d’organisation (barre de vues) | admin, pmo, director, manager, qa, team-member | — | non |
| `Search_create` | `POST /v1/searches` | Recherche : Enregistrer la recherche | admin, pmo, manager, qa, team-member | — | non |
| `Search_remove` | `DELETE /v1/searches/{id}` | Recherche : Supprimer une recherche enregistrée | admin, pmo, manager, qa, team-member | — | non |
| `Core_search` | `GET /v1/projects/{project}/search` | Recherche du projet (même page, préfiltrée) ; listes et vues de trackers ; auto-complétion ATQL | admin, pmo, director, manager, qa, team-member | — | non |
| `SavedFilter_list` | `GET /v1/projects/{project}/filters` | Barre de vues du projet : filtres enregistrés | admin, pmo, director, manager, qa, team-member | — | non |
| `SavedFilter_create` | `POST /v1/projects/{project}/filters` | Barre de vues du projet : Enregistrer le filtre | admin, pmo, manager, qa, team-member | — | non |
| `SavedFilter_setDefault` | `PATCH /v1/projects/{project}/filters/{id}` | Barre de vues du projet : définir le filtre par défaut | admin, pmo, manager, qa, team-member | — | non |
| `SavedFilter_remove` | `DELETE /v1/projects/{project}/filters/{id}` | Barre de vues du projet : Supprimer un filtre enregistré | admin, pmo, manager, qa, team-member | — | non |

## Agile

Source : tag Agile ; Integrations (notes de version).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Agile_backlog` | `GET /v1/projects/{project}/backlog` | Backlog : tickets ordonnés | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_rankBacklog` | `POST /v1/projects/{project}/backlog/rank` | Backlog : réordonner (glisser ou clavier) | admin, pm | responsable du projet | non |
| `Agile_sprintList` | `GET /v1/projects/{project}/sprints` | Backlog, volet Sprints ; sélecteur de sprint | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_sprint` | `GET /v1/projects/{project}/sprints/{id}` | Page du sprint : contenu et dates | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_createSprint` | `POST /v1/projects/{project}/sprints` | Backlog : Créer un sprint | admin, pm | responsable du projet | non |
| `Agile_start` | `POST /v1/projects/{project}/sprints/{id}/start` | Page du sprint : Démarrer | admin, pm | responsable du projet | non |
| `Agile_close` | `POST /v1/projects/{project}/sprints/{id}/close` | Page du sprint : Clôturer, avec report des tickets non terminés | admin, pm | responsable du projet | non |
| `Agile_addItem` | `POST /v1/projects/{project}/sprints/{id}/items` | Backlog : Ajouter un ticket à un sprint (glisser ou menu) | admin, pmo, manager, qa, team-member | — | non |
| `Agile_removeItem` | `DELETE /v1/projects/{project}/sprints/{id}/items/{key}` | Backlog, page du sprint : Retirer un ticket du sprint | admin, pm | responsable du projet | non |
| `Agile_burndown` | `GET /v1/projects/{project}/sprints/{id}/burndown` | Page du sprint : burndown | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_itemSprint` | `GET /v1/projects/{project}/artifacts/{key}/sprint` | Fiche ticket : champ Sprint | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_boardList` | `GET /v1/projects/{project}/boards` | Board : sélecteur de boards du projet | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_board` | `GET /v1/projects/{project}/boards/{board}` | Board : colonnes et cartes | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_createBoard` | `POST /v1/projects/{project}/boards` | Paramètres du projet, Boards : Créer un board | admin, pm | responsable du projet | non |
| `Agile_move` | `POST /v1/projects/{project}/boards/{board}/cards/{key}/move` | Board : déplacer une carte = transition (glisser ou clavier) | admin, pmo, manager, qa, team-member | — | non |
| `Agile_velocity` | `GET /v1/projects/{project}/velocity` | Rapports, Avancement : vélocité | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_flow` | `GET /v1/projects/{project}/flow` | Rapports, Avancement : flux cumulé | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_kpis` | `GET /v1/projects/{project}/kpis` | Rapports, Avancement : indicateurs | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Agile_codeQuality` | `GET /v1/projects/{project}/quality` | Rapports, Livraison : qualité du code | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Agile_pipelineRuns` | `GET /v1/projects/{project}/pipelines` | Rapports, Livraison : pipelines | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Agile_dashboard` | `GET /v1/projects/{project}/dashboard` | Vue d’ensemble du projet : cartes d’avancement | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_roadmap` | `GET /v1/projects/{project}/roadmap` | Planning, onglet Versions : roadmap du projet | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_createRelease` | `POST /v1/projects/{project}/releases` | Versions : Créer une version | admin, pm | responsable du projet | non |
| `Agile_releaseItems` | `GET /v1/projects/{project}/releases/{id}/items` | Versions : contenu d’une version | admin, pmo, director, manager, qa, team-member | — | non |
| `Agile_assignRelease` | `POST /v1/projects/{project}/releases/{id}/items` | Versions ; fiche ticket : Ajouter un ticket à une version | admin, pmo, manager, qa, team-member | — | non |
| `Agile_unassignRelease` | `DELETE /v1/projects/{project}/releases/{id}/items/{key}` | Versions : Retirer un ticket d’une version | admin, pm | responsable du projet | non |
| `Agile_publishRelease` | `POST /v1/projects/{project}/releases/{id}/publish` | Versions : Publier (aperçu, puis toast Annuler) | admin, pm | responsable du projet | non |
| `Integrations_releaseNotes` | `GET /v1/projects/{project}/releases/{id}/notes` | Versions : notes de version (aperçu et export) | admin, pmo, director, manager, qa, team-member | — | non |

## Planning

Source : tag Planning.

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Planning_get` | `GET /v1/projects/{project}/schedule` | Planning, Gantt : tâches, liens, chemin critique ; vues Board, Liste, Versions sur le même périmètre | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Planning_baselines` | `GET /v1/projects/{project}/schedule/baselines` | Planning : calque de baseline et écart en jours | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Planning_apply` | `POST /v1/projects/{project}/schedule/apply` | Planning : Replanifier (un seul commit), après aperçu | admin, pm | responsable du projet | non |
| `Planning_editTask` | `PATCH /v1/projects/{project}/schedule/tasks/{key}` | Planning, Gantt : modifier dates et durée (glisser, étirer, clavier) | admin, pm | responsable du projet | non |
| `Planning_setLag` | `PATCH /v1/projects/{project}/schedule/links/{id}` | Planning, Gantt : décalage d’une dépendance ; action Lier à… | admin, pm | responsable du projet | non |

## Traçabilité

Source : tags Coverage, Matrix, LinkType, Doc ; Core (types de lien du projet) ; Integrations (documents).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Coverage_evaluate` | `GET /v1/projects/{project}/coverage` | Rapports, Traçabilité : score de couverture et jauges de règles | admin, pmo, director, manager, qa, team-member | — | non |
| `Coverage_orgRules` | `GET /v1/coverage-rules` | Administration, Règles de couverture : liste | admin, pmo, director, manager, qa, team-member | — | non |
| `Coverage_createOrg` | `POST /v1/coverage-rules` | Administration, Règles de couverture : Créer | admin | — | non |
| `Coverage_updateOrg` | `PUT /v1/coverage-rules/{key}` | Administration, Règles de couverture : modifier | admin | — | non |
| `Coverage_removeOrg` | `DELETE /v1/coverage-rules/{key}` | Administration, Règles de couverture : Supprimer (confirmation) | admin | — | non |
| `Coverage_createProject` | `POST /v1/projects/{project}/coverage-rules` | Paramètres du projet, Règles de couverture : Créer | admin | — | non |
| `Coverage_updateProject` | `PUT /v1/projects/{project}/coverage-rules/{key}` | Paramètres du projet, Règles de couverture : modifier | admin | — | non |
| `Coverage_removeProject` | `DELETE /v1/projects/{project}/coverage-rules/{key}` | Paramètres du projet, Règles de couverture : Supprimer (confirmation) | admin | — | non |
| `Matrix_get` | `GET /v1/projects/{project}/matrix` | Rapports, Traçabilité : matrice entre deux trackers | admin, pmo, director, manager, qa, team-member | — | non |
| `LinkType_list` | `GET /v1/link-types` | Administration, Types de lien : liste | admin, pmo, director, manager, qa, team-member | — | non |
| `LinkType_create` | `POST /v1/link-types` | Administration, Types de lien : Créer | admin | — | non |
| `LinkType_update` | `PUT /v1/link-types/{key}` | Administration, Types de lien : modifier | admin | — | non |
| `LinkType_remove` | `DELETE /v1/link-types/{key}` | Administration, Types de lien : Supprimer (confirmation) | admin | — | non |
| `Core_listLinkTypes` | `GET /v1/projects/{project}/link-types` | Paramètres du projet, Types de lien ; sélecteur de l’onglet Liens de la fiche ticket | admin, pmo, director, manager, qa, team-member | — | non |
| `Core_createLinkType` | `POST /v1/projects/{project}/link-types` | Paramètres du projet, Types de lien : Créer | admin, pm | responsable du projet | non |
| `Doc_list` | `GET /v1/projects/{project}/docs` | Documents : liste des documents du projet | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Doc_tree` | `GET /v1/projects/{project}/docs/{doc}/tree` | Documents, page d’un document : arbre des nœuds | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Doc_node` | `GET /v1/projects/{project}/docs/nodes/{uid}` | Documents, page d’un document : lecture d’un nœud | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Doc_citations` | `GET /v1/projects/{project}/docs/nodes/{uid}/citations` | Documents, page d’un document : tickets qui citent le nœud | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Doc_search` | `GET /v1/projects/{project}/docs/search` | Documents : recherche dans le texte | admin, pm, pmo, director, manager, qa, team-member | — | non |
| `Doc_acknowledge` | `POST /v1/projects/{project}/artifacts/{key}/doc-links/{source}/{uid}/acknowledge` | Fiche ticket, onglet Liens : acquitter une citation devenue suspecte | admin, pm, pmo, manager, qa, team-member | — | non |
| `Integrations_docLinks` | `GET /v1/projects/{project}/artifacts/{key}/doc-links` | Fiche ticket, onglet Liens : citations de documents | admin, pmo, director, manager, qa, team-member | — | non |
| `Integrations_docLink` | `POST /v1/projects/{project}/artifacts/{key}/doc-links` | Fiche ticket, onglet Liens : Ajouter une citation de document | admin, pmo, manager, qa, team-member | — | non |
| `Integrations_coverage` | `GET /v1/projects/{project}/docs/{source}/coverage` | Documents, page d’un document : couverture par source | admin, pmo, director, manager, qa, team-member | — | non |
| `Integrations_indexDocs` | `POST /v1/projects/{project}/docs/{source}/index` | Documents : Indexer une source | admin | — | non |
| `Integrations_syncDocs` | `POST /v1/projects/{project}/docs/{source}/sync` | Documents : Synchroniser une source | admin | — | non |
| `Integrations_writebackDocs` | `POST /v1/projects/{project}/docs/{source}/writeback` | Documents : Réécrire dans la source (selon les droits) | admin | — | non |

## Baselines

Source : tag Integrations (baselines du projet).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Integrations_listBaselines` | `GET /v1/projects/{project}/baselines` | Paramètres du projet, Baselines ; sélecteurs de comparaison : liste | admin, pmo, director, manager, qa, team-member | — | non |
| `Integrations_createBaseline` | `POST /v1/projects/{project}/baselines` | Paramètres du projet, Baselines : Créer une baseline | admin, pm | responsable du projet | non |
| `Integrations_diffBaselines` | `GET /v1/projects/{project}/baselines-diff` | Paramètres du projet, Baselines : comparer deux baselines | admin, pmo, director, manager, qa, team-member | — | non |
| `Integrations_exportBaselineDiff` | `GET /v1/projects/{project}/baselines-diff/export` | Paramètres du projet, Baselines : exporter la comparaison (CSV marqué) | admin, pmo, director, manager, qa, team-member | — | non |

## Code et livraison

Source : tag Integrations (code, GitLab, historique, rétroportages, DORA).

| operationId | Méthode et chemin | Écran ou action | Rôles | Droit projet | Implémenté |
|---|---|---|---|---|---|
| `Integrations_codeRepos` | `GET /v1/projects/{project}/code-repos` | Paramètres du projet, Code : dépôts reliés | admin, pmo, director, manager, qa, team-member | — | non |
| `Integrations_addCodeRepo` | `POST /v1/projects/{project}/code-repos` | Paramètres du projet, Code : Ajouter un dépôt | admin | — | non |
| `Integrations_codeRefs` | `GET /v1/projects/{project}/artifacts/{key}/code-refs` | Fiche ticket, onglet Code : commits et merge requests liés | admin, pmo, director, manager, qa, team-member | — | non |
| `Integrations_createBranch` | `POST /v1/projects/{project}/artifacts/{key}/branch` | Fiche ticket, onglet Code : Créer une branche | admin, pmo, manager, qa, team-member | — | non |
| `Integrations_createMergeRequest` | `POST /v1/projects/{project}/artifacts/{key}/merge-request` | Fiche ticket, onglet Code : Créer une merge request | admin, pmo, manager, qa, team-member | — | non |
| `Integrations_backports` | `GET /v1/projects/{project}/artifacts/{key}/backports` | Fiche ticket, onglet Code : suivi des rétroportages | admin, pmo, director, manager, qa, team-member | — | non |
| `Integrations_planBackports` | `POST /v1/projects/{project}/artifacts/{key}/backports` | Fiche ticket, onglet Code : Créer des rétroportages | admin, pmo, manager, qa, team-member | — | non |
| `Integrations_cancelBackport` | `POST /v1/projects/{project}/artifacts/{key}/backports/cancel` | Fiche ticket, onglet Code : annuler un rétroportage | admin | — | non |
| `Integrations_dora` | `GET /v1/projects/{project}/dora` | Rapports, Livraison : indicateurs DORA | admin, pmo, director, manager, qa, team-member | — | non |
| `Integrations_gitlabIntegration` | `POST /v1/projects/{project}/integrations/gitlab` | Paramètres du projet, Intégrations : relier GitLab | admin | — | non |
| `Integrations_historyIntegration` | `POST /v1/projects/{project}/integrations/history` | Paramètres du projet, Intégrations : source d’historique | admin | — | non |
| `Integrations_migrateKeys` | `POST /v1/projects/{project}/history/migrate-keys` | Paramètres du projet, Intégrations : migrer les clés (aperçu, puis confirmation) | admin | — | non |
| `Integrations_rebuild` | `POST /v1/projects/{project}/rebuild` | Paramètres du projet, Intégrations : reconstruire depuis Git | admin | — | non |
| `Integrations_receiveGitlab` | `POST /hooks/in/gitlab/{org}/{project}` | Aucun écran : appelé par GitLab ; l’adresse s’affiche dans Paramètres du projet, Intégrations | public | — | non |
| `Integrations_receiveHistory` | `POST /hooks/in/history/{org}/{project}` | Aucun écran : appelé par la source d’historique ; l’adresse s’affiche dans Paramètres du projet, Intégrations | public | — | non |

## En attente

Domaines à placer au lot L03. La liste faisant foi est `PENDING` dans le test.

- Normatif
- Accès
- Approbations
- Tableaux de bord
- Équipes
- Finances
- Portefeuille
- Notifications
- Automatisation
- Administration
- Projets
- Bff
- Health
- Metrics
- GraphQL
- OpenApi
