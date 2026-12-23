import { useRef, useState } from 'react';
import { ActionLink } from './components/ActionLink';
import { AccountActions } from './components/AccountActions';
import { accountHref } from './account/entry';
import { content, type Language } from './content';

function Brand({ language }: { language: Language }) {
  return (
    <a className="brand" href={`/${language}/#accueil`} aria-label="KousPam">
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

export function App({ language }: { language: Language }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const copy = content[language];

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
          <Brand language={language} />
          <div className="languages" role="group" aria-label={copy.language}>
            <a
              href="/fr/"
              lang="fr"
              aria-label="FR — Français"
              aria-current={language === 'fr' ? 'page' : undefined}
            >
              FR
            </a>
            <a
              href="/ht/"
              lang="ht"
              aria-label="HT — Kreyòl ayisyen"
              aria-current={language === 'ht' ? 'page' : undefined}
            >
              HT
            </a>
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
          <AccountActions language={language} separateDriver />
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
            <div>
              <p>{copy.driverDetail}</p>
              <ActionLink href={accountHref(language, { driver: true })}>
                {copy.driverContinue}
              </ActionLink>
            </div>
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
          <Brand language={language} />
          <nav aria-label={copy.information} className="footer-navigation">
            <a href={`/${language}/a-propos/`}>{copy.about}</a>
            <a href={`/${language}/contact/`}>{copy.contact}</a>
            <a href={`/${language}/compte/`}>{copy.account}</a>
            <a href={`/${language}/carte/`}>
              {language === 'fr' ? 'Carte et itinéraires' : 'Kat ak trajè'}
            </a>
            <a href={`/${language}/aide/`}>{copy.help}</a>
            <a href={`/${language}/magazine/`}>Magazine</a>
          </nav>
          <nav aria-label={copy.legalInformation} className="footer-navigation">
            <a href={`/${language}/conditions/`}>{copy.legal}</a>
            <a href={`/${language}/confidentialite/`}>{copy.privacy}</a>
            <a href={`/${language}/cookies/`}>{copy.cookies}</a>
          </nav>
        </div>
      </footer>
    </>
  );
}
