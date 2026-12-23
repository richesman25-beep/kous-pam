# KousPam · Recette Netlify du lot 3

La recette suit la branche `lot-3-cartographie` dans la PR en brouillon. Le site principal continue de servir le lot 2. La recette utilise la migration de production déjà enregistrée sous `20261221143920_geoapify_quota`. Aucun script de migration n’a été réexécuté sur Supabase. [Demande de revue GitHub](https://github.com/richesman25-beep/kous-pam/pull/1) · [Aperçu Netlify](https://deploy-preview-1--kouspam.netlify.app/fr/carte/)

## Résultats de la passerelle et de la sécurité

| Contrôle                        | Résultat                                                                                                                                                                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Origine de recette et langues   | Pages FR et HT en HTTP 200, directive `noindex` et géolocalisation limitée à la page d’origine                                                                                                                                            |
| Cartographie publique           | Capacités de routage et de géocodage distant désactivées. Demande de trajet anonyme refusée en HTTP 503.                                                                                                                                  |
| Accès au contrôle de recette    | Origine et contexte Netlify vérifiés. Une preuve d’accès incorrecte est refusée en HTTP 404 avant tout appel Supabase.                                                                                                                    |
| Fonction Netlify → RPC Supabase | Jeton de quota valable accepté en HTTP 200. Jeton invalide refusé par Supabase en HTTP 401 et transmis au contrôle comme refus HTTP 403.                                                                                                  |
| Limite Supabase en rafale       | Un refus HTTP 429 avec `Retry-After: 1` sur une rafale de huit appels qui se sont étalés sur plusieurs secondes.                                                                                                                          |
| Limite Netlify                  | Le limiteur `18` par minute et par IP/domaine a produit un HTTP 429 pendant une série de contrôles de capacités. Ces contrôles ne réservent aucun crédit.                                                                                 |
| Plafond de 2 400 crédits        | Le test PostgreSQL isolé accepte jusqu’à 2 400 crédits pondérés sur 24 heures glissantes, puis bloque la réservation suivante. Il vérifie aussi le plafond de 60 demandes sur 60 secondes, le verrou et la persistance après réouverture. |
| Secret côté navigateur          | Aucun jeton ni clé Geoapify trouvé dans les réponses du contrôle ou dans les 13 fichiers JavaScript et CSS publics de l’aperçu. Aucun appel direct du navigateur vers Geoapify ou la RPC Supabase pendant la recette mobile.              |
| Comptes, MFA et RLS             | 29 tests serveur réussis, incluant le rôle de session, le refus d’élévation de privilèges, l’isolation des profils, la révocation, le refus administrateur en AAL1 et l’accès après vérification TOTP.                                    |

Le contrôle Netlify est limité à l’origine de la PR et au contexte `deploy-preview`. L’empreinte de la preuve de recette est la seule donnée liée à cette preuve enregistrée dans Netlify. Le jeton de quota de production est transmis par le client de test à la fonction au moment de la requête, sans être ajouté aux variables du contexte de recette ni au code compilé. La fonction appelle la même RPC que le moteur de routage. Les appels anonymes restent désactivés pendant toute l’opération.

## Six calculs Geoapify approuvés

| Départ    | Destination                        | Voiture                | Moto                   | Géométrie par profil |
| --------- | ---------------------------------- | ---------------------- | ---------------------- | -------------------- |
| Les Cayes | Fort Boudet                        | 1,194 km · 1 min 55 s  | 1,194 km · 1 min 55 s  | 31 sommets           |
| Hinche    | Papaye                             | 4,194 km · 4 min 28 s  | 4,194 km · 4 min 28 s  | 97 sommets           |
| Maïssade  | Grande Savane, piste cartographiée | 4,938 km · 23 min 28 s | 4,938 km · 23 min 28 s | 116 sommets          |

Les six réponses HTTP 200 sont passées par le déploiement Netlify, la réservation réelle dans Supabase, puis le moteur Geoapify. Chaque résultat confirme le profil demandé et comprend la géométrie et les mesures du fournisseur. Les deux profils ont choisi les mêmes trajets sur ces trois paires. Les temps mesurés du contrôle sont compris entre 670 ms et 1 088 ms depuis l’environnement Cloud. Les durées de trajet sont des estimations du moteur. La piste de Grande Savane, en particulier, reste à valider sur le terrain pour chaque véhicule.

Le contrôle initial a enregistré huit réservations internes de test. Les six trajets ont ajouté douze crédits de réserve dans Supabase. PostgreSQL a confirmé six réservations de trajet et 21 crédits dans la fenêtre de 24 heures, dont un crédit de vérification antérieur. Les appels de diagnostic n’ont joint aucun fournisseur facturant des crédits. L’interrupteur `KOUSPAM_RECIPE_ALLOW_MANAGED_API` du seul contexte Deploy Preview a été remis à `0` après les six appels. L’interrupteur public `KOUSPAM_MAP_ALLOW_MANAGED_API` est resté à `0`.

## Android et non-régression

Sur l’aperçu public Netlify, Chromium a reproduit un écran tactile de **384 × 832 px**, format proche du Galaxy A16. La carte mesurait **397 px** de haut et commençait à **198 px** du haut de la page. Le lien **Préparer un trajet** amène directement au formulaire.

Les trois scénarios ont vérifié le recentrage sur les coordonnées injectées, le point bleu, la précision affichée, l’arrêt du suivi, un départ GPS distinct et la sélection d’une destination. Le scénario des Cayes a affiché le cercle de **±24 m**, celui de Hinche **±18 m** en créole et celui de Maïssade **±29 m**. Des tuiles OpenFreeMap réelles se sont chargées. Aucun débordement horizontal, appel direct au fournisseur, appel publicitaire ou erreur JavaScript n’a été observé.

- **43 tests Chromium** réussis, **5 ignorés** selon les conditions préexistantes. Les deux langues et les huit largeurs de la matrice restent couvertes.
- Le test Galaxy A16 a d’abord échoué sur ordinateur lorsque le composant de chargement était remplacé pendant la mesure. Il attend maintenant une dimension stable. La suite complète est passée après cette correction.
- Le panneau de feedback injecté par Netlify recouvrait les 48 derniers pixels du premier écran simulé. La page de carte le masque sur les petites largeurs. La demande de revue GitHub reste disponible pour les commentaires.
- Les parcours d’inscription, confirmation, session, déconnexion, récupération, rôle et MFA sont couverts par les tests automatisés avec réponses Auth simulées et règles PostgreSQL réelles en local. La recette cartographique n’utilise pas les comptes réels. Aucun nouveau compte de production, envoi SMTP ou facteur administrateur n’a été créé pendant cette validation. Une recette complète avec comptes et boîtes dédiés reste nécessaire pour reconfirmer la livraison SMTP réelle.
- L’émulation valide l’affichage et le comportement du navigateur. Le fonctionnement sur le Samsung physique et les mesures GPS hors émulation restent à vérifier.

## Conditions commerciales et décision de lancement

Geoapify publie une offre Free à **3 000 crédits par jour** et **5 requêtes par seconde**, sans carte requise. Sa page tarifaire annonce l’usage commercial en production dans les limites du plan avec attribution. Ses conditions générales mentionnent des restrictions de production et la possibilité de suspension ou de frais de dépassement. KousPam réserve deux crédits par trajet standard à deux points, dont un de marge pour un éventuel supplément de distance, et un par géocodage. Le plafond laisse une marge de **600 crédits** et reste valable pour les usages qui passent par la même RPC. Les appels externes au quota et les changements de barème restent indépendants. [Tarifs](https://www.geoapify.com/pricing/) · [Conditions](https://www.geoapify.com/terms-and-conditions/) · [Barème de routage](https://apidocs.geoapify.com/docs/routing/#pricing)

La recette n’a ajouté aucun abonnement. Avant d’autoriser la mise en production, valider l’accès aux trois repères sur le terrain, effectuer un parcours sur le Galaxy A16 physique, reconfirmer l’envoi SMTP avec un compte de test désigné et obtenir la confirmation écrite des conditions commerciales et de l’absence de frais automatiques. Contrôler également que la même clé est dédiée à KousPam et que tous les appels partagent le quota. La recommandation est de poursuivre la recette et de conserver le routage public désactivé d’ici ces vérifications.
