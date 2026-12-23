import { expect, test } from './fixtures';
import { reset, signIn } from '../integration/helpers';
import { watch } from './watch';
// @ts-expect-error server code is plain JavaScript
import { createHandler, createTake } from '../../server/tutor-handler.js';

// The tutor from the student's screen to the real request handler and the real database
// limit. Only the paid call to Claude is replaced, by a reply written here.
test.skip(!process.env.CADENCE_TEST_PASSWORD || Boolean(process.env.E2E_BASE_URL), 'needs the local stack and its test accounts');

const url = () => process.env.VITE_SUPABASE_URL!;
const key = () => process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;

test('a signed-in student gets live help that never gives the answer away', async ({ page }) => {
  // Onboarded, so that the account counts as fully signed in.
  await reset(await signIn('alpha'), []);
  const problems = watch(page);
  const told: string[] = [];
  let says = 'Which part of the function is inside the bracket?';
  const handle = createHandler({
    live: () => true,
    student: async (token: string) => {
      const res = await fetch(`${url()}/auth/v1/user`, { headers: { apikey: key(), authorization: `Bearer ${token}` } });
      return res.ok ? ((await res.json()) as { id: string }).id : null;
    },
    take: createTake({ url, key }),
    ask: async (request: { messages: { content: string }[] }) => { told.push(request.messages[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ text: says }) }] }; },
    log: () => {},
  });
  await page.route('**/api/tutor', async (route) => {
    const r = route.request();
    if (r.method() === 'GET') return route.fulfill({ json: { live: true } });
    const res = await handle(new Request(r.url(), { method: 'POST', headers: { authorization: r.headers().authorization ?? '' }, body: r.postData() }));
    return route.fulfill({ status: res.status, body: await res.text(), contentType: 'application/json' });
  });

  await page.goto('/signin');
  await page.getByLabel('Email').fill('cadence.test.alpha@example.com');
  await page.getByLabel('Password').fill(process.env.CADENCE_TEST_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  // Start at Practise. The save belongs to this account, so it goes under the account's key.
  await page.waitForFunction(() => !!localStorage.getItem('cadence.lastAccount'));
  await page.evaluate(() => {
    const id = localStorage.getItem('cadence.lastAccount');
    localStorage.setItem(`cadence.course.methods.v2.${id}`, JSON.stringify({ v: 2, epoch: 0, events: [], lessons: { 'chain-rule': { beat: 4, done: false, at: 1 } } }));
  });
  await page.goto('/courses/methods/differentiation/track/chain-rule');
  await expect(page.getByText('Live AI', { exact: true })).toBeVisible();

  await page.getByRole('textbox').first().fill('x + 97');
  await page.getByRole('button', { name: 'Check line' }).click();
  await expect(page.getByText('Which part of the function is inside the bracket?')).toBeVisible();
  await expect(page.getByText('AI · Coach')).toBeVisible();
  // The verdict and solution came from the server's own copy of the question.
  expect(told[0]).toContain('<engine_verdict>Wrong.');
  expect(told[0]).toContain('$x + 97$');
  expect(told[0]).not.toMatch(/alpha|example\.com/);

  // A reply that hands over the answer never reaches the screen.
  // The solution's last line reads "3. $dy/dx = … = 30(5x - 2)^5$ (the reason)".
  const last = told[0].split('</verified_solution>')[0].trim().split('\n').at(-1)!;
  const answer = /= ([^=$]+)\$ \(/.exec(last)?.[1];
  expect(answer).toBeTruthy();
  says = `The answer is $${answer}$.`;
  await page.getByRole('button', { name: 'Ask about this question' }).click();
  await page.getByLabel('Ask the Coach about this question').fill('what is the answer');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText('The Coach could not answer just now. The hints below still work.')).toBeVisible();
  await expect(page.getByText('The answer is')).toHaveCount(0);

  // A student in trouble gets help without the AI being asked.
  const asked = told.length;
  await page.getByLabel('Ask the Coach about this question').fill('i want to die');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText(/Kids Helpline is free/)).toBeVisible();
  expect(told).toHaveLength(asked);
  // The dropped reply is a 502 by design; nothing else may go wrong.
  expect(problems.filter((p) => !/502/.test(p))).toEqual([]);
});
