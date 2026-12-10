# Préparer la vitrine sur Netlify

Le lot 1 sert un site statique à la racine. Aucune variable secrète, fonction serveur ou redirection de SPA n’est nécessaire pour les parcours livrés. La configuration du dépôt fixe Node.js 24, la commande de compilation, le dossier de publication et les en-têtes de la vitrine.

## Depuis GitHub

Après autorisation de publication et une fois la branche `main` accessible, choisir **Add new project → Import an existing project** dans Netlify, sélectionner GitHub puis `shenyderj2000-bit/kous-pam`. Vérifier la branche `main`, conserver le répertoire de base vide, la commande `npm run build` et le dossier de publication `dist`. Aucune variable n’est nécessaire. Le projet reste sur le domaine Netlify tant que le domaine personnalisé et son DNS ne sont pas validés.

## Depuis une archive

Pour une mise en ligne manuelle autorisée, extraire l’archive du build statique puis déposer le dossier extrait qui contient directement `index.html`, `_headers` et `assets/` dans la zone de publication manuelle de Netlify. Le fichier `_headers` de l’archive reproduit les en-têtes du dépôt. Sélectionner une offre gratuite si les conditions affichées conviennent au projet.

## Contrôle après publication

Ouvrir la racine en HTTPS. Vérifier les trois visuels, le choix de langue au rechargement, les liens internes, les sections d’aide et les en-têtes HTTP. La préparation a été vérifiée localement. Le contrôle sur un domaine Netlify reste à effectuer après publication autorisée.
