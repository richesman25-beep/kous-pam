import { useEffect, useRef, useState } from 'react';
import type { FeatureCollection } from 'geojson';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-csp-worker.js?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Endpoint, Place, Route } from './api';
import type { MapCopy } from './copy';
import { haitiBounds, type Coordinates } from './geo.mjs';
import { accuracyRing, type GpsFix } from './gps';

maplibregl.setWorkerUrl(workerUrl);

type Props = {
  copy: MapCopy;
  places: Record<Endpoint, Place | null>;
  target: Endpoint | null;
  focus: { coords: Coordinates; zoom?: number } | null;
  gpsFix: GpsFix | null;
  route: Route | null;
  setPoint: (kind: Endpoint, coords: Coordinates) => boolean;
};

const emptyFeatures: FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

export default function MapCanvas(props: Props) {
  const { copy: t, places, focus, gpsFix, route } = props;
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
    let loaded = false;
    const deadline = window.setTimeout(() => setState('error'), 10000);
    view.on('load', () => {
      window.clearTimeout(deadline);
      view.addSource('kouspam-gps-accuracy', {
        type: 'geojson',
        data: emptyFeatures,
      });
      view.addLayer({
        id: 'kouspam-gps-area',
        type: 'fill',
        source: 'kouspam-gps-accuracy',
        paint: { 'fill-color': '#247af5', 'fill-opacity': 0.18 },
      });
      view.addLayer({
        id: 'kouspam-gps-outline',
        type: 'line',
        source: 'kouspam-gps-accuracy',
        paint: { 'line-color': '#1962bc', 'line-width': 1.5 },
      });
      view.addSource('kouspam-route', {
        type: 'geojson',
        data: emptyFeatures,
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
      loaded = true;
      setReady(true);
      setState('ready');
    });
    view.on('error', () => {
      if (!loaded) setState('error');
    });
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
    const view = map.current;
    const source = view.getSource<GeoJSONSource>('kouspam-gps-accuracy');
    if (!gpsFix) {
      source?.setData(emptyFeatures);
      return;
    }
    source?.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [accuracyRing(gpsFix)] },
    });
    const dot = document.createElement('div');
    dot.className = 'map-gps-dot';
    dot.setAttribute('role', 'img');
    dot.setAttribute('aria-label', t.gpsPosition);
    const marker = new maplibregl.Marker({ element: dot })
      .setLngLat(gpsFix.coords)
      .addTo(view);
    return () => {
      marker.remove();
    };
  }, [ready, gpsFix, t.gpsPosition]);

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
        : emptyFeatures,
    );
    if (route) {
      const bounds = new maplibregl.LngLatBounds();
      for (const line of route.segments)
        for (const coords of line) bounds.extend(coords);
      map.current.fitBounds(bounds, { padding: 44, maxZoom: 15, duration: 0 });
    }
  }, [ready, route]);

  useEffect(() => {
    const view = map.current;
    if (!ready || !view || !focus) return;
    view.jumpTo({
      center: focus.coords,
      zoom: focus.zoom ?? Math.max(view.getZoom(), 12),
    });
  }, [ready, focus]);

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
