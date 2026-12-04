# Correspondance de l'ancienne suite e2e (`e2e/tests`) avec `tests-v2` (lot L71)

Établie en L71 (vérification de parité, phase K). L'ancienne suite compte **29 specs, 78 tests** (`e2e/tests/*.spec.ts`, la « suite actuelle de 78 tests » du prompt § 10, liste de parité fonctionnelle). La suite v2 compte **50 specs, 300 tests** en L71, **60 specs, 330 tests** en L84, **61 specs, 334 tests** en L85, **62 specs, 336 tests** en L86 (`e2e/tests-v2/*.spec.ts`), joués en mode `stub` (API simulée dans le navigateur, zéro service, `E2E_V2_MODE=stub`, port 3100 libre) ou `live` (vraie pile `deploy/dev`, `E2E_V2_PORT=3100`), toujours en série (`workers: 1`).

Règle de lecture : un parcours de la v1 est couvert quand un test v2 (stub ou live) ou un test unitaire `apps/web-v2` (`*.test.tsx`, 1 865 tests en L71, 1 955 en L84, 1 959 en L85, 1 966 en L86, 1 965 en L87) exerce le même comportement. « Écart » : le parcours v1 n'a pas d'équivalent v2 parce que la fonction n'est pas livrée — chaque écart renvoie à une ligne « écart » de `docs/ui-v2/inventaire.md`.

## Ancienne suite → tests-v2

