# Lot 3 · Geoapify pour le routage en Haïti

Geoapify est le moteur par défaut sur la branche `lot-3-cartographie`. Il calcule des itinéraires pour voiture (`drive`) et moto (`motorcycle`). MapLibre et OpenFreeMap fournissent le fond de carte. GeoNames fournit les repères hors appel distant. Valhalla peut être configuré séparément avec son propre relais. La vitrine, les comptes, le MFA, les versions française et créole et la préparation AdSense conservent leurs parcours.

## Offre gratuite et conditions

L’offre Free indique **3 000 crédits par jour**, jusqu’à **5 requêtes par seconde**, sans carte bancaire ni SLA. La page de tarifs autorise l’usage commercial, y compris en production sous les limites du plan et avec attribution. Les conditions générales demandent de les contacter pour les restrictions de production. Elles réservent aussi la possibilité de suspendre le service ou d’appliquer des frais de dépassement. Il faut une confirmation écrite du périmètre commercial KousPam et de l’absence de frais automatiques avant de rendre le service public. L’attribution visible près de la carte cite Geoapify et OpenStreetMap. [Tarifs et attribution](https://www.geoapify.com/pricing/) · [Conditions générales](https://www.geoapify.com/terms-and-conditions/)

Geoapify facture un crédit par paire de points pour un trajet standard et un crédit supplémentaire par tranche complète de 500 km de route. Les options facturables et les points intermédiaires ne sont pas envoyés. La recherche et le géocodage inverse consomment chacun un crédit par appel simple. [Calcul des crédits de routage](https://apidocs.geoapify.com/docs/routing/#pricing) · [Géocodage](https://apidocs.geoapify.com/docs/geocoding/forward/) · [Calcul des crédits par API](https://www.geoapify.com/pricing-details/)

## Plafond et sécurité

- PostgreSQL accorde au maximum **2 400 crédits sur 24 heures glissantes**, **60 requêtes sur 60 secondes** et **4 requêtes sur une seconde**. Toutes les fonctions utilisant la même base partagent le verrou de transaction et le registre. La marge quotidienne est de 600 crédits par rapport au plan.
- La réservation est préalable à l’appel. Le SQL fixe le poids à **1** pour chaque géocodage et **2** pour un trajet standard à deux points. Le deuxième crédit est une provision pour un éventuel bloc de 500 km. Le compteur exprime des crédits **réservés**, distincts du relevé fournisseur. Un appel interrompu, refusé ou ambigu garde sa réservation. L’ajout d’un service facturable exige une révision du barème.
- Le plafond couvre les requêtes de cette passerelle. Une clé utilisée dans un autre site, un autre projet du même compte ou une autre passerelle fausse l’enveloppe globale. Pour exploiter le cap, affecter une clé dédiée à KousPam, partager la même instance de quota pour tous les déploiements actifs qui l’utilisent et vérifier le tableau des consommations Geoapify. La provision couvre une réponse jusqu’à moins de 1 000 km. Geoapify ne publie pas de paramètre de limite de distance préfacturation sur cette interface. Les trajets de recette les plus longs sont inférieurs à 26 km.
- L’API n’appelle pas Geoapify si le quota manque, échoue ou renvoie une réponse invalide. Un quota atteint renvoie HTTP `429` avec `Retry-After`; aucune relance ni aucun autre moteur à la suite de ce refus. En complément, la fonction Netlify fixe **18 requêtes par IP et domaine par minute**.
- Les deux tables privées ont RLS et la révocation des droits API. La seule RPC de réservation exécutable par `anon` exige un jeton aléatoire indépendant. Seule son empreinte est conservée. Le serveur valide le type d’opération et le SQL choisit lui-même le poids. La clé publishable Supabase sert uniquement au transport vers la RPC. La clé Geoapify et le jeton du quota restent dans les variables serveur. Aucun cookie, profil de compte ou nom d’utilisateur n’est envoyé au fournisseur.
- La RPC conserve uniquement le type d’appel et la date de réservation, puis purge les entrées de plus de 24 heures au prochain appel autorisé. La géolocalisation reste soumise à l’accord du navigateur. Les points nécessaires sont transmis à Geoapify seulement lors d’un calcul ou d’une recherche distante. Les réponses KousPam sont privées et sans cache. Les géométries invalides, déplacées ou incohérentes et les profils non concordants sont refusés.

## Configuration après validation

La migration [202612200001_geoapify_quota.sql](../supabase/migrations/202612200001_geoapify_quota.sql) suit les migrations existantes du lot 2. Elle ne crée aucun secret, profil ou droit administrateur. Exécuter d’abord la migration sur une instance de recette autorisée. En production, attendre l’autorisation avant toute migration ou activation.

Générer 32 octets aléatoires et les encoder en **64 chiffres hexadécimaux minuscules** dans un gestionnaire de secrets ou sur une machine d’administration sûre. Calculer le SHA-256 du **texte de 64 caractères**. Dans le SQL Editor, remplacer le texte entre chevrons par l’empreinte en hexadécimal. Conserver le jeton brut uniquement dans le secret Netlify `KOUSPAM_GEOAPIFY_QUOTA_TOKEN`.

```sql
insert into kouspam_private.geoapify_quota_config
  (singleton, gate_digest, daily_credit_limit)
values (true, decode('<empreinte_sha256_hex>', 'hex'), 2400)
on conflict (singleton) do update
set gate_digest = excluded.gate_digest,
    daily_credit_limit = excluded.daily_credit_limit;
```

| Variable serveur                                      | Configuration                                                               |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| `KOUSPAM_MAP_ORIGIN`                                  | Origine HTTPS exacte du déploiement, sans chemin.                           |
| `KOUSPAM_MAP_ROUTER`                                  | `geoapify` par défaut.                                                      |
| `KOUSPAM_MAP_ALLOW_MANAGED_API`                       | Laisser à `0` jusqu’à la validation. Passer à `1` sur le contexte autorisé. |
| `KOUSPAM_GEOAPIFY_KEY`                                | Clé Geoapify déjà enregistrée, portée Functions.                            |
| `KOUSPAM_GEOAPIFY_QUOTA_URL`                          | Origine HTTPS du projet Supabase auquel appartient le registre.             |
| `KOUSPAM_GEOAPIFY_QUOTA_PUBLIC_KEY`                   | Valeur `sb_publishable_…` du même projet Supabase.                          |
| `KOUSPAM_GEOAPIFY_QUOTA_TOKEN`                        | Jeton hexadécimal brut, secret de la fonction serveur.                      |
| `KOUSPAM_MOTO_ROUTING`                                | `1` en recette. Activer en production après validation terrain.             |
| `KOUSPAM_MAP_LOCAL`                                   | `0` sur Netlify.                                                            |
| `KOUSPAM_VALHALLA_ORIGIN` et `KOUSPAM_VALHALLA_TOKEN` | Facultatifs, vides sans relais Valhalla.                                    |

Pour vérifier la configuration côté SQL sans lire l’empreinte ni créer de réservation, exécuter sous le rôle d’administration de la base.

```sql
select
  (select daily_credit_limit
   from kouspam_private.geoapify_quota_config where singleton) as cap,
  has_function_privilege('anon', 'public.kouspam_reserve_geoapify(text,text)', 'EXECUTE') as rpc_anon,
  not has_function_privilege('authenticated', 'public.kouspam_reserve_geoapify(text,text)', 'EXECUTE') as rpc_authenticated_bloquee,
  not has_table_privilege('anon', 'kouspam_private.geoapify_credit_reservations', 'SELECT') as registre_prive;
```

Les valeurs attendues sont `2400`, `true`, `true` et `true`. Pour la recette de déploiement, vérifier un itinéraire puis incrémenter le relevé attendu d’une réservation de deux crédits dans la base. Comparer la consommation au tableau Geoapify. En cas de besoin, suspendre les appels avec `KOUSPAM_MAP_ALLOW_MANAGED_API=0`.

## Coûts

Hypothèse sur 30 jours, quatre sessions de carte par utilisateur actif, avec trois géocodages et deux trajets par session. Les requêtes GeoNames locales réduisent la consommation réelle. Le plafond s’applique en période de pointe même si la moyenne du tableau est faible.

| Utilisateurs actifs par mois | Moyenne de crédits fournisseur par jour | Moyenne de crédits réservés par jour | Conséquence au plafond                                                       |
| ---------------------------: | --------------------------------------: | -----------------------------------: | ---------------------------------------------------------------------------- |
|                          100 |                                      67 |                                   94 | Compatible avec le plan Free si les conditions d’exploitation sont réunies.  |
|                        1 000 |                                     667 |                                  934 | Compatible en moyenne. Une pointe peut déclencher le plafond.                |
|                       10 000 |                                   6 667 |                                9 334 | Le plafond stoppe les appels. Aucun passage automatique à une offre payante. |

Le plan Geoapify à 10 000 crédits par jour est affiché à 59 $ US par mois comme référence et n’a pas été souscrit. Les crédits de requêtes et de trafic Netlify et les limites de capacité Supabase sont indépendants. [Offres Geoapify](https://www.geoapify.com/pricing/) · [Plans Netlify](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) · [Offres Supabase](https://supabase.com/pricing)

## Résultats géographiques du 20 décembre 2026

Les mesures passent par `handleMaps`, le quota SQL exécuté dans un PostgreSQL isolé avec PGlite et l’API Geoapify réelle. Elles couvrent un trajet court, un trajet périphérique ou rural et un trajet intercommunal par zone. Les deux profils ont reçu un calcul distinct. Sur **54 demandes**, **48 géométries ont été acceptées**. Les 48 demandes initiales ont produit 42 trajets. Les six demandes sur les trois repères corrigés ont chacune produit un trajet. [Données d’essai et temps de réponse](lot-3-geoapify-routage.csv)

| Zone           | Court           | Périphérie ou rural, repère retenu si nécessaire | Intercommunal | Voiture et moto |
| -------------- | --------------- | ------------------------------------------------ | ------------- | --------------- |
| Port-au-Prince | Poste Marchand  | Carrefour Feuilles                               | Kenscoff      | 6 trajets       |
| Hinche         | Les Lattes      | Papaye                                           | Thomonde      | 6 trajets       |
| Maïssade       | Rincon          | Grande Savane, piste cartographiée               | Hinche        | 6 trajets       |
| Cap-Haïtien    | Mont Joli       | Labadie, chemin de Fort Belly                    | Milot         | 6 trajets       |
| Les Cayes      | Fort Boudet     | Gelée                                            | Torbeck       | 6 trajets       |
| Jacmel         | Place de Jacmel | Bassin Bleu, bureau d’information                | Cayes-Jacmel  | 6 trajets       |
| Gonaïves       | Les Dattes      | Gâteau Morne Blanc                               | L’Estère      | 6 trajets       |
| Mirebalais     | Croix Martyrs   | Gilbert                                          | Ville Bonheur | 6 trajets       |

Les repères de remplacement sont proposés à côté des localités et l’utilisateur choisit le point. Les distances obtenues en voiture et en moto sont de **4,938 km** pour la piste de Grande Savane, **9,811 km** pour le chemin de Fort Belly et **7,991 km** pour le bureau d’information de Bassin Bleu. Les anciens points de Grande Savane et Bassin Bleu ne donnaient aucune géométrie admissible. Pour Labadie, le fournisseur a signalé l’absence de voie utilisable près du point. Les six cas affichent le même message d’absence d’itinéraire. Les points et les erreurs ne suffisent pas à conclure qu’une route physique manque. [Repères et sources OpenStreetMap](lot-3-reperes-routiers.csv)

Entre Port-au-Prince et Kenscoff, les géométries donnent **20,459 km** en voiture et **24,244 km** en moto. Entre Cap-Haïtien et Milot, elles donnent **19,336 km** et **19,109 km**. Le géocodage direct de Hinche a retourné un résultat haïtien, et le géocodage inverse du point a retourné trois résultats proches.

## Tests, aperçu et étapes avant production

- Compilation TypeScript et build Vite réussis. ESLint et Prettier réussis. L’avertissement Vite sur le bloc MapLibre existant demeure. Il est chargé à l’approche de la carte et représente environ 275 Ko transférés en gzip, hors tuiles.
- **26 tests serveur et PostgreSQL** réussis, dont le refus d’accès au registre, la réservation pondérée et persistante, les limites globales, le blocage sur erreur de quota et la conservation du profil du moteur. **5 tests Python** du relais Valhalla facultatif réussis.
- **39 tests Chromium** réussis, **5 ignorés** par la configuration existante. Les vérifications incluent les huit largeurs entre 320 et 1 920 px, GPS précis ou imprécis, refus GPS, quota, réseau lent, recalcul à la destination, absence de route, français, créole, comptes, MFA, SEO et chargement sans publicité.
- Deux essais supplémentaires dans Chromium ont combiné le fond vectoriel réel et Geoapify sur l’aperçu. À **1 440 px**, le calcul en voiture et le déplacement du marqueur ont déclenché deux calculs valides. À **390 px**, le trajet moto et les tuiles se sont affichés avec 180 ms de latence et un débit descendant de 1,6 Mbit/s simulés. Les deux pages ont affiché leurs marqueurs sans débordement, sans erreur CSP et sans requête publicitaire. Le scénario complet, qui inclut les saisies de coordonnées et les tuiles, a pris environ 4,1 s sur ordinateur et 12,4 s sur mobile ralenti.
- Les 48 réponses acceptées mesurent **351 ms en médiane** et **474 ms au 95e centile**, depuis l’environnement Cloud, quota SQL local et validation de géométrie compris. Les mesures excluent le délai du réseau mobile de l’utilisateur. Les résultats ne constituent pas des mesures Core Web Vitals sur le terrain.
- L’aperçu privé Cloud sert les deux langues, le fond OpenFreeMap et de vrais trajets Geoapify. La RPC utilise le même SQL contre un registre PostgreSQL local et persistant. Le Supabase de production n’a pas été utilisé pour la recette. L’aperçu exige le compte ChatGPT propriétaire et peut demander un redémarrage après mise en veille de l’environnement. [Carte française](https://b8484140ca248191846ae0cd4167623a--3000--preview.chatgpt.site/fr/carte/) · [Carte en créole](https://b8484140ca248191846ae0cd4167623a--3000--preview.chatgpt.site/ht/carte/)

Avant toute mise en production, confirmer les conditions commerciales et l’absence de frais automatiques, vérifier les permissions et le passage Netlify → PostgREST sur le projet autorisé, puis contrôler les trois nouveaux repères sur le terrain. Faire une recette Android sur réseau haïtien avec GPS autorisé et refusé. Vérifier la praticabilité en moto et voiture, l’accès exact et les temps observés. Le calcul dépend des données OpenStreetMap et ne fournit pas d’information en direct sur la circulation ou l’état des voies. Le lot 3 reste sur sa branche dédiée.
