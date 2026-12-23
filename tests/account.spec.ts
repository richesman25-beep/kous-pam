import { expect, test } from '@playwright/test';

test('header links open the intended account form and a chauffeur can switch languages', async ({
  page,
}) => {
  await page.route('**/api/compte', (route) =>
    route.fulfill({ status: 401, json: { error: 'session' } }),
  );
  await page.goto('/fr/');
  const header = page.getByRole('banner');
  await expect(
    header.getByRole('link', { name: 'Se connecter', exact: true }),
  ).toBeVisible();
  await expect(
    header.getByRole('link', { name: 'S’inscrire', exact: true }),
  ).toBeVisible();
  await header.getByRole('link', { name: 'S’inscrire', exact: true }).click();
  await expect(page).toHaveURL(/mode=signup/);
  await expect(page.getByLabel('Mot de passe')).toHaveAttribute(
    'autocomplete',
    'new-password',
  );
  await page.goto('/fr/a-propos/');
  await header.getByRole('link', { name: 'Se connecter', exact: true }).click();
  await expect(page.getByLabel('Mot de passe')).toHaveAttribute(
    'autocomplete',
    'current-password',
  );
  await page.goto('/fr/');
  await page
    .getByRole('link', { name: 'Accéder au parcours chauffeur' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Devenir chauffeur' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.getByRole('link', { name: 'Kreyòl ayisyen' }).click();
  await expect(page).toHaveURL(/\/ht\/compte\/\?mode=login&parcours=chauffeur/);
  await expect(page.getByRole('heading', { name: 'Vin chofè' })).toBeVisible();
  await expect(page.getByLabel('Modpas')).toHaveAttribute(
    'autocomplete',
    'current-password',
  );
});

test('public account forms stay bilingual, noindexed and free of ad requests', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.route('**/api/compte', async (route) => {
    const { action } = route.request().postDataJSON();
    await route.fulfill({
      status: action === 'profile' ? 401 : 202,
      json: action === 'profile' ? { error: 'session' } : { ok: true },
    });
  });
  await page.goto('/fr/compte/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/,
  );
  await page.getByRole('button', { name: 'Créer un compte' }).click();
  await page
    .getByRole('textbox', { name: 'Adresse électronique' })
    .fill('test@example.test');
  await page.getByLabel('Mot de passe').fill('fixture-password-long');
  await page.getByRole('button', { name: 'Créer un compte' }).click();
  await expect(page.getByRole('status')).toContainText('instructions');
  await page.getByRole('link', { name: 'Kreyòl ayisyen' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ht');
  await page.getByRole('button', { name: 'Mwen bliye modpas mwen' }).click();
  await expect(page.getByRole('textbox', { name: 'Adrès imel' })).toBeVisible();
  expect(
    requests.some((url) =>
      /googlesyndication|doubleclick|googleadservices/.test(url),
    ),
  ).toBe(false);
});

test('a recovery link is removed before invoking the account endpoint', async ({
  page,
}) => {
  await page.route('**/api/compte', async (route) => {
    const input = route.request().postDataJSON();
    expect(input).toMatchObject({
      action: 'verify',
      mode: 'recovery',
      code: 'unit_test_token_hash',
    });
    await route.fulfill({ status: 200, json: { ok: true } });
  });
  await page.goto('/fr/compte/#mode=recovery&code=unit_test_token_hash');
  await expect(page).toHaveURL(/\/fr\/compte\/$/);
  await page.getByLabel('Nouveau mot de passe').fill('long-unique-fixture');
  await page
    .getByRole('button', { name: 'Enregistrer le nouveau mot de passe' })
    .click();
  await expect(page.getByRole('status')).toContainText('mis à jour');
});

test('a passenger can save a private profile and record driver interest without getting a role', async ({
  page,
}) => {
  let signedIn = true;
  const profile = {
    display_name: 'Passager',
    phone: null as string | null,
    language: 'fr',
    role: 'passenger',
    driver_requested: false,
  };
  await page.route('**/api/compte', async (route) => {
    const input = route.request().postDataJSON();
    switch (input.action) {
      case 'profile':
        await route.fulfill(
          signedIn
            ? { status: 200, json: { email: 'fixture@example.test', profile } }
            : { status: 401, json: { error: 'session' } },
        );
        return;
      case 'save':
        expect(input.phone).toBe('+50900000000');
        profile.phone = input.phone;
        profile.display_name = input.name;
        break;
      case 'driver':
        profile.driver_requested = true;
        break;
      case 'logout':
        signedIn = false;
        break;
      default:
        throw new Error('Unexpected account action');
    }
    await route.fulfill({ status: 200, json: { ok: true } });
  });
  await page.goto('/fr/compte/');
  await expect(
    page.getByRole('heading', { name: 'Espace passager' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Accéder à l’administration' }),
  ).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Nom affiché' }).fill('Nouveau nom');
  await page.getByRole('textbox', { name: 'Téléphone' }).fill('+50900000000');
  await page.getByRole('button', { name: 'Enregistrer le profil' }).click();
  await expect(page.getByRole('status')).toContainText('Profil enregistré');
  await page
    .getByRole('button', { name: 'Signaler mon intérêt comme chauffeur' })
    .click();
  await expect(page.getByText(/Votre intérêt est enregistré/)).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Espace passager' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(
    page.getByRole('button', { name: 'Se connecter' }),
  ).toBeVisible();
});

test('a chauffeur sees the chauffeur space after login and no administrative action', async ({
  page,
}) => {
  let authenticated = false;
  await page.route('**/api/compte', (route) => {
    const { action } = route.request().postDataJSON();
    if (action === 'login') {
      authenticated = true;
      return route.fulfill({ json: { ok: true } });
    }
    expect(action).toBe('profile');
    return route.fulfill(
      authenticated
        ? {
            json: {
              email: 'chauffeur@example.test',
              profile: {
                display_name: 'Chofè',
                role: 'driver',
                language: 'ht',
                phone: null,
                driver_requested: true,
              },
              mfa: {
                aal2: true,
                adminReady: false,
                factors: [],
                pendingFactorId: null,
              },
            },
          }
        : { status: 401, json: { error: 'session' } },
    );
  });
  await page.goto('/ht/compte/?mode=login');
  await page.getByLabel('Adrès imel').fill('chauffeur@example.test');
  await page.getByLabel('Modpas').fill('fixture-password-long');
  await page.getByRole('button', { name: 'Konekte' }).click();
  await expect(
    page.getByRole('heading', { name: 'Espas chofè' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kat ak trajè' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Vin chofè' })).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Antre nan administrasyon an' }),
  ).toHaveCount(0);
});

test('password-only administration stays hidden until an approved MFA session is returned', async ({
  page,
}) => {
  let verified = false;
  const factor = {
    id: 'dbcc0134-5f8b-4dd6-9bea-013578d4ece1',
    label: 'Authentificateur principal',
  };
  await page.route('**/api/compte', async (route) => {
    const input = route.request().postDataJSON();
    if (input.action === 'profile') {
      await route.fulfill({
        json: {
          email: 'admin@example.test',
          profile: {
            display_name: 'Admin',
            role: 'admin',
            phone: null,
            language: 'fr',
            driver_requested: false,
          },
          mfa: { aal2: verified, adminReady: verified, factors: [factor] },
        },
      });
    } else if (input.action === 'mfa-verify') {
      expect(input.factorId).toBe(factor.id);
      if (input.code === '654321') {
        await route.fulfill({ status: 400, json: { error: 'mfa_failed' } });
      } else {
        expect(input.code).toBe('012345');
        verified = true;
        await route.fulfill({ json: { ok: true } });
      }
    } else if (input.action === 'users') {
      expect(verified).toBe(true);
      await route.fulfill({ json: { users: [] } });
    } else throw new Error('Unexpected MFA action');
  });
  await page.goto('/fr/compte/');
  await expect(
    page.getByRole('heading', { name: 'Vérifier l’accès administrateur' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Voir les utilisateurs' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Accéder à l’administration' }),
  ).toHaveCount(0);
  await page.getByLabel('Code à six chiffres').fill('654321');
  await page.getByRole('button', { name: 'Vérifier le code' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'La vérification a échoué',
  );
  await page.getByLabel('Code à six chiffres').fill('012345');
  await page.getByRole('button', { name: 'Vérifier le code' }).click();
  await expect(
    page.getByRole('heading', { name: 'Administration' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Accéder à l’administration' }).click();
  await expect(page).toHaveURL(/#administration$/);
  await page.getByRole('button', { name: 'Voir les utilisateurs' }).click();
  await expect(page.getByText('Aucun compte à afficher.')).toBeVisible();
});

test('enrollment renders a local QR and resumes verification after a reload in Creole', async ({
  page,
}) => {
  let enrolled = false;
  let verified = false;
  const origins = new Set<string>();
  page.on('request', (request) => origins.add(new URL(request.url()).origin));
  const factorId = '9f2b05fe-7ee3-4d25-8c36-46081b5b7a49';
  const secret = 'ABCDEFGHIJKLMNOP';
  await page.route('**/api/compte', async (route) => {
    const input = route.request().postDataJSON();
    if (input.action === 'profile') {
      await route.fulfill({
        json: {
          email: 'fixture@example.test',
          profile: {
            display_name: 'Pasaje',
            role: 'passenger',
            phone: null,
            language: 'ht',
            driver_requested: false,
          },
          mfa: {
            aal2: verified,
            adminReady: false,
            factors: verified ? [{ id: factorId, label: 'KousPam' }] : [],
            pendingFactorId: enrolled && !verified ? factorId : null,
          },
        },
      });
    } else if (input.action === 'mfa-enroll') {
      enrolled = true;
      await route.fulfill({
        json: {
          factorId,
          secret,
          uri: `otpauth://totp/KousPam:fixture?secret=${secret}`,
        },
      });
    } else if (input.action === 'mfa-verify') {
      expect(input).toMatchObject({ factorId, code: '012345' });
      verified = true;
      await route.fulfill({ json: { ok: true } });
    } else throw new Error('Unexpected enrollment action');
  });
  await page.goto('/ht/compte/');
  await page.getByText('Verifikasyon an de etap', { exact: true }).click();
  await page
    .getByRole('button', { name: 'Konfigire yon otantifikatè' })
    .click();
  await expect(
    page.getByRole('img', { name: 'Kòd QR pou konfigire otantifikatè a' }),
  ).toBeVisible();
  await expect(page.getByText(secret)).toBeVisible();
  await expect(page.getByLabel('Kòd sis chif la')).toBeVisible();
  await page.reload();
  await expect(page.getByText(secret)).toHaveCount(0);
  await expect(page.getByLabel('Kòd sis chif la')).toBeVisible();
  await page.getByLabel('Kòd sis chif la').fill('012345');
  await page.getByRole('button', { name: 'Verifye kòd la' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Dezyèm faktè a verifye',
  );
  await expect(page.getByText(secret)).toHaveCount(0);
  expect([...origins]).toEqual([new URL(page.url()).origin]);
});
