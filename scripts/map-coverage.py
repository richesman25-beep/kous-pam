"""Bounded interoperability run against the public OSM services. QA only."""
import csv
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from zipfile import ZipFile

CASES = (
    ('3718426', '6201211', '3728302', '3723440'),  # Port-au-Prince
    ('3723841', '3722237', '3719310', '3716663'),  # Hinche
    ('3721711', '3718000', '3724399', '3723841'),  # Maïssade
    ('3728474', '10285850', '3723428', '3720854'),  # Cap-Haïtien
    ('3728097', '11439116', '3724847', '3716403'),  # Les Cayes
    ('3723779', '10174827', '3730640', '3728093'),  # Jacmel
    ('3724696', '3722242', '3724878', '3718457'),  # Gonaïves
    ('3720811', '3727124', '3724783', '3715941'),  # Mirebalais
)
HEADERS = {'User-Agent': 'KousPam/0.3 geographic QA (+https://kouspam.netlify.app/fr/)',
           'Accept': 'application/json'}


def get(url, parameters):
    start = time.monotonic()
    try:
        with urllib.request.urlopen(urllib.request.Request(
                url + '?' + urllib.parse.urlencode(parameters), headers=HEADERS), timeout=14) as response:
            return response.status, json.load(response), round((time.monotonic() - start) * 1000)
    except urllib.error.HTTPError as exc:
        try:
            payload = json.load(exc)
        except (ValueError, TypeError):
            payload = {}
        return exc.code, payload, round((time.monotonic() - start) * 1000)
    except (OSError, ValueError) as exc:
        return 0, {'error': type(exc).__name__}, round((time.monotonic() - start) * 1000)


def measure(service, mode, a, b):
    if service == 'Valhalla':
        shape_request = {'locations': [{'lon': p[0], 'lat': p[1], 'search_cutoff': 180} for p in (a, b)],
                         'costing': mode, 'units': 'kilometers', 'shape_format': 'polyline6'}
        status, payload, ms = get('https://valhalla1.openstreetmap.de/route', {'json': json.dumps(shape_request, separators=(',', ':'))})
        trip = payload.get('trip', {})
        summary = trip.get('summary', {})
        shape = (trip.get('legs') or [{}])[0].get('shape', {})
        geometry = sum(ord(character) < 95 for character in shape) // 2 if isinstance(shape, str) else len(shape.get('coordinates', []))
        return status, summary.get('length'), summary.get('time'), geometry, ms, payload.get('error_code', payload.get('error', ''))
    pair = ';'.join(','.join(map(str, p)) for p in (a, b))
    status, payload, ms = get('https://routing.openstreetmap.de/routed-car/route/v1/driving/' + pair,
                              {'overview': 'full', 'geometries': 'geojson', 'radiuses': '180;180'})
    result = (payload.get('routes') or [{}])[0]
    distance = result.get('distance')
    return status, round(distance / 1000, 3) if distance is not None else None, result.get('duration'), len(result.get('geometry', {}).get('coordinates', [])), ms, '' if result else payload.get('code', payload.get('error', ''))


def main():
    with ZipFile(sys.argv[1]) as archive:
        rows = {row[0]: row for row in (line.split('\t') for line in archive.read('HT.txt').decode().splitlines())}
    writer = csv.writer(sys.stdout, lineterminator='\n')
    writer.writerow(['fournisseur', 'profil', 'usage', 'origine_id', 'origine', 'destination_id', 'destination',
                     'origine_lon_lat', 'destination_lon_lat', 'http', 'km', 's', 'sommets', 'ms', 'erreur'])
    for ids in CASES:
        origin, *destinations = [rows[identifier] for identifier in ids]
        for usage, destination in zip(('court', 'peripherie', 'intercommunal'), destinations):
            a, b = [(float(row[5]), float(row[4])) for row in (origin, destination)]
            for service, mode in [('OSRM', 'car'), ('Valhalla', 'auto'), ('Valhalla', 'motorcycle')]:
                status, km, duration, points, ms, error = measure(service, mode, a, b)
                writer.writerow([service, mode, usage, origin[0], origin[1], destination[0], destination[1],
                                 ' '.join(map(str, a)), ' '.join(map(str, b)), status, km, duration, points, ms, error])
                sys.stdout.flush()
                if status in (403, 429):
                    raise SystemExit('QA stopped at a provider access limit.')
                time.sleep(1.1)


if __name__ == '__main__':
    main()
