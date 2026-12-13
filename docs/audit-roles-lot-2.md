# Audit du lot 2 · Rôles et sécurité

## Verdict et périmètre

La séparation des rôles a été vérifiée avec trois comptes jetables dans Supabase Auth v2.199.0, PostgREST v16.7 et PostgreSQL 17 locaux. Les tests ont utilisé la passerelle Netlify en mémoire avec le même code serveur et des appels directs aux API locales. Les requêtes publiques Netlify ont été testées sans compte et sans écriture. Aucune promotion, révocation ou modification de données n’a été réalisée dans le projet hébergé. Les parcours d’inscription, de confirmation, de connexion, de déconnexion et de récupération en production ont été confirmés par le propriétaire avant cet audit.

| Cas vérifié                     | Résultat                                                                                                                                                                                                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Session absente en production   | Les actions `profile`, `save`, `driver` et `users` renvoient `401`. Une origine tierce reçoit `403`. Les réponses privées ne sont pas mises en cache.                                                                                                                                                                    |
| Passager                        | Lecture et mise à jour de son profil réussies. Le signalement d’un intérêt chauffeur enregistre la demande et conserve le rôle passager. L’administration est refusée par la passerelle et la RPC directe.                                                                                                               |
| Chauffeur                       | Lecture et mise à jour de son profil réussies. L’appel à la demande chauffeur respecte le rôle existant. L’administration est refusée par les deux voies. Le lot 2 ne prévoit pas d’opération de course.                                                                                                                 |
| Administrateur de test          | La liste est accessible après reconnexion et ne renvoie ni e-mail, ni téléphone, ni jeton. La modification de son profil ne change pas le rôle. Après rétrogradation dans la base, le même jeton ne permet plus d’appeler la RPC d’administration.                                                                       |
| Accès direct à la table         | Lecture, création, modification et suppression rejetées pour chacun des trois rôles applicatifs. Les RPC anonymes et la fonction interne de session sont inaccessibles, et les six vérifications de catalogue sont positives.                                                                                            |
| Élévation et accès intercomptes | Un rôle envoyé à l’inscription, ajouté aux métadonnées Auth, injecté dans une demande de profil ou passé comme paramètre RPC ne confère aucun droit. La passerelle ignore l’identifiant d’un autre compte. Le profil du second compte ne change pas.                                                                     |
| Sessions et jetons              | Cookies `Secure`, `HttpOnly`, `SameSite=Strict`, sans domaine parent. Un jeton associé à une session expirée ou révoquée perd ses droits d’écriture. La lecture avec un jeton révoqué ne renvoie aucune donnée. Les tests SQL vérifient aussi les UUID de session manquants, mal formés ou appartenant à un autre sujet. |
| Premier administrateur          | Le script refuse le UUID par défaut et refuse une seconde création du premier administrateur. Après attribution, les JWT et le jeton de renouvellement émis avant la promotion sont rejetés. Une nouvelle connexion est nécessaire.                                                                                      |

L’administration utilise une RPC avec un contrôle du rôle en base à chaque appel, y compris lorsqu’une requête contourne l’interface. Les fonctions `SECURITY DEFINER` ont un `search_path` vide, les fonctions internes sont dans un schéma privé et les rôles API ne disposent d’aucun accès direct à la table des profils.

## Correction

L’ancienne commande de promotion mettait à jour le rôle sans retirer les sessions préexistantes. Puisque la RPC lit le rôle courant en base, un jeton émis quand le titulaire était passager pouvait bénéficier de la promotion. Le nouveau [script opérateur](../supabase/bootstrap_first_admin.sql) vérifie un compte passager confirmé et actif, refuse une seconde création et supprime les sessions préexistantes dans la même transaction que la promotion. Le test local a vérifié le rejet de l’ancien JWT par PostgREST et celui du jeton de renouvellement par Auth. La migration déjà installée, les formulaires et le fonctionnement actuel des comptes ne nécessitent aucune modification.

## Procédure manuelle du premier administrateur

Le second facteur est désormais implémenté et testé en local dans la branche MFA. La migration et le client MFA doivent d’abord être mis en service. Pour les étapes actuelles, la vérification de l’instance hébergée et le traitement d’un téléphone perdu, suivre le [guide MFA](mfa-administration-lot-2.md).

Aucun travail du lot 3 n’a été effectué.
