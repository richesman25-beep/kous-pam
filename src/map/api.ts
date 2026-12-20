import type { ErrorCode } from './copy';
import type { Coordinates } from './geo.mjs';

export type Vehicle = 'car' | 'moto';
export type Endpoint = 'from' | 'to';
export type Place = {
  coords: Coordinates;
  label: string;
  source: 'manual' | 'gps' | 'geonames' | 'geoapify' | 'osm_reference';
};
export type Route = {
  segments: Coordinates[][];
  meters: number;
  seconds: number;
  mode: Vehicle;
  provider: 'valhalla' | 'geoapify';
};
export type Capabilities = {
  routing: boolean;
  moto: boolean;
  geocoding: boolean;
};
export const emptyCapabilities: Capabilities = {
  routing: false,
  moto: false,
  geocoding: false,
};
const errors = new Set<ErrorCode>([
  'invalid',
  'outside',
  'same_point',
  'no_route',
  'timeout',
  'quota',
  'unavailable',
  'not_configured',
  'unsupported_mode',
]);

export class MapError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

export async function mapApi<T>(
  body: object,
  signal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  const timer = window.setTimeout(cancel, 15000);
  try {
    const response = await fetch('/api/cartographie', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (response.status === 429) throw new MapError('quota');
    const value = await response.json();
    if (!response.ok)
      throw new MapError(errors.has(value.error) ? value.error : 'unavailable');
    return value as T;
  } catch (error) {
    if (error instanceof MapError || signal?.aborted) throw error;
    throw new MapError(controller.signal.aborted ? 'timeout' : 'unavailable');
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
