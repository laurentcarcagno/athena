# Revue du système de design : points à valider

> **Validé par l'utilisateur le 2026-11-24** : les 41 points sont acceptés tels que retenus, sauf le point 23 (bandeau de marquage en haut seulement) et le point 40 (favicon : le logo Athena en SVG). Les essais 15 à 17 seront faits par l'utilisateur plus tard.

Ce dossier réunit ce qui attend votre décision à la fin de la phase B (les composants). Chaque point a quatre lignes : la question, l'option retenue aujourd'hui, l'alternative, la capture. Les chemins sont relatifs à ce dossier (`docs/refonte-ihm/`). Sans réponse, l'option retenue reste en place.

Déjà acquis : l'outil d'audit d'accessibilité (axe) ne signale aucune violation sur la galerie dans Chromium, pour 2 thèmes x 2 modes x 2 densités x 2 langues, contrastes compris ; 2 888 mesures de contraste sans échec ; 59 dépendances livrées, toutes sous licence autorisée. Détail : décision D-30 de `docs/ui-v2/decisions.md`.

## Voir la galerie soi-même

1. Lancer `pnpm --filter @athena/web-v2 dev`, puis ouvrir `http://localhost:3000/v2/_galerie` (port 3000 fixe). La galerie n'existe qu'en développement et n'a pas besoin de l'API. L'adresse `/v2/` seule mène à l'accueil, qui demande l'API (port 3001) et affiche « Impossible de joindre Athena » si elle n'est pas lancée ; la ligne `http proxy error: /auth/session` du terminal est alors normale.
2. En haut de la page, quatre groupes de boutons : Thème (Encre, Encre contraste élevé), Mode (Système, Clair, Sombre), Densité (Normale, Compacte), Langue (Français, English). Le choix s'applique tout de suite, sans recharger.
3. Pour refaire les captures et l'audit, depuis `apps/web-v2` (la galerie est lancée par le script lui-même, rien d'autre à démarrer) :
   - jetons, échelle d'espacements et deux densités, dans les 4 contextes en densité normale : `node scripts/review-gallery.mjs --lang fr --densities normal --shots bandes --bands 1 --sections gal-scale,gal-components-densities` ;
   - densité compacte en clair, avec le tableau : `node scripts/review-gallery.mjs --lang fr --themes encre --modes light --densities compact --shots bandes --bands 1 --sections gal-components-table`.
   La première commande écrit aussi six images que le dossier ne cite pas (`gal-scale-*` et `gal-components-densities-*` des trois autres contextes, `--sections` valant pour tous) : ne pas les versionner (seules les captures relues le sont). Sans `--shots bandes`, le script ne fait que l'audit : 8 contextes (thème, mode, densité) dans chacune des deux langues, soit 16 passages. Les images vont dans `captures/L16/` (le script n'efface rien : il écrase les fichiers du même nom).
