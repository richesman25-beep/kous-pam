# Architecture et plan d’exécution

## Lecture du cahier des charges

| Pages       | Exigences et traduction dans le projet                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1–2         | Identité KousPam et dépôt neuf. Livraisons par lots avec vérifications, décisions tracées et mise en production sur autorisation.                                                                                                                                                                                                                                                           |
| 3           | Moto et Taxi pour Haïti. Trois espaces, français et créole persistants, HTG et America/Port-au-Prince. Prix, abonnement, bêta et paiements configurables après validation.                                                                                                                                                                                                                  |
| 4–5         | Logo officiel, palette contractuelle, Manrope et Inter, véhicules réalistes. Interface tactile et clavier, contrastes AA visés. UI, domaine, validation et fournisseurs séparés. Secrets côté serveur, accès privés et cache PWA statique.                                                                                                                                                  |
| 6           | Compte et historique, choix manuel ou GPS consenti, devis routier, réservation, recherche, suivi, annulation, reçu, notation et signalement. Modéliser la programmation avant activation.                                                                                                                                                                                                   |
| 7           | Vérification des chauffeurs, disponibilité, navigation et revenus. Console de gestion avec filtres, pagination et audit. Prévoir les interruptions du GPS en arrière-plan sur Android.                                                                                                                                                                                                      |
| 8–9         | Interfaces distinctes pour tuiles, géocodage, routage et map matching. Tester OSRM, Valhalla, Geoapify, Google Maps et Mapbox selon couverture, profils, licence, quotas et coût. Trois trajets par ville si possible, par mode, à Port-au-Prince, Hinche, Maïssade, Cap-Haïtien, Les Cayes, Jacmel, Gonaïves et Mirebalais. Journaliser résultats et preuves, puis valider sur le terrain. |
| 10–11       | Transitions serveur auditées, acceptation atomique, montants entiers, idempotence, accès intercomptes contrôlés, pièces privées, GPS limité. Observabilité sans données sensibles. Budget documenté à 100, 1 000 et 10 000 utilisateurs.                                                                                                                                                    |
| 12–13       | Huit lots avec critères d’acceptation. Tests unitaires, d’intégration, end-to-end, cartographiques et terrain selon les fonctionnalités livrées. Guides, licences, sauvegarde, déploiement et limites connus.                                                                                                                                                                               |
| 14–15 (A–B) | A est la source officielle (voiture, moto, repère, anneau vert et slogan). B propose un détourage, avec masque PDF et fond clair visible dans le rendu. Utiliser A sur un cartouche clair, y compris sur fond sombre. Préparer l’icône dédiée avec le manifeste PWA.                                                                                                                        |
| 16 (C)      | Retenir le contraste vert et noir et l’ancrage haïtien. Les services supplémentaires, la typographie exploratoire et les slogans de couverture renvoient aux exigences textuelles des pages 3–4.                                                                                                                                                                                            |
| 17 (D)      | Retenir la composition avec paysage, véhicules réalistes et parcours distincts. Écarter les promesses de disponibilité et les services supplémentaires illustrés.                                                                                                                                                                                                                           |
| 18 (E)      | Reprendre la hiérarchie des actions et les parcours mobiles comme références de composition. Appliquer le texte pour les couleurs, l’accessibilité et les états. Les montants illustrés sont fictifs.                                                                                                                                                                                       |

## Choix techniques

- Vitrine React et TypeScript strict, construite par Vite. CSS avec propriétés personnalisées pour les tokens et primitives réutilisables. Ce choix suffit à la vitrine et évite une deuxième convention de style. Polices auto-hébergées. Aucun compte fournisseur nécessaire au lot 1.
- Lot 2. Évaluer Firebase Auth avec Firestore et un backend TypeScript de confiance. Comparer les quotas et opérations sensibles aux possibilités d’un backend TypeScript avec PostgreSQL et stockage objet privé. Valider coût, conditions, localisation des données et sauvegarde avant de fixer l’infrastructure. Séparer développement, test et production, données comprises.
- Le navigateur compose les écrans et valide pour le confort de saisie. Le serveur décide des autorisations, transitions, montants et effets externes. Contrats validés à l’entrée. Modéliser utilisateurs, chauffeurs, véhicules et pièces séparément, puis courses, événements, positions, règlements, abonnements, évaluations, signalements, zones et audit. Conserver les montants en centimes de gourde et la version de la règle.
- L’attribution et la réservation courante du chauffeur partagent une transaction, avec clés d’idempotence et expiration. Chaque transition conserve acteur et horodatage. Les coordonnées des parties sont accessibles selon la course et la durée nécessaire. Les partages expirent et sont révocables. La rétention et les procédures d’effacement doivent être validées avant la collecte.
- Côté SIG, interfaces séparées et erreurs normalisées. Vérifier géométrie, unités, ordre longitude/latitude et points terminaux. Sans route réelle, retourner un état indisponible. Le profil moto doit être testé explicitement. Limiter le recalcul et indiquer l’ancienneté de la position. Le choix du service dépend des mesures et de ses conditions commerciales.
- PWA en lot 7. Cache des ressources statiques, écran hors ligne et installations. Les actions de réservation restent soumises à la confirmation serveur. Tester les interruptions sur Android d’entrée de gamme.

