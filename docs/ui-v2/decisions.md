# Décisions de la refonte IHM

Journal des choix de conception et d'outillage de la v2. Une entrée par décision, la plus récente en bas.
Bibliothèques : chaque ajout est justifié ici et passe `tools/check-licenses.mjs`.

Gabarit :

```
## D-nn : titre (lot Lnn)
- Contexte :
- Décision :
- Alternatives écartées :
- Conséquences :
```

---

## D-01 : polices des maquettes livrées en local (lot L01)
- Contexte : les planches de `design/` chargent Inter et JetBrains Mono depuis Google Fonts, ce qui est interdit en réseau isolé.
- Décision : `@fontsource/inter` et `@fontsource/jetbrains-mono` 5.1.0 (licence OFL-1.1, autorisée par `check-licenses`), en `devDependencies` de la racine. `tools/ui-v2/render-maquettes.mjs` intercepte la feuille Google Fonts et les fichiers `woff2`, et les remplace par les fichiers locaux (jeu `latin`, graisses 400 à 700 pour Inter, 400 et 500 pour JetBrains Mono).
- Alternatives écartées : télécharger les polices à l'exécution (réseau) ; copier des `woff2` dans le dépôt (doublon des paquets).
- Conséquences : le rendu des PNG est reproductible hors réseau. Le script interrompt et signale toute autre requête externe.

## D-02 : Playwright résolu depuis `e2e` (lot L01)
- Contexte : Playwright n'est déclaré que dans `e2e/package.json`, et pnpm ne le remonte pas à la racine.
- Décision : le script d'outillage résout `@playwright/test` depuis `e2e/package.json` (`createRequire`), sans ajouter de dépendance à la racine. Si le Chromium attendu par la version de Playwright n'est pas installé, il se rabat sur le plus récent Chromium déjà présent (ou sur `CHROMIUM_PATH`).
- Conséquences : aucun téléchargement de navigateur. Un nouveau paquet d'outillage qui veut Playwright doit passer par le même mécanisme ou déclarer sa propre dépendance.

## D-03 : inventaire contrôlé par un test, rôles calculés (lot L02)
- Contexte : le prompt exige qu'aucune route d'API ne reste sans place dans l'interface, avec ses rôles.
- Décision : `docs/ui-v2/inventaire.md` est un tableau par domaine (identifiant, méthode et chemin, écran ou action, rôles, droit projet, implémenté). `apps/web-v2/src/inventory.test.ts` le compare à `docs/api/openapi.json` : mêmes identifiants, méthodes, chemins et rôles, une seule place par opération, aucun mot « item » ni « artefact ». Les rôles se déduisent de `x-athena-roles` et de la règle du garde d'authentification (qualité, manager et PMO ont aussi les droits d'un membre d'équipe, le directeur en lecture seule). Les domaines non traités figurent dans la liste explicite `PENDING` du test et dans la section « En attente » du fichier, qui doivent coïncider.
- Alternatives écartées : un fichier JSON généré (illisible pour la relecture) ; des rôles saisis à la main sans contrôle (dérive certaine).
- Conséquences : le lot L03 vide `PENDING`. Un lot d'écran ne modifie que la colonne « Implémenté ». Toute nouvelle opération d'API fait échouer le test tant qu'elle n'est pas placée.
- Mise à jour (lot L03) : la liste `PENDING` et la section « En attente » sont supprimées ; les 358 opérations sont placées (24 domaines) et le test n'admet plus aucune exception. Le test exige en plus que tout rôle de `x-athena-roles` soit connu de l'inventaire, que le total de la synthèse égale le nombre d'opérations et que la colonne « Écran ou action » commence par un écran du glossaire (liste `SCREENS` du test) ou par « Aucun écran ».