4. Options : `--lang` (`fr`, `en`), `--themes` (`encre`, `encre-contraste`), `--modes` (`light`, `dark`), `--densities` (`normal`, `compact`), `--shots` (`non`, `bandes`), `--bands` (nombre de bandes de haut de page), `--band` (hauteur d'une bande, 2400 px par défaut), `--width` (largeur de fenêtre, 1440 par défaut), `--sections` (identifiants de sections de la galerie, séparés par des virgules), `--lot` (nom du dossier sous `captures/`). Les captures des autres lots se refont par `pnpm --filter @athena/web-v2 captures` (voir ce lot). Une seule capture ne vient pas de ce script : `editeur-tiroir-encre-light-1440.png`, prise avec une page jetable non versionnée (la liste de suggestions dans un tiroir).

Captures d'ensemble (haut de la galerie : surfaces, textes, états, teintes, palette de données) :
- clair : `captures/L16/galerie-encre-light-normal-fr-01.png` ;
- sombre : `captures/L16/galerie-encre-dark-normal-fr-01.png` ;
- contraste élevé, clair : `captures/L16/galerie-encre-contraste-light-normal-fr-01.png` ;
- contraste élevé, sombre : `captures/L16/galerie-encre-contraste-dark-normal-fr-01.png` ;
- densité compacte, clair : `captures/L16/galerie-encre-light-compact-fr-01.png`.

## Jetons de design

**1. En-têtes en capitales ?**
- Question : les en-têtes de colonne, les titres de groupe (palette, éditeur) et le marquage restent-ils en capitales, comme sur les planches ?
- Retenu : capitales. C'est un réglage unique ; aucun composant à toucher pour changer.
- Alternative : casse de phrase partout.
- Capture : `captures/L13a/tableau-encre-light-1440.png` (en-têtes), `captures/L14a/palette-ouverte-encre-light-1440.png` (titres de groupe).

**2. Demi-pas d'espacement ?**
- Question : garde-t-on les pas de 2, 6, 10, 14 et 18 px en plus de la grille de 4 px ?
- Retenu : oui, les planches les emploient plus de 200 fois.
- Alternative : tout ramener sur la grille de 4 px.
- Capture : `captures/L16/gal-scale-encre-light-normal-fr.png` (section « Espacements »).

**3. Valeurs voisines fusionnées ?**
- Question : acceptez-vous que des couleurs des planches à un ou deux niveaux d'écart (par exemple `#EEF0F3` et `#EEF0F4`) soient fusionnées en une seule ?
- Retenu : oui, 6 fusions, sans écart visible.
- Alternative : garder chaque valeur des planches, au prix d'une palette plus longue.
- Capture : `captures/L16/galerie-encre-light-normal-fr-01.png` (section « Surfaces et bordures »).

**4. Texte discret un peu plus marqué ?**
- Question : le texte tertiaire est un peu plus foncé en clair (`#636B7D` au lieu de `#6B7385`) et plus clair en sombre (`#848DA2` au lieu de `#7C859A`) que sur les planches. Convient-il ?
- Retenu : oui, pour tenir 4,5:1 sur tous les fonds de la coque.
- Alternative : garder les teintes des planches et limiter leur emploi aux fonds où elles passent.
- Capture : `captures/L16/galerie-encre-light-normal-fr-01.png` et `captures/L16/galerie-encre-dark-normal-fr-01.png` (ligne « Texte discret » de « Texte et action »).

**5. Bordure des champs plus marquée ?**
- Question : la bordure d'un champ est relevée à `#7C859A` (les planches la dessinent à 1,3:1 du fond, sous les 3:1 exigés pour ce qui est la seule limite d'un champ). Convient-elle ?
- Retenu : bordure marquée, visible en clair et en sombre.
- Alternative : la bordure discrète des planches, contraire à la norme d'accessibilité (WCAG 1.4.11).
- Capture : `captures/L15c/champs-encre-dark-1440.png`, `captures/L10/composants-encre-light-1440.png`.

**6. Teintes de statut inventées ?**
- Question : valide-t-on les teintes que les planches ne dessinent pas (ardoise, ciel, sarcelle, citron vert, jaune, orange, rose) ?
- Retenu : dérivées des teintes dessinées, texte à 4,5:1 sur leur fond.
- Alternative : réduire à 5 ou 6 teintes et refuser les autres côté API.
- Capture : `captures/L16/galerie-encre-light-normal-fr-01.png` (section « Teintes de statut »).

**7. Gris et ardoise trop proches**
- Question : le gris et l'ardoise sont presque identiques dans la barre empilée et sa légende. Que fait-on ?
- Retenu : les 12 noms de l'API sont gardés ; le libellé est toujours écrit, la couleur ne porte jamais seule le sens.
- Alternative : rendre l'ardoise nettement plus bleutée, ou n'en afficher qu'une.
- Capture : `captures/L16/galerie-encre-light-normal-fr-01.png` (section « Teintes de statut »), `captures/L11b/mesures-encre-light-1440.png`.

**8. Champ en lecture seule peu visible en sombre**
- Question : en encre sombre, le fond d'un champ en lecture seule se distingue à peine de la surface (1,07:1), son contour est à 3,04:1. Faut-il le marquer davantage ?
- Retenu : contour normal, fond légèrement différent, texte inchangé.
- Alternative : un fond propre plus marqué, ou un petit cadenas dans le champ.
- Capture : `captures/L15c/champs-encre-dark-1440.png`.