| Spec v1 (tests) | Parcours | Couvert par (tests-v2) | Remarques |
|---|---|---|---|
| `parcours.spec.ts` (10) | connexion Keycloak, session, accès anonyme, pièces jointes, admin champs/projets/trackers/gabarits, Mon travail | `smoke.spec.ts`, `live.spec.ts`, `roles.spec.ts`, `ticket.spec.ts` (PJ), `work.spec.ts`, `settings`/`admin-l67…l69` | création de projet et de tracker : `projets-l73.spec.ts`, `trackers-l74.spec.ts` (L73, L74) |
| `navigation.spec.ts` (7) | fil d'Ariane, menu Projets, J/K, Échap, redirection, colonnes, téléphone 375/390 px | `shell.spec.ts`, `barre.spec.ts` (crumbs), `clavier.spec.ts`, `urls.spec.ts` | téléphone : `shell.spec.ts` + captures L71 à 390 px |
| `fiche.spec.ts` (2) | en-tête, onglet dans l'adresse, précédent/suivant depuis la recherche | `fiche.spec.ts`, `ticket.spec.ts`, `recherche.spec.ts` | |
| `creation.spec.ts` (3) | « + Nouveau ticket », Créer depuis Mon travail, touche N | `barre.spec.ts` (bouton Créer / touche N), `ticket.spec.ts`, `tracker.spec.ts` | création contextuelle livrée L30 (`Core_createArtifact` : « oui ») |
| `liens.spec.ts` (1) | créer un lien (L, autocomplétion), suspect, acquitter, supprimer | `ticket.spec.ts` (onglet Liens), `tracabilite.spec.ts` (suspects du projet) | « Origine » d'un lien suspect non rendue : écart accepté (`reste-a-faire.md` § 3) |
| `matrice.spec.ts` (1) | matrice exigences × tests, case vide, export CSV | `tracabilite.spec.ts` | |
| `tracabilite.spec.ts` (1) | règle de couverture, taux, tickets en défaut | `tracabilite.spec.ts`, `reports.spec.ts` | |
| `arbre.spec.ts` (1) | vue Arbre, chapitres, dépliage, panneau | `arbre.spec.ts` | |
| `board.spec.ts` (2) | carte › panneau › retour, filtres ; index des boards | `board.spec.ts` | |
| `backlog.spec.ts` (1) | réordonner, sprint, burndown, clore | `backlog.spec.ts` | champ Sprint de la fiche : `ticket.spec.ts` (L78, bloc Sprint) |
| `roadmap.spec.ts` (1) | avancement, ajouter un ticket, publier une version | `versions.spec.ts`, `roadmap.spec.ts` (portefeuille) | |
| `planning.spec.ts` (9) | Gantt, durées, liens, cycle, décalage, chemin critique, planification de la fiche, axe | `gantt.spec.ts`, `planning.spec.ts`, `versions.spec.ts`, `ticket.spec.ts` | axe repris par `axe-l71.spec.ts` (L71) sur tous les écrans principaux |
| `recherche.spec.ts` (1) | recherche globale, puces, périmètre | `recherche.spec.ts`, `palette.spec.ts` | p95 < 500 ms mesuré (voir `perf-L71.md`) |
| `documents.spec.ts` (1) | document en lecture seule, recherche d'UID, adresse stable | `documents.spec.ts` | ajout de citation `POST …/doc-links` : `ticket.spec.ts` (L78, « Ajouter une citation ») |
| `sprint-doc.spec.ts` (1) | citation d'exigence URD, modification signalée, acquittement | `documents.spec.ts`, `ticket.spec.ts` (bandeau suspect) | |
| `notifications.spec.ts` (2) | suivre, notifier, lire au clavier, marquer lu, régler les événements ; mentions | `inbox.spec.ts`, `flux.spec.ts` (SSE), `profil-l70.spec.ts` (préférences), `ticket.spec.ts` (mentions) | parcours couvert ; les personnes proposées après « @ » sont lues par `Notify_mentionable` (L85, `ticket.spec.ts`) ; envoi du résumé courriel non testé (pas de SMTP) |
| `tableau-de-bord.spec.ts` (1) | masquer/réordonner, réinitialiser | `dashboard.spec.ts`, `work.spec.ts` | |
| `gabarits-tableaux-de-bord.spec.ts` (3) | dupliquer/défaut de gabarit, gabarits proposés, périmètre par rôle | `admin-templates.spec.ts`, `dashboard.spec.ts` | édition `PUT …/dashboard-templates/:key`, catalogue, gabarits proposés et application : `gabarits-l82.spec.ts` (L82) |
| `gabarits.spec.ts` (3) | projet créé depuis un gabarit, dérivation, publication | `admin-l67.spec.ts` (gabarits d'organisation, publication) | création de projet depuis un gabarit : `projets-l73.spec.ts` (L73) |
| `approbation.spec.ts` (1) | circuit d'approbation, décision nominative, invalidation | `ticket.spec.ts` (onglet Approbation), `work.spec.ts` (« Approuver » L38) | définition du circuit dans les paramètres du tracker : `approbation-l77.spec.ts` (L77) |
| `sante-portefeuille.spec.ts` (1) | météo, fiche imprimable, santé portefeuille | `portefeuille.spec.ts`, `overview.spec.ts` (fiche projet), `sheet` | CRUD du portefeuille (créer, modifier, supprimer, rattacher) : `portefeuilles-l79.spec.ts` (L79) |
| `theme.spec.ts` (1) | bascule sombre au clavier, mémorisation, système, axe | `profil-l70.spec.ts` (préférences thème/mode), `axe-l71.spec.ts` (L71) | |
| `themes.spec.ts` (5) | axe par thème × mode, tablette 1000 px, apparence admin, icône de marque, teinte de statut | `axe-l71.spec.ts` (L71 : 4 contextes × écrans principaux), `admin-l68.spec.ts` (apparence, marque), `parametres-tracker.spec.ts` (teintes), `shell.spec.ts` | thèmes v1 sans objet en v2 : `encre` / `encre-contraste` × clair/sombre (Q5) |
| `apercu-themes.spec.ts` (1) | aperçus des thèmes | `admin-l68.spec.ts` + captures de la galerie et captures L71 | galerie `/_galerie` en développement uniquement |
| `audit.spec.ts` (2) | axe sur toutes les pages (admin et sans droit) | `axe-l71.spec.ts` (L71) + tests axe de chaque écran (`*.test.tsx` : `InboxScreen`, `SearchScreen`, `TrackerScreen`, `BoardScreen`, `DashboardBoard`, `RisquesView`…) + `roles.spec.ts` (pages réservées annoncées) | |
| `controles.spec.ts` (2) | hauteur des contrôles, focus visible 2 px, densité Compacte | `clavier.spec.ts`, `base.css.test.ts`, `profil-l70.spec.ts` (densité) | |
| `ergonomie.spec.ts` (11) | onglets de rapports, téléphone, rôles, automatisations, recherche simple, Organiser, carte graphique (T-0143…T-0156) | `reports.spec.ts`, `dashboard.spec.ts`, `clavier.spec.ts`, `parametres.spec.ts` (automatisations), `recherche.spec.ts`, `shell.spec.ts` | |
| `no-egress.spec.ts` (2) | aucune requête hors de l'origine | `reseau.spec.ts` (perte/retour réseau, `live`), `check-external-urls --dist` (L71, statique) | preuve statique + dynamique |
| `visuel.spec.ts` (1, 96 captures) | captures de référence v1 (13 écrans × 2 modes × 4 largeurs) | `visuel-v2.spec.ts` (L71 : 12 écrans principaux × 4 contextes × 2 largeurs = 96 captures, `docs/refonte-ihm/captures/L71/`) | relecture des références par l'utilisateur en fin de L71 |

## Spécs v2 sans équivalent v1 (nouveaux parcours)

`live.spec.ts` (6, live 3100), `flux.spec.ts` (mesure SSE, B-08), `reseau.spec.ts` (réseau, L22), `roles.spec.ts` (B-03/B-04/B-05, comptes du realm), `clavier.spec.ts` (tiroir + clavier L20), `urls.spec.ts` (contrat d'URL, redirections), `barre.spec.ts` (barre haute : palette, Créer, chronomètre, cloche, profil), `shell.spec.ts` (coque L17), `verrou.spec.ts` (verrou L24b), `overview.spec.ts`, `work.spec.ts` (Mon travail L38), `reports.spec.ts`, `risques-activite.spec.ts`, `livraison.spec.ts`, `conformite.spec.ts`, `gouvernance.spec.ts`, `revues.spec.ts`, `demandes.spec.ts`, `prioritization.spec.ts`, `finances.spec.ts`, `charge.spec.ts`, `charge-capacite.spec.ts`, `admin-l67/68/69.spec.ts`, `parametres.spec.ts`, `parametres-tracker.spec.ts`, `profil-l70.spec.ts`, `axe-l71.spec.ts` et `visuel-v2.spec.ts` (L71).

## Synthèse

- **78 tests v1** : tous ont un équivalent v2 (tests-v2 ou unitaires web-v2). Les parcours des fonctions qui manquaient en L71 sont couverts depuis la phase L (L73 à L83) : création de projet (`projets-l73`) et de tracker (`trackers-l74`), informations, dates de phase et état du projet (`parametres-l75`), types de lien et règles de couverture du projet (`parametres-l76`), circuit d'approbation (`approbation-l77`), champ Sprint et ajout de citation (`ticket.spec.ts`, L78), gestion des portefeuilles (`portefeuilles-l79`), création de scénario (`scenarios-l80`), favoris et visites (`favoris-l81`), gabarits de tableau de bord (`gabarits-l82`), plugins (`plugins-l83`). Aucun écart de parcours ne reste ; l'origine d'un lien suspect est un écart accepté (`reste-a-faire.md` § 3).
- **Contrôle d'étape (L84)** : chaque parcours stub de la phase L passe axe-core à son étape clé (fenêtre ouverte, aperçu affiché) par `atStep` (`support.ts`), dans les 4 contextes (`E2E_V2_THEME`), et en tire les captures de `docs/refonte-ihm/captures/L84/` (`CAPTURES_L84=1`).
- **336 tests v2** en L86 : 243 joués en stub, 93 ignorés en stub (les parcours `live`, rejoués sur la vraie pile), en série, port 3100.
- Les deux suites ne tournent jamais en même temps (R6, quota SSE) : la v1 sur 3000, la v2 sur `E2E_V2_PORT` (3100 ici).
