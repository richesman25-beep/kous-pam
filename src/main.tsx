import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import { ActionLink } from './components/ActionLink';
import { content, type Language } from './content';
import './styles.css';

const languageKey = 'kouspam-language';

function readLanguage(): Language {
  try {
    return localStorage.getItem(languageKey) === 'ht' ? 'ht' : 'fr';
  } catch {
    return 'fr';
  }
}

function Brand() {
  return (
    <a className="brand" href="#accueil" aria-label="KousPam">
      <img
        src="/assets/logo-kouspam-nav.webp"
        srcSet="/assets/logo-kouspam-nav.webp 112w, /assets/logo-kouspam-hd.webp 240w"
        sizes="(min-width: 56rem) 96px, 80px"
        alt=""
        width="80"
        height="80"
      />
    </a>
  );
}

function App() {
  const [language, setLanguage] = useState(readLanguage);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const copy = content[language];

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(languageKey, language);
    } catch {
      // The language stays active for this page when storage is restricted.
    }
  }, [language]);

  return (
    <>
      <a className="skip" href="#accueil">
        {copy.skip}
      </a>
      <header
        className="site-header"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            menuButton.current?.focus();
          }
        }}
      >
        <div className="shell header-layout">
          <Brand />
          <div className="languages" role="group" aria-label={copy.language}>
            <button
              type="button"
              lang="fr"
              aria-label="FR — Français"
              aria-pressed={language === 'fr'}
              onClick={() => setLanguage('fr')}
            >
              FR
            </button>
            <button
              type="button"
              lang="ht"
              aria-label="HT — Kreyòl ayisyen"
              aria-pressed={language === 'ht'}
              onClick={() => setLanguage('ht')}
            >
              HT
            </button>
          </div>
          <button
            className="menu-toggle"
            type="button"
            ref={menuButton}
            aria-label={menuOpen ? copy.closeMenu : copy.openMenu}
            aria-expanded={menuOpen}
            aria-controls="site-navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d={menuOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 8h16M4 16h16'} />
            </svg>
          </button>
          <nav
            className="site-navigation"
            id="site-navigation"
            aria-label={copy.navigation}
            data-open={menuOpen}
          >
            <a href="#services" onClick={() => setMenuOpen(false)}>
              {copy.services}
            </a>
            <a href="#fonctionnement" onClick={() => setMenuOpen(false)}>
              {copy.how}
            </a>
            <a href="#chauffeur" onClick={() => setMenuOpen(false)}>
              {copy.driver}
            </a>
            <a href="#aide" onClick={() => setMenuOpen(false)}>
              {copy.help}
            </a>
          </nav>
        </div>
      </header>
      <main id="accueil" tabIndex={-1}>
        <section className="hero" aria-labelledby="headline">
          <div className="shell hero-layout">
            <div className="hero-copy">
              <p className="slogan" lang="ht">
                {copy.tagline}
              </p>
              <h1 id="headline">
                {copy.headline} <span>{copy.place}</span>
              </h1>
              <p className="intro">{copy.intro}</p>
            </div>
            <img
              className="hero-image"
              src="/assets/hero.webp"
              srcSet="/assets/hero-small.webp 480w, /assets/hero-medium.webp 768w, /assets/hero-mobile-hd.webp 1152w, /assets/hero.webp 1440w"
              sizes="(min-width: 78rem) 680px, (min-width: 56rem) 54vw, calc(100vw - 32px)"
              width="1440"
              height="960"
              alt={copy.photo}
              fetchPriority="high"
            />
            <div className="actions">
              <ActionLink href="#services">{copy.explore}</ActionLink>
              <ActionLink href="#chauffeur" variant="outline">
                {copy.driver}
              </ActionLink>
            </div>
          </div>
        </section>

        <section className="shell section services" id="services" tabIndex={-1}>
          <h2>{copy.services}</h2>
          <div className="offerings">
            {copy.offerings.map((offering) => (
              <article className="offering" key={offering.id}>
                <img
                  src={`/assets/${offering.id}.webp`}
                  srcSet={`/assets/${offering.id}-small.webp 440w, /assets/${offering.id}.webp 800w`}
                  sizes="(min-width: 78rem) 580px, (min-width: 44rem) 46vw, calc(100vw - 32px)"
                  width="800"
                  height="533"
                  alt={offering.alt}
                  loading="lazy"
                  decoding="async"
                />
                <div className="offering-copy">
                  <h3>{offering.name}</h3>
                  <p>{offering.detail}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="workflow" id="fonctionnement" tabIndex={-1}>
          <div className="shell section">
            <h2>{copy.how}</h2>
            <ol className="steps" role="list">
              {copy.steps.map(([title, detail], index) => (
                <li key={title}>
                  <span className="step-number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <h3>{title}</h3>
                    <p>{detail}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="availability">{copy.status}</p>
          </div>
        </section>

        <section className="shell section driver" id="chauffeur" tabIndex={-1}>
          <div className="driver-panel">
            <h2>{copy.driverTitle}</h2>
            <p>{copy.driverDetail}</p>
          </div>
        </section>

        <section className="shell section help" id="aide" tabIndex={-1}>
          <h2>{copy.help}</h2>
          <details>
            <summary>{copy.helpQuestion}</summary>
            <p>{copy.helpAnswer}</p>
          </details>
          <details>
            <summary>{copy.zoneQuestion}</summary>
            <p>{copy.zoneAnswer}</p>
          </details>
        </section>
      </main>
      <footer>
        <div className="shell footer-layout">
          <Brand />
          <a href="#aide">{copy.help}</a>
          <details>
            <summary>{copy.legal}</summary>
            <p>{copy.legalText}</p>
          </details>
          <details>
            <summary>{copy.privacy}</summary>
            <p>{copy.privacyText}</p>
          </details>
        </div>
      </footer>
    </>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
