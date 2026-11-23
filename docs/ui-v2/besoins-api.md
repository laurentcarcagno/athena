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
- Statut : à traiter

## B-02 : points d'extension des plugins (lot à préciser)
- Écran concerné : rail, panneaux, onglets de fiche, vues et cartes de tableau de bord.
- Besoin : les points d'extension `menuItem`, `panel`, `artifactTab`, `view` et `dashboardWidget` n'existent pas dans l'API. Seuls `fieldTypes` et `widgets` (modèle JSON) existent. Les contrats (forme, droits, cycle de vie) restent à décrire.
- Contournement dans la v2 : la coque réserve des emplacements stables et vides.
- Lot qui le découvre : plan, constat C5.
- Statut : à traiter

## B-03 : chef de projet sans le rôle membre d’équipe
- Écran concerné : presque tous les écrans de projet (Fiche ticket, Trackers, Backlog, Board, Recherche, Planning, Vue d’ensemble du projet, Rapports, Paramètres), plus Projets, la boîte de réception et les favoris.
- Besoin : le garde d’authentification donne les droits d’un membre d’équipe à `qa`, `manager`, `pmo` et, en lecture, à `director`, mais pas à `pm`. Un compte qui n’a que `athena-pm` ne peut donc pas lire un ticket, ni lister les projets, ni ouvrir la vue d’ensemble d’un projet (97 opérations, ci-dessous). Le compte de développement `pm.dev` porte les deux rôles (`deploy/dev/keycloak/athena-realm.json`), ce qui masque l’écart. Deux issues, à trancher en tâche back-end : ajouter `pm` à la règle du garde, ou documenter que tout chef de projet reçoit aussi `athena-team-member`.
- Contournement dans la v2 : le rail et les actions se filtrent par les rôles calculés dans l’inventaire. Un chef de projet sans `athena-team-member` verrait un rail réduit à ce que l’API lui permet, ce qui contredit son profil (parcours.md). La v2 ne masque rien de plus que l’API ; elle suppose les deux rôles tant que ce besoin n’est pas traité, et le dit dans PROGRESS.md.
- Opérations concernées (rôle `pm` absent alors que `team-member` est présent) :
  - Tickets (17) : `Core_createArtifact`, `Core_getArtifact`, `Core_updateArtifact`, `Core_transition`, `Core_addComment`, `Core_comments`, `Core_history`, `Core_restore`, `Core_link`, `Core_listLinks`, `Core_removeLink`, `Core_clearSuspect`, `Attachment_upload`, `Attachment_list`, `Attachment_download`, `Attachment_remove`, `ItemApproval_decide`
  - Trackers (7) : `Core_listTrackers`, `Core_getTracker`, `Core_trackerAdmins`, `Tree_children`, `TrackerType_list`, `SharedField_listOrg`, `SharedField_listProject`
  - Recherche (10) : `Search_search`, `Search_facets`, `Search_list`, `Search_create`, `Search_remove`, `Core_search`, `SavedFilter_list`, `SavedFilter_create`, `SavedFilter_setDefault`, `SavedFilter_remove`
  - Agile (16) : `Agile_backlog`, `Agile_sprintList`, `Agile_sprint`, `Agile_addItem`, `Agile_burndown`, `Agile_itemSprint`, `Agile_boardList`, `Agile_board`, `Agile_move`, `Agile_velocity`, `Agile_flow`, `Agile_dashboard`, `Agile_roadmap`, `Agile_releaseItems`, `Agile_assignRelease`, `Integrations_releaseNotes`
  - Traçabilité (8) : `Coverage_evaluate`, `Coverage_orgRules`, `Matrix_get`, `LinkType_list`, `Core_listLinkTypes`, `Integrations_docLinks`, `Integrations_docLink`, `Integrations_coverage`
  - Baselines (3) : `Integrations_listBaselines`, `Integrations_diffBaselines`, `Integrations_exportBaselineDiff`
  - Code et livraison (7) : `Integrations_codeRepos`, `Integrations_codeRefs`, `Integrations_createBranch`, `Integrations_createMergeRequest`, `Integrations_backports`, `Integrations_planBackports`, `Integrations_dora`
  - Normatif (1) : `ProjectTemplate_status`
  - Tableaux de bord (3) : `ProjectOverview_overviewOf`, `ProjectOverview_modules`, `ProjectOverview_activity`
  - Notifications (15) : `Notify_list`, `Notify_read`, `Notify_stream`, `Notify_subscriptions`, `Notify_subscribe`, `Notify_unsubscribe`, `Notify_mentionable`, `Notify_prefs`, `Notify_setPref`, `Notify_digestSettings`, `Notify_setDigest`, `Pin_list`, `Pin_favorite`, `Pin_order`, `Pin_visit`
  - Automatisation (6) : `Integrations_listRules`, `Integrations_pluginAction`, `Integrations_pluginConnector`, `Integrations_pluginWidget`, `Integrations_listWidgets`, `Integrations_fieldTypeNames`
  - Projets (1) : `Core_listProjects`
  - GraphQL (2) : `Graphql_get`, `Graphql_post`
  - OpenApi (1) : `OpenApi_spec`
- Lot qui le découvre : L02 (point à vérifier), confirmé en L04.
- Statut : à traiter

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
