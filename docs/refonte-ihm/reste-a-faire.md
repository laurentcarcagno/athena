# Refonte IHM : reste à faire

Tri du 2026-12-03 de la section « Remarques reportées » de `PROGRESS.md`, prise au commit `f896ac3` (fin de L72) : 126 puces, 68 barrées et 58 ouvertes. Chaque puce ouverte a été relue, puis vérifiée dans le code quand elle le visait (état au commit `dca52da`). Le texte intégral des puces reste dans l'historique : `git show f896ac3:docs/refonte-ihm/PROGRESS.md`.

Ce fichier remplace la section « Remarques reportées ». Les écarts de l'inventaire (`docs/ui-v2/inventaire.md`) et les besoins d'API (`docs/ui-v2/besoins-api.md`) restent tenus dans leurs fichiers : ce fichier les classe sans les recopier.

## 1. À faire

### 1.1 Fonctions sans interface depuis le retrait de la v1

Constat du tri, absent des remarques. L'inventaire compte 33 opérations en « écart ». Pour 30 d'entre elles, l'API existe, la v1 offrait la fonction (parcours e2e de la v1 relevés en `parite-e2e-v1-v2.md`, ligne 47), la v2 ne l'a pas construite, et la v1 a été supprimée en L72. Ces fonctions n'ont plus aucune interface.

Soldé. Les 30 fonctions sont livrées par les lots L73 à L83 (phase L de `PLAN.md`) et vérifiées en L84 : inventaire 362/362, 359 « oui », 3 « écart », 0 « non » ; `parite-e2e-v1-v2.md` sans écart de parcours.

Les trois écarts restants de L84 sont tranchés par l'utilisateur (2026-12-03) : `SavedFilter_setDefault` et `Notify_mentionable` sont livrés en L85 ; `Integrations_indexDocs`, contrat de la CI sans saisie possible dans l'interface, reste un écart accepté (D-78).

### 1.2 Avant la fusion

