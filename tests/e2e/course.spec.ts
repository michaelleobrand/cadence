import { expect, test } from './fixtures';
import { watch } from './watch';

// The Methods course runs without an account and without live AI: progress stays on the
// device and every AI part falls back to its preset feedback.

test('the old lesson link opens the course map', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/courses/methods/lesson');
  await expect(page).toHaveURL(/\/courses\/methods$/);
  await expect(page.getByRole('heading', { name: /Mathematical Methods/, level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Open the record' }).click();
  await expect(page.getByRole('heading', { name: 'Transformations', level: 1 })).toBeVisible();
  expect(problems).toEqual([]);
});

test('a guest who tries Prove it and misses lands at the start of the track', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/courses/methods/transformations');
  const row = page.locator('.track-row').filter({ hasText: 'Translations' });
  await expect(row.getByText('Not started')).toBeVisible();
  await row.getByRole('link', { name: 'Prove it' }).click();

  await expect(page.getByRole('heading', { name: 'Prove it' })).toBeVisible();
  await page.getByText('Not at all', { exact: true }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  // Question 1 asks for a rule; this one is wrong on purpose.
  await page.getByRole('textbox').first().fill('0');
  await page.getByRole('button', { name: 'Save answer' }).click();
  // Question 2 is multiple choice.
  await page.getByRole('radio').first().check({ force: true });
  await page.getByRole('button', { name: 'Save answer' }).click();

  await expect(page.getByRole('heading', { name: /^Marked: [0-2] out of 3$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Play the track' }).click();
  await expect(page.getByRole('heading', { name: 'Warm-up' })).toBeVisible();

  await page.goto('/courses/methods/transformations');
  await expect(row.getByText('In progress')).toBeVisible();
  expect(problems).toEqual([]);
});

test('a wrong line in practice gets named feedback and hints, with AI marked as off', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('cadence.course.methods.v1', JSON.stringify({ v: 1, tracks: { translations: { beat: 4 } } })));
  await page.goto('/courses/methods/transformations/track/translations');
  await expect(page.getByRole('heading', { name: 'Practise' })).toBeVisible();
  await expect(page.getByText(/Preset feedback/)).toBeVisible();
  await page.getByRole('textbox').first().fill('x + 100');
  await page.getByRole('button', { name: 'Check line' }).click();
  await expect(page.getByText('Does not follow', { exact: true })).toBeVisible();
  await expect(page.getByText('Coach', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Hint/ }).click();
  await expect(page.getByText('Hint 1', { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});
