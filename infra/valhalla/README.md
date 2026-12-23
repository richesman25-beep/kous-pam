# Relais Valhalla avec budget partagé

Le relais Python 3 utilise la bibliothèque standard et un volume SQLite local. Il peut tourner sur la même VM que Valhalla. Il n’a pas besoin d’une base facturable et ne reçoit pas de données de compte KousPam. Le serveur Valhalla natif doit rester joignable uniquement par la boucle locale du relais.

## Recette et démarrage

1. Démarrer Valhalla sur le port hôte `127.0.0.1:8002` avec le graphe validé. Pour Docker, publier explicitement `127.0.0.1:8002:8002`. Vérifier `/status` uniquement en local.
2. Initialiser la base du quota une seule fois sur un volume qui survit aux redémarrages. Générer un jeton dédié avec un gestionnaire de secrets ou le générateur ci-dessous. Le même secret est utilisé côté relais et côté fonction Netlify. Ne pas le publier dans GitHub ni dans les variables `VITE_*`.

```sh
export KOUSPAM_GUARD_DB="$PWD/map-state/route-quota.sqlite"
export KOUSPAM_GUARD_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
python3 infra/valhalla/guard.py --init-db
python3 infra/valhalla/guard.py
```

Le relais écoute sur `127.0.0.1:8004` et lit `KOUSPAM_ENGINE_PORT` si Valhalla utilise un autre port local. Les valeurs par défaut de `KOUSPAM_GUARD_PER_MINUTE` et `KOUSPAM_GUARD_PER_DAY` sont `12` et `300`. Conserver un seul fichier de quota faisant autorité, sur ce disque local, pour toutes les fonctions Netlify. Ne pas créer un fichier par réplique. Si la VM disparaît, rétablir le volume ou sa sauvegarde avant d’ouvrir un nouveau relais. Si le dernier état du budget est indisponible, une reprise prudente attend la fin de la fenêtre de 24 heures avant de réinitialiser volontairement une allocation.

3. Pour Netlify Dev, conserver la valeur du jeton et démarrer le serveur avec les variables suivantes. Utiliser `http://localhost:8888/fr/carte/` ou `/ht/carte/`. L’activation de la moto dans cette commande est destinée à la recette.

```sh
npm run build
KOUSPAM_MAP_ORIGIN=http://localhost:8888 \
KOUSPAM_VALHALLA_ORIGIN=http://127.0.0.1:8004 \
KOUSPAM_VALHALLA_TOKEN="$KOUSPAM_GUARD_TOKEN" \
KOUSPAM_MAP_LOCAL=1 KOUSPAM_MOTO_ROUTING=1 \
KOUSPAM_MAP_ALLOW_MANAGED_API=0 \
  npx netlify-cli dev --framework '#static' --dir dist --port 8888
```

## Hébergement autorisé

- Installer les deux processus en tant que services avec redémarrage contrôlé. Utiliser un fichier d’environnement de permissions `0600` pour le jeton. Le compte de service doit avoir accès à la base, à son journal et aux fichiers du graphe.
- Mettre un proxy HTTPS avec un certificat reconnu devant le relais. Le pare-feu expose seulement le proxy HTTPS et l’accès opérateur nécessaire. Configurer le proxy pour autoriser uniquement `POST /v1/itinerary` et `POST /v1/reserve`, limiter la taille des requêtes, faire respecter des délais de lecture et ne jamais journaliser les corps ou les jetons. Ne pas publier le port natif ou l’endpoint `/route`.
- Dans Netlify, définir `KOUSPAM_VALHALLA_ORIGIN` à l’origine HTTPS du **relais**, `KOUSPAM_VALHALLA_TOKEN` au secret dédié, `KOUSPAM_MAP_LOCAL=0` et `KOUSPAM_MAP_ALLOW_MANAGED_API=0`. Laisser la configuration et le secret sous les portées souhaitées. Maintenir la moto désactivée pour les utilisateurs publics tant que les tests terrain sont en attente.
- Examiner la consommation à partir des compteurs agrégés et des codes de réponse, sans traces de parcours. Avant une vraie mise en ligne, vérifier dans le déploiement autorisé que l’API publique rend `429` quand le relais est saturé, que le relais sans jeton refuse l’accès, et que l’API Valhalla native reste inaccessible depuis Internet.

## Tests

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests/server -p 'test_valhalla_guard.py' -v
node --test tests/server/maps.test.mjs
```

Les tests couvrent les réservations simultanées par plusieurs appelants, la fenêtre glissante par minute et par jour, la persistance des compteurs entre instances, le refus sans jeton, le budget commun au moteur et à la réservation de secours, ainsi que la panne de stockage. Une limite atteinte n’active aucun appel vers un autre prestataire.
