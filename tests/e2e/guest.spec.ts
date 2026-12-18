import { expect, test } from './fixtures';
import { watch } from './watch';

// Every page loads straight from its URL (as a bookmark or refresh would), renders, and
// logs no errors. On Vercel this also proves the single-page-app rewrite works.
const ROUTES = [
  '/', '/focus', '/progress', '/friends', '/courses',
  '/courses/methods', '/courses/methods/lesson', '/courses/methods/transformations',
  '/courses/methods/transformations/track/translations', '/courses/methods/transformations/soundcheck', '/courses/methods/notes',
  '/calendar', '/store', '/settings', '/signin',
];

for (const path of ROUTES) {
  test(`guest can open ${path} directly`, async ({ page }) => {
    const problems = watch(page);
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle('Cadence');
    await expect(page.locator('#root')).not.toBeEmpty();
    await expect(page.locator('#root main, #root form').first()).toBeVisible();
    await expect(page.locator('#root')).toContainText(/\w{3,}/);
    await page.waitForLoadState('networkidle');
    expect(problems).toEqual([]);
  });
}

test('an unknown address shows the not-found page instead of a server error', async ({ page }) => {
  const problems = watch(page);
  const res = await page.goto('/no-such-page');
  expect(res?.status()).toBe(200);
  await expect(page.getByText('Off the record')).toBeVisible();
  expect(problems).toEqual([]);
});

test('a guest can start and pause the focus timer', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/focus');
  const start = page.getByRole('button', { name: /^(start|start focus|begin)/i }).first();
  await start.click();
  await expect(page.getByRole('button', { name: /pause/i }).first()).toBeVisible();
  await page.getByRole('button', { name: /pause/i }).first().click();
  await expect(page.getByRole('button', { name: /resume|start/i }).first()).toBeVisible();
  expect(problems).toEqual([]);
});
