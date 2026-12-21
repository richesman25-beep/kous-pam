import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import type { Language } from '../content';
import '../styles.css';
import './styles.css';
import {
  emptyCapabilities,
  mapApi,
  MapError,
  type Capabilities,
  type Endpoint,
  type Place,
  type Route,
  type Vehicle,
} from './api';
import { mapCopy, type ErrorCode, type MapCopy } from './copy';
import { inHaiti, type Coordinates } from './geo.mjs';
import { gpsZoom, type GpsFix } from './gps';
import { PlaceField } from './PlaceField';

const MapCanvas = lazy(() => import('./MapCanvas'));
const names = {
  valhalla: 'Valhalla · OpenStreetMap',
  geoapify: 'Geoapify · OpenStreetMap',
};
type GpsStatus = keyof Pick<
  MapCopy,
  | 'gpsWorking'
  | 'gpsDenied'
  | 'gpsUnavailable'
  | 'gpsTimeout'
  | 'gpsWeak'
  | 'gpsOutside'
>;
type GpsIntent = 'center' | 'departure';
type GpsWatch = { id: number | null; intent: GpsIntent | null };
type Result =
  | { key: string; route: Route; error?: never }
  | { key: string; error: ErrorCode; route?: never };

function MapPage({ language }: { language: Language }) {
  const t = mapCopy[language];
  const [places, setPlaces] = useState<Record<Endpoint, Place | null>>({
    from: null,
    to: null,
  });
  const [target, setTarget] = useState<Endpoint | null>(null);
  const [focus, setFocus] = useState<{
    coords: Coordinates;
    zoom?: number;
  } | null>(null);
  const [vehicle, setVehicle] = useState<Vehicle>('car');
  const [capability, setCapability] = useState<Capabilities | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [pointError, setPointError] = useState<ErrorCode | null>(null);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus | null>(null);
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const [gpsActive, setGpsActive] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const gpsWatch = useRef<GpsWatch | null>(null);
  const mapSection = useRef<HTMLElement>(null);
  const from = places.from?.coords;
  const to = places.to?.coords;
  const routeKey = JSON.stringify([from, to, vehicle, attempt]);
  const current = result?.key === routeKey ? result : null;

  const releaseGps = useCallback(() => {
    const watch = gpsWatch.current;
    gpsWatch.current = null;
    if (watch?.id != null) navigator.geolocation.clearWatch(watch.id);
  }, []);

  const stopGps = useCallback(() => {
    releaseGps();
    setGpsActive(false);
    setGpsFix(null);
    setGpsStatus(null);
  }, [releaseGps]);

  useEffect(() => {
    window.addEventListener('pagehide', stopGps);
    return () => {
      window.removeEventListener('pagehide', stopGps);
      releaseGps();
    };
  }, [releaseGps, stopGps]);

  useEffect(() => {
    const controller = new AbortController();
    void mapApi<Capabilities>({ action: 'capabilities' }, controller.signal)
      .then(setCapability)
      .catch(() => {
        if (!controller.signal.aborted) setCapability(emptyCapabilities);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!mapSection.current || showMap) return;
    if (!('IntersectionObserver' in window)) {
      setShowMap(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setShowMap(true);
      },
      { rootMargin: '160px' },
    );
    observer.observe(mapSection.current);
    return () => observer.disconnect();
  }, [showMap]);

  useEffect(() => {
    if (!from || !to || !attempt) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void mapApi<Route>(
        { action: 'route', from, to, mode: vehicle },
        controller.signal,
      )
        .then((route) => {
          if (!controller.signal.aborted) setResult({ key: routeKey, route });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            setResult({
              key: routeKey,
              error: error instanceof MapError ? error.code : 'unavailable',
            });
        });
    }, 420);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [from, to, vehicle, attempt, routeKey]);

  function choose(kind: Endpoint, candidate: Place, zoom: boolean) {
    if (!inHaiti(candidate.coords)) {
      setPointError('outside');
      return false;
    }
    if (kind === 'from' && gpsWatch.current?.intent === 'departure')
      gpsWatch.current.intent = null;
    setPlaces((previous) => ({ ...previous, [kind]: candidate }));
    setTarget(null);
    setPointError(null);
    if (zoom) setFocus({ coords: candidate.coords });
    return true;
  }

  function useFix(fix: GpsFix, intent: GpsIntent) {
    setShowMap(true);
    setFocus({ coords: fix.coords, zoom: gpsZoom(fix.accuracy) });
    if (intent === 'departure' && fix.accuracy <= 150)
      choose(
        'from',
        { coords: fix.coords, label: t.current, source: 'gps' },
        false,
      );
  }

  function gps(intent: GpsIntent) {
    setPointError(null);
    if (gpsFix && gpsWatch.current) {
      useFix(gpsFix, intent);
      return;
    }
    if (gpsWatch.current) {
      gpsWatch.current.intent = intent;
      return;
    }
    if (!navigator.geolocation) {
      setGpsStatus('gpsUnavailable');
      return;
    }
    const watch: GpsWatch = { id: null, intent };
    gpsWatch.current = watch;
    setGpsActive(true);
    setGpsStatus('gpsWorking');
    watch.id = navigator.geolocation.watchPosition(
      ({ coords }) => {
        if (gpsWatch.current !== watch) return;
        const location: Coordinates = [coords.longitude, coords.latitude];
        if (!inHaiti(location)) {
          setGpsFix(null);
          setGpsStatus('gpsOutside');
          return;
        }
        if (!Number.isFinite(coords.accuracy) || coords.accuracy <= 0) {
          setGpsFix(null);
          setGpsStatus('gpsUnavailable');
          return;
        }
        const fix = { coords: location, accuracy: coords.accuracy };
        setGpsFix(fix);
        setGpsStatus(fix.accuracy > 150 ? 'gpsWeak' : null);
        const requested = watch.intent;
        watch.intent = null;
        if (requested) useFix(fix, requested);
      },
      (error) => {
        if (gpsWatch.current !== watch) return;
        setGpsFix(null);
        if (error.code === 1) stopGps();
        setGpsStatus(
          error.code === 1
            ? 'gpsDenied'
            : error.code === 3
              ? 'gpsTimeout'
              : 'gpsUnavailable',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  function selectOnMap(kind: Endpoint) {
    setTarget(kind);
    setPointError(null);
    setShowMap(true);
    mapSection.current?.scrollIntoView({ block: 'start' });
    mapSection.current?.focus({ preventScroll: true });
  }

  const formatted = new Intl.NumberFormat(
    language === 'fr' ? 'fr-HT' : 'ht-HT',
    { maximumFractionDigits: (current?.route?.meters ?? 0) < 1000 ? 3 : 1 },
  );
  const minutes = current?.route
    ? Math.max(1, Math.round(current.route.seconds / 60))
    : 0;

  return (
    <>
      <a className="skip" href="#contenu">
        {language === 'fr' ? 'Aller au contenu' : 'Ale nan kontni an'}
      </a>
      <header className="site-header map-header">
        <div className="shell map-header-layout">
          <a href={`/${language}/`} aria-label="KousPam" className="brand">
            <img
              src="/assets/logo-kouspam-nav.webp"
              width="80"
              height="80"
              alt=""
            />
          </a>
          <a className="map-home" href={`/${language}/`}>
            {t.home}
          </a>
          <nav
            className="languages"
            aria-label={language === 'fr' ? 'Langue du site' : 'Lang sit la'}
          >
            <a
              href="/fr/carte/"
              lang="fr"
              aria-label="Français"
              aria-current={language === 'fr' ? 'page' : undefined}
            >
              FR
            </a>
            <a
              href="/ht/carte/"
              lang="ht"
              aria-label="Kreyòl ayisyen"
              aria-current={language === 'ht' ? 'page' : undefined}
            >
              HT
            </a>
          </nav>
        </div>
      </header>
      <main id="contenu" tabIndex={-1} className="shell trip-page">
        <h1>{t.title}</h1>
        <div className="trip-layout">
          <section
            className="trip-map"
            aria-label={t.map}
            tabIndex={-1}
            ref={mapSection}
          >
            <div className="trip-map-bar">
              <span>
                {target
                  ? target === 'from'
                    ? t.pickFrom
                    : t.pickTo
                  : language === 'fr'
                    ? 'Haïti'
                    : 'Ayiti'}
              </span>
              <button
                type="button"
                className="map-button"
                aria-describedby="trip-gps-help"
                onClick={() => gps('center')}
              >
                {t.center}
              </button>
            </div>
            <Suspense
              fallback={
                <div className="map-canvas map-layer-status" role="status">
                  {t.mapLoading}
                </div>
              }
            >
              {showMap ? (
                <MapCanvas
                  copy={t}
                  places={places}
                  target={target}
                  focus={focus}
                  gpsFix={gpsFix}
                  route={current?.route ?? null}
                  setPoint={(kind, coords) =>
                    choose(
                      kind,
                      { coords, label: t.manual, source: 'manual' },
                      false,
                    )
                  }
                />
              ) : (
                <div className="map-canvas" aria-hidden="true" />
              )}
            </Suspense>
            <div className="trip-map-gps">
              <div>
                <p id="trip-gps-help">
                  {gpsActive ? t.gpsActive : t.gpsConsent}
                </p>
                {gpsFix && (
                  <p className="gps-accuracy">
                    {t.gpsAccuracy} ±{Math.ceil(gpsFix.accuracy)} m
                  </p>
                )}
                {gpsStatus && (
                  <p role="status" className="map-feedback">
                    {t[gpsStatus]}
                  </p>
                )}
              </div>
              <div className="trip-gps-actions">
                <button
                  type="button"
                  className="map-link"
                  aria-describedby="trip-gps-help"
                  onClick={() => gps('departure')}
                >
                  {t.useGps}
                </button>
                {gpsActive && (
                  <button
                    type="button"
                    className="map-link trip-gps-stop"
                    onClick={stopGps}
                  >
                    {t.gpsStop}
                  </button>
                )}
              </div>
            </div>
            <a className="map-link trip-form-link" href="#preparer-trajet">
              {t.prepareTrip}
            </a>
            <p className="map-note">{t.note}</p>
            <p className="map-attribution">
              {t.provider} · <a href="https://openfreemap.org/">OpenFreeMap</a>{' '}
              · <a href="https://openmaptiles.org/">OpenMapTiles</a> ·{' '}
              <a href="https://www.openstreetmap.org/copyright">
                © OpenStreetMap
              </a>{' '}
              · <a href="https://www.geonames.org/">GeoNames</a>
              {capability?.geocoding && (
                <>
                  {' '}
                  · <a href="https://www.geoapify.com/">Geoapify</a>
                </>
              )}
            </p>
          </section>
          <section
            className="trip-controls"
            aria-label={t.prepareTrip}
            id="preparer-trajet"
            tabIndex={-1}
          >
            <fieldset className="trip-modes">
              <legend>{t.mode}</legend>
              {(['car', 'moto'] as const).map((mode) => (
                <label key={mode} className="trip-mode">
                  <input
                    type="radio"
                    name="vehicle"
                    value={mode}
                    checked={vehicle === mode}
                    disabled={mode === 'moto' && !capability?.moto}
                    onChange={() => setVehicle(mode)}
                  />
                  {t[mode]}
                </label>
              ))}
            </fieldset>
            {capability && !capability.moto && (
              <p className="map-feedback">{t.motoOff}</p>
            )}
            {(['from', 'to'] as const).map((kind) => (
              <PlaceField
                key={kind}
                copy={t}
                kind={kind}
                place={places[kind]}
                geocoding={Boolean(capability?.geocoding)}
                picking={target === kind}
                choose={(p, zoom) => choose(kind, p, zoom)}
                pickOnMap={() => selectOnMap(kind)}
              />
            ))}
            <p className="map-private">{t.privacy}</p>
            <button
              type="button"
              className="action action--primary trip-submit"
              disabled={!from || !to}
              onClick={() => setAttempt((n) => n + 1)}
            >
              {current?.error ? t.retry : t.route}
            </button>
            {pointError && (
              <p role="alert" className="map-feedback map-feedback--error">
                {t.errors[pointError]}
              </p>
            )}
            {attempt > 0 && from && to && !current && (
              <p role="status" className="map-feedback">
                {t.calculating}
              </p>
            )}
            {current?.error && (
              <p role="alert" className="map-feedback map-feedback--error">
                {t.errors[current.error]}
              </p>
            )}
            {current?.route && (
              <section className="trip-result" aria-live="polite">
                <dl>
                  <div>
                    <dt>{t.distance}</dt>
                    <dd>{formatted.format(current.route.meters / 1000)} km</dd>
                  </div>
                  <div>
                    <dt>{t.time}</dt>
                    <dd>
                      {current.route.seconds < 60
                        ? '< 1 min'
                        : minutes < 60
                          ? `${minutes} min`
                          : `${Math.floor(minutes / 60)} h ${minutes % 60} min`}
                    </dd>
                  </div>
                </dl>
                <p>
                  {t[current.route.mode]} · {names[current.route.provider]}
                </p>
              </section>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

const root = document.getElementById('map-root');
if (root)
  createRoot(root).render(
    <MapPage language={document.documentElement.lang === 'ht' ? 'ht' : 'fr'} />,
  );
