# Parcours par profil

Un parcours par profil, avec le nombre d’actions de chaque tâche courante : les six profils du prompt (§ 5.2), plus deux profils dédiés, Finance et Manager (D-09). Le test `apps/web-v2/src/contract.test.ts` relit ce fichier : le nombre d’actions de chaque ligne est le nombre de ses étapes, chaque écran cité existe dans `urls.md`, et les résultats des objectifs sont recalculés à partir des tableaux.

## Lecture

- **Action** : un geste distinct. Un clic ou un toucher, une touche ou un accord (`Ctrl+K`, `Ctrl+Entrée`), ou une saisie de texte avec sa validation. Un choix dans une liste au clavier (flèches puis `Entrée`) compte pour une action. Lire un écran ne compte pas.
- **Étapes** : séparées par `›`, une par action. `—` : aucune action, l’information est déjà à l’écran (0 action).
- **Départ** : l’écran où la personne se trouve. Les adresses des entrées du rail sont dans `urls.md`.
- **Écran d’arrivée** : un écran du glossaire de l’inventaire, suivi si besoin de sa section.
- Les chemins supposent que la personne a le rôle, que le module est actif et que le droit projet est acquis ; sinon l’entrée n’existe pas dans le rail (prompt § 5.1). Un chef de projet a toujours aussi le rôle `athena-team-member` (D-06, B-03) : il a les droits de membre d’équipe.
- **Une seule coque** : le profil change l’accueil, les cartes et les vues par défaut (gabarit par défaut du rôle, Administration, Gabarits de tableau de bord), jamais la structure du rail ni les adresses.

## Objectifs mesurables

Les quatre objectifs du § 5.2 du prompt, chiffrés. La colonne « Résultat » est recalculée par le test à partir des tableaux de ce fichier.

| Objectif | Mesure | Cible | Résultat | Détail |
|---|---|---|---|---|
| Tout ticket est atteint en 3 actions maximum | nombre maximal d’actions des chemins du tableau « Atteindre un ticket » | 3 au plus | 3 | tableau « Atteindre un ticket » |
| Créer, assigner, changer d’état, lier et saisir du temps sans souris | tâches faisables sans souris, sur 5 | 5 sur 5 | 5 | tableau « Sans souris » |
| Un utilisateur qui connaît un projet lit n’importe quel autre projet sans formation | entrées du rail du projet dont l’adresse a la forme `/p/:p/…` (donc identiques pour tous les projets), sur les 8 du rail | 8 sur 8 | 8 | `urls.md`, « Rail du projet » |
| La couverture de traçabilité et la santé d’un projet sont visibles sans export | actions pour les lire une fois dans le projet (l’arrivée dans le projet est comptée à part : 1 action depuis Mon travail) | 0 | 0 | tableau « Santé et couverture » |

## Atteindre un ticket

Objectif 1. Chaque départ mène au ticket (panneau de détail ou page) en 3 actions au plus. La palette est le chemin de repli depuis n’importe quel écran : une clé complète désigne un seul ticket, qui se retrouve en 2 actions ; un mot du titre peut en désigner plusieurs, le choix du résultat compte alors une action de plus.

| Départ | Étapes | Actions | Écran d’arrivée |
|---|---|---|---|
| N’importe quel écran, clé connue | `Ctrl+K` › clé puis `Entrée` | 2 | Fiche ticket |
| N’importe quel écran, mot du titre | `Ctrl+K` › mot › flèches puis `Entrée` sur le résultat | 3 | Fiche ticket |
| Une adresse collée | adresse `/p/:p/a/:clé` dans la barre du navigateur | 1 | Fiche ticket |
| Mon travail | clic sur le ticket dans une carte | 1 | Fiche ticket |
| Mon travail, projet en favori | clic sur le projet dans Favoris › clic sur le tracker dans le rail › clic sur le ticket | 3 | Fiche ticket |
| Un projet ouvert | clic sur le tracker dans le rail › clic sur le ticket | 2 | Fiche ticket |
| Un projet ouvert, Board | clic sur Board › clic sur la carte | 2 | Fiche ticket |
| Un projet ouvert, Backlog | clic sur Backlog › clic sur le ticket | 2 | Fiche ticket |
| Un projet ouvert, Planning | clic sur Planning › clic sur la barre de la tâche | 2 | Fiche ticket |
| Boîte de réception | clic sur Boîte de réception › clic sur la notification | 2 | Fiche ticket |
| Recherche | clic sur Recherche › texte puis `Entrée` › clic sur le résultat | 3 | Fiche ticket |
| Documents | clic sur Documents › clic sur le document › clic sur le ticket cité | 3 | Fiche ticket |
| Rapports | clic sur Rapports › clic sur Traçabilité › clic sur la case de la matrice | 3 | Fiche ticket |
| Un ticket déjà ouvert | clic sur l’onglet Liens › clic sur le ticket lié | 2 | Fiche ticket |