**9. Ombre des couches flottantes**
- Question : les couches flottantes livrées portent une ombre douce : la modale, la palette de commandes (qui est une modale), les popovers (menus, panneaux, calendrier, liste du sélecteur) et la liste de suggestions de l'éditeur. Le tiroir, les toasts, l'info-bulle et la bulle du tableau n'en ont pas. Garde-t-on l'ombre ou la remplace-t-on par un simple filet ?
- Retenu : une même ombre pour toutes les couches flottantes livrées (celle de la palette, relevée des planches). Une seconde, plus courte, est prévue pour la barre de masse du board, qui n'existe pas encore : seul son réglage existe, aucun composant.
- Alternative : filet seul, pas d'ombre du tout (le tiroir, les toasts, l'info-bulle et la bulle du tableau sont déjà dans ce cas).
- Capture : `captures/L16/gal-scale-encre-light-normal-fr.png` (section « Élévations » : les deux ombres, celle de la barre de masse à gauche, celle de la palette à droite), `captures/L12b/modale-liste-encre-light-1440.png`.

**10. Valeurs dérivées à relire**
- Question : des valeurs n'ont pas de modèle dans les planches et ont été dérivées par règle. Les relisez-vous ? Pour la base : les durées de mouvement (100, 160 et 240 ms), l'anneau de focus, la surface inversée en sombre (toasts, barre de masse), le voile clair derrière les couches, les lignes ajoutée et retirée en clair, les fonds discrets des états en sombre. Pour le contraste élevé : toutes ses couleurs (surfaces, neutres, 11 teintes, noir `#000000` et `#0B0E14`) et les deux corrections de l'encre (ambre du trait « à risque », valeur « à faire »).
- Retenu : valeurs dérivées, chacune mesurée au contraste exigé.
- Alternative : faire dessiner ces états par planches avant la phase C.
- Capture : `captures/L16/galerie-encre-dark-normal-fr-01.png`, `captures/L16/galerie-encre-contraste-light-normal-fr-01.png`, `captures/L16/galerie-encre-contraste-dark-normal-fr-01.png`.

## Contraste élevé et couleurs forcées

**11. Seuils des éléments graphiques en contraste élevé**
- Question : la norme n'a pas de niveau « renforcé » pour les bordures et pictogrammes. Le projet exige 4,5:1 pour les repères et les bordures, 3:1 pour les filets. Ces seuils conviennent-ils ?
- Retenu : 4,5:1 et 3:1 (choix du projet).
- Alternative : 3:1 partout, ou 7:1 comme pour le texte.
- Capture : `captures/L16/galerie-encre-contraste-light-normal-fr-01.png`, `captures/L16/galerie-encre-contraste-dark-normal-fr-01.png`.

**12. Fond de page gris et surface blanche en contraste élevé clair**
- Question : en contraste élevé clair, le fond de page reste gris (`#F5F6F8`) et la surface blanche : leur écart n'est que de 1,1:1, c'est la bordure (4,5:1) qui sépare. Est-ce voulu ?
- Retenu : oui, comme en thème normal.
- Alternative : fond de page blanc, surfaces séparées par la seule bordure.
- Capture : `captures/L16/galerie-encre-contraste-light-normal-fr-01.png`.

**13. Voile translucide derrière la modale et le tiroir, en couleurs forcées**
- Question : dans ce mode, le voile translucide se distingue mal de la page ; c'est la bordure du panneau qui le sépare. Suffit-elle ?
- Retenu : bordure du panneau.
- Alternative : voile plein (couleur système) derrière le panneau.
- Capture : `captures/L15c/forces-modale-dark-1440.png`, `captures/L15c/forces-tiroir-dark-1440.png`.

**14. Ligne sélectionnée du tableau en couleurs forcées**
- Question : dans ce mode, une ligne sélectionnée ne se reconnaît qu'à sa case cochée. Suffit-il ?
- Retenu : case cochée et contour de la ligne.
- Alternative : repère plein sur le bord de la ligne.
- Capture : `captures/L13a/tableau-couleurs-forcees-1440.png`.

## Essais demandés

**15. Couleurs forcées de Windows**
- Question : le mode de contraste de Windows impose ses propres couleurs. La palette retenue (quatre couleurs système pour les parts de la barre empilée, contours conservés partout) n'a été mesurée que sur l'émulation de Chromium. Pouvez-vous la regarder sur un vrai thème de contraste Windows, clair et sombre ?
- Retenu : quatre couleurs système pour les parts, contours partout.
- Alternative : ajouter un motif aux parts dans ce mode.
- Capture : `captures/L11b/mesures-couleurs-forcees-1440.png`, `captures/L11c/sept-etats-couleurs-forcees-encre-dark.png`.

