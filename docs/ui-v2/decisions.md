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
