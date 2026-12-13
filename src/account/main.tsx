import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import '../styles.css';
import './styles.css';
import { copy } from './copy';
import type { Language } from '../content';

type Role = 'passenger' | 'driver' | 'admin';
type Profile = {
  display_name: string;
  phone: string | null;
  language: Language;
  role: Role;
  driver_requested: boolean;
};
type Account = { email: string; profile: Profile };
type User = Profile & { user_id: string; created_at: string };
type Mode = 'login' | 'signup' | 'recover' | 'email' | 'recovery';
type Failure =
  | 'input'
  | 'credentials'
  | 'unavailable'
  | 'rate'
  | 'forbidden'
  | 'session'
  | 'logout_unconfirmed';
const failures = new Set([
  'input',
  'credentials',
  'unavailable',
  'rate',
  'forbidden',
  'session',
  'logout_unconfirmed',
]);

async function accountApi<T>(data: Record<string, unknown>): Promise<T> {
  try {
    const result = await fetch('/api/compte', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const payload = await result.json();
    if (result.ok) return payload as T;
    throw new Error(
      failures.has(payload.error) ? payload.error : 'unavailable',
    );
  } catch (error) {
    if (error instanceof Error && failures.has(error.message)) throw error;
    throw new Error('unavailable', { cause: error });
  }
}

const locationParams = new URLSearchParams(location.hash.slice(1));
const initialMode = locationParams.get('mode');
const linkMode =
  initialMode === 'email' || initialMode === 'recovery' ? initialMode : null;
const code = linkMode ? locationParams.get('code') : null;
if (linkMode) history.replaceState(null, '', location.pathname);

function AccountPage({ language }: { language: Language }) {
  const t = copy[language];
  const [mode, setMode] = useState<Mode>(code && linkMode ? linkMode : 'login');
  const [account, setAccount] = useState<Account | null>(null);
  const [initializing, setInitializing] = useState(!code);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [users, setUsers] = useState<User[] | null>(null);
  const [more, setMore] = useState(false);
  const actionPending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (code) return;
    let active = true;
    accountApi<Account>({ action: 'profile' })
      .then((profile) => {
        if (active) setAccount(profile);
      })
      .catch((problem: Error) => {
        if (active && problem.message !== 'session')
          setError(t[problem.message as Failure]);
      })
      .finally(() => {
        if (active) setInitializing(false);
      });
    return () => {
      active = false;
    };
  }, [t]);

  async function perform(work: () => Promise<void>) {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await work();
    } catch (problem) {
      const id =
        problem instanceof Error ? (problem.message as Failure) : 'unavailable';
      if (id === 'session' || id === 'logout_unconfirmed') {
        setAccount(null);
        setUsers(null);
        setMode('login');
      }
      setError(t[id] || t.unavailable);
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    setAccount(await accountApi<Account>({ action: 'profile' }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void perform(async () => {
      if (mode === 'email' || mode === 'recovery') {
        await accountApi({
          action: 'verify',
          mode,
          code,
          password: form.get('password'),
        });
        setMode('login');
        if (mode === 'recovery') setMessage(t.changed);
        else await refresh();
      } else {
        await accountApi({
          action: mode,
          email: form.get('email'),
          password: form.get('password'),
          language,
        });
        if (mode === 'login') await refresh();
        else setMessage(t.sent);
      }
      heading.current?.focus();
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void perform(async () => {
      await accountApi({
        action: 'save',
        name: fields.get('name'),
        language: fields.get('language'),
        phone: fields.get('phone'),
      });
      await refresh();
      setMessage(t.saved);
    });
  }

  function listUsers() {
    void perform(async () => {
      const last = users?.at(-1);
      const result = await accountApi<{ users: User[] }>({
        action: 'users',
        cursor: last ? { at: last.created_at, id: last.user_id } : null,
      });
      setUsers([...(users ?? []), ...result.users]);
      setMore(result.users.length === 25);
    });
  }

  const profile = account?.profile;
  const confirmation = mode === 'email' || mode === 'recovery';
  const submitLabel =
    mode === 'email' ? t.verify : mode === 'recovery' ? t.change : t[mode];
  return (
    <>
      <header className="site-header">
        <div className="shell account-header">
          <a href={`/${language}/`} className="brand" aria-label="KousPam">
            <img
              src="/assets/logo-kouspam-nav.webp"
              alt=""
              width="80"
              height="80"
            />
          </a>
          {!confirmation && (
            <nav className="languages" aria-label={t.language}>
              <a
                href="/fr/compte/"
                lang="fr"
                aria-label="FR — Français"
                aria-current={language === 'fr' ? 'page' : undefined}
              >
                FR
              </a>
              <a
                href="/ht/compte/"
                lang="ht"
                aria-label="HT — Kreyòl ayisyen"
                aria-current={language === 'ht' ? 'page' : undefined}
              >
                HT
              </a>
            </nav>
          )}
        </div>
      </header>
      <main className="shell section account-page">
        <a className="account-link" href={`/${language}/`}>
          {t.home}
        </a>
        <h1 tabIndex={-1} ref={heading}>
          {profile ? t[profile.role] : t.title}
        </h1>
        {error && (
          <p className="account-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="account-message" role="status">
            {message}
          </p>
        )}
        {initializing ? (
          <p role="status">{t.working}</p>
        ) : profile ? (
          <>
            <p>{account?.email}</p>
            <form className="account-form" onSubmit={save}>
              <label>
                {t.name}
                <input
                  name="name"
                  defaultValue={profile.display_name}
                  maxLength={80}
                  required
                  autoComplete="nickname"
                />
              </label>
              <label>
                {t.phone}
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={22}
                  placeholder="+509"
                  defaultValue={profile.phone ?? ''}
                />
                <small>{t.phoneHint}</small>
              </label>
              <label>
                {t.language}
                <select name="language" defaultValue={profile.language}>
                  <option value="fr">Français</option>
                  <option value="ht">Kreyòl ayisyen</option>
                </select>
              </label>
              <button className="action action--primary" disabled={busy}>
                {t.save}
              </button>
            </form>
            <section className="account-panel">
              {profile.role === 'admin' ? (
                <>
                  <h2>{t.users}</h2>
                  {users?.length === 0 && <p>{t.empty}</p>}
                  {Boolean(users?.length) && (
                    <ul>
                      {users?.map((user) => (
                        <li key={user.user_id}>
                          {user.display_name || user.user_id} · {t[user.role]}
                        </li>
                      ))}
                    </ul>
                  )}
                  {(!users || more) && (
                    <button
                      type="button"
                      className="action account-secondary"
                      disabled={busy}
                      onClick={listUsers}
                    >
                      {users ? t.next : t.users}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p>{t.future}</p>
                  {profile.driver_requested && profile.role === 'passenger' && (
                    <p>{t.driverPending}</p>
                  )}
                  {profile.role === 'passenger' &&
                    !profile.driver_requested && (
                      <button
                        className="action account-secondary"
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void perform(async () => {
                            await accountApi({ action: 'driver' });
                            await refresh();
                          })
                        }
                      >
                        {t.driverRequest}
                      </button>
                    )}
                </>
              )}
            </section>
            <button
              type="button"
              className="action account-secondary"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  await accountApi({ action: 'logout' });
                  setAccount(null);
                  setUsers(null);
                  setMode('login');
                })
              }
            >
              {t.logout}
            </button>
          </>
        ) : (
          <>
            <form className="account-form" key={mode} onSubmit={submit}>
              {!confirmation && (
                <label>
                  {t.email}
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                  />
                </label>
              )}
              {mode !== 'recover' && mode !== 'email' && (
                <label>
                  {mode === 'recovery' ? t.newPassword : t.password}
                  <input
                    name="password"
                    type="password"
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    minLength={mode === 'login' ? undefined : 12}
                    maxLength={72}
                    required
                  />
                  {mode !== 'login' && <small>{t.passwordHint}</small>}
                </label>
              )}
              <button className="action action--primary" disabled={busy}>
                {busy ? t.working : submitLabel}
              </button>
            </form>
            <div className="account-options">
              {(['login', 'signup', 'recover'] as const)
                .filter((item) => item !== mode)
                .map((item) => (
                  <button
                    type="button"
                    className="action account-secondary"
                    key={item}
                    disabled={busy}
                    onClick={() => {
                      setMode(item);
                      setMessage('');
                      setError('');
                    }}
                  >
                    {t[item]}
                  </button>
                ))}
            </div>
          </>
        )}
        <footer className="account-legal">
          <a href={`/${language}/confidentialite/`}>{t.notice}</a>
          <a href={`/${language}/conditions/`}>{t.terms}</a>
        </footer>
      </main>
    </>
  );
}

const root = document.getElementById('account-root');
if (!root) throw new Error('Missing account root');
createRoot(root).render(
  <AccountPage
    language={document.documentElement.lang === 'ht' ? 'ht' : 'fr'}
  />,
);