**16. Graphique en couleurs forcées sur fond sombre**
- Question : les lignes et le texte du graphique sont-ils lisibles sur un fond sombre forcé ? Seul le fond clair a été vu.
- Retenu : motifs actifs d'office dans ce mode.
- Alternative : à corriger si la vérification échoue.
- Capture : `captures/L15b/graphique-encre-light-1440-forces.png` (clair seulement).

**17. Essais avec un lecteur d'écran (impossibles ici)**
- Question : pouvez-vous essayer NVDA et VoiceOver sur la carte de chiffre clé (« 87 % » lu une seule fois), le toast annulable (`F6` pour l'atteindre), le tableau et l'arbre, les listes, le tiroir et la modale ?
- Retenu : vérification automatique et dans Chromium ; aucun essai réel.
- Alternative : aucune, c'est un essai manuel.
- Capture : `captures/L13b/cartes-encre-light-1440.png`, `captures/L11b/toast-encre-light-1440.png`.

## Densités

**18. Les contrôles ne changent pas de hauteur selon la densité**
- Question : en densité compacte, seule la ligne de tableau passe de 40 à 32 px ; les boutons et champs gardent leur hauteur (la planche Fondations ne fait varier que la ligne). C'est un écart au plan, qui prévoyait des contrôles plus bas. Le garde-t-on ?
- Retenu : contrôles inchangés.
- Alternative : contrôles plus bas en compact (cibles plus petites au pointeur fin).
- Capture : `captures/L16/gal-components-densities-encre-dark-normal-fr.png`, `captures/L16/gal-components-table-encre-light-compact-fr.png`.

## Mesures et barre empilée

**19. Teinte de la jauge et de l'anneau**
- Question : un jugement « à risque » colore la jauge en orange (87 % pour 95 % visé), alors que les planches la montrent en vert. Garde-t-on la teinte du jugement ?
- Retenu : teinte du jugement, avec libellé.
- Alternative : vert fixe comme les planches, le jugement portant seulement le libellé.
- Capture : `captures/L11b/mesures-encre-light-1440.png`.

**20. Pictogrammes de jugement**
- Question : en plus de la teinte et du libellé, chaque jugement porte un pictogramme (validé, en cours, à risque, bloquant, suspect). Ces pictogrammes conviennent-ils ?
- Retenu : un pictogramme par jugement, pour que la couleur ne soit jamais seule.
- Alternative : libellé seul.
- Capture : `captures/L11b/mesures-encre-light-1440.png`, `captures/L16/galerie-encre-light-normal-fr-01.png` (section « États sémantiques »).

**21. Légende et intervalle de la barre empilée**
- Question : la légende est sous les barres (la planche Main la met en haut à droite) ; les parts sont séparées par un intervalle de la couleur du fond.
- Retenu : légende dessous.
- Alternative : en haut à droite de la carte, comme la planche.
- Capture : `captures/L11b/mesures-encre-light-1440.png`.

**22. Détails sans planche pour le toast et la jauge**
- Question : validez-vous la région des toasts en bas et centrée (480 px), la croix visible seulement pour un toast persistant, le soulignement de l'action au survol, une seule taille d'anneau, la part « à faire » en gris, les trois épaisseurs de jauge neutre ?
- Retenu : tous ces choix.
- Alternative : toasts en haut à droite ; croix toujours visible.
- Capture : `captures/L11b/toast-encre-light-1440.png`, `captures/L11b/mesures-encre-light-1440.png`.

**23. Bandeaux de marquage**
- Question : leur position fixe en haut et en bas de la fenêtre est laissée à la coque (L17). La composition (5 niveaux, haut et bas, imprimable) convient-elle ?
- Retenu : oui. **Réponse de l'utilisateur : bandeau du haut seulement** (celui du bas est retiré du composant et de la galerie, L17).
- Alternative : bandeau du haut seulement.
- Capture : `captures/L11b/marquage-encre-light-1440.png` (montre encore les deux bandeaux, état d'avant la réponse).

## Navigation et couches

**24. Regroupement des sections longues**
- Question : Paramètres du projet (15 sections), Administration (17) et Portefeuille (16) dépassent six entrées. Comment les regrouper ? Les groupes de la galerie sont de démonstration.
- Retenu : navigation verticale groupée ; groupes à fixer écran par écran.
- Alternative : fixer les groupes maintenant, d'après `docs/ui-v2/urls.md`.
- Capture : `captures/L12a/section-nav-encre-light-1440.png`.

**25. Tiroir, fil d'Ariane, barre de vues**
- Question : le tiroir bloque la page derrière lui (le tiroir fixe de la planche Tracker est une composition d'écran) ; le fil d'Ariane ne replie pas ses segments ; la barre de vues se limite aux onglets et à « + Vue ».
- Retenu : ces trois choix.
- Alternative : tiroir qui laisse la page utilisable ; repli des segments du fil d'Ariane.
- Capture : `captures/L12b/tiroir-encre-dark-1440.png`, `captures/L12b/fil-ariane-menu-encre-light-1440.png`, `captures/L12b/barre-de-vues-encre-light-1440.png`.

**26. Avatar sans photo**
- Question : l'avatar affiche des initiales (l'API ne fournit pas de photo). Convient-il avec de vrais noms, composés ou courts ?
- Retenu : initiales, trois tailles.
- Alternative : pictogramme générique quand les initiales sont illisibles.
- Capture : `captures/L11a/composants-encre-light-1440.png`.

## Tableau, cartes et états

**27. Tableau du Portefeuille**
- Question : la tendance est-elle en ▼ et ▲ teintés avec « = stable » comme la planche, « Liens » alignée à droite, et le pied du tableau (absent de la planche Portefeuille) est-il voulu ?
- Retenu : tendance teintée, « Liens » à droite, pied présent.
- Alternative : tendance en texte neutre ; pas de pied.
- Capture : `captures/L13a/tableau-encre-light-1440.png`.

**28. Libellés coupés dans le tableau**
- Question : quand un libellé est coupé, le texte entier apparaît dans une bulle sous la cellule, au survol et au focus (`Échap` la ferme). Le premier essai utilisait l'info-bulle du navigateur, dont le délai et le style ne se règlent pas. Convient-il ? Une colonne redimensionnée devient aussi fixe en pixels.
- Retenu : bulle propre à l'interface.
- Alternative : info-bulle du navigateur, plus simple mais non réglable.
- Capture : `captures/L13a/tableau-bulle-focus-encre-light-390.png`.

**29. États d'une vue**
- Question : aucune planche ne montre l'état vide, d'erreur, interdit, hors ligne ou partiel. La mise en forme (centrée en page, alignée à gauche en carte, avis partiel encadré) convient-elle ?
- Retenu : mise en forme dérivée des cartes.
- Alternative : avis partiel sur une ligne avec pictogramme devant le texte (renvoyé à L17).
- Capture : `captures/L13b/etats-encre-light-1440.png`.

**30. Respiration du squelette de chargement**
- Question : le squelette change lentement de fond (cycle de 1,2 s), sauf si la personne demande moins de mouvement. Cette respiration est vue seulement en image fixe ici. Convient-elle ?
- Retenu : respiration lente, sans dégradé.
- Alternative : squelette immobile.
- Capture : `captures/L13b/etats-encre-light-1440.png` (image fixe).

## Palette de commandes

**31. Ligne choisie et surlignage**
- Question : la ligne choisie a un surlignage inversé (boîte claire en sombre) et un anneau de focus en plus du fond ; les libellés passent à la ligne au lieu d'être coupés ; l'action « Créer une anomalie… » a son mot surligné (la planche ne le fait pas).
- Retenu : surlignage inversé, anneau en plus du fond, retour à la ligne.
- Alternative : surlignage ordinaire en sombre si sa paire tient ; libellés coupés.
- Capture : `captures/L14a/palette-ouverte-encre-dark-1440.png`, `captures/L14a/palette-ouverte-encre-light-1440.png`.

**32. Champ de saisie et aides au doigt**
- Question : le champ de la palette est souligné par l'anneau de focus (le filet de l'en-tête) ; la légende des touches et l'indice « ↵ » sont cachés sur écran tactile. Convient-il ?
- Retenu : champ souligné, aides cachées au doigt.
- Alternative : champ encadré ; aides toujours visibles.
- Capture : `captures/L14a/palette-ouverte-encre-light-390.png`, `captures/L14a/palette-ouverte-encre-light-1440.png`.

## Dates et chronomètre

**33. Sélecteur de dates**
- Question : aucune planche. Validez-vous le champ à segments, le calendrier ouvert sous le champ, les jours non ouvrés barrés et non choisissables, le jour d'un mois voisin masqué, la plage faite de deux sélecteurs ?
- Retenu : ces choix, dérivés des motifs de champ et de panneau.
- Alternative : jours voisins visibles en gris et choisissables ; plage dans un seul calendrier.
- Capture : `captures/L14b/dates-ouvert-encre-light-1440.png`.

**34. Chronomètre en pause**
- Question : l'état en pause (neutre, point creux, pictogramme de reprise) est dérivé. Convient-il ?
- Retenu : pilule neutre avec reprise.
- Alternative : pilule « à risque » pendant la pause.
- Capture : `captures/L14b/chronometre-pause-encre-light-1440.png`.

## Éditeur Markdown et mini-graphe

**35. Éditeur**
- Question : aucune planche. Validez-vous la liste de suggestions sous la zone de texte plutôt que sous le curseur, et les titres de groupe en capitales ? À savoir : dans un tiroir, la liste était rognée en bas ; elle passe maintenant au-dessus de la zone, mais elle masque alors la barre d'outils de l'éditeur, et sa place n'est pas recalculée quand le tiroir défile (elle l'est à chaque frappe).
- Retenu : liste sous la zone, au-dessus si la place manque.
- Alternative : liste suivant le curseur, ou liste affichée par-dessus la page quel que soit le parent.
- Capture : `captures/L15a/editeur-liste-encre-light-1440.png`, `captures/L16/editeur-tiroir-encre-light-1440.png`.

