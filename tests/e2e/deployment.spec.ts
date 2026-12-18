import { expect, test } from './fixtures';

// Checks that only make sense on a real Vercel deployment (E2E_BASE_URL set).
test.skip(!process.env.E2E_BASE_URL, 'only for a hosted deployment');

test('functions run in Sydney and report the deployed commit', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
  expect(body.region).toBe('syd1');
  expect(body.commit).toMatch(/^[0-9a-f]{7}$/);
});

test('pages are served with the security headers', async ({ request }) => {
  const res = await request.get('/friends');
  expect(res.status()).toBe(200);
  const h = res.headers();
  expect(h['content-security-policy']).toContain("default-src 'self'");
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['strict-transport-security']).toBeTruthy();
});

test('hashed assets are cached for a year, the page itself is not', async ({ request, page }) => {
  await page.goto('/');
  const script = await page.locator('script[type="module"][src^="/assets/"]').first().getAttribute('src');
  const asset = await request.get(script!);
  expect(asset.headers()['cache-control']).toContain('immutable');
  const html = await request.get('/');
  expect(html.headers()['cache-control'] ?? '').not.toContain('immutable');
});
