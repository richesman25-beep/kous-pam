import data from './data/places.json';
import type { Place } from './api';
import { inHaiti, proximity, type Coordinates } from './geo.mjs';

const departments: Record<string, string> = {
  '03': 'Nord-Ouest',
  '06': 'Artibonite',
  '07': 'Centre',
  '09': 'Nord',
  '10': 'Nord-Est',
  '11': 'Ouest',
  '12': 'Sud',
  '13': 'Sud-Est',
  '14': 'Grand’Anse',
  '15': 'Nippes',
};
const normalize = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const entries = (data as [string, number, number, string, string?][]).map(
  ([name, lon, lat, dep, alias]) => ({
    name,
    coords: [lon, lat] as Coordinates,
    dep: departments[dep],
    key: normalize(name),
    alternative: alias ? normalize(alias) : '',
  }),
);

function toPlace(entry: (typeof entries)[number]): Place {
  return {
    coords: entry.coords,
    label: entry.dep ? `${entry.name} · ${entry.dep}` : entry.name,
    source: 'geonames',
  };
}

export function localSearch(raw: string): Place[] {
  const q = normalize(raw);
  if (q.length < 2) return [];
  const exact: Place[] = [];
  const prefix: Place[] = [];
  const partial: Place[] = [];
  for (const item of entries) {
    const bucket = [item.key, item.alternative].includes(q)
      ? exact
      : item.key.startsWith(q) || item.alternative.startsWith(q)
        ? prefix
        : item.key.includes(q)
          ? partial
          : null;
    if (bucket && bucket.length < 6 && inHaiti(item.coords))
      bucket.push(toPlace(item));
  }
  return [...exact, ...prefix, ...partial].slice(0, 6);
}

export function localReverse(coords: Coordinates): Place | null {
  let nearest;
  let distance = 350;
  for (const place of entries) {
    if (
      Math.abs(place.coords[0] - coords[0]) > 0.005 ||
      Math.abs(place.coords[1] - coords[1]) > 0.005
    )
      continue;
    const meters = proximity(coords, place.coords);
    if (meters < distance && inHaiti(place.coords)) {
      distance = meters;
      nearest = place;
    }
  }
  return nearest ? toPlace(nearest) : null;
}