**36. Mini-graphe de liens**
- Question : le sens des flèches suit le sens de lecture (amont vers aval), pas le verbe de la relation. Est-ce le bon choix ?
- Retenu : amont vers aval.
- Alternative : flèche portée par le verbe de la relation.
- Capture : `captures/L15a/graphe-encre-light-390.png`, `captures/L15a/graphe-resume-encre-light-1440.png`.

## Graphique

**37. Palette et mise en page**
- Question : aucune planche de graphique. Dans « Avancement par tracker », Validé est bleu (la planche Main le met en vert, avec piste grise et totaux à droite) ; la barre d'outils (Vue tableau, Exporter en CSV) est sur sa propre rangée sous le titre.
- Retenu : palette de données à ordre fixe (bleu, orange, vert, ocre), barre d'outils sous le titre.
- Alternative : états de workflow en teintes de statut, comme la barre empilée ; barre d'outils dans l'en-tête de carte.
- Capture : `captures/L15b/graphique-encre-dark-1440.png`, `captures/L15b/section-encre-dark.png`.

**38. Grille et axes en contraste élevé**
- Question : la grille et les axes sont plus épais en contraste élevé. Est-ce assez, ou trop ?
- Retenu : filets du thème.
- Alternative : grille masquée en contraste élevé.
- Capture : `captures/L15b/graphique-contraste-dark-1440.png`.

## Divers

**39. Glisser-déposer**
- Question : le prompt prévoit la bibliothèque dnd-kit. Elle n'est pas adoptée en phase B : aucun composant livré n'en a besoin. Accepte-t-on de la renvoyer au lot du board ?
- Retenu : renvoi au lot du board, avec sa décision et son contrôle de licence à ce moment.
- Alternative : l'adopter maintenant (réordonner les colonnes du tableau).
- Capture : aucune.

**40. Favicon**
- Question : `favicon.ico` répond 404 ; le logo existe maintenant. Quel favicon ?
- Retenu : aucun pour l'instant.
- Alternative : le logo Athena en SVG.
- Capture : aucune.

**41. Raccourcis à une touche (L20)**
- Question : 13 raccourcis d'une seule touche doivent pouvoir être désactivés ou remappés (norme d'accessibilité, critère 2.1.4). Le prévoit-on dans les préférences dès L20 ?
- Retenu : oui, renvoyé à L20.
- Alternative : désactivation globale seulement.
- Capture : aucune.
