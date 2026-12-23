import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import process from 'node:process';
import { URL } from 'node:url';
import { dirname } from 'node:path';
import { renderAccountActions, renderHome } from '../.prerender/prerender.js';
import { categories, errors, pages } from './public-content.mjs';

const configuredUrl = new URL(
  process.env.KOUSPAM_SITE_URL || 'https://kouspam.netlify.app',
);
if (
  configuredUrl.protocol !== 'https:' ||
  configuredUrl.href !== configuredUrl.origin + '/'
) {
  throw new Error('KOUSPAM_SITE_URL must be a bare HTTPS origin');
}
const origin = configuredUrl.origin;
const verification = process.env.KOUSPAM_SEARCH_CONSOLE_TOKEN || '';
if (verification && !/^[a-zA-Z0-9_-]+$/.test(verification)) {
  throw new Error('Invalid Search Console verification token');
}

const languages = ['fr', 'ht'];
const labels = {
  fr: {
    home: 'Accueil',
    help: 'Aide',
    about: 'À propos',
    contact: 'Contact',
    privacy: 'Confidentialité',
    terms: 'Conditions',
    cookies: 'Cookies',
    categories: 'Rubriques',
    skip: 'Aller au contenu',
    nav: 'Navigation',
    languages: 'Langue du site',
  },
  ht: {
    home: 'Akèy',
    help: 'Èd',
    about: 'Sou KousPam',
    contact: 'Kontak',
    privacy: 'Konfidansyalite',
    terms: 'Kondisyon',
    cookies: 'Kouki',
    categories: 'Ribrik',
    skip: 'Ale nan kontni an',
    nav: 'Navigasyon',
    languages: 'Lang sit la',
  },
};
const descriptions = {
  fr: 'Découvrez KousPam Moto et KousPam Taxi, un projet de mobilité pensé pour Haïti.',
  ht: 'Dekouvri KousPam Moto ak KousPam Taxi, yon pwojè mobilite ki fèt pou Ayiti.',
};
const esc = (value) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character],
  );
const route = (language, section) =>
  `/${language}/${section ? section + '/' : ''}`;
const template = await readFile('dist/index.html', 'utf8');
const staticTemplate = template.replace(/<script\b[^>]*><\/script>/g, '');

function metadata({
  language,
  path,
  title,
  description,
  noindex,
  alternate = true,
}) {
  const canonical = esc(origin + route(language, path));
  const alternateTags = alternate
    ? [...languages, 'x-default']
        .map(
          (code) =>
            `<link rel="alternate" hreflang="${code}" href="${esc(origin + route(code === 'ht' ? 'ht' : 'fr', path))}">`,
        )
        .join('\n')
    : '';
  return `
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${alternate ? `<link rel="canonical" href="${canonical}">` : ''}
${alternateTags}
${noindex ? '<meta name="robots" content="noindex, follow">' : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="KousPam">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${alternate ? `<meta property="og:url" content="${canonical}">` : ''}
<meta property="og:image" content="${esc(origin)}/assets/hero-medium.webp">
${verification ? `<meta name="google-site-verification" content="${verification}">` : ''}`;
}

function layout(language, path, body) {
  const text = labels[language];
  const link = (section, title) =>
    `<a href="${route(language, section)}">${esc(title)}</a>`;
  return `<a class="skip" href="#contenu">${text.skip}</a>
<header class="site-header public-header"><div class="shell header-layout">
<a class="brand" href="${route(language)}" aria-label="KousPam">
<img src="/assets/logo-kouspam-nav.webp" alt="" width="80" height="80"></a>
<nav class="languages" aria-label="${text.languages}">
<a href="${route('fr', path)}" lang="fr" hreflang="fr" aria-label="FR — Français"${language === 'fr' ? ' aria-current="page"' : ''}>FR</a>
<a href="${route('ht', path)}" lang="ht" hreflang="ht" aria-label="HT — Kreyòl ayisyen"${language === 'ht' ? ' aria-current="page"' : ''}>HT</a>
</nav>${renderAccountActions(language)}</div></header>
<main class="shell section public-document" id="contenu" tabindex="-1">${body}</main>
<footer><nav class="shell section footer-navigation" aria-label="${text.nav}">
${link('', text.home)} ${link('a-propos', text.about)} ${link('contact', text.contact)}
${link('aide', text.help)} ${link('magazine', 'Magazine')} ${link('conditions', text.terms)}
${link('confidentialite', text.privacy)} ${link('cookies', text.cookies)}</nav></footer>`;
}

async function write(path, content) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