## Contributeur, ingénieur V&V

- **Rôles** : `athena-team-member`. L’approbation relève de l’assurance qualité.
- **Besoin dominant** : traiter ses tickets vite, au clavier, saisir son temps.
- **Accueil** : Mon travail, avec le gabarit par défaut du rôle (mes tickets, mentions, échéances, feuille de temps).
- **Parcours** : Connexion › Mon travail › Boîte de réception › Board › Fiche ticket › Mon travail

| Tâche | Départ | Étapes | Actions | Écran d’arrivée |
|---|---|---|---|---|
| Ouvrir un ticket qui m’est assigné | Mon travail | clic sur le ticket dans la carte | 1 | Fiche ticket |
| Changer l’état du ticket ouvert | Fiche ticket | `T` › flèches puis `Entrée` sur la transition | 2 | Fiche ticket |
| M’assigner un ticket | Fiche ticket | `M` | 1 | Fiche ticket |
| Commenter un ticket | Fiche ticket | `C` › texte puis `Ctrl+Entrée` | 2 | Fiche ticket |
| Saisir du temps sur le ticket ouvert | Fiche ticket | `H` › durée puis `Entrée` | 2 | Fiche ticket |
| Remplir la feuille de temps de la semaine | Mon travail | clic sur la cellule du jour › « 7h » puis `Entrée` | 2 | Mon travail |
| Déplacer une carte vers une autre colonne | Vue d’ensemble du projet | clic sur Board › glisser la carte | 2 | Board |
| Déplacer une carte au clavier | Board | focus sur la carte (`J`, `K`) › `T` › flèches puis `Entrée` | 3 | Board |
| Créer un ticket depuis une liste | Vues du tracker | `N` › titre puis `Entrée` | 2 | Vues du tracker |
| Tout marquer comme lu | Mon travail | clic sur Boîte de réception › clic sur Tout marquer comme lu | 2 | Boîte de réception |

## Ingénieur exigences

- **Rôles** : `athena-team-member`.
- **Besoin dominant** : structurer, lier, vérifier la couverture.
- **Accueil** : Mon travail ; la vue d’ensemble du projet affiche la couverture.
- **Parcours** : Connexion › Mon travail › Vue d’ensemble du projet › Vue Arbre du tracker › Documents › Fiche ticket › Rapports

| Tâche | Départ | Étapes | Actions | Écran d’arrivée |
|---|---|---|---|---|
| Lire la couverture de traçabilité du projet | Vue d’ensemble du projet | — | 0 | Vue d’ensemble du projet |
| Voir le détail et les trous de couverture | Vue d’ensemble du projet | clic sur Rapports › clic sur Traçabilité | 2 | Rapports, Traçabilité |
| Ouvrir la matrice exigences × tests | Vue d’ensemble du projet | `Ctrl+K` › « matrice exigences tests » puis `Entrée` | 2 | Rapports, Traçabilité |
| Ouvrir l’arbre d’un tracker | Vue d’ensemble du projet | clic sur le tracker dans le rail › clic sur la vue Arbre | 2 | Vue Arbre du tracker |
| Créer un ticket enfant dans l’arbre | Vue Arbre du tracker | clic sur le parent › `N` › titre puis `Entrée` | 3 | Vue Arbre du tracker |
| Lier une exigence à un test | Fiche ticket | `L` › clé du test puis `Entrée` | 2 | Fiche ticket |
| Acquitter un lien suspect | Fiche ticket | clic sur l’onglet Liens › clic sur Acquitter | 2 | Fiche ticket |
| Lire un document d’exigences | Vue d’ensemble du projet | clic sur Documents › clic sur le document | 2 | Documents |
| Voir les tickets qui citent un nœud | Vue d’ensemble du projet | clic sur Documents › clic sur le document › clic sur le nœud | 3 | Documents |

