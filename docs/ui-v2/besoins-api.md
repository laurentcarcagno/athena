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
