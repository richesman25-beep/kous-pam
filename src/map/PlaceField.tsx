import { useEffect, useRef, useState, type FormEvent } from 'react';
import { mapApi, MapError, type Endpoint, type Place } from './api';
import type { ErrorCode, MapCopy } from './copy';
import { inHaiti } from './geo.mjs';
import { roadReferences } from './road-references';

type Props = {
  copy: MapCopy;
  kind: Endpoint;
  place: Place | null;
  geocoding: boolean;
  picking: boolean;
  choose: (place: Place, focus: boolean) => boolean;
  pickOnMap: () => void;
};

export function PlaceField({
  copy: t,
  kind,
  place,
  geocoding,
  picking,
  choose,
  pickOnMap,
}: Props) {
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [editing, setEditing] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const latitude = place?.coords[1];
  const longitude = place?.coords[0];
  useEffect(() => {
    if (!request.current) return;
    request.current.abort();
    request.current = null;
    setBusy(false);
  }, [latitude, longitude]);

  function cancel() {
    request.current?.abort();
    setBusy(false);
    setResults(null);
    setError(null);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(
      new FormData(event.currentTarget).get('query') ?? '',
    ).trim();
    if (query.length < 2) {
      setError('invalid');
      return;
    }
    void run(async (signal) => {
      const references = roadReferences(query, document.documentElement.lang);
      let upstreamError: ErrorCode | null = null;
      if (geocoding) {
        try {
          const { places } = await mapApi<{ places: Place[] }>(
            { action: 'search', query },
            signal,
          );
          if (places.length) {
            if (!signal.aborted)
              setResults([...references, ...places].slice(0, 6));
            return;
          }
        } catch (problem) {
          if (signal.aborted) return;
          upstreamError =
            problem instanceof MapError ? problem.code : 'unavailable';
        }
      }
      const { localSearch } = await import('./gazetteer');
      if (signal.aborted) return;
      const matches = localSearch(query);
      if (upstreamError) setError(upstreamError);
      setResults([...references, ...matches].slice(0, 6));
    });
  }

  function reverse() {
    if (!place) return;
    const target = place;
    void run(async (signal) => {
      let match: Place | null | undefined;
      if (geocoding) {
        try {
          const { places } = await mapApi<{ places: Place[] }>(
            { action: 'reverse', coords: target.coords },
            signal,
          );
          match = places[0];
        } catch (problem) {
          if (signal.aborted) return;
          setError(problem instanceof MapError ? problem.code : 'unavailable');
        }
      }
      if (!match) {
        const { localReverse } = await import('./gazetteer');
        match = localReverse(target.coords);
      }
      if (signal.aborted) return;
      if (match)
        choose(
          {
            coords: target.coords,
            label: `${t.nearby} ${match.label}`,
            source: match.source,
          },
          false,
        );
      else setResults([]);
    });
  }

  async function run(work: (signal: AbortSignal) => Promise<void>) {
    cancel();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      await work(controller.signal);
    } catch {
      if (!controller.signal.aborted) setError('unavailable');
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }

  function manual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const coords = [
      Number(String(data.get('lon')).trim().replace(',', '.')),
      Number(String(data.get('lat')).trim().replace(',', '.')),
    ];
    if (!inHaiti(coords)) {
      setError('outside');
      return;
    }
    cancel();
    choose({ coords, label: t.manual, source: 'manual' }, true);
    (event.currentTarget.closest('details') as HTMLDetailsElement).open = false;
  }

  return (
    <section className="place-field" aria-labelledby={`map-${kind}`}>
      <h2 id={`map-${kind}`}>
        <span className={`place-letter place-letter--${kind}`}>
          {kind === 'from' ? 'A' : 'B'}
        </span>
        {t[kind]}
      </h2>
      {place && (
        <p className="place-value">
          <strong>{place.label}</strong>
          <small>
            {place.coords[1].toFixed(5)}, {place.coords[0].toFixed(5)}
          </small>
          {place.source === 'osm_reference' && (
            <small>{t.referenceNotice}</small>
          )}
        </p>
      )}
      {(!place || editing) && (
        <form className="place-search" onSubmit={search}>
          <input
            aria-label={`${t[kind]} — ${t.query}`}
            name="query"
            type="search"
            minLength={2}
            maxLength={120}
            placeholder={t.query}
            autoComplete="off"
            required
          />
          <button type="submit" className="map-button" disabled={busy}>
            {t.search}
          </button>
        </form>
      )}
      {busy && (
        <p className="map-feedback" role="status">
          {t.working}
        </p>
      )}
      {error && (
        <p className="map-feedback map-feedback--error" role="alert">
          {t.errors[error]}
        </p>
      )}
      {results &&
        (results.length ? (
          <>
            {results.some(({ source }) => source === 'geonames') && (
              <p className="map-feedback">{t.localResults}</p>
            )}
            <ul className="place-results">
              {results.map((match) => (
                <li key={`${match.label}-${match.coords.join(',')}`}>
                  <button
                    type="button"
                    onClick={() => {
                      cancel();
                      choose(match, true);
                      setEditing(false);
                    }}
                  >
                    {match.label}
                    {match.source === 'osm_reference' && (
                      <small className="place-reference">
                        {t.roadReference}
                      </small>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p role="status" className="map-feedback">
            {t.noResults}
          </p>
        ))}
      <div className="place-actions">
        {place && !editing && (
          <button
            type="button"
            className="map-link"
            onClick={() => setEditing(true)}
          >
            {t.change}
          </button>
        )}
        <button
          type="button"
          className="map-link"
          aria-pressed={picking}
          onClick={() => {
            cancel();
            pickOnMap();
          }}
        >
          {t.place}
        </button>
        {place && place.source !== 'osm_reference' && (
          <button
            type="button"
            className="map-link"
            disabled={busy}
            onClick={reverse}
          >
            {t.address}
          </button>
        )}
        <details className="place-manual">
          <summary>{t.coordinates}</summary>
          <form className="place-coordinate-form" onSubmit={manual}>
            <label>
              {t.latitude}
              <input
                name="lat"
                inputMode="decimal"
                autoComplete="off"
                required
                placeholder="18.54349"
              />
            </label>
            <label>
              {t.longitude}
              <input
                name="lon"
                inputMode="decimal"
                autoComplete="off"
                required
                placeholder="−72.33881"
              />
            </label>
            <button type="submit" className="map-button">
              {t.select}
            </button>
          </form>
        </details>
      </div>
    </section>
  );
}
