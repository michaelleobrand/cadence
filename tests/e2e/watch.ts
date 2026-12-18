import type { Page } from '@playwright/test';

/**
 * Collects everything that went wrong on a page: uncaught errors, console errors (which
 * include blocked requests and Content-Security-Policy violations) and failed requests
 * to our own origin. Tests assert the list is empty at the end.
 */
export function watch(page: Page, who = 'page'): string[] {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`${who}: uncaught ${e.name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${who}: console error: ${m.text()}`); });
  page.on('response', (r) => {
    const own = new URL(r.url()).origin === new URL(page.url() || r.url()).origin;
    if (own && r.status() >= 400) problems.push(`${who}: HTTP ${r.status()} for ${new URL(r.url()).pathname}`);
  });
  return problems;
}