## Chef de projet

- **Rôles** : `athena-pm`, avec `athena-team-member` (D-06).
- **Besoin dominant** : savoir où en est le projet, replanifier, arbitrer.
- **Accueil** : Mon travail, ou la vue d’ensemble d’un projet choisi dans les préférences. Le chef de projet est limité à ses projets.
- **Parcours** : Connexion › Mon travail › Vue d’ensemble du projet › Planning › Rapports › Charge › Paramètres du projet

| Tâche | Départ | Étapes | Actions | Écran d’arrivée |
|---|---|---|---|---|
| Savoir où en est un projet | Mon travail | clic sur le projet dans Favoris | 1 | Vue d’ensemble du projet |
| Écrire une note de statut | Vue d’ensemble du projet | clic sur Écrire une note › texte puis `Ctrl+Entrée` | 2 | Vue d’ensemble du projet |
| Voir la matrice des risques | Vue d’ensemble du projet | clic sur Rapports › clic sur Risques | 2 | Rapports, Risques |
| Replanifier une tâche | Vue d’ensemble du projet | clic sur Planning › déplacer la barre (glisser ou flèches) › clic sur Replanifier › clic sur Confirmer dans l’aperçu | 4 | Planning |
| Lier deux tâches | Planning | clic sur la tâche › clic sur Lier à… › clic sur la tâche cible | 3 | Planning |
| Démarrer un sprint | Vue d’ensemble du projet | clic sur Backlog › clic sur le sprint › clic sur Démarrer › clic sur Confirmer | 4 | Page du sprint |
| Approuver une demande | Mon travail | clic sur la demande dans la carte À approuver › clic sur Approuver | 2 | Mon travail |
| Voir la charge du projet | Vue d’ensemble du projet | clic sur Rapports › clic sur Charge | 2 | Rapports, Charge |
| Voir le budget et l’EAC du projet | Vue d’ensemble du projet | clic sur Rapports › clic sur Finances | 2 | Rapports, Finances |
| Ajouter un membre au projet | Vue d’ensemble du projet | clic sur Paramètres › clic sur Membres › clic sur Ajouter un membre › nom puis `Entrée` | 4 | Paramètres du projet, Membres |
| Passer la gate d’une phase | Vue d’ensemble du projet | clic sur Paramètres › clic sur Gabarit › clic sur Passer la gate › décision puis `Entrée` | 4 | Paramètres du projet, Gabarit |

## PMO, directeur

- **Rôles** : `athena-pmo`, `athena-director` (lecture seule).
- **Besoin dominant** : comparer les projets, préparer une revue.
- **Accueil** : Mon travail avec la carte Portefeuille ; catalogue de pilotage complet.
- **Parcours** : Connexion › Mon travail › Portefeuilles › Portefeuille › Capacité › Charge

| Tâche | Départ | Étapes | Actions | Écran d’arrivée |
|---|---|---|---|---|
| Comparer la santé des projets | Mon travail | clic sur Portefeuilles › clic sur le portefeuille | 2 | Portefeuille, Santé |
| Voir la roadmap consolidée | Mon travail | clic sur Portefeuilles › clic sur le portefeuille › clic sur Roadmap | 3 | Portefeuille, Roadmap |
| Repérer les alertes | Mon travail | clic sur Portefeuilles › clic sur le portefeuille › clic sur Alertes | 3 | Portefeuille, Alertes |
| Préparer une revue | Mon travail | clic sur Portefeuilles › clic sur le portefeuille › clic sur Revues › clic sur Créer une revue › titre puis `Entrée` | 5 | Portefeuille, Revues |
| Imprimer le dossier de revue | Mon travail | clic sur Portefeuilles › clic sur le portefeuille › clic sur Revues › clic sur la revue › `Ctrl+P` | 5 | Portefeuille, Revues |
| Comparer deux instantanés | Mon travail | clic sur Portefeuilles › clic sur le portefeuille › clic sur Instantanés › clic sur le premier › clic sur le second › clic sur Comparer | 6 | Portefeuille, Instantanés |
| Enregistrer une décision | Mon travail | clic sur Portefeuilles › clic sur le portefeuille › clic sur Décisions › clic sur Créer une décision › texte puis `Entrée` | 5 | Portefeuille, Décisions |
| Convertir une demande en projet | Mon travail | clic sur Portefeuilles › clic sur le portefeuille › clic sur Demandes › clic sur la demande › clic sur Convertir › clic sur Confirmer | 6 | Portefeuille, Demandes |
| Créer une équipe | Mon travail | clic sur Capacité › clic sur Équipes › clic sur Créer une équipe › nom puis `Entrée` | 4 | Capacité, Équipes |
| Voir la charge d’une équipe | Mon travail | clic sur Charge | 1 | Charge |

