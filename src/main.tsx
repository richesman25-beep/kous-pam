import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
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
      <img src="/assets/logo-kouspam.webp" alt="" width="56" height="56" />
      <span>
        Kous<span>Pam</span>
      </span>
    </a>
  );
}

function App() {
  const [language, setLanguage] = useState(readLanguage);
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
      <header className="site-header">
        <div className="shell header-layout">
          <Brand />
          <nav aria-label={copy.navigation}>
            <a href="#services">{copy.services}</a>
            <a href="#fonctionnement">{copy.how}</a>
            <a href="#chauffeur">{copy.driver}</a>
          </nav>
          <div className="languages" role="group" aria-label={copy.language}>
            <button
              type="button"
              lang="fr"
              aria-label="Français"
              aria-pressed={language === 'fr'}
              onClick={() => setLanguage('fr')}
            >
              FR
            </button>
            <button
              type="button"
              lang="ht"
              aria-label="Kreyòl ayisyen"
              aria-pressed={language === 'ht'}
              onClick={() => setLanguage('ht')}
            >
              HT
            </button>
          </div>
        </div>
      </header>
      <main id="accueil" tabIndex={-1}>
        <section className="hero shell" aria-labelledby="headline">
          <div className="hero-copy">
            <p className="eyebrow">{copy.tagline}</p>
            <h1 id="headline">{copy.headline}</h1>
            <p className="intro">{copy.intro}</p>
            <div className="actions">
              <a className="button" href="#services">
                {copy.explore}
              </a>
              <a className="button secondary" href="#chauffeur">
                {copy.driver}
              </a>
            </div>
          </div>
          <img
            className="hero-image"
            src="/assets/hero.webp"
            width="1440"
            height="960"
            alt={copy.photo}
            fetchPriority="high"
          />
        </section>

        <section className="shell section" id="services">
          <h2>{copy.services}</h2>
          <div className="offerings">
            {copy.offerings.map((offering) => (
              <article className="offering" key={offering.name}>
                <p className="eyebrow">{offering.name}</p>
                <h3>{offering.title}</h3>
                <p>{offering.detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="workflow" id="fonctionnement">
          <div className="shell section">
            <h2>{copy.how}</h2>
            <ol className="steps">
              {copy.steps.map(([title, detail]) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{detail}</p>
                </li>
              ))}
            </ol>
            <p className="availability">{copy.status}</p>
          </div>
        </section>

        <section className="shell section driver" id="chauffeur">
          <h2>{copy.driverTitle}</h2>
          <p>{copy.driverDetail}</p>
        </section>

        <section className="shell section help" id="aide">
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
