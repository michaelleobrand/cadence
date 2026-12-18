import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { watch } from './watch';
import { ACCOUNT_EXISTS, AUTH_UNREACHABLE, CONFIRMED_ELSEWHERE, GOOGLE_NOT_READY } from '../../src/cloud/authErrors';

// What students see when creating an account or signing in goes wrong. The account server's
// replies are stood in for here, so these tests create no accounts and send no email, and they
// are safe to run against a hosted deployment too. They cover what the local stack can't show:
// the server being unreachable, email confirmation being on, and Google sign-in being off.

type Reply = { status: number; json?: unknown; text?: string };

/** Answers the page's calls to one Auth endpoint, including the browser's CORS preflight. */
async function standIn(page: Page, path: string, reply: Reply | (() => Reply)) {
  await page.route(`**/auth/v1/${path}**`, async (route) => {
    const req = route.request();
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const r = typeof reply === 'function' ? reply() : reply;
    if (r.json !== undefined) return route.fulfill({ status: r.status, headers: cors, contentType: 'application/json', body: JSON.stringify(r.json) });
    return route.fulfill({ status: r.status, headers: cors, contentType: 'text/plain', body: r.text ?? '' });
  });
}

/** The browser logs a failed request to the console itself. Anything else counts as a problem. */
const unexpected = (problems: string[], status: number) =>
  problems.filter((p) => !p.includes(`status of ${status}`));

async function createAccount(page: Page) {
  await page.goto('/signin');
  await page.getByRole('tab', { name: 'Create account' }).click();
  await page.getByLabel('Email').fill('cadence.e2e.standin@example.com');
  await page.getByLabel('Password').fill('e2e-Long-Passw0rd-standin');
  await page.getByRole('button', { name: 'Create account' }).click();
}

const user = (identities: unknown[]) => ({
  id: '6f1c2a5e-0000-4000-8000-000000000001', aud: 'authenticated', role: '', email: 'cadence.e2e.standin@example.com',
  confirmation_sent_at: new Date().toISOString(), app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {},
  identities, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), is_anonymous: false,
});

test('creating an account while the account server is unreachable says so plainly', async ({ page }) => {
  const problems = watch(page);
  // On 14 December the gateway answered HTTP 526 with a plain-text page while the project started up.
  await standIn(page, 'signup', { status: 526, text: 'error code: 526' });
  await createAccount(page);
  await expect(page.getByRole('alert')).toHaveText(AUTH_UNREACHABLE);
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByRole('button', { name: 'Create account' })).toBeEnabled();
  expect(unexpected(problems, 526)).toEqual([]);
});

test('creating an account asks the student to confirm their email when the server requires it', async ({ page }) => {
  const problems = watch(page);
  await standIn(page, 'signup', { status: 200, json: user([{ id: 'x', provider: 'email' }]) });
  await createAccount(page);
  await expect(page.getByText('Check your email for a link to confirm your account.', { exact: false })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('creating an account for an email that already has one says so, instead of promising an email', async ({ page }) => {
  const problems = watch(page);
  // With confirmation on, Supabase answers an existing address with a stand-in user without identities.
  await standIn(page, 'signup', { status: 200, json: user([]) });
  await createAccount(page);
  await expect(page.getByRole('alert')).toHaveText(ACCOUNT_EXISTS);
  await expect(page.getByText('Check your email', { exact: false })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('Continue with Google explains that it isn’t set up, instead of leaving for an error page', async ({ page }) => {
  const problems = watch(page);
  await standIn(page, 'settings', { status: 200, json: { external: { email: true, google: false }, disable_signup: false, mailer_autoconfirm: false } });
  await page.goto('/signin');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByRole('alert')).toHaveText(GOOGLE_NOT_READY);
  await expect(page).toHaveURL(/\/signin$/);
  expect(problems).toEqual([]);
});

test('Continue with Google says so when the account server is unreachable', async ({ page }) => {
  const problems = watch(page);
  await standIn(page, 'settings', { status: 526, text: 'error code: 526' });
  await page.goto('/signin');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByRole('alert')).toHaveText(AUTH_UNREACHABLE);
  await expect(page).toHaveURL(/\/signin$/);
  expect(unexpected(problems, 526)).toEqual([]);
});

test('Continue with Google goes to the server’s Google step when Google is on', async ({ page, baseURL }) => {
  await standIn(page, 'settings', { status: 200, json: { external: { email: true, google: true } } });
  // Stops at the server's Google step, so no real sign-in starts.
  await page.route('**/auth/v1/authorize**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Google step</title>' }));
  await page.goto('/signin');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.waitForURL(/\/auth\/v1\/authorize\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get('provider')).toBe('google');
  expect(url.searchParams.get('redirect_to')).toBe(new URL('/', baseURL).toString());
  expect(url.searchParams.get('code_challenge_method')).toBe('s256');
});

test('an expired email link lands on the sign-in page with an explanation', async ({ page }) => {
  const problems = watch(page);
  // How Supabase sends a student back from a used or expired confirmation link.
  const err = 'error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
  await page.goto(`/?${err}#${err}`);
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByRole('alert')).toHaveText('That link has expired or was already used. Please ask for a new one.');
  // The note goes once the student moves on.
  await page.getByRole('tab', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('a confirmation link opened in another browser asks the student to sign in', async ({ page }) => {
  const problems = watch(page);
  // This browser holds no record of the sign-up, so supabase-js leaves the code alone.
  await page.goto('/?code=2b9c7e0a-1d2f-4c3b-9a8e-000000000000');
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByText(CONFIRMED_ELSEWHERE)).toBeVisible();
  expect(problems).toEqual([]);
});
