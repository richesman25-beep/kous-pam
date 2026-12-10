import { useEffect, useRef, useSyncExternalStore } from 'react';
import { defaultAdConfig, eligibleSlot, type AdConfig } from './policy';

// Implement this bridge only with an approved, configured CMP.
// The provider owns regional decisions, signals, withdrawal and preference UI.
export interface AdConsent {
  subscribe: (listener: () => void) => () => void;
  allowsGoogleAds: () => boolean;
}

type GoogleQueue = { push: (item: Record<string, never>) => unknown };
type GoogleWindow = Window & { adsbygoogle?: GoogleQueue };
let loader: { publisher: string; ready: Promise<void> } | undefined;
const requestedPlacements = new Set<string>();

function loadGoogleOnce(publisher: string) {
  if (!loader) {
    const ready = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.referrerPolicy = 'no-referrer';
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${publisher}`;
      script.addEventListener('load', () => resolve(), { once: true });
      script.addEventListener(
        'error',
        () => reject(new Error('AdSense unavailable')),
        { once: true },
      );
      document.head.append(script);
    });
    loader = { publisher, ready };
  }
  return loader.publisher === publisher ? loader.ready : undefined;
}

const deny = () => false;
const unsubscribe = () => {};
const inactive = { subscribe: () => unsubscribe, allowsGoogleAds: deny };

export function AdSlot({
  config = defaultAdConfig,
  locale,
  pathname,
  consent = inactive,
}: {
  config?: AdConfig;
  locale: string;
  pathname: string;
  consent?: AdConsent;
}) {
  const slot = eligibleSlot(config, locale, pathname);
  const allowed = useSyncExternalStore(
    consent.subscribe,
    consent.allowsGoogleAds,
    deny,
  );
  const element = useRef<HTMLModElement>(null);

  useEffect(() => {
    const target = element.current;
    if (
      !slot ||
      !allowed ||
      !target ||
      document.documentElement.lang !== 'fr' ||
      window.location.pathname !== pathname ||
      window.location.search ||
      window.location.hash ||
      !consent.allowsGoogleAds()
    )
      return;

    const placement = `${config.publisherId}:${pathname}:${slot}`;
    if (requestedPlacements.has(placement)) return;
    let disposed = false;
    void loadGoogleOnce(config.publisherId)
      ?.then(() => {
        if (
          disposed ||
          !target.isConnected ||
          !consent.allowsGoogleAds() ||
          window.location.pathname !== pathname ||
          window.location.search ||
          window.location.hash ||
          requestedPlacements.has(placement)
        )
          return;
        requestedPlacements.add(placement);
        const google = window as GoogleWindow;
        (google.adsbygoogle ??= [] as Record<string, never>[]).push({});
      })
      .catch(() => {
        // A blocked or failed provider must leave the article readable.
      });
    return () => {
      disposed = true;
    };
  }, [allowed, config.publisherId, consent, pathname, slot]);

  if (!slot) return null;
  return (
    <aside
      className="ad-slot"
      aria-label={allowed ? 'Publicité' : undefined}
      aria-hidden={!allowed}
    >
      {allowed && (
        <>
          <p>Publicité</p>
          <ins
            className="adsbygoogle"
            data-ad-client={config.publisherId}
            data-ad-slot={slot}
            ref={element}
          />
        </>
      )}
    </aside>
  );
}