## Finance

- **Rôles** : `athena-finance` seul (B-04). Il n’a pas de projet ouvert : la coque lui montre Mon travail, Portefeuilles et Finances.
- **Besoin dominant** : suivre les coûts et les budgets des projets, appliquer les décisions de portefeuille qui ont un effet financier.
- **Écrans prioritaires** : Finances, Portefeuille (Décisions, Valeur acquise).
- **Accueil** : Mon travail avec le gabarit par défaut du rôle.
- **Parcours** : Connexion › Mon travail › Finances › Portefeuilles › Portefeuille

| Tâche | Départ | Étapes | Actions | Écran d’arrivée |
|---|---|---|---|---|
| Lire le budget, l’engagé, le réel et l’EAC d’un projet | Mon travail | clic sur Finances › clic sur Projet › clic sur le projet | 3 | Finances, Projet |
| Saisir le budget d’un projet | Mon travail | clic sur Finances › clic sur Projet › clic sur le projet › montant puis `Entrée` | 4 | Finances, Projet |
| Ajouter un engagement | Mon travail | clic sur Finances › clic sur Projet › clic sur le projet › clic sur Ajouter un engagement › montant puis `Entrée` | 5 | Finances, Projet |
| Importer des réels depuis un fichier CSV | Mon travail | clic sur Finances › clic sur Projet › clic sur le projet › clic sur Importer des réels › choix du fichier | 5 | Finances, Projet |
| Définir le taux d’un profil | Mon travail | clic sur Finances › clic sur Taux › profil et taux puis `Entrée` | 3 | Finances, Taux |
| Créer une catégorie de coût | Mon travail | clic sur Finances › clic sur Catégories › clic sur Créer une catégorie › nom puis `Entrée` | 4 | Finances, Catégories |
| Voir la valeur acquise | Mon travail | clic sur Portefeuilles › clic sur le portefeuille › clic sur Valeur acquise | 3 | Portefeuille, Valeur acquise |
| Appliquer une décision de portefeuille | Mon travail | clic sur Portefeuilles › clic sur le portefeuille › clic sur Décisions › clic sur la décision › clic sur Appliquer › clic sur Confirmer | 6 | Portefeuille, Décisions |

## Manager

- **Rôles** : `athena-manager`, avec les droits d’un membre d’équipe.
- **Besoin dominant** : connaître la charge et la capacité des équipes qu’il dirige.
- **Écrans prioritaires** : Charge, Capacité (avec ses équipes), Mon travail.
- **Accueil** : Mon travail avec le gabarit par défaut du rôle.
- **Parcours** : Connexion › Mon travail › Charge › Capacité › Fiche ticket

| Tâche | Départ | Étapes | Actions | Écran d’arrivée |
|---|---|---|---|---|
| Voir la charge de mes équipes | Mon travail | clic sur Charge | 1 | Charge |
| Voir la capacité d’une équipe | Mon travail | clic sur Capacité | 1 | Capacité |
| Voir les membres d’une équipe | Mon travail | clic sur Capacité › clic sur Équipes › clic sur l’équipe | 3 | Capacité, Équipes |
| Déclarer une absence | Mon travail | clic sur Capacité › clic sur Ajouter une absence › dates puis `Entrée` | 3 | Capacité |
| Déclarer une disponibilité | Mon travail | clic sur Capacité › clic sur Ajouter une disponibilité › dates puis `Entrée` | 3 | Capacité |
| Approuver une demande | Mon travail | clic sur la demande dans la carte À approuver › clic sur Approuver | 2 | Mon travail |

