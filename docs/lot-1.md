# Rapport du lot 1

## Fonctionnalités livrées

- Vitrine responsive avec accueil, services Moto et Taxi, présentation du parcours, espace d’information chauffeur, aide, conditions et confidentialité.
- Français et créole haïtien, avec mémorisation locale du choix et mise à jour de la langue du document.
- Logo officiel de l’annexe A sur fond clair, avec déclinaison redimensionnée pour la navigation et le favicon. Illustrations réalistes générées pour l’accueil, la moto et le taxi. Aucun emoji dans l’interface.
- Palette centralisée, Manrope et Inter auto-hébergées, actions personnalisées et zones interactives d’au moins 44 pixels. Lien d’évitement, focus visible et questions fréquentes utilisables au clavier.
- Images WebP responsives. Le navigateur a choisi le visuel d’accueil de 34 Ko à 360 px dans Chromium à densité 1. Des versions de 83 et 243 Ko servent aux écrans plus larges ou denses. Les visuels des services utilisent le chargement différé.

## Fichiers créés

| Groupe                 | Fichiers                                                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configuration initiale | `.env.example`, `.gitignore`, `.prettierrc.json`, `eslint.config.js`, `index.html`, `package.json`, `package-lock.json`, `playwright.config.ts`, `tsconfig.json`               |
| Interface              | `src/main.tsx`, `src/content.ts`, `src/styles.css`, `src/components/ActionLink.tsx`                                                                                            |
| Visuels                | `public/assets/hero.webp`, `hero-medium.webp`, `hero-small.webp`, `logo-kouspam.webp`, `logo-kouspam-nav.webp`, `moto.webp`, `moto-small.webp`, `taxi.webp`, `taxi-small.webp` |
| Vérification           | `tests/vitrine.spec.ts`                                                                                                                                                        |
| Documentation          | `README.md`, `docs/architecture.md`, `docs/lot-1.md`                                                                                                                           |

## Résultats et visualisation

- Compilation TypeScript et build Vite réussis. Lint et formatage réussis.
- Chromium et Playwright avec capture activée. Dix vérifications réussies, dont la production des captures. Deux cas ont été ignorés par configuration parce qu’ils ciblent un seul profil de navigateur.
- Largeurs testées de 320, 360, 768 et 1440 px. Audit axe-core WCAG 2.0 et 2.1 A et AA sans violation détectée sur les deux langues, en desktop et en émulation mobile. La première exécution a identifié une divergence entre libellé visible et nom accessible des boutons de langue. Les libellés ont été corrigés et l’audit relancé.
- Captures pleine page disponibles dans la livraison. Français sur desktop à 1440 px et créole haïtien sur mobile à 390 px.
- En local, exécuter `npm ci` puis `npm run dev`. Pour vérifier la version construite, exécuter `npm run build` puis `npm run preview`. Pour recréer les captures, renseigner `KOUSPAM_CAPTURE_DIR` avec un dossier de sortie puis lancer `npm test` après le build.

## Limites et préparation du lot 2

Le premier envoi GitHub a reçu un refus d’écriture 403 pour le compte connecté. La branche locale contient le code et son historique. L’essai sur un appareil Android d’entrée de gamme et les mesures de performance sur réseau mobile réel restent à effectuer. La vitrine présente les futurs parcours et indique leur état de préparation. Les textes de conditions et de confidentialité décrivent l’état de la vitrine avant l’ouverture des comptes.

Après validation du lot 2 par le propriétaire, évaluer Firebase Auth et l’alternative backend selon les coûts et contraintes du plan approuvé. Définir les parcours d’inscription, de connexion et de récupération, puis tester la séparation des profils et rôles, le refus d’accès entre comptes et le provisionnement du premier administrateur. Cette préparation reste documentaire.
