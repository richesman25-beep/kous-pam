# Lot 2 · Restauration Supabase et mise en service

## État de la restauration

Le commit `dbe6eb0` contient la dernière implémentation Supabase fonctionnelle du lot 2. La comparaison Git avec les travaux interrompus a identifié les changements de fournisseur, de dépendances, de règles, de tests et d’interface liés au protocole d’authentification. Les travaux Firebase ont été archivés localement. Le lot publié s’appuie sur le commit Supabase, qui inclut les améliorations mobiles, l’interface bilingue et la préparation AdSense.

Supabase Auth vérifie les e-mails et gère les sessions. PostgreSQL protège les profils par RLS et droits SQL. La fonction de même origine Netlify contrôle les demandes et stocke le jeton dans un cookie HttpOnly, Secure, SameSite=Strict. Le serveur dérive chaque rôle de la session et des permissions de la base. L’intérêt chauffeur ne confère aucun privilège. Supabase Realtime et Supabase Storage sont retenus pour les lots concernés. Aucun canal Realtime ni bucket public n’est requis pour les comptes.

## 1. Appliquer la migration SQL

Dans le projet Supabase gratuit, ouvrir **SQL Editor → New query**. Copier intégralement [202612110001_accounts.sql](../supabase/migrations/202612110001_accounts.sql) dans l’éditeur et cliquer **Run** une seule fois. Le script s’exécute dans une transaction. Il crée la table, le déclencheur de profil, le rôle, les fonctions et leurs permissions. Si la migration a déjà été appliquée, contrôler son état. Une seconde exécution du même fichier ne fait pas partie de la procédure.

Après installation, exécuter séparément la [requête de vérification des permissions](../supabase/verify_accounts.sql). Chaque ligne doit indiquer `ok = true`. La requête ne lit aucune donnée personnelle.

## 2. Configurer Supabase Auth

1. Dans **Authentication → Providers → Email**, activer l’e-mail et la confirmation obligatoire. Autoriser les inscriptions, puis définir la longueur minimale des mots de passe à 12 caractères dans les réglages de sécurité.
2. Dans **Authentication → URL Configuration**, fixer **Site URL** à `https://kouspam.netlify.app` pour la production et ajouter exactement `https://kouspam.netlify.app/fr/compte/` et `https://kouspam.netlify.app/ht/compte/` aux URL de redirection. Utiliser des URL distinctes équivalentes pour un projet de préproduction.
3. Dans **Authentication → Email Templates**, modifier uniquement les liens d’action dans les modèles de confirmation et de réinitialisation. Conserver le texte de vos modèles et utiliser des liens HTTPS.

   - Confirmation d’inscription. `{{ .RedirectTo }}#mode=email&code={{ .TokenHash }}`
   - Réinitialisation du mot de passe. `{{ .RedirectTo }}#mode=recovery&code={{ .TokenHash }}`

4. Pour un premier essai avec le service de messagerie intégré, utiliser une adresse autorisée de l’équipe du projet. Pour l’ouverture à des utilisateurs externes, configurer un expéditeur officiel et un SMTP autorisé dans Supabase. Vérifier les quotas du plan Free et de l’expéditeur avant ouverture. [Limites d’authentification](https://supabase.com/docs/guides/auth/rate-limits) · [Configuration SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

## 3. Configurer Netlify

Dans Supabase, utiliser **Connect** ou **Settings → API Keys** pour relever le **Project URL** et la clé **Publishable** moderne commençant par `sb_publishable_`. Dans Netlify, ouvrir le projet **KousPam → Project configuration → Environment variables → Add a variable**. Définir les trois variables pour le contexte choisi et les Netlify Functions, puis redéployer.

| Nom exact                     | Valeur                                                                   |
| ----------------------------- | ------------------------------------------------------------------------ |
| `KOUSPAM_AUTH_ORIGIN`         | `https://kouspam.netlify.app` pour le site public                        |
| `KOUSPAM_SUPABASE_URL`        | URL HTTPS du projet Supabase, de forme `https://PROJECT_REF.supabase.co` |
| `KOUSPAM_SUPABASE_PUBLIC_KEY` | Clé **Publishable** commençant par `sb_publishable_`                     |

Les valeurs doivent correspondre au même environnement. Le backend refuse une origine différente. La passerelle n’utilise ni clé secrète, ni clé `service_role`, ni mot de passe de base de données. Le fichier `.env.example` liste les mêmes noms.

## 4. Recetter avant l’ouverture des comptes

- Sur `/fr/compte/` et `/ht/compte/`, valider avec une identité de test la réception, la confirmation, la connexion, la modification du profil, la déconnexion et la récupération. Vérifier qu’un second compte ne voit pas les données du premier et qu’un passager ne voit pas l’administration.
- Avant l’administration publique, valider la protection renforcée et créer le premier administrateur exclusivement par la procédure contrôlée du [guide des comptes](lot-2-authentification.md). L’administrateur n’est jamais attribué par un formulaire.
- Les pages de compte et leurs API restent hors index et publicité. Toute diffusion AdSense reste soumise à l’accord du propriétaire et à la décision de Google.
- Mettre à jour les informations de confidentialité avant ouverture des comptes à des utilisateurs externes. Les tests automatisés utilisent des réponses Auth contrôlées et exécutent la migration sur un moteur PostgreSQL local. La réception d’e-mails et le comportement du projet Supabase configuré doivent être vérifiés sur ce projet. La préparation ne déclenche aucun travail du lot 3.

## Audit de sécurité du SQL initial

Sur un projet neuf, utiliser la version auditée de la migration dans le même commit que ce document. Les deux fonctions internes sont dans un schéma privé et chaque fonction à privilèges utilise un `search_path` vide. Seul le rôle `authenticated` reçoit l’exécution des quatre RPC publiques. La table reste fermée aux rôles API, y compris `service_role`, en plus du RLS.

Chaque RPC protégée lie le `session_id` UUID signé au sujet et au propriétaire de la session. Une session manquante ou révoquée, une échéance `not_after` atteinte et un compte non confirmé, banni ou supprimé sont refusés. Les mutations renvoient une erreur de session au lieu d’annoncer un succès. Une déconnexion efface le cookie local, et distingue un échec de confirmation de la révocation Supabase. [Sessions Supabase](https://supabase.com/docs/guides/auth/sessions) · [Déconnexion et révocation](https://supabase.com/docs/reference/javascript/auth-signout)

Vérification du 13 décembre 2026. La migration et la requête de contrôle ont réussi sur PostgreSQL 17 avec Supabase Auth v2.199.0 et PostgREST v16.7 exécutés en local. Les e-mails ont été captés dans Mailpit. L’inscription, la confirmation, la connexion, le refus administrateur pour un passager, la révocation d’une session sans fermer une seconde connexion et la récupération révoquant les sessions antérieures ont été validés. Les tests locaux de permissions couvrent aussi les UUID manquants, mal formés ou appartenant à un autre compte. Le build, le lint, le formatage et 23 tests Chromium ont passé. Votre instance hébergée et son expéditeur réel restent à vérifier après installation.