## Assurance qualité

- **Rôles** : `athena-qa`, avec les droits d’un membre d’équipe.
- **Besoin dominant** : contrôler la conformité, approuver.
- **Accueil** : Mon travail avec la carte À approuver.
- **Parcours** : Connexion › Mon travail › Rapports › Paramètres du projet › Fiche ticket

| Tâche | Départ | Étapes | Actions | Écran d’arrivée |
|---|---|---|---|---|
| Lire le taux de conformité | Vue d’ensemble du projet | clic sur Rapports › clic sur Conformité | 2 | Rapports, Conformité |
| Exporter la conformité | Vue d’ensemble du projet | clic sur Rapports › clic sur Conformité › clic sur Exporter | 3 | Rapports, Conformité |
| Voir les liens suspects | Vue d’ensemble du projet | clic sur Rapports › clic sur Traçabilité | 2 | Rapports, Traçabilité |
| Approuver une demande | Mon travail | clic sur la demande dans la carte À approuver › clic sur Approuver | 2 | Mon travail |
| Décider la gate d’une phase | Vue d’ensemble du projet | clic sur Paramètres › clic sur Gabarit › clic sur Passer la gate › décision puis `Entrée` | 4 | Paramètres du projet, Gabarit |
| Comparer deux baselines | Vue d’ensemble du projet | clic sur Paramètres › clic sur Baselines › clic sur la première › clic sur la seconde › clic sur Comparer | 5 | Paramètres du projet, Baselines |

## Administrateur

- **Rôles** : `athena-admin` ; administrateur délégué d’un projet (responsable du projet) ou d’un tracker.
- **Besoin dominant** : configurer sans casser la cohérence.
- **Accueil** : Mon travail ; les écrans de configuration affichent l’aperçu d’impact de l’API avant toute validation.
- **Parcours** : Connexion › Mon travail › Projets › Administration › Paramètres du projet › Paramètres du tracker

| Tâche | Départ | Étapes | Actions | Écran d’arrivée |
|---|---|---|---|---|
| Créer un projet depuis un gabarit | Mon travail | clic sur Projets › `N` › nom et gabarit puis `Entrée` | 3 | Projets |
| Activer un module | Mon travail | clic sur Administration › clic sur Modules › clic sur l’interrupteur | 3 | Administration, Modules |
| Choisir le thème par défaut | Mon travail | clic sur Administration › clic sur Apparence › clic sur le thème | 3 | Administration, Apparence |
| Publier un gabarit de projet | Mon travail | clic sur Administration › clic sur Gabarits de projet › clic sur le gabarit › clic sur Publier | 4 | Administration, Gabarits de projet |
| Rejouer une livraison de webhook | Mon travail | clic sur Administration › clic sur Webhooks › clic sur le webhook › clic sur la livraison › clic sur Rejouer | 5 | Administration, Webhooks |
| Créer une règle d’automatisation | Vue d’ensemble du projet | clic sur Paramètres › clic sur Automatisations › clic sur Créer une règle › clic sur le modèle › clic sur Enregistrer | 5 | Paramètres du projet, Automatisations |
| Modifier un champ avec l’aperçu d’impact | Vue d’ensemble du projet | clic sur le tracker dans le rail › clic sur Configurer › clic sur Champs › clic sur le champ › modification puis `Entrée` › clic sur Valider dans l’aperçu | 6 | Paramètres du tracker, Champs |
| Changer la teinte d’un statut | Vue d’ensemble du projet | clic sur le tracker dans le rail › clic sur Configurer › clic sur Statuts › clic sur le statut › clic sur la teinte | 5 | Paramètres du tracker, Statuts |
| Désigner un administrateur délégué du tracker | Vue d’ensemble du projet | clic sur le tracker dans le rail › clic sur Configurer › clic sur Administrateurs › clic sur Ajouter › nom puis `Entrée` | 5 | Paramètres du tracker, Administrateurs |

