import type { Coordinates } from './geo.mjs';

export type GpsFix = {
  coords: Coordinates;
  accuracy: number;
};

export function gpsZoom(accuracy: number) {
  const zoom = 18 - Math.log2(Math.max(1, accuracy / 12));
  return Math.max(4, accuracy <= 150 ? Math.max(16, zoom) : zoom);
}

export function accuracyRing({ coords, accuracy }: GpsFix): Coordinates[] {
  const radians = Math.PI / 180;
  const latitude = coords[1] * radians;
  const distance = accuracy / 6371000;
  const sinLatitude = Math.sin(latitude);
  const cosLatitude = Math.cos(latitude);
  const sinDistance = Math.sin(distance);
  const cosDistance = Math.cos(distance);
  const ring: Coordinates[] = [];
  for (let index = 0; index <= 64; index++) {
    const bearing = (-(index % 64) * Math.PI) / 32;
    const lat = Math.asin(
      sinLatitude * cosDistance + cosLatitude * sinDistance * Math.cos(bearing),
    );
    const lon = Math.atan2(
      Math.sin(bearing) * sinDistance * cosLatitude,
      cosDistance - sinLatitude * Math.sin(lat),
    );
    ring.push([coords[0] + lon / radians, lat / radians]);
  }
  return ring;
}
