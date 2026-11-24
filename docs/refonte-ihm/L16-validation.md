# Revue du système de design : points à valider

Ce dossier reprend tout ce qui attend votre décision à la fin de la phase B (composants). Chaque point tient en quatre lignes : la question, l'option retenue dans le code aujourd'hui, l'alternative, la capture. Les chemins sont relatifs à ce dossier (`docs/refonte-ihm/`). Sans réponse, l'option retenue reste en place.

Ce qui est déjà acquis, pour mémoire : axe sans violation dans Chromium sur la galerie complète (2 thèmes x 2 modes x 2 densités x 2 langues, contrastes compris), 2 888 mesures de contraste sans échec, 57 dépendances de production sous licences autorisées. Détail : décision D-30 de `docs/ui-v2/decisions.md`.

Vue d'ensemble de la galerie : `captures/L16/galerie-encre-light-normal-fr-01.png` (clair), `captures/L16/galerie-encre-contraste-dark-normal-fr-01.png` (contraste élevé, sombre) ; les deux densités : `captures/L16/gal-components-densities-encre-dark-normal-fr.png`. Les huit contextes (2 thèmes x 2 modes x 2 densités) se reproduisent par `pnpm --filter @athena/web-v2 review:gallery`.

## 1. Charte et jetons

**1.1 Étiquettes en capitales ?**
- Question : les en-têtes de colonne, les titres de groupe (palette, éditeur) et le marquage restent-ils en capitales, comme sur les planches ?
- Retenu : capitales, par le jeton `font.transform.label = uppercase`.
- Alternative : casse de phrase partout (`none`), conforme à la charte écrite de l'équipe ; un seul jeton à changer, aucun composant à toucher.
- Capture : `captures/L13a/tableau-encre-light-1440.png` (en-têtes), `captures/L14a/palette-ouverte-encre-light-1440.png` (titres de groupe).

**1.2 Demi-pas d'espacement ?**
- Question : garde-t-on les pas de 2, 6, 10, 14 et 18 px en plus de la grille de 4 px ?
- Retenu : oui, les planches les emploient plus de 200 fois.
- Alternative : tout ramener sur la grille de 4 px (les écrans paraîtraient un peu plus aérés ou serrés).
- Capture : `captures/L16/gal-scale-encre-light-normal-fr.png`.

**1.7 Deux ombres sur un thème sans ombre ?**
- Question : la charte du thème Athena dit « aucune ombre », mais les planches dessinent deux élévations (barre de masse, palette de commandes). Les garde-t-on ?
- Retenu : ces deux élévations seulement, relevées des planches ; partout ailleurs, aucune ombre (un filet).
- Alternative : supprimer les deux ombres et délimiter par un filet, comme le reste.
- Capture : `captures/L16/gal-scale-encre-light-normal-fr.png` (section « Élévations »).

**1.3 Valeurs voisines fusionnées et texte discret ?**
- Question : acceptez-vous que des valeurs des planches à un ou deux niveaux d'écart soient fusionnées, et que le texte discret (`text.subtle`) soit un peu plus marqué que sur les planches (`#636B7D` en clair, `#848DA2` en sombre) ?
- Retenu : oui, pour tenir 4,5:1 sur tous les fonds de la coque.
- Alternative : garder les teintes d'origine (`#6B7385`, `#7C859A`) et limiter leur emploi aux fonds où elles passent ; le contrôle devrait connaître chaque emploi.
- Capture : `captures/L16/galerie-encre-light-normal-fr-01.png` (section « Texte et action »).

**1.4 Teintes de statut inventées**
- Question : valide-t-on les teintes que les planches ne dessinent pas (gris, ardoise, ciel, sarcelle, citron vert, jaune, orange, rose) ?
- Retenu : dérivées des teintes dessinées, mêmes profils de luminosité, texte à 4,5:1 sur leur fond.
- Alternative : réduire à 5 ou 6 teintes et refuser les autres côté API.
- Capture : `captures/L16/galerie-encre-light-normal-fr-01.png` (section « Teintes de statut »).

