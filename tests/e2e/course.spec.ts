import { expect, test } from './fixtures';
import { watch } from './watch';

// The Methods course runs without an account and without live AI: progress stays on the
// device and every AI part falls back to its preset feedback.

test('the old lesson link opens the course map', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/courses/methods/lesson');
  await expect(page).toHaveURL(/\/courses\/methods$/);
  await expect(page.getByRole('heading', { name: /Mathematical Methods/, level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Open the record: Transformations' }).click();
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
  // Two to six questions: it stops once it is sure. The answers here are wrong on purpose.
  const marked = page.getByRole('heading', { name: /^Marked: \d out of \d+$/ });
  for (let i = 0; i < 6 && !(await marked.isVisible()); i++) {
    await expect(page.getByText(`Question ${i + 1}`, { exact: true })).toBeVisible();
    const box = page.getByRole('textbox').first();
    if (await box.isVisible()) await box.fill('0'); else await page.getByRole('radio').first().check({ force: true });
    await page.getByRole('button', { name: 'Save answer' }).click();
    await expect(marked.or(page.getByText(`Question ${i + 2}`, { exact: true }))).toBeVisible();
  }
  await expect(page.getByText(/^Not secure yet/)).toBeVisible();
  await expect(marked).toBeVisible();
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

test('the Differentiation record opens, and its explore beat can be traced with the keyboard', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/courses/methods');
  await page.getByRole('link', { name: 'Open the record: Differentiation' }).click();
  await expect(page.getByRole('heading', { name: 'Differentiation', level: 1 })).toBeVisible();
  for (const name of ['Derivatives of the standard functions', 'Chain rule', 'Product and quotient rules', 'Tangents and normals']) {
    await expect(page.locator('.track-row').filter({ hasText: name })).toBeVisible();
  }
  await page.evaluate(() => localStorage.setItem('cadence.course.methods.v1', JSON.stringify({ v: 1, tracks: { 'derivative-toolkit': { beat: 2 } } })));
  await page.goto('/courses/methods/differentiation/track/derivative-toolkit');
  await expect(page.getByRole('heading', { name: 'Predict, then test it' })).toBeVisible();
  await page.getByRole('radio').first().check({ force: true });
  await page.getByRole('button', { name: 'Lock in my guess' }).click();
  const slider = page.getByRole('slider');
  await slider.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 100; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByText('The trace is complete.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next: the key idea' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('a wrong chain rule line gets feedback, and the record page says what to work on', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('cadence.course.methods.v1', JSON.stringify({ v: 1, tracks: { 'chain-rule': { beat: 4 } } })));
  await page.goto('/courses/methods/differentiation/track/chain-rule');
  await expect(page.getByRole('heading', { name: 'Practise' })).toBeVisible();
  await expect(page.getByText(/f′\(x\)|f'\(x\)/).first()).toBeVisible();
  await page.getByRole('textbox').first().fill('0');
  await page.getByRole('button', { name: 'Check line' }).click();
  await expect(page.getByText('Does not follow', { exact: true })).toBeVisible();

  // A saved history with one open prerequisite slip.
  const at = Date.now();
  await page.evaluate((now) => localStorage.setItem('cadence.course.methods.v1', JSON.stringify({
    v: 1,
    tracks: { 'tangents-normals': { beat: 4 } },
    attempts: [{ at: now - 1000, track: 'tangents-normals', template: 't2-normal', mode: 'practice', correct: false, firstTry: false, hints: 0, slip: 'normal-perpendicular' }],
    slips: { 'normal-perpendicular': { seen: 1, lastAt: now - 1000, track: 'tangents-normals' } },
  })), at);
  await page.goto('/courses/methods/differentiation');
  const panel = page.locator('.work-on');
  await expect(panel.getByRole('heading', { name: 'What to work on' })).toBeVisible();
  await expect(panel.getByText('Earlier skill to refresh')).toBeVisible();
  await expect(panel.getByRole('link', { name: /^Refresh/ })).toBeVisible();
  expect(problems).toEqual([]);
});

test('the study plan says what to do first, and keeps the student’s own timetable', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/courses/methods');
  const plan = page.locator('.study-plan');
  await expect(plan.getByText('Start Translations')).toBeVisible();
  await plan.getByText('Change my plan').click();
  for (const day of ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) await plan.getByLabel(day).fill('0');
  await expect(plan.getByText('Nothing planned today.')).toBeVisible();
  for (const day of ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) await plan.getByLabel(day).fill('45');
  await page.reload();
  await plan.getByText('Change my plan').click();
  await expect(plan.getByLabel('Monday')).toHaveValue('45');
  await plan.getByRole('link', { name: 'Go: Start Translations' }).click();
  await expect(page.getByRole('heading', { name: 'Translations', level: 1 })).toBeVisible();
  expect(problems).toEqual([]);
});

test('answers given in two open tabs are both kept', async ({ page, context }) => {
  const problems = watch(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('cadence.course.methods.v1', JSON.stringify({ v: 1, tracks: { translations: { beat: 4 }, 'chain-rule': { beat: 4 } } })));
  const other = await context.newPage();
  await page.goto('/courses/methods/transformations/track/translations');
  await other.goto('/courses/methods/differentiation/track/chain-rule');
  for (const tab of [page, other]) {
    await tab.getByRole('textbox').first().fill('0');
    await tab.getByRole('button', { name: 'Check line' }).click();
    await expect(tab.getByText('Does not follow', { exact: true })).toBeVisible();
  }
  await page.goto('/courses/methods/transformations');
  await expect(page.getByText(/^Evidence: 0 of 1 question/)).toBeVisible();
  await page.goto('/courses/methods/differentiation');
  await expect(page.getByText(/^Evidence: 0 of 1 question/)).toBeVisible();
  expect(problems).toEqual([]);
});

test('a damaged save is reported, kept aside, and does not stop the course', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('cadence.course.methods.v2', '{"v":2,"events":[{"id":'));
  await page.goto('/courses/methods');
  await expect(page.getByText(/saved progress on this device was damaged/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('cadence.course.methods.v2.damaged'))).toContain('"events"');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('.study-plan')).toBeVisible();
  expect(problems).toEqual([]);
});

test('a student who is not ready is told "not today", and the lesson waits a day', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/');
  await page.evaluate((now) => {
    const items = ['c1-linear', 'c2-trans', 'c3-root'];
    const events = Array.from({ length: 8 }, (_, i) => ({ id: `miss-${i}`, at: now - 600_000 + i * 60_000, track: 'chain-rule', item: items[i % 3], seed: i + 1, mode: 'practice', score: 0, hints: 0 }));
    localStorage.setItem('cadence.course.methods.v2', JSON.stringify({ v: 2, epoch: 0, events, lessons: { 'chain-rule': { beat: 7, done: false, at: now } } }));
  }, Date.now());
  await page.goto('/courses/methods/differentiation/track/chain-rule');
  await expect(page.getByRole('heading', { name: 'Exam check: not today' })).toBeVisible();
  await expect(page.getByText(/comes back tomorrow/)).toBeVisible();
  // It is advice, not a locked door.
  await page.getByRole('button', { name: 'Sit it anyway' }).click();
  await expect(page.getByRole('heading', { name: 'Exam check', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Leave it for now' }).click();
  const row = page.locator('.track-row').filter({ hasText: 'Chain rule' });
  await expect(row.getByText('Coming back')).toBeVisible();
  await expect(row.getByText(/Best left until tomorrow/)).toBeVisible();
  expect(problems).toEqual([]);
});
