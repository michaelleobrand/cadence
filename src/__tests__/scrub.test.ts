import { describe, expect, it } from 'vitest';
import { scrubBreadcrumb, scrubEvent, scrubSpan, scrubUrl } from '../observability/scrub';

const UID = '219c6a1b-41ce-48cf-8459-111356b4954e';
const TOKEN = 'Zk3n9QpLx2Vb7Rt5Wy8Ha1Jc4Md6Fs0G';

describe('scrubUrl', () => {
  it('drops invite tokens carried in the fragment', () => {
    expect(scrubUrl(`https://cadence.example/invite#${TOKEN}`)).toBe('https://cadence.example/invite');
  });
  it('drops sign-in codes and tokens in the query or fragment', () => {
    expect(scrubUrl('https://cadence.example/?code=abc123')).toBe('https://cadence.example/');
    expect(scrubUrl('https://cadence.example/reset-password#access_token=eyJx&refresh_token=r1&type=recovery')).toBe('https://cadence.example/reset-password');
  });
  it('drops user ids from Data API queries but keeps the path', () => {
    expect(scrubUrl(`https://ref.supabase.co/rest/v1/privacy_settings?user_id=eq.${UID}`)).toBe('https://ref.supabase.co/rest/v1/privacy_settings');
  });
  it('handles relative URLs and leaves clean ones alone', () => {
    expect(scrubUrl(`/invite#${TOKEN}`)).toBe('/invite');
    expect(scrubUrl('/friends')).toBe('/friends');
    expect(scrubUrl(undefined)).toBeUndefined();
  });
});

describe('scrubBreadcrumb', () => {
  it('never sends console output', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'test_alpha failed' })).toBeNull();
  });
  it('removes attributes such as aria-label from click selectors', () => {
    const b = scrubBreadcrumb({ category: 'ui.click', message: 'button.round-btn[aria-label="More options for Mia Chen"]' });
    expect(b!.message).toBe('button.round-btn');
  });
  it('cuts URLs in fetch and navigation breadcrumbs', () => {
    const f = scrubBreadcrumb({ category: 'fetch', data: { url: `https://ref.supabase.co/rest/v1/profiles?id=eq.${UID}`, method: 'GET', status_code: 200 } });
    expect(f!.data).toEqual({ url: 'https://ref.supabase.co/rest/v1/profiles', method: 'GET', status_code: 200 });
    const n = scrubBreadcrumb({ category: 'navigation', data: { from: '/friends', to: `/invite#${TOKEN}` } });
    expect(n!.data).toEqual({ from: '/friends', to: '/invite' });
  });
});

describe('scrubEvent', () => {
  it('keeps only the scrubbed page URL from the request and drops the user', () => {
    const e = scrubEvent({
      request: { url: `https://cadence.example/invite#${TOKEN}`, headers: { Referer: `https://cadence.example/?code=x` }, cookies: { a: 'b' }, query_string: 'code=x' },
      user: { id: UID, ip_address: '203.0.113.9', email: 'student@example.com' },
      breadcrumbs: [{ category: 'console', message: 'secret' }, { category: 'navigation', data: { to: `/invite#${TOKEN}` } }],
      exception: { values: [{ type: 'Error', value: 'boom' }] },
    });
    expect(e.request).toEqual({ url: 'https://cadence.example/invite' });
    expect(e.user).toBeUndefined();
    expect(e.breadcrumbs).toEqual([{ category: 'navigation', data: { to: '/invite' } }]);
    expect(JSON.stringify(e)).not.toMatch(new RegExp(`${TOKEN}|${UID}|203\\.0\\.113|@example|code=`));
    expect(e.exception).toEqual({ values: [{ type: 'Error', value: 'boom' }] });   // the error itself is kept
  });
  it('scrubs URLs inside transaction spans and trace data', () => {
    const e = scrubEvent({
      transaction: '/friends',
      contexts: { trace: { data: { 'url.full': `https://cadence.example/invite#${TOKEN}` } } },
      spans: [{ description: `GET https://ref.supabase.co/rest/v1/blocks?blocker_id=eq.${UID}`, data: { 'http.url': `https://ref.supabase.co/rest/v1/blocks?blocker_id=eq.${UID}`, 'http.query': `?blocker_id=eq.${UID}` } }],
    });
    expect(JSON.stringify(e)).not.toContain(UID);
    expect(JSON.stringify(e)).not.toContain(TOKEN);
    expect(e.spans![0].description).toBe('GET https://ref.supabase.co/rest/v1/blocks');
  });
});

describe('scrubSpan', () => {
  it('cuts the URL in a span name and drops query and fragment attributes', () => {
    const s = scrubSpan({
      name: `GET https://ref.supabase.co/rest/v1/blocks?blocker_id=eq.${UID}`,
      attributes: { 'url.full': `https://cadence.example/invite#${TOKEN}`, 'url.query': `blocker_id=eq.${UID}`, 'url.fragment': TOKEN, 'http.request.method': 'GET' },
    });
    expect(s.name).toBe('GET https://ref.supabase.co/rest/v1/blocks');
    expect(s.attributes).toEqual({ 'url.full': 'https://cadence.example/invite', 'http.request.method': 'GET' });
  });
});
