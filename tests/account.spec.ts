import { expect, test } from '@playwright/test';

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
