# Lot 2 · Second facteur obligatoire pour l’administration

## Fonctionnement et contrôles

Supabase Auth délivre et vérifie les authentificateurs TOTP. L’interface de compte permet l’inscription d’un authentificateur et la vérification d’un code à six chiffres, en français et en créole haïtien. Le QR est calculé dans le navigateur avec une bibliothèque locale, sur l’écran de configuration uniquement. Sa clé n’est pas écrite dans le stockage du navigateur, les journaux ou les URL. Netlify conserve les jetons d’accès dans son cookie de session HttpOnly, Secure et SameSite=Strict. Les jetons de renouvellement du fournisseur ne sont pas transmis au navigateur. Le parcours passager et chauffeur par mot de passe reste disponible. L’activation du second facteur y reste facultative.

Pour l’administration, la passerelle rejette un jeton AAL1 après vérification de la session par Supabase Auth. L’interface attend également la permission renvoyée par PostgreSQL. La RPC de liste exige un compte administrateur actif, un JWT AAL2, la session correspondante AAL2 et un facteur TOTP vérifié dont l’UUID a été explicitement approuvé pour ce compte. La liste de facteurs approuvés se trouve dans le schéma privé, avec RLS et sans droits pour les rôles API. Un autre facteur, même vérifié, ne donne aucun droit administratif. La suppression d’un facteur approuvé retire immédiatement son autorisation dans la base. Aucune annonce ne charge sur ces interfaces. [TOTP Supabase](https://supabase.com/docs/guides/auth/auth-mfa/totp) · [Offres Supabase](https://supabase.com/pricing)

## Déploiement de production, après autorisation explicite

1. Vérifier l’état de la migration initiale à l’aide de [verify_accounts.sql](../supabase/verify_accounts.sql). Vérifier en lecture seule si un administrateur a déjà été attribué avec `select user_id, role from public.kouspam_profiles where role = 'admin';`. Le déploiement MFA verrouille les administrateurs existants jusqu’à l’approbation de leurs facteurs. Si cette liste contient un compte réel, planifier sa transition avec son titulaire avant d’appliquer la migration.
2. Dans Supabase, vérifier que l’inscription et la vérification **TOTP** sont permises dans les réglages MFA d’Authentication. Utiliser TOTP. Aucun fournisseur SMS ou autre service payant n’est requis par cette implémentation.
3. Dans **Supabase → SQL Editor → New query**, exécuter uniquement la nouvelle migration [202612130001_admin_mfa.sql](../supabase/migrations/202612130001_admin_mfa.sql) une fois. Vérifier la sortie de [verify_admin_mfa.sql](../supabase/verify_admin_mfa.sql). Les trois valeurs doivent être `true`. Laisser la migration initiale en place.
4. Une fois le SQL vérifié et l’ouverture autorisée, fusionner la branche `lot-2-mfa-admin` sur la branche de production GitHub, puis attendre le déploiement Netlify. La configuration utilise les trois variables de compte déjà installées. Tester la connexion passager et chauffeur avant toute promotion réelle.

## Créer le premier administrateur

1. Vérifier indépendamment l’identité de la personne autorisée. Utiliser un compte dédié à l’administration et confirmer son e-mail. Relever le **User UID** dans **Authentication → Users**.
2. À partir du compte encore passager, ouvrir **Compte → Vérification en deux étapes → Configurer un authentificateur**. Scanner le QR sur un appareil de confiance et saisir le code sans partager la clé. Enregistrer ensuite un second authentificateur sur un appareil indépendant avec **Ajouter un authentificateur de secours**. Vérifier les deux avant l’attribution du rôle, et garder le secours disponible séparément.
3. Dans SQL Editor, identifier les UUID des deux facteurs dont le libellé et l’horodatage correspondent aux authentificateurs confirmés par le titulaire. La requête ne lit aucune clé.

   ```sql
   select id, friendly_name, status, factor_type, created_at
   from auth.mfa_factors
   where user_id = '<UUID_DU_COMPTE>'::uuid
     and factor_type = 'totp'
     and status = 'verified'
   order by created_at;
   ```

4. Exécuter [bootstrap_first_admin.sql](../supabase/bootstrap_first_admin.sql) dans un nouvel éditeur SQL. Remplacer `target` et `primary_factor` par les UUID vérifiés. Remplacer `backup_factor := null` par le UUID de secours si disponible. Le script refuse un facteur étranger ou non vérifié, un compte non admissible et un second amorçage. Il révoque les sessions antérieures dans la même transaction.
5. Sur Netlify, reconnecter le compte par mot de passe. La liste administrative doit rester cachée. Dans l’onglet Console du navigateur, sur la page du compte du même site, la requête ci-dessous doit retourner `403` avant vérification MFA. Après saisie du code d’un facteur approuvé, elle doit retourner `200`. Refaire le test après une déconnexion et avec le facteur de secours. Réessayer la requête avec un compte passager ou chauffeur et confirmer le refus.

   ```js
   (
     await fetch('/api/compte', {
       method: 'POST',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ action: 'users' }),
     })
   ).status;
   ```

## Perte d’un téléphone

- Si le facteur de secours fonctionne, s’authentifier avec lui. Contacter l’opérateur du projet par un canal déjà vérifié pour faire retirer le facteur perdu dans Supabase. Contrôler le rejet immédiat du facteur retiré. Ne jamais réutiliser sa clé. La rotation ou le remplacement des UUID approuvés doit être vérifié en dehors de l’application avant l’octroi d’un nouvel accès. Si le téléphone lui-même peut présenter un accès actif, traiter la perte comme un incident de session.
- Si aucun facteur approuvé n’est disponible ou si le téléphone est compromis, vérifier l’identité hors bande et faire exécuter [suspend_admin_mfa.sql](../supabase/suspend_admin_mfa.sql) par un opérateur autorisé. Ce script retire le rôle, efface les approbations et révoque les sessions. Aucun e-mail, mot de passe de secours ou réglage n’accorde une exception à AAL2.
- Après suspension, préparer un nouveau compte dédié et des facteurs neufs. S’il ne reste aucun administrateur, reprendre la procédure du premier compte. Si un autre administrateur reste actif, il peut assurer la continuité et l’attribution d’un nouvel accès fait l’objet d’une décision opérateur distincte. Ne pas réactiver un facteur perdu et ne pas modifier la RPC pour forcer un accès.

## Vérifications

Supabase Auth v2.199.0, PostgreSQL 17 et PostgREST v16.7 ont été utilisés en local avec une boîte e-mail de test. Le test couvre l’inscription TOTP, le refus du code erroné et d’un facteur d’un autre compte, l’élévation réelle du cookie vers AAL2, le refus de l’accès par mot de passe ou par facteur AAL2 non approuvé, l’accès avec le facteur principal ou le secours, le rejet du jeton AAL1 antérieur et la perte d’accès immédiate après retrait du facteur. Les parcours passager et chauffeur ainsi que la migration initiale et la nouvelle migration ont été exécutés en local. Le projet hébergé et le déploiement Netlify de production n’ont pas été modifiés dans cette phase.

Le test local de récupération a également exécuté le script de suspension. Le rôle, les approbations et les sessions ont été retirés. L’ancien authentificateur, même encore utilisable pour renforcer une session ordinaire, ne pouvait plus accéder à l’administration. Le build, le lint, le formatage et les suites serveur et PostgreSQL ont réussi. Chromium a validé 27 cas, dont le verrouillage de l’administration et le QR local en créole. Cinq cas étaient exclus par profil ou par absence de demande de captures.

## Validation sur Supabase et dans l’aperçu privé

La migration MFA est installée sur le projet hébergé. La procédure opérateur a créé le premier administrateur à partir du compte dédié existant, après vérification de son facteur TOTP principal. Les contrôles en lecture seule ont confirmé l’existence d’un seul administrateur, l’approbation du facteur vérifié, la révocation des anciennes sessions et l’isolation du registre privé. Le script permet un démarrage avec un seul facteur approuvé. La procédure de suspension reste applicable en cas de perte de ce facteur.

Dans l’aperçu, le panneau de sécurité s’ouvre automatiquement après rechargement si l’inscription du premier facteur est en attente. Le serveur renvoie uniquement son identifiant au compte authentifié, et la clé reste absente de la réponse de profil. Les tests Chromium sur ordinateur et mobile couvrent l’affichage du QR, la reprise après rechargement et la vérification. Les tests de la passerelle vérifient qu’une session par mot de passe ne peut pas substituer un facteur en attente à un facteur déjà vérifié.

Le titulaire a validé le parcours complet sur Android dans l’aperçu privé après la promotion. Les journaux hébergés du 19 décembre 2026 confirment la vérification TOTP et la réponse HTTP `200` de `kouspam_admin_users`. Le contrôle en base confirme une session active au niveau AAL2 rattachée au facteur approuvé.

## Clôture sur Netlify

La fusion `508ac73` a été publiée sur `main` sans conflit. Le JavaScript de compte distribué par Netlify correspond octet pour octet à celui de la compilation locale de ce commit. La migration MFA et le rôle de l’administrateur existant ont été vérifiés en lecture seule. Aucun script de migration ou de création d’administrateur n’a été relancé.

- La compilation, le lint, le formatage, 16 tests serveur et PostgreSQL et 27 tests Chromium ont réussi avant la publication. Cinq cas dépendant du profil ou de la capture étaient exclus.
- Sur Netlify, l’inscription de recette a produit un e-mail reçu et confirmé. La connexion, le profil et la déconnexion ont réussi pour les rôles passager et chauffeur. Les deux rôles ont reçu `403` sur la liste administrative et les requêtes anonymes ont reçu `401`. La demande chauffeur n’a pas modifié le rôle passager. Le compte et la boîte de recette ont été supprimés après les tests.
- Le titulaire a confirmé sur Android que la liste est inaccessible avant le TOTP et s’ouvre après sa validation sur le site public. Les protections de la passerelle et de PostgreSQL ont également été testées avant déploiement. Le journal Supabase consulté ne contenait pas encore d’événement TOTP supplémentaire pour le test sur le site public.
- Les 25 tests Chromium exécutés contre Netlify ont réussi, avec cinq cas exclus et l’accessibilité mesurée séparément. La vérification a couvert la résolution de 320 à 1920 pixels, les textes français et créoles, les images, la navigation, les règles de référencement et l’absence de requêtes AdSense. Le contrôle du rendu attend désormais la stabilisation de la mise en page après un redimensionnement.
- Le contrôle de contraste a relevé un écart dans l’iframe du badge hébergeur. Les vérifications automatisées WCAG A et AA de l’interface KousPam, hors de cette iframe, n’ont relevé aucun écart sur les pages d’accueil testées.
