import type { Browser, Page } from '@playwright/test';
import { addSiteHeaders, expect, test } from './fixtures';
import { reset, signIn as apiSignIn, type Identity } from '../integration/helpers';
import { watch } from './watch';

// Real sign-in, onboarding and the friends flow through the UI, with two separate browsers.
// Needs the five test accounts (scripts/ci/create-test-users.mjs) and their password.
test.skip(!process.env.CADENCE_TEST_PASSWORD, 'CADENCE_TEST_PASSWORD is not set');

let A: Identity; let B: Identity; let C: Identity;

test.beforeAll(async () => {
  [A, B, C] = await Promise.all([apiSignIn('alpha'), apiSignIn('bravo'), apiSignIn('charlie')]);
  // Onboarded with usernames test_alpha / test_bravo, no friendships or pending requests.
  await reset(A, [B, C]); await reset(B, [A, C]);
});

async function signInThroughUi(browser: Browser, name: string): Promise<{ page: Page; problems: string[] }> {
  const context = await browser.newContext();
  await addSiteHeaders(context);
  const page = await context.newPage();
  const problems = watch(page, name);
  await page.goto('/signin');
  await page.getByLabel('Email').fill(`cadence.test.${name}@example.com`);
  await page.getByLabel('Password').fill(process.env.CADENCE_TEST_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  return { page, problems };
}

test('two students become friends, and the sender sees it live without reloading', async ({ browser }) => {
  const alpha = await signInThroughUi(browser, 'alpha');
  const bravo = await signInThroughUi(browser, 'bravo');

  await alpha.page.goto('/friends');
  await alpha.page.getByRole('button', { name: 'Add Friend' }).first().click();
  const dialog = alpha.page.getByRole('dialog', { name: 'Add a friend' });
  await dialog.getByLabel('Their exact username').fill('test_bravo');
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(dialog.getByText('Request sent to @test_bravo.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();

  await bravo.page.goto('/friends');
  await expect(bravo.page.getByText('@test_alpha wants to be friends')).toBeVisible();
  await bravo.page.getByRole('button', { name: 'Accept' }).click();
  await expect(bravo.page.getByText('You and Test alpha are now friends.')).toBeVisible();

  // Alpha's page was left open: the change arrives through Realtime, not a reload.
  await expect(alpha.page.locator('.friend-sub', { hasText: '@test_bravo' })).toBeVisible({ timeout: 20_000 });

  // Neither page shows the other's email address anywhere.
  for (const p of [alpha.page, bravo.page]) expect(await p.content()).not.toContain('@example.com');
  expect([...alpha.problems, ...bravo.problems]).toEqual([]);
});

test('a new student can create an account and set up a private profile', async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), 'creates a real account, so it runs against the local stack only');
  const problems = watch(page);
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  await page.goto('/signin');
  await page.getByRole('tab', { name: 'Create account' }).click();
  await page.getByLabel('Email').fill(`cadence.e2e.${id}@example.com`);
  await page.getByLabel('Password').fill(`e2e-${id}-Long-Passw0rd`);
  await page.getByRole('button', { name: 'Create account' }).click();

  const dialog = page.getByRole('dialog', { name: 'Set up your Cadence profile' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Username').fill(`e2e_${id}`);
  await expect(dialog.getByText('Available')).toBeVisible();
  await dialog.getByLabel('Display name').fill('E2E Student');
  await dialog.getByText('I’m 13 or older', { exact: false }).click();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved. Welcome to Cadence.')).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(problems).toEqual([]);
});