**1.5 Gris et ardoise trop proches**
- Question : `gray` et `slate` sont presque identiques dans la barre empilée et sa légende ; que fait-on ?
- Retenu : les 12 noms de l'API sont tous gardés, la couleur ne porte jamais seule le sens (le libellé est toujours écrit).
- Alternative : écarter nettement l'ardoise (plus bleutée) ou n'en afficher qu'une seule.
- Capture : `captures/L16/galerie-encre-light-normal-fr-01.png` (section « Teintes de statut »), `captures/L11b/mesures-encre-light-1440.png` (barre).

**1.6 Champ en lecture seule en encre sombre**
- Question : le champ en lecture seule est peu visible en sombre (fond à 1,07:1 de la surface, contour à 3,04:1) ; faut-il le marquer davantage ?
- Retenu : contour de champ normal, fond `field.bg-readonly` (alias du fond désactivé), texte inchangé.
- Alternative : un jeton de fond propre plus marqué, ou un petit cadenas dans le champ.
- Capture : `captures/L15c/champs-encre-dark-1440.png`.

## 2. Contraste élevé et couleurs forcées

**2.1 Couleurs forcées de Windows**
- Question : la palette des couleurs forcées (barre empilée : `Highlight`, `LinkText`, `GrayText`, `CanvasText` ; anneaux ; contours) n'a été mesurée que sur l'émulation de Chromium. Pouvez-vous la regarder sur un vrai thème de contraste Windows (clair et sombre) ?
- Retenu : quatre rangs de mots-clés système pour les parts, contours conservés partout.
- Alternative : ajouter des motifs aux parts en couleurs forcées.
- Capture : `captures/L11b/mesures-couleurs-forcees-1440.png`, `captures/L11c/sept-etats-couleurs-forcees-encre-dark.png`, `captures/L15c/forces-modale-dark-1440.png`.

**2.2 Graphique en couleurs forcées sur fond sombre**
- Question : les lignes et le texte du graphique (SVG) sont-ils lisibles sur un fond sombre forcé ? Non vérifié sur un vrai thème.
- Retenu : moteur ECharts, motifs actifs d'office en couleurs forcées.
- Alternative : aucune à ce stade ; à corriger si la vérification échoue.
- Capture : `captures/L15b/graphique-encre-light-1440-forces.png` (clair seulement).

