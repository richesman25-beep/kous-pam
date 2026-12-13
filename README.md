# KousPam

**Kous ou, chwa ou.** Projet haïtien de réservation de motos-taxis et de taxis.

Le lot 1 livre la vitrine bilingue et le socle technique. La création de comptes, les réservations et les opérations chauffeur font partie des lots suivants.

## Démarrage

Node.js 24 et npm sont nécessaires. La vitrine fonctionne sans variables d’environnement.

```sh
npm ci
npm run dev
```

## Vérification

```sh
npm run lint
npm run format:check
npm run build
npx playwright install chromium
npm test
```

Avec un Chromium installé localement, renseigner `KOUSPAM_CHROMIUM_PATH` pour utiliser son exécutable. Le test démarre une prévisualisation de `dist/` sur le port 4173.

Le site public est à la racine. Le choix de langue est mémorisé sur l’appareil. Le logo provient de l’annexe A, converti en WebP. Les illustrations des véhicules et du paysage ont été générées pour cette vitrine. Les polices sont auto-hébergées via les paquets Fontsource.

## Préproduction

Installer avec `npm ci`, vérifier le projet et produire `dist/` avec `npm run build`. Servir le dossier sous HTTPS à la racine d’un hébergement statique. Conserver `index.html` et les ressources de `public/` en cache court et utiliser un cache long uniquement pour les fichiers versionnés par Vite. Configurer une politique de sécurité qui autorise les scripts, feuilles de style, images et polices du même domaine. Publication sur autorisation du propriétaire.

Voir [l’analyse des 18 pages et le plan](docs/architecture.md) et le [rapport du lot 1](docs/lot-1.md).

La configuration [Netlify](docs/deploiement-netlify.md) décrit l’import GitHub et la publication manuelle d’un build statique.

Le build génère aussi les pages publiques bilingues, le Magazine, le sitemap et les pages d’erreur. Pour parcourir ces pages localement, exécuter `npm run build`, puis `npm run preview`. L’extension publicitaire et ses conditions de mise en service sont décrites dans la [préparation AdSense](docs/adsense-readiness.md).

Le lot 2 ajoute un espace de compte bilingue et une passerelle d’authentification de même origine. Les essais serveur et SQL se lancent avec `npm run test:accounts`. Les paramètres et la procédure de préproduction figurent dans le [guide des comptes](docs/lot-2-authentification.md).

Pour relier les comptes au projet Supabase, suivre le [guide de mise en service](docs/supabase-mise-en-service.md). Il couvre l’application de la migration SQL, la configuration des e-mails et les trois variables Netlify.
