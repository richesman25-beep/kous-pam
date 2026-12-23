import type { Language } from '../content';

export function accountHref(
  language: Language,
  options: { mode?: 'login' | 'signup' | 'recover'; driver?: boolean } = {},
) {
  const search = [
    options.mode && `mode=${options.mode}`,
    options.driver && 'parcours=chauffeur',
  ]
    .filter(Boolean)
    .join('&');
  return `/${language}/compte/${search ? `?${search}` : ''}`;
}
