import { test as base, expect, type BrowserContext } from '@playwright/test';

// On a hosted Vercel deployment (E2E_BASE_URL set), requests to the site itself carry two
// extra headers: the Protection Bypass for Automation secret, which lets the tests through
// deployment protection on preview links, and x-vercel-skip-toolbar, which keeps the Vercel
// Toolbar out of the page. Only requests to the site get them. Calls to Supabase and Sentry
// stay unchanged, because extra headers there would trigger CORS preflights they reject.
const hostedUrl = process.env.E2E_BASE_URL;
const bypass = process.env.VERCEL_PROTECTION_BYPASS;

export const siteHeaders: Record<string, string> = hostedUrl
  ? { 'x-vercel-skip-toolbar': '1', ...(bypass ? { 'x-vercel-protection-bypass': bypass } : {}) }
  : {};

/** Adds the site-only headers to every request a browser context makes to the site. */
export async function addSiteHeaders(context: BrowserContext): Promise<void> {
  if (!hostedUrl) return;
  const origin = new URL(hostedUrl).origin;
  await context.route(
    (url) => url.origin === origin,
    (route) => route.continue({ headers: { ...route.request().headers(), ...siteHeaders } }),
  );
}

export const test = base.extend<{ siteHeadersOnContext: void }>({
  siteHeadersOnContext: [async ({ context }, use) => {
    await addSiteHeaders(context);
    await use();
  }, { auto: true }],
  // API requests in tests (request.get) go only to the site, so they can carry the headers.
  request: async ({ playwright, baseURL }, use) => {
    const request = await playwright.request.newContext({ baseURL, extraHTTPHeaders: siteHeaders });
    await use(request);
    await request.dispose();
  },
});

export { expect };
