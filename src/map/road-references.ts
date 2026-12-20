import type { Place } from './api';

const references: Array<Place & { creole: string; queries: string[] }> = [
  {
    label: 'Grande Savane · piste cartographiée',
    coords: [-72.151503, 19.165144],
    source: 'osm_reference',
    creole: 'Grande Savane · chemen ki sou kat la',
    queries: ['grande savane', 'savane grande', 'grande savane maissade'],
  },
  {
    label: 'Labadie · Chemin de Fort Belly',
    coords: [-72.244497, 19.779174],
    source: 'osm_reference',
    creole: 'Labadie · Chemin de Fort Belly',
    queries: [
      'labadie',
      'labadee',
      'labadie cap haitien',
      'chemin de fort belly',
    ],
  },
  {
    label: 'Bassin Bleu · bureau d’information',
    coords: [-72.583749, 18.2380217],
    source: 'osm_reference',
    creole: 'Bassin Bleu · biwo enfòmasyon',
    queries: ['bassin bleu', 'bassin bleu jacmel', 'basen ble'],
  },
];

export function roadReferences(query: string, language: string): Place[] {
  const normalized = query
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (normalized.length < 4) return [];
  return references
    .filter(({ queries }) =>
      queries.some((name) => name.startsWith(normalized)),
    )
    .map(({ label, creole, coords, source }) => ({
      label: language === 'ht' ? creole : label,
      coords,
      source,
    }));
}
