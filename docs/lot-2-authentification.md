# Lot 2 · Authentification et comptes

## Architecture

Les pages `/fr/compte/` et `/ht/compte/` permettent l’inscription par e-mail, la confirmation, la connexion, la récupération, la déconnexion et la gestion du profil, y compris un numéro haïtien facultatif. Le téléphone du profil reste privé et ne sert pas à l’authentification. Le rôle passager est attribué à l’inscription. Une demande d’intérêt chauffeur est enregistrée séparément et ne modifie aucun droit. Les rôles chauffeur et administrateur conduisent à des écrans distincts. L’administrateur dispose d’une liste paginée minimale. La validation des dossiers et les opérations de transport restent liées à leurs lots.

Le navigateur appelle une fonction Netlify sur la même origine. Supabase Auth gère les mots de passe et les liens de vérification. La fonction vérifie l’origine de chaque requête et ne renvoie jamais de jeton au JavaScript. Le cookie est limité à une heure, `Secure`, `HttpOnly`, `SameSite=Strict`, sans domaine parent. À expiration, une nouvelle connexion est nécessaire. La réinitialisation révoque les sessions chez le fournisseur. La base vérifie aussi la session GoTrue avant de fournir les données de compte. Sans environnement configuré, la fonction renvoie 503.

Les tables sont fermées aux rôles du navigateur et soumises au RLS. Les opérations applicatives passent par des fonctions PostgreSQL explicitement permises et scellées. Elles déterminent le propriétaire et le rôle depuis la session, indépendamment des champs du navigateur. L’administration liste le nom affiché, le rôle et l’intérêt chauffeur, sans e-mail ni secret. Tous les écrans de compte et réponses API sont exclus de l’index et de la publicité. La CSP existante et les canoniques publics restent en place.

## Préproduction

1. Préparer un projet Supabase séparé et appliquer `supabase/migrations/202612110001_accounts.sql` avec un opérateur de base autorisé. Ne pas appliquer la migration en production pendant les essais. Le plan gratuit et la messagerie intégrée conviennent uniquement dans les limites annoncées par le fournisseur. L’envoi intégré est restreint et n’est pas suffisant pour l’ouverture publique. [Limites Auth](https://supabase.com/docs/guides/auth/rate-limits)
2. Garder la confirmation e-mail obligatoire, fixer la longueur minimale à 12 caractères, activer le changement sécurisé de mot de passe et régler la durée JWT à une heure ou moins. Maintenir les restrictions d’inscription, de récupération et de vérification. Tester les limites depuis le point d’entrée Netlify. Les requêtes transitant par la fonction peuvent partager le quota IP de sortie. Avant l’ouverture publique, vérifier la configuration anti-abus avec le fournisseur et mettre en place une limite par IP pour la fonction si les observations et l’offre disponible le nécessitent. [Sessions](https://supabase.com/docs/guides/auth/sessions)
3. Fournir à la fonction `KOUSPAM_AUTH_ORIGIN` (origine HTTPS exacte), `KOUSPAM_SUPABASE_URL` et `KOUSPAM_SUPABASE_PUBLIC_KEY` (clé moderne `sb_publishable_…`). Une clé privilégiée est inutile. Déclarer les deux URL de retour exactes `https://ORIGINE/fr/compte/` et `https://ORIGINE/ht/compte/`. Utiliser un hôte HTTPS stable pour les essais et éviter les règles génériques de redirection.
4. Dans les modèles d’e-mail Supabase, remplacer les liens de confirmation et de récupération par les adresses ci-dessous. Rédiger les messages en français et en créole à partir du choix conservé à l’inscription. Désactiver la réécriture de liens par un outil de suivi d’e-mail. Le code est dans le fragment, que le serveur HTTP ne reçoit pas. L’interface l’efface de la barre d’adresse avant toute action et attend la confirmation explicite de l’utilisateur. [Modèles d’e-mail](https://supabase.com/docs/guides/auth/auth-email-templates)

   - Confirmation. `{{ .RedirectTo }}#mode=email&code={{ .TokenHash }}`
   - Récupération. `{{ .RedirectTo }}#mode=recovery&code={{ .TokenHash }}`

5. Préparer l’expéditeur vérifié et la configuration SMTP autorisée. Mettre à jour les mentions de la vitrine pour décrire la collecte réelle avant l’ouverture des comptes. Tester une inscription complète avec une boîte de réception autorisée, un lien expiré, la récupération et le retrait de session. Mesurer les délais et vérifier la non-divulgation des identifiants dans les journaux. Les tests Chromium utilisent des réponses contrôlées et la migration est exécutée dans PostgreSQL via PGlite, avec un schéma Auth de test.
6. Pour le premier administrateur, créer et confirmer d’abord le compte, puis vérifier l’identité de la personne et noter son UUID depuis la console Auth. Un opérateur SQL autorisé effectue la mise à jour ci-dessous avec cet UUID et le vérifie après exécution. Réserver ce rôle aux personnes autorisées. Exiger un second facteur avant l’ouverture publique de l’administration et valider la politique de retrait/revue des droits. Aucun champ d’inscription ou réglage navigateur ne confère ce rôle.

   ```sql
   update public.kouspam_profiles as profile
      set role = 'admin'
     from auth.users as account
    where profile.user_id = account.id
      and account.id = '<UUID_VÉRIFIÉ>'::uuid
      and account.email_confirmed_at is not null
   returning profile.user_id, profile.role;
   ```

## Vérifier le code

Exécuter `npm run lint`, `npm run format:check`, `npm run build`, `npm run test:accounts` et `npm test`. La suite serveur couvre l’isolation de comptes, les permissions et la révocation ainsi que les conditions de sécurité de la passerelle. Le fournisseur Supabase réel, les e-mails et le déploiement d’un environnement de comptes doivent être vérifiés avec les paramètres de préproduction du propriétaire.

Résultats du 11 décembre 2026. Build, lint et formatage réussis. Six scénarios serveur et PostgreSQL réussis. Chromium a validé 23 cas, dont les nouveaux parcours bilingues de compte avec réponses simulées et les tests de régression AdSense. Cinq cas étaient exclus par profil ou par absence de demande de captures. Aucune ressource AdSense n’a été chargée pendant les parcours de compte testés.
