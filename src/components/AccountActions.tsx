import { accountHref } from '../account/entry';
import { content, type Language } from '../content';
import { ActionLink } from './ActionLink';

export function AccountActions({
  language,
  separateDriver = false,
}: {
  language: Language;
  separateDriver?: boolean;
}) {
  const t = content[language];
  return (
    <nav className="header-account-actions" aria-label={t.account}>
      <ActionLink
        href={accountHref(language, { mode: 'login' })}
        variant="outline"
      >
        {t.login}
      </ActionLink>
      <ActionLink href={accountHref(language, { mode: 'signup' })}>
        {t.signup}
      </ActionLink>
      <a
        className={
          separateDriver
            ? 'header-driver-link header-driver-link--mobile'
            : 'header-driver-link'
        }
        href={accountHref(language, { driver: true })}
      >
        {t.driver}
      </a>
    </nav>
  );
}
