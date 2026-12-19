"""Regenerate the French/Creole map's country and locality data from open inputs."""
import json
import sys
from pathlib import Path
from zipfile import ZipFile


def main(boundary, geonames):
    output = Path(__file__).resolve().parents[1] / 'src/map/data'
    feature = json.loads(Path(boundary).read_text())['features'][0]
    geometry = feature['geometry']
    if geometry['type'] not in ('Polygon', 'MultiPolygon'):
        raise ValueError('The country boundary must be a polygon or multipolygon')
    polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
    rounded = [[[[round(x, 5), round(y, 5)] for x, y in ring] for ring in polygon] for polygon in polygons]
    (output / 'haiti.json').write_text(json.dumps(rounded, ensure_ascii=False) + '\n')

    with ZipFile(geonames) as archive:
        rows = [line.split('\t') for line in archive.read('HT.txt').decode().splitlines()]
    landmark_codes = {'AIRP', 'AIRF', 'HSP', 'SQR', 'CH', 'FT', 'HSTS', 'MUS', 'MRKT', 'HTL', 'SCH', 'UNIV', 'STDM', 'PRK', 'BLDG', 'PO'}
    places = [row for row in rows if row[8] == 'HT' and (
        row[6] == 'P' and row[7] not in ('PPLQ', 'PPLH') or row[6] == 'S' and row[7] in landmark_codes)]
    places.sort(key=lambda row: (-int(row[14]), row[1], row[0]))
    unique = {}
    for row in places:
        label = 'Maïssade' if row[0] == '3721711' else row[1]
        details = (label, round(float(row[5]), 5), round(float(row[4]), 5), row[10])
        unique.setdefault(details, [*details, 'Mayisad'] if row[0] == '3721711' else list(details))
    data = ',\n'.join('  ' + json.dumps(value, ensure_ascii=False) for value in unique.values())
    (output / 'places.json').write_text('[\n' + data + '\n]\n')


if __name__ == '__main__':
    main(*sys.argv[1:])
