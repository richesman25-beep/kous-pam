import { useEffect, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-csp-worker.js?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Endpoint, Place, Route } from './api';
import type { MapCopy } from './copy';
import { haitiBounds, type Coordinates } from './geo.mjs';

maplibregl.setWorkerUrl(workerUrl);

type Props = {
  copy: MapCopy;
  places: Record<Endpoint, Place | null>;
  target: Endpoint | null;
  focus: { coords: Coordinates } | null;
  route: Route | null;
  setPoint: (kind: Endpoint, coords: Coordinates) => boolean;
};

const layers = {
  type: 'FeatureCollection',
  features: [],
} as const;

export default function MapCanvas(props: Props) {
  const { copy: t, places, focus, route } = props;
  const host = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  const map = useRef<maplibregl.Map | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    live.current = props;
  }, [props]);

  useEffect(() => {
    if (!host.current) return;
    let instance;
    try {
      const [west, south, east, north] = haitiBounds;
      instance = new maplibregl.Map({
        container: host.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        bounds: [
          [west, south],
          [east, north],
        ],
        fitBoundsOptions: { padding: 20 },
        maxBounds: [
          [-75.3, 17.4],
          [-70.8, 20.8],
        ],
        maxZoom: 18,
        attributionControl: { compact: true },
        locale: {
          'Map.Title': live.current.copy.map,
          'AttributionControl.ToggleAttribution': live.current.copy.attribution,
        },
        scrollZoom: false,
        dragRotate: false,
        pitchWithRotate: false,
        renderWorldCopies: false,
      });
    } catch {
      setState('error');
      return;
    }
    const view = instance;
    map.current = view;
    const deadline = window.setTimeout(() => setState('error'), 10000);
    view.on('load', () => {
      window.clearTimeout(deadline);
      view.addSource('kouspam-route', {
        type: 'geojson',
        data: { ...layers, features: [] },
      });
      view.addLayer({
        id: 'kouspam-route-outline',
        type: 'line',
        source: 'kouspam-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#fff', 'line-width': 8 },
      });
      view.addLayer({
        id: 'kouspam-route-line',
        type: 'line',
        source: 'kouspam-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#008c45', 'line-width': 5 },
      });
      setReady(true);
      setState('ready');
    });
    view.on('error', () => setState('error'));
    view.on('click', ({ lngLat }) => {
      const { target, setPoint } = live.current;
      if (target) setPoint(target, [lngLat.lng, lngLat.lat]);
    });
    return () => {
      window.clearTimeout(deadline);
      map.current = null;
      view.remove();
    };
  }, [attempt]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const view = map.current;
    const markers: maplibregl.Marker[] = [];
    for (const kind of ['from', 'to'] as const) {
      const place = places[kind];
      if (!place) continue;
      const element = document.createElement('div');
      element.className = `map-pin map-pin--${kind}`;
      element.textContent = kind === 'from' ? 'A' : 'B';
      element.setAttribute('aria-label', kind === 'from' ? t.start : t.end);
      element.setAttribute('role', 'img');
      const marker = new maplibregl.Marker({
        element,
        draggable: true,
        anchor: 'bottom',
      })
        .setLngLat(place.coords)
        .addTo(view);
      marker.on('dragend', () => {
        const { lng, lat } = marker.getLngLat();
        if (!live.current.setPoint(kind, [lng, lat]))
          marker.setLngLat(place.coords);
      });
      markers.push(marker);
    }
    return () => markers.forEach((marker) => marker.remove());
  }, [ready, places, t.start, t.end]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const source = map.current.getSource<GeoJSONSource>('kouspam-route');
    source?.setData(
      route
        ? {
            type: 'Feature',
            properties: {},
            geometry: { type: 'MultiLineString', coordinates: route.segments },
          }
        : { ...layers, features: [] },
    );
    if (route) {
      const bounds = new maplibregl.LngLatBounds();
      for (const line of route.segments)
        for (const coords of line) bounds.extend(coords);
      map.current.fitBounds(bounds, { padding: 44, maxZoom: 15, duration: 0 });
    } else if (focus) {
      map.current.jumpTo({
        center: focus.coords,
        zoom: Math.max(map.current.getZoom(), 12),
      });
    }
  }, [ready, route, focus]);

  return (
    <div className="map-canvas">
      <div className="map-view" ref={host} aria-label={t.map} role="region" />
      {state !== 'ready' && (
        <div className="map-layer-status">
          <p role="status">{state === 'loading' ? t.mapLoading : t.mapError}</p>
          {state === 'error' && (
            <button
              type="button"
              className="map-button"
              onClick={() => {
                setReady(false);
                setState('loading');
                setAttempt((value) => value + 1);
              }}
            >
              {t.retryMap}
            </button>
          )}
        </div>
      )}
      {ready && map.current && (
        <div className="map-tools">
          <button
            type="button"
            aria-label={t.zoomIn}
            onClick={() => map.current?.zoomIn()}
          >
            +
          </button>
          <button
            type="button"
            aria-label={t.zoomOut}
            onClick={() => map.current?.zoomOut()}
          >
            −
          </button>
          {props.target && (
            <button
              type="button"
              className="map-center-choice"
              onClick={() => {
                const center = map.current?.getCenter();
                if (center && props.target)
                  props.setPoint(props.target, [center.lng, center.lat]);
              }}
            >
              {t.crosshair}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