## Sans souris

Objectif 2. Le ticket est ouvert dans le panneau ou sélectionné dans une liste. Chaque tâche se fait au clavier seul, avec le raccourci affiché dans l’info-bulle du bouton correspondant (prompt § 8.2).

| Tâche | Étapes | Actions | Souris |
|---|---|---|---|
| Créer un ticket | `N` › titre puis `Entrée` | 2 | non |
| Assigner à une autre personne | `A` › nom puis `Entrée` | 2 | non |
| Changer d’état | `T` › flèches puis `Entrée` | 2 | non |
| Lier à un autre ticket | `L` › clé du ticket puis `Entrée` | 2 | non |
| Saisir du temps | `H` › durée puis `Entrée` | 2 | non |

Précisions :
- m’assigner le ticket se fait en une action (`M`) ; les cinq tâches de l’objectif sont créer, assigner, changer d’état, lier et saisir du temps ;
- le lien prend le type par défaut (le dernier utilisé) ; en choisir un autre ajoute deux actions (`Tab`, puis flèches et `Entrée`) ;
- la saisie de temps a sa touche, `H` (heures), libre parmi les raccourcis du prompt (D-08) ; le temps passé est toujours disponible (D-07).

## Santé et couverture

Objectif 4. Une fois dans le projet, la santé et la couverture se lisent sans export : ce sont deux cartes de la vue d’ensemble, sans action. L’arrivée dans le projet se compte à part : 1 action depuis Mon travail (« Savoir où en est un projet », chef de projet). Le détail des règles et des trous est à 2 actions.

| Information | Étapes | Actions | Export |
|---|---|---|---|
| Santé du projet | — | 0 | non |
| Couverture de traçabilité | — | 0 | non |
| Détail des règles de couverture et des trous | clic sur Rapports › clic sur Traçabilité | 2 | non |

## Raccourcis

Les touches employées dans les tableaux ci-dessus : d’abord les raccourcis d’Athena, puis les touches du système (champ de saisie, navigateur). Chaque raccourci d’Athena s’affiche dans l’info-bulle de son bouton (prompt § 8.2). `H` est la seule touche ajoutée au prompt (D-08).

| Touche | Action | Origine |
|---|---|---|
| `N` | Créer | prompt § 8.2 |
| `E` | Éditer | prompt § 8.2 |
| `C` | Commenter | prompt § 8.2 |
| `L` | Lier | prompt § 8.2 |
| `T` | Changer d’état (transition) | prompt § 8.2 |
| `A` | Assigner | prompt § 8.2 |
| `M` | M’assigner | prompt § 8.2 |
| `J` | Ticket suivant | prompt § 8.2 |
| `K` | Ticket précédent | prompt § 8.2 |
| `X` | Sélectionner | prompt § 8.2 |
| `G` | Aller à une section (puis une lettre) | prompt § 8.2 |
| `/` | Filtrer | prompt § 8.2 |
| `?` | Aide-mémoire | prompt § 8.2 |
| `Ctrl+K` | Palette de commandes | prompt § 8.2 |
| `H` | Saisir du temps (heures) | ajoutée |

### Touches du système

Touches de saisie et du navigateur : Athena ne les définit pas, elle les emploie. Le test exige que chaque touche citée dans ce fichier soit déclarée dans l’un des deux tableaux, et que chaque touche de celui-ci soit citée.

| Touche | Action | Contexte |
|---|---|---|
| `Entrée` | Valider la saisie ou le choix | champ de saisie, liste |
| `Ctrl+Entrée` | Envoyer un texte sur plusieurs lignes | zone de texte |
| `Tab` | Passer au champ suivant | formulaire |
| `Ctrl+P` | Imprimer | navigateur |

### Réglage des raccourcis et tiroir

Les touches à un caractère ne répondent pas dans un champ de saisie, une liste ou un menu, ni sous une fenêtre modale. Une personne peut tous les désactiver ou donner à chacun une autre touche (aide-mémoire sur `?`, ou « Raccourcis clavier » du menu du profil). Dans le tiroir de détail, `J` et `K` passent au ticket suivant et précédent de la liste, `Entrée` ouvre la page complète et `Échap` ferme.