1. Pousser la branche (sur accord de l'utilisateur) et faire tourner le premier pipeline GitLab. Confirmer que `e2e-v2` et `verify` tournent, que `smoke.spec.ts:76` passe sur l'image Playwright 1.55.1 (directive `style-src-elem`), et que `@athena/api#test` reste juste (`isolated.test.ts` lit des sources v2 hors de ses entrées turbo).
2. Rejouer en CI la série complète, en série : `pnpm check`, e2e-v2 stub (336 tests), live sur le port 3100 avec PostgreSQL (`core-http.test.ts:185-195`). En local le 2026-12-03 (`--filter='!@athena/e2e' --filter='!@athena/sdk'`), tout est vert sauf deux points d'environnement : le délai de 5 s du test Galerie « change de thème… » sous charge (vert seul), et `apps/api/src/secrets/openbao.test.ts`, dont les 4 tests d'intégration reçoivent un 403 de l'OpenBao de l'infra de développement (jeton de test refusé). Même cause en L84 pour 2 tests de `apps/api/src/history/history.test.ts` qui chiffrent par OpenBao (« chiffre les champs confidentiels… », « item sous contrôle export… »). Ces tests sont ignorés quand OpenBao est arrêté, et le cache turbo masquait ce 403 : à éclaircir avant la fusion.
3. Stabiliser ou confirmer les flakes connus : `dashboard.spec.ts:111` et `:139`, `finances.spec.ts:117`, `gantt.spec.ts:180` (glisser-déposer), `arbre.spec.ts:32` (poignée dnd-kit, vu en L84, vert 3 fois sur 3 seul), `board.spec.ts:57`, `conformite.spec.ts:31`, `urls.spec.ts:74`, `parametres.spec.ts:198`, test unitaire `ConformiteView` (tailoring). Le test Galerie « dates », classé flake depuis L61, échouait en fait à coup sûr depuis le 1er décembre : corrigé (`dca52da`).
4. Échecs live liés au GitLab de développement (503 sur `/code-repos`) : `tracker.spec.ts:268` et `:319`, `parametres-tracker.spec.ts:486`, `parametres.spec.ts:544`. Le calque « Figer une baseline » n'a jamais été joué en live. Resserrer le filtre « 503 » de `clavier.spec.ts:253` s'il masque d'autres erreurs.
5. Laisser hors commit les fichiers de la racine : `CLAUDE.md`, `AGENTS.md`, `Logo-Athena.png`, `PROMPT_REFONTE_IHM_ATHENA.md`, `prompt-ppm-athena-v2.md`, `docs/refonte-ihm/captures/L24/editeur-dark.png`.

### 1.3 Petits correctifs de code

- Graisses en dur, hors des jetons (règle 2 du plan) : `admin/admin.css:96`, `:213`, `:241`, `inbox/inbox.css:63`, `settings/settings.css:81`, `:123` (600) et `tracker/tracker.css:395` (500), sous `apps/web-v2/src/`. `lint-v2` ne contrôle pas `font-weight` : l'étendre, sinon ces littéraux reviendront.
- Commentaire périmé : `apps/web-v2/src/shell/bar/ShellSearch.tsx:16` (« l'écran de l'interface actuelle »).
- Feuille de temps de Mon travail : la soumission enchaîne des écritures sans transaction (`work/use-work.ts:151`). Un échec en cours laisse la semaine à moitié écrite, avec un toast pour seul signal. Ce n'est ni écrit dans `decisions.md` ni inscrit dans `besoins-api.md`. La feuille ne propose aussi que 12 tickets (`SHEET_TICKET_LIMIT`).
- Aperçus des fenêtres de la phase L : trois présentations (panneau « Aperçu d'impact » de L73 à L77, phrase simple de L78 à L82, encadré de L83, D-77). À ramener au panneau commun.
- Tableau des scénarios d'un portefeuille : en-têtes « Changements » et « Évaluation » tronqués à 1 280 px (vu en L84, derrière la fenêtre « Créer un scénario »).
- Paramètres › Membres : la cellule « Personne » (nom et identifiant de connexion sur deux lignes, `settings/MembresView.tsx`) déborde de la hauteur de ligne du tableau dense ; les lignes se chevauchent (vu en L86 sur NOVA, 11 membres).
- Pastilles d'état tronquées (`packages/ui-v2/src/styles/status.css:32-33`) : hors des cellules de tableau (bulle de L16, point 28), le texte complet n'est pas disponible. À vérifier écran par écran.

### 1.4 Décisions attendues de l'utilisateur

- Verrou d'édition (revue L24b) : risques d'abus (prise en masse par jeton personnel, renouvellement sans fin, verrou qui bloque la replanification d'un projet entier). Pistes : plafond par personne, prise réservée aux sessions de l'interface. L'import depuis Git identifie l'auteur par l'e-mail du commit : qui pousse dans le dépôt d'historique peut se faire passer pour le titulaire.
- Tiroir du ticket : « Ouvrir en pleine page » perd l'onglet ouvert (`shell/drawer/TicketDrawer.tsx:80`, `pageOf(ticket)` sans `?onglet=`). Le reste de la v2 garde l'onglet dans l'adresse : le reporter semble la décision naturelle.
- Disposition de la fiche (L23) : le `span` de la disposition n'est pas rendu (une seule colonne de champs de 340 px).
- Recherches enregistrées (L34) : elles sont personnelles, le plan les voulait « de l'organisation ». Ouvrir un besoin d'API si le partage est voulu.
- Mon travail : la carte « À approuver » n'a que l'action « Approuver » (L38) ; le compteur à côté du titre des cartes (« Mes tickets 9 », planche MonTravail) n'est pas repris (L37).
- Analyse d'impact d'un ticket (B-13) : ouvrir ou non la tâche back-end.

### 1.5 Essais à la charge de l'utilisateur

- Relire les références visuelles : 96 captures dans `captures/L71/`, 96 dans `captures/L72/`, 21 dans `captures/L84/` (fenêtres de la phase L, encre clair), 2 dans `captures/L85/` (vue par défaut, mentions), 1 dans `captures/L86/` (noms des personnes dans la liste du tracker).
- Lecteur d'écran (NVDA, VoiceOver, VoiceOver iOS) : matrice des risques (`role="table"`, libellé par case), annonce des toasts, rail replié et superposition, liste non modale du `Select`, groupe de cases du choix multiple, éditeur Markdown ouvert sur place, annonce « Le champ … est maintenant affiché ». En L16 (point 17 de `L16-validation.md`), la vérification automatique a été retenue pour les composants, sans essai réel ; ces essais-ci portent sur les écrans.
- Thèmes de contraste de Windows.
- Safari ou WebKit : `useLeave` (appui sur la barre d'outils de l'éditeur, sur une case), couvert par un test de principe seulement.

### 1.6 À surveiller

- `UNSTABLE_Toast*` de React Aria et l'enveloppe en `display: contents` : API instable, à revérifier à chaque montée de version.
- Délai de `resync` après reconnexion sur un flux calme (25 à 28 s), lié à B-08.
- `e2e/tests-v2/gantt.spec.ts:180` (édition du Gantt, étape « cycle refusé ») échoue une fois sur quatre à huit : la ligne est remplacée par le rechargement après écriture entre `boxOf` et le défilement (mesuré en L86, aussi sur HEAD).
- `e2e/tests-v2/board.spec.ts:57` (page d'un board, dépôt au clavier par dnd-kit juste après le rechargement qui suit le premier déplacement) échoue par intermittence : 4 fois sur 6 avec la simulation d'avant L86 (mesuré en L87).

## 2. Besoins d'API ouverts

`besoins-api.md` compte 21 besoins « à traiter » : B-02, B-04 à B-06, B-08 à B-14, B-16 à B-25. B-01, B-07, B-15 et B-26 (L87) sont faits ; B-03 est une hypothèse de déploiement.

Les aperçus d'impact de la phase J (B-19, B-21 à B-25) sont calculés côté client, faute d'opération d'aperçu dans l'API : l'aperçu peut s'écarter de ce que le serveur fera.

## 3. Écarts acceptés, sans action

Tracés dans `decisions.md` ou acceptés par l'utilisateur ; à rouvrir seulement si l'API évolue.

- 8 profils au lieu de 6 (D-09) ; puce de filtre en deux boutons (D-18) ; règle des captures : ne versionner que celles relues par l'agent.
- Limites de l'API figée : boîte de réception triée par date seule, abonnements d'un projet à la fois, 200 notifications au plus et sans archivage (B-06) ; pas de type ni de marquage par résultat de recherche (B-09, B-10) ; mention sans extrait de commentaire ; échéance des cartes lue sur la plus tardive des dates ; événements `doc.*` hors du flux SSE ticket (citations visibles après resync) ; dépôt et référence redemandés à la synchronisation documentaire (`repo_path` absent) ; auto-complétion ATQL limitée aux champs natifs en recherche globale ; 3 teintes par tracker (la maquette en montre 4) ; réglage des raccourcis gardé dans le navigateur (B-11).
- « Origine » d'un lien suspect non rendue ; décision de gate sans `heldOn` ni `reviewId` ; liste des événements de notification en dur côté client ; pas de test d'envoi du résumé par courriel sans SMTP ; fenêtre planifié/consommé fixe de six mois (D-47) ; Board du planning en lecture seule ; annulation d'une replanification par restauration tâche à tâche (D-44).

## 4. Soldé

### 4.1 Puces ouvertes mais traitées (vérifié dans le code)

| Puce (lot visé) | Preuve |
|---|---|
| L44 : vue Gantt par défaut du Planning | `docs/ui-v2/urls.md:73` |
| L45 : édition du Gantt ; « Chemin critique » dans l'adresse | lot L45 livré ; `planning/GanttView.tsx:269` |
| L42, L48 à L51 : consignes de construction des lots | lots livrés |
| L37 : annonce du rechargement des cartes | `dashboard/WidgetContent.tsx:179`, `DashboardBoard.tsx:379` |
| L34 : coquille de l'entrée L33 | corrigée (entrée L34 de `PROGRESS.md`) |
| L33 : clé i18n orpheline `tracker.tree.attachMenu` | clé absente |
| L32 : `@dnd-kit/sortable` | absent de `apps/web-v2/package.json` |
| L31 : graisse et opacité de `tracker.css`, commentaire de `MassBar`, compteur annoncé | jetons (sauf `:395`, voir 1.3) ; `MassBar.tsx:30`, `:288` |
| L30 : alias `?v=` retiré même avec `?filtre=` ; resync de la liste annoncé | `TrackerScreen.tsx:185-191`, `:228` |
| L29 : pas de « Restaurer » sur la version courante ; texte « retiré : » / « ajouté : » | `HistoryTab.tsx:168`, `:98-103` et son test |
| L28 : annonce des commentaires et pièces jointes d'autrui | `DiscussionTab.tsx:92` (`noteOwn`) |
| L27 (revue L24) : mentions dans le texte riche de la fiche | `FieldRow.tsx:254` |
| L26 : contraste de l'anneau sur le fond suspect, survol « Acquitter », alignement | `tokens-v2/test/contrast.test.mjs:131-160` ; `ticket.css` (`margin-inline-start: auto`) |
| L22 : `OfflineBanner announce={false}` | `ui-v2/src/StateView.test.tsx:298` |
| L20 : `titlesRefused` remis à zéro ; WCAG 2.1.4 (raccourcis désactivables et remappables) | `palette-data.ts:59` ; `shell/keys/model.ts:5` |
| L29 (revue L17) : alias `?v=` ; repli de `:vue` | `TrackerScreen.tsx:85` ; D-04 |
| L17 et L21 : états partiels, détection réseau, sonde de la v1 | traités en L21 et L22 |
| L39 (revue L04) : plafond de 200, pas d'« Archiver » | `inbox/InboxScreen.tsx:58` |
| L16 (six puces) : validations de L15a, L15b, L14b et L05 | validées le 2026-11-24 (`L16-validation.md`, 41 points) |
| L12a : navigation de section verticale groupée | `ui-v2/src/SectionNav.tsx` |
| L10 (revues L08, L07, L06) : cibles de 44 px au doigt ; garde d'import de `ui-v2` ; `turbo.json` de `ui-v2` | `pointer: coarse` dans `choice.css`, `field.css`… ; `ui-v2/src/guard.test.ts` ; `ui-v2/turbo.json` |
| L09 (revue L01) : `render-maquettes.mjs` | `document.fonts.load`, `decodeURIComponent` protégé, script `pnpm maquettes` |
| L09 (revue L07) : délai de resync | inscrit en B-08 (voir 1.6) |
| L21 : barre basse réduite à Chercher et Menu | Mon travail livré ; Projets livré en L73 |

### 4.2 Sans objet

- Les consignes « rejouer en CI » et « ne pas embarquer `CLAUDE.md`/`AGENTS.md` » de chaque revue (L27 à L72) : regroupées en 1.2.
- Consignes de méthode d'un lot terminé (éviter les passes prettier sur des fichiers entiers, garder les captures de L26, redirection d'accueil dans un cas marginal jugé négligeable).
- Décisions déjà actées et tracées ailleurs : verrou d'édition (2026-11-26, D-39 et D-40) ; « Traité en L22 » (D-36).
- Les 68 puces barrées : soldées dans leur lot. Seul reliquat, la lecture seule peu visible en sombre (L11a), tranchée en L16 (point 8).
