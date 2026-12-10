# Audit mobile du lot 1

## Constat et modifications

Le viewport existant correspond à la largeur de l’appareil et laisse le zoom disponible. L’ancienne navigation occupait une deuxième ligne sur les petits écrans. La section « Comment ça marche » passait en trois colonnes à 672 px, ce qui réduisait la largeur de lecture des étapes.

L’interface adopte une colonne par défaut. Le menu mobile ouvre les liens en ligne dans l’en-tête, inclut l’aide et se ferme par sélection ou via Échap. Le logo de l’annexe A occupe un cadre de 80 px sur mobile et 96 px sur ordinateur. Au premier écran, la lecture suit l’ordre titre, introduction, visuel, actions. Les deux actions sont larges d’une colonne sur smartphone et mesurent au moins 50 px de haut. Les fiches Moto et Taxi conservent leurs visuels et offrent un espace dédié au texte.

À 704 px, les fiches sont côte à côte. À 896 px, la navigation s’affiche en ligne, l’accueil passe en deux colonnes et les étapes s’alignent sur trois colonnes. Le conteneur est limité à 1216 px sur grand écran. Les étapes restent numérotées et séparées par des filets sur smartphone et tablette.

## Vérifications

- Matrice Chromium aux largeurs de 320, 360, 390, 412, 768, 1024, 1440 et 1920 px dans les deux langues. Contrôles du viewport, du débordement horizontal et de la taille des cibles.
- Tests tactiles et clavier du menu, fermeture, état accessible et focus. Contrôles du français, du créole, de la persistance du choix et des rubriques d’aide.
- Audit axe-core automatisé WCAG A et AA sur les deux profils Chromium. L’émulation ne remplace pas l’essai sur un appareil physique.
- L’image d’accueil de 480 px pèse 34 100 octets. Sur un écran de 390 px à densité 3, Chromium sélectionne la variante de 1 152 px (132 994 octets) au lieu du fichier de 1 440 px (242 514 octets), soit environ 45 % de moins pour cette image. Images des services en chargement différé.
- Les captures sont disponibles aux huit largeurs, avec un état supplémentaire du menu ouvert en créole haïtien.

Sur trois chargements locaux à cache désactivé, sur un profil de 390 px à densité 3, avec 1,6 Mbit/s, 150 ms de latence et un processeur simulé quatre fois plus lent, le préchargement des polices latines a ramené le CLS de 0,182 à 0,000 sur les trois essais. Le LCP médian après correction a été de 2,42 s. Ces mesures décrivent le profil de test, pas les performances de tous les appareils ou réseaux.
