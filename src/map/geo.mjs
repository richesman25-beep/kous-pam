import haiti from './data/haiti.json' with { type: 'json' };

export const haitiBounds = [-74.6, 17.96, -71.56, 20.15];

export function point(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    Math.abs(value[0]) <= 180 &&
    Math.abs(value[1]) <= 90
  );
}

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i];
    const [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) {
      inside = !inside;
    }
  }
  return inside;
}

export function inHaiti(value) {
  if (!point(value)) return false;
  const [west, south, east, north] = haitiBounds;
  const [x, y] = value;
  return (
    x >= west &&
    x <= east &&
    y >= south &&
    y <= north &&
    haiti.some(
      ([outer, ...holes]) =>
        inRing(value, outer) && !holes.some((hole) => inRing(value, hole)),
    )
  );
}

export function withinRoadArea(value) {
  if (inHaiti(value)) return true;
  if (!point(value) || value[0] > -72.15) return false;
  // The simplified shore can cut through mapped roads along the coast.
  // The eastern land border has no allowance, and selected pins use inHaiti.
  const [lon, lat] = value;
  const scale = 111195;
  const longitudeScale = scale * Math.cos((lat * Math.PI) / 180);
  return haiti.some(([ring]) =>
    ring.some(([a, b], index) => {
      const [c, d] = ring[(index + 1) % ring.length];
      if (
        lon < Math.min(a, c) - 0.001 ||
        lon > Math.max(a, c) + 0.001 ||
        lat < Math.min(b, d) - 0.001 ||
        lat > Math.max(b, d) + 0.001
      )
        return false;
      const x = (lon - a) * longitudeScale;
      const y = (lat - b) * scale;
      const dx = (c - a) * longitudeScale;
      const dy = (d - b) * scale;
      const lengthSquared = dx * dx + dy * dy;
      const fraction = lengthSquared
        ? Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared))
        : 0;
      return Math.hypot(x - fraction * dx, y - fraction * dy) <= 100;
    }),
  );
}

// Used for proximity and sanity checks. It is never an itinerary measurement.
export function proximity(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