## Ordre de livraison

1. Socle, vitrine, localisation, charte, lint, build et tests de navigation.
2. Authentification, récupération, profils, rôles, premier administrateur et règles d’accès.
3. Banc SIG, matrice de trajets haïtiens, conditions commerciales, géocodage et routage validés.
4. Réservation, offres chauffeurs, machine d’états, suivi, annulation, reprise et tests de concurrence.
5. Tarifs approuvés, espèces si validées, intégrations autorisées, reçus et abonnements.
6. Administration, vérification, incidents, audit et indicateurs provenant des données.
7. PWA, accessibilité, mesures de performance, sécurité, charge, sauvegardes et documentation.
8. Préproduction, pilote terrain, correction puis déploiement après validation du propriétaire.

## Registre initial

| Décision                                                                 | État                                                           |
| ------------------------------------------------------------------------ | -------------------------------------------------------------- |
| React, Vite, TypeScript, CSS et polices locales                          | Retenu pour le lot 1                                           |
| Backend, hébergement, stockage, cartographie et coûts aux trois volumes  | À évaluer avant activation                                     |
| Zones pilotes, assurance, conditions légales et conservation des données | À valider avant collecte ou lancement                          |
| Modèle de prix, règles d’annulation, abonnement et durée de gratuité     | À valider. Le montant historique de 1 USD reste une hypothèse. |
| MonCash, NatCash, espèces, domaine et budget                             | À confirmer. Aucun débit activé.                               |

## Extension permanente de monétisation

Cette extension ajoute des pages publiques statiques en français et en créole, avec URLs de langue, canoniques réciproques, sitemap et données structurées. Le plan des huit lots et la séparation des espaces fonctionnels restent applicables. Le Magazine est éditorial et les brouillons sont exclus du déploiement. Le futur espace administrateur pourra rédiger et réviser des articles avec statuts brouillon, en révision et publié, droits séparés, contrôle de publication, historisation et traduction liée. Une publication ne rend jamais automatiquement un article éligible à la publicité.

Les futures annonces sont limitées aux articles français publiés et validés, par liste de chemins exacts. Tous les autres chemins sont exclus. Le consentement provient d’une CMP validée et les annonces démarrent désactivées. Aucune donnée GPS, réservation, compte ou paiement n’est destinée aux services publicitaires. La CSP actuelle reste fermée aux scripts distants. Les objectifs de terrain sont LCP ≤ 2,5 s, CLS ≤ 0,1 et INP ≤ 200 ms au 75e percentile. Voir le [registre AdSense](adsense-readiness.md) pour la validation et la préparation de chaque mise en service.

## Choix technique du lot 2

Supabase Auth et PostgreSQL fournissent la confirmation e-mail, la récupération et les contraintes SQL. Une passerelle Netlify de même origine isole les jetons du navigateur. Le rôle et la validité de la session sont vérifiés dans des fonctions SQL à privilège limité. La mise en service des comptes dépend des contrôles de préproduction. Voir le [guide du lot 2](lot-2-authentification.md).

## Architecture officielle confirmée le 13 décembre 2026

React, TypeScript et Vite constituent l’interface. Netlify héberge le site et la passerelle serveur. Supabase Auth et PostgreSQL constituent le lot 2. Supabase Realtime et Supabase Storage sont réservés aux fonctionnalités prévues par les lots correspondants. La préparation Google AdSense et l’exclusion des espaces privés de la publicité restent permanentes. Voir la [procédure de mise en service Supabase](supabase-mise-en-service.md).

## Cartographie du lot 3

Les pages de carte sont des entrées Vite distinctes, en français et en créole. Le fond vectoriel est rendu par MapLibre à partir d’OpenFreeMap. La passerelle Netlify `/api/cartographie` valide les points situés en Haïti et normalise les réponses. GeoNames fournit la recherche locale. Geoapify fournit le routage voiture et moto ainsi que le géocodage d’adresses quand son activation est autorisée. Chaque requête Geoapify exige une réservation globale dans PostgreSQL via Supabase. L’adaptateur Valhalla reste disponible pour une future instance. [Recette et configuration Geoapify](lot-3-geoapify.md)

Le GPS ne s’active qu’après action de l’utilisateur. Les positions ne vont ni dans Supabase, ni dans les URL, ni dans les systèmes publicitaires. Les trajets sans géométrie routière fiable sont refusés. L’ouverture commerciale dépend de la recette terrain du moteur et des conditions validées pour chaque prestataire. [Comparatif, fonctionnement, sécurité et résultats](lot-3-cartographie.md)
