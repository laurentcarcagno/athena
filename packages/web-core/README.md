# @athena/web-core

Logique sans rendu de l'interface v2 d'Athena. Le paquet reprend les modules de l'ancienne interface qui ne dessinent rien, sans en
hériter les dépendances. Il ne dépend ni de `apps/web`, ni de `packages/ui*`, ni du moteur de thèmes, ni du routeur : le test
`src/guard.test.ts` le vérifie (imports, chemins relatifs, dépendances déclarées).

Le seul paquet extérieur est `react` (pair), pour les crochets `useFeature`, `useProjectManager`, `useTicketChanges`, `useStreamEvent`
et `useStreamStatus`.

## Contenu

| Module                                          | Rôle                                                                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api`                                           | Client d'API (cookie de session, jeton CSRF, écritures identiques fusionnées, 401 et 429), envoi de fichier, session, types de l'API.                               |
| `messages`                                      | Messages produits par la logique (session expirée, trop de requêtes, erreur générique, noms des rôles), en français et en anglais, mêmes clés imposées par le type. |
| `roles`                                         | Rôle principal affiché sous le nom.                                                                                                                                 |
| `project-role`                                  | Responsable d'un projet (administrateur, ou chef de projet `manager` du projet), en cache par projet et par personne.                                               |
| `features`                                      | Interrupteurs de fonctionnalité de l'organisation (`useFeature`, `useFeatureState`). Tant qu'ils sont inconnus ou illisibles, rien n'est montré (règle 7).          |
| `visibility`                                    | Visibilité conditionnelle des champs (même règle que `apps/api/src/core/field-visibility.ts`).                                                                      |
| `protection`                                    | Niveau de protection de l'instance et marquage des exports CSV.                                                                                                     |
| `event-stream`, `stream-hooks`, `ticket-events` | Flux temps réel unique de la fenêtre (voir ci-dessous).                                                                                                             |
| `filter-query`                                  | Filtres en puces et fragment ATQL, dans les deux sens.                                                                                                              |
| `duration`                                      | Durées en heures et minutes : affichage et lecture de la saisie.                                                                                                    |
| `schedule`                                      | Planning : types, jours ouvrés, ordre WBS, axe du temps, filtre. Sans dimension en pixels (voir ci-dessous).                                                        |
| `place`, `create-target`                        | Projet et tracker de l'adresse, cible de création, d'après le contrat d'URL.                                                                                        |
| `origin`                                        | Origine d'une fiche (liste ou ticket d'où l'on vient), chaînée, dans l'état de navigation.                                                                          |

## Branchement au démarrage

```ts
import { setCoreLocale, setWriteActivity } from '@athena/web-core';

setCoreLocale('fr'); // et à chaque changement de langue
setWriteActivity({ begin: () => progress.start(), end: () => progress.stop() }); // facultatif
```

`setWriteActivity` remplace l'appel direct de l'ancienne interface à son indicateur d'écriture : la logique ne connaît aucun composant.

## Flux temps réel

`GET /v1/me/events` est limité à 3 flux par personne (risque R6). `sharedEventStream()` n'en ouvre qu'un, au premier abonnement, et le
ferme au dernier départ.

```ts
useStreamEvent('unread', ({ count }) => setUnread(count));
useTicketChanges('SAT1', (change) => reload());
useStreamEvent('resync', reload); // après une reconnexion : des événements ont pu être perdus
const status = useStreamStatus(); // 'idle' | 'connecting' | 'open' | 'retrying', pour l'état « hors ligne »
```

Types remis : `notification`, `unread`, `ticket`, `resync`. Le battement du serveur (25 s) n'est pas remis : il sert de chien de garde, et un
silence de 60 s fait fermer puis rouvrir le flux. Une ouverture ne prouve rien : le compteur d'essais et `resync` attendent le premier message réel du serveur, et un `error` qui porte des données (quota de flux dépassé) est un refus. Quand le navigateur abandonne (flux refusé, session expirée), le gestionnaire rouvre lui-même,
avec une attente de 1 s qui double jusqu'à 30 s, plus 20 % de hasard. Deux onglets ouverts font deux flux, la limite est de trois.

## Écarts avec l'ancienne interface

- **`writeActivity`** : le suivi des écritures est injecté (`setWriteActivity`), et non importé de `@athena/ui`.
- **`placeOf`** : réécrit d'après `docs/ui-v2/urls.md` (routes et anciennes adresses), avec un paramètre `basename` pour un éventuel préfixe
  (aucun depuis L72 : l'application est servie à la racine). Le test relit le contrat et vérifie chaque route.
- **`origin`** : sans `useOrigin` ni import du routeur. L'application appelle `originOf(useLocation())`.
- **`ticket-events`** : `publishTicketChange` et l'événement du navigateur disparaissent, `useTicketChanges` lit le flux partagé.
- **`schedule`** : `ROW_HEIGHT`, `HEAD_HEIGHT` et `DAY_WIDTH` disparaissent. `axisOf(tasks, dayWidth)` et `visibleWindow(…, rowHeight)` reçoivent la
  géométrie des jetons de l'écran.
- **`roles`** : le rôle `athena-finance` a son libellé (il retombait sur « Membre d'équipe »).
- **`messages`** : le français et l'anglais, mêmes clés. Les textes d'écran restent dans le dictionnaire de `apps/web-v2`.
- Non repris : `hooks.ts` (`useFailure` lit un toast, `useBusy` est un crochet d'écran) et `status.ts` (types de teinte de `@athena/ui`).
  `errorMessage(error)` donne le texte à montrer pour une erreur.

## Commandes

```
pnpm --filter @athena/web-core build lint typecheck test
```

`lint` enchaîne Prettier et `lint-v2` de `@athena/tokens-v2` (aucune couleur, taille ni durée littérale dans le style) ; `turbo.json` du paquet
ajoute les jetons au calcul de l'empreinte du lint. Les paquets qui consomment `web-core` le déclarent en dépendance : `turbo` le construit avant eux.