**2.3 Essais au lecteur d'écran (impossibles ici)**
- Question : pouvez-vous essayer NVDA et VoiceOver sur : carte de chiffre clé (nom du lien, « 87 % » lu une seule fois), toast annulable (`F6` pour l'atteindre), tableau et arbre, listes non modales, tiroir, modale ?
- Retenu : composants vérifiés par axe, jsdom et Chromium ; aucun essai réel.
- Alternative : aucune ; c'est une vérification manuelle.
- Capture : `captures/L13b/cartes-encre-light-1440.png`, `captures/L11b/toast-encre-light-1440.png`.

## 3. Mesures et barre empilée

**3.1 Teinte de l'anneau et de la jauge**
- Question : un jugement « à risque » colore la jauge en orange (87 % pour 95 % visé), alors que les planches la montrent toujours en vert ; garde-t-on la teinte du jugement ?
- Retenu : teinte du jugement, pictogramme et libellé écrits.
- Alternative : vert fixe comme sur les planches, le jugement portant seulement le libellé.
- Capture : `captures/L11b/mesures-encre-light-1440.png`.

**3.2 Légende et intervalle de la barre empilée**
- Question : la légende est sous les barres (la planche Main la place en haut à droite) ; l'intervalle entre parts est tracé dans la couleur du fond.
- Retenu : sous les barres.
- Alternative : en haut à droite de la carte comme la planche.
- Capture : `captures/L11b/mesures-encre-light-1440.png`.

**3.3 Choix de détail sans planche**
- Question : validez-vous la région des toasts en bas et centrée (480 px), la croix visible seulement pour un toast persistant, le soulignement au survol de l'action, une seule taille d'anneau, la part « à faire » en gris, les trois épaisseurs de jauge neutre ?
- Retenu : tous ces choix.
- Alternative : toasts en haut à droite ; croix toujours visible.
- Capture : `captures/L11b/toast-encre-light-1440.png`, `captures/L11b/mesures-encre-light-1440.png`.

**3.4 Bandeaux de marquage**
- Question : le positionnement fixe en haut et en bas de la fenêtre est laissé à la coque (L17) ; la composition vous convient-elle ?
- Retenu : bandeaux de 5 niveaux, haut et bas, imprimables.
- Alternative : bandeau haut seul.
- Capture : `captures/L11b/marquage-encre-light-1440.png`.

## 4. Navigation et couches

**4.1 Regroupement des sections longues**
- Question : Paramètres du projet (15 sections), Administration (17) et Portefeuille (16) dépassent six entrées ; comment les regrouper ? Les groupes de la galerie sont de démonstration.
- Retenu : navigation de section verticale groupée, regroupement à fixer écran par écran.
- Alternative : regroupement décidé maintenant, sur la base de `docs/ui-v2/urls.md`.
- Capture : `captures/L12a/section-nav-encre-light-1440.png`.

**4.2 Tiroir, fil d'Ariane, barre de vues**
- Question : le tiroir est modal seulement (le tiroir fixe de la planche Tracker est une composition d'écran) ; le fil d'Ariane ne replie pas ses segments ; la barre de vues se limite aux onglets et à « + Vue ».
- Retenu : ces trois choix.
- Alternative : tiroir non modal et épinglable ; repli des segments au-delà de 4.
- Capture : `captures/L12b/tiroir-encre-dark-1440.png`, `captures/L12b/fil-ariane-menu-encre-light-1440.png`, `captures/L12b/barre-de-vues-encre-light-1440.png`.

**4.3 Avatar sans photo**
- Question : l'avatar affiche des initiales (l'API ne porte pas de photo) ; convient-il avec de vrais noms (noms composés, noms courts) ?
- Retenu : initiales, trois tailles.
- Alternative : pictogramme générique pour les noms sans initiales lisibles.
- Capture : `captures/L11a/composants-encre-light-1440.png`.

## 5. Tableau et cartes

**5.1 Tableau du Portefeuille**
- Question : la tendance est-elle en ▼ et ▲ teintés avec « = stable » comme la planche, « Liens » alignée à droite, et le pied du tableau (absent de la planche Portefeuille) est-il voulu ?
- Retenu : tendance teintée, « Liens » à droite, pied présent dans la galerie.
- Alternative : tendance en texte neutre ; pas de pied.
- Capture : `captures/L13a/tableau-encre-light-1440.png`.

**5.2 États d'une vue**
- Question : aucune planche ne montre l'état vide, d'erreur, interdit, hors ligne ou partiel ; la mise en forme (centrée en page, alignée à gauche en carte, avis partiel encadré) vous convient-elle ?
- Retenu : mise en forme dérivée des motifs de carte.
- Alternative : avis partiel sur une ligne avec pictogramme devant le texte (renvoyé à L17 avec la mise en page des états).
- Capture : `captures/L13b/etats-encre-light-1440.png`.

## 6. Palette de commandes

**6.1 Ligne choisie et surlignage**
- Question : sur la ligne choisie le surlignage est inversé (boîte claire en sombre) et un anneau s'ajoute au fond ; les libellés passent à la ligne plutôt qu'être coupés ; la légende des touches est cachée au doigt ; l'action « Créer une anomalie… » a son mot surligné ?
- Retenu : surlignage inversé, anneau en plus du fond, retour à la ligne.
- Alternative : surlignage ordinaire en sombre si sa paire tient ; libellés coupés avec bulle.
- Capture : `captures/L14a/palette-ouverte-encre-dark-1440.png`, `captures/L14a/palette-ouverte-encre-light-1440.png`.

## 7. Dates et chronomètre

**7.1 Sélecteur de dates**
- Question : aucune planche ne le montre ; validez-vous le champ à segments, le calendrier en popover non modal, les jours non ouverts barrés et non choisissables, le jour d'un mois voisin masqué, la plage faite de deux sélecteurs ?
- Retenu : ces choix, dérivés des motifs de champ et de panneau.
- Alternative : jours voisins visibles en gris et choisissables ; plage en un seul calendrier.
- Capture : `captures/L14b/dates-ouvert-encre-light-1440.png`.

**7.2 Chronomètre en pause**
- Question : l'état en pause (neutre, point creux, pictogramme de reprise) est dérivé ; convient-il ?
- Retenu : pilule neutre avec reprise.
- Alternative : pilule d'état « à risque » pendant la pause.
- Capture : `captures/L14b/chronometre-pause-encre-light-1440.png`.

## 8. Éditeur Markdown et mini-graphe

**8.1 Éditeur**
- Question : aucune planche ; validez-vous la liste de suggestions sous la zone de texte plutôt que sous le curseur, et les titres de groupe en capitales ?
- Retenu : liste sous la zone ; elle passe au-dessus quand un tiroir ou la fenêtre la rognerait (corrigé dans ce lot).
- Alternative : liste suivant le curseur.
- Capture : `captures/L15a/editeur-liste-encre-light-1440.png`, `captures/L16/editeur-tiroir-encre-light-1440.png` (liste dans un tiroir, entièrement visible).

**8.2 Mini-graphe de liens**
- Question : le sens des flèches suit le sens de lecture (amont vers aval), pas le verbe de la relation ; est-ce le bon choix ?
- Retenu : amont vers aval.
- Alternative : flèche portée par le verbe (« raffine », « vérifie »).
- Capture : `captures/L15a/graphe-encre-light-390.png`, `captures/L15a/graphe-resume-encre-light-1440.png`.

## 9. Graphique

**9.1 Palette et mise en page**
- Question : aucune planche ECharts ; dans « Avancement par tracker », Validé est bleu (la planche Main le met en vert, piste grise et totaux à droite) ; la barre d'outils (Vue tableau, Exporter en CSV) est sur sa propre rangée sous le titre.
- Retenu : palette de données à ordre fixe (bleu, orange, vert, ocre), barre d'outils sous le titre.
- Alternative : états de workflow en teintes de statut dans le graphique comme dans la barre empilée ; barre d'outils dans l'en-tête de carte.
- Capture : `captures/L15b/graphique-encre-dark-1440.png`, `captures/L15b/section-encre-dark.png`.

**9.2 Grille et axes en contraste élevé**
- Question : la grille et les axes sont plus épais en contraste élevé (jetons de filet) ; est-ce assez, ou trop ?
- Retenu : filets du thème.
- Alternative : grille masquée en contraste élevé.
- Capture : `captures/L15b/graphique-contraste-dark-1440.png`.

## 10. Divers

**10.1 Favicon**
- Question : `favicon.ico` répond 404 ; le logo existe maintenant. Quel favicon ?
- Retenu : aucun pour l'instant.
- Alternative : le logo Athena en SVG.
- Capture : aucune.

**10.2 Raccourcis à une touche (L20)**
- Question : 13 raccourcis d'une seule touche exigent d'être désactivables ou remappables (WCAG 2.1.4) ; le prévoit-on dans les préférences dès L20 ?
- Retenu : oui, renvoyé à L20.
- Alternative : désactivation globale seulement.
- Capture : aucune.