function generate(html, options, body) {
  return html
    .replace('lang="fr"', `lang="${options.language}"`)
    .replace(/<title>[^<]*<\/title>/, '')
    .replace(/<meta\s+name="description"[^>]*>/, '')
    .replace('</head>', () => metadata(options) + '\n</head>')
    .replace('<div id="root"></div>', () => body);
}

const indexable = [
  '',
  ...Object.keys(pages).filter(
    (path) => !['magazine', 'contact'].includes(path),
  ),
];
for (const language of languages) {
  const options = {
    language,
    path: '',
    title: 'KousPam · Kous ou, chwa ou.',
    description: descriptions[language],
  };
  const website = `<div itemscope itemtype="https://schema.org/WebSite"><meta itemprop="name" content="KousPam"><link itemprop="url" href="${esc(origin + route(language))}"><meta itemprop="inLanguage" content="${language}"></div>`;
  const home = generate(
    template,
    options,
    website + `<div id="root">${renderHome(language)}</div>`,
  );
  await write(`dist/${language}/index.html`, home);
  if (language === 'fr') await write('dist/index.html', home);

  for (const [path, copies] of Object.entries(pages)) {
    const [title, description, sections] = copies[language];
    const content = sections
      .map(
        ([heading, paragraph]) =>
          `<section><h2>${esc(heading)}</h2><p>${esc(paragraph)}</p></section>`,
      )
      .join('');
    const list =
      path === 'magazine'
        ? `<section><h2>${labels[language].categories}</h2><ul>${categories[language].map((item) => `<li>${esc(item)}</li>`).join('')}</ul></section>`
        : '';
    const contactLink =
      path === 'contact'
        ? `<p><a href="${route(language, 'aide')}">${labels[language].help}</a></p>`
        : '';
    const body = layout(
      language,
      path,
      `<h1>${esc(title)}</h1><p class="intro">${esc(description)}</p>${content}${contactLink}${list}`,
    );
    await write(
      `dist${route(language, path)}index.html`,
      generate(
        staticTemplate,
        {
          language,
          path,
          title,
          description,
          noindex: !indexable.includes(path),
        },
        body,
      ),
    );
  }

  const [title, description] = errors[language];
  const error = generate(
    staticTemplate,
    {
      language,
      path: '404',
      title,
      description,
      noindex: true,
      alternate: false,
    },
    layout(
      language,
      '404',
      `<h1>${esc(title)}</h1><p class="intro">${esc(description)}</p><p><a href="${route(language)}">${labels[language].home}</a></p>`,
    ),
  );
  await write(`dist/${language}/404/index.html`, error);
  if (language === 'fr') await write('dist/404.html', error);
}

const sitemap = indexable
  .flatMap((section) =>
    languages.map(
      (language) =>
        `<url><loc>${esc(origin + route(language, section))}</loc>${[
          ...languages,
          'x-default',
        ]
          .map(
            (code) =>
              `<xhtml:link rel="alternate" hreflang="${code}" href="${esc(origin + route(code === 'ht' ? 'ht' : 'fr', section))}" />`,
          )
          .join('')}</url>`,
    ),
  )
  .join('\n');

await write(
  'dist/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemap}\n</urlset>\n`,
);
await write(
  'dist/robots.txt',
  `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
);

const adsTxt = process.env.KOUSPAM_ADS_TXT_LINE || '';
if (adsTxt) {
  if (!/^google\.com, pub-\d{16}, DIRECT, f08c47fec0942fa0$/.test(adsTxt)) {
    throw new Error(
      'KOUSPAM_ADS_TXT_LINE must be the exact Google DIRECT seller record',
    );
  }
  await write('dist/ads.txt', adsTxt + '\n');
}

const accountTemplate = await readFile('dist/account.html', 'utf8');
for (const language of languages) {
  const title = language === 'fr' ? 'Compte KousPam' : 'Kont KousPam';
  await write(
    `dist/${language}/compte/index.html`,
    accountTemplate
      .replace('lang="fr"', `lang="${language}"`)
      .replace('<title>Compte KousPam</title>', `<title>${title}</title>`),
  );
}
await unlink('dist/account.html');

const mapTemplate = await readFile('dist/carte.html', 'utf8');
for (const language of languages) {
  await write(
    `dist/${language}/carte/index.html`,
    mapTemplate
      .replace('lang="fr"', `lang="${language}"`)
      .replace(
        'Carte et itinéraires · KousPam',
        language === 'ht'
          ? 'Kat ak trajè · KousPam'
          : 'Carte et itinéraires · KousPam',
      ),
  );
}
await unlink('dist/carte.html');
