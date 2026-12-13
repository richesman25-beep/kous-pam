# Lot 2 · Restauration Supabase et mise en service

## État de la restauration

Le commit `dbe6eb0` contient la dernière implémentation Supabase fonctionnelle du lot 2. La comparaison Git avec les travaux interrompus a identifié les changements de fournisseur, de dépendances, de règles, de tests et d’interface liés au protocole d’authentification. Les travaux Firebase ont été archivés localement. Le lot publié s’appuie sur le commit Supabase, qui inclut les améliorations mobiles, l’interface bilingue et la préparation AdSense.

Supabase Auth vérifie les e-mails et gère les sessions. PostgreSQL protège les profils par RLS et droits SQL. La fonction de même origine Netlify contrôle les demandes et stocke le jeton dans un cookie HttpOnly, Secure, SameSite=Strict. Le serveur dérive chaque rôle de la session et des permissions de la base. L’intérêt chauffeur ne confère aucun privilège. Supabase Realtime et Supabase Storage sont retenus pour les lots concernés. Aucun canal Realtime ni bucket public n’est requis pour les comptes.

## 1. Appliquer la migration SQL

Dans le projet Supabase gratuit, ouvrir **SQL Editor → New query**. Copier intégralement [202612110001_accounts.sql](../supabase/migrations/202612110001_accounts.sql) dans l’éditeur et cliquer **Run** une seule fois. Le script s’exécute dans une transaction. Il crée la table, le déclencheur de profil, le rôle, les fonctions et leurs permissions. Si la migration a déjà été appliquée, contrôler son état. Une seconde exécution du même fichier ne fait pas partie de la procédure.

Pour vérifier la création sans lire de données personnelles, exécuter cette requête séparée dans le même éditeur. Les résultats attendus sont `true`, `false`, `false`.

```sql
select c.relrowsecurity as rls_active,
       has_table_privilege('anon', c.oid, 'SELECT') as lecture_anonyme,
       has_table_privilege('authenticated', c.oid, 'UPDATE') as ecriture_directe
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'kouspam_profiles';
```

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
