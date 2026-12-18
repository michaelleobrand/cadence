// Removes anything that could identify a student, or unlock their account, from error reports
// before they leave the browser. Kept free of Sentry imports so it can be unit tested.
//
// What can leak through a URL in Cadence:
//   * invite links carry their token in the fragment: /invite#<token>
//   * sign-in and password-reset redirects carry ?code=... or #access_token=...
//   * Data API calls carry user ids in the query: /rest/v1/privacy_settings?user_id=eq.<uuid>
// So every URL keeps only its origin and path. No Cadence route has personal data in its path.

type Dict = { [key: string]: any };

export function scrubUrl(url: string | undefined): string | undefined {
  if (url == null || url === '') return url;
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

/** Cuts every URL-like word in free text, e.g. a span named "GET https://host/path?query". */
export function scrubText(text: string): string {
  return text.replace(/\S*[?#]\S*/g, (word) => scrubUrl(word) ?? word);
}

const URL_KEYS = ['url', 'from', 'to', 'http.url', 'url.full', 'http.target', 'server.address.full'];
const DROP_KEYS = ['http.query', 'http.fragment', 'url.query', 'url.fragment'];

function scrubData<D extends Dict | undefined>(data: D): D {
  if (!data) return data;
  const out: Dict = { ...data };
  for (const k of URL_KEYS) if (typeof out[k] === 'string') out[k] = scrubUrl(out[k]);
  for (const k of DROP_KEYS) delete out[k];
  return out as D;
}

export interface BreadcrumbLike { category?: string; message?: string; data?: Dict }

/** Returns null to drop the breadcrumb. Console output can hold anything, so it never leaves. */
export function scrubBreadcrumb<B extends BreadcrumbLike>(b: B): B | null {
  if (b.category === 'console') return null;
  const out: B = { ...b, data: scrubData(b.data) };
  // Element attributes in click selectors (aria-label, title...) can contain display names.
  if (b.category?.startsWith('ui.')) out.message = b.message?.replace(/\[[^\]]*\]/g, '');
  if (b.category === 'navigation') out.message = scrubUrl(b.message);
  return out;
}

export interface EventLike {
  request?: { url?: string };
  user?: unknown;
  breadcrumbs?: BreadcrumbLike[];
  transaction?: string;
  contexts?: Dict;
  spans?: { description?: string; data?: Dict }[];
}

/** Error events: keep the error and its stack, scrub everything that describes the person or page. */
export function scrubEvent<E extends EventLike>(event: E): E {
  const out: EventLike = { ...event };
  if (event.request) out.request = { url: scrubUrl(event.request.url) };   // no headers, cookies, query or body
  delete out.user;
  if (event.breadcrumbs) out.breadcrumbs = event.breadcrumbs.map((b) => scrubBreadcrumb(b)).filter((b) => b != null);
  if (event.spans) out.spans = event.spans.map((s) => ({ ...s, description: s.description && scrubText(s.description), data: scrubData(s.data) }));
  if (typeof event.transaction === 'string') out.transaction = scrubUrl(event.transaction);
  const trace = event.contexts?.trace as Dict | undefined;
  if (trace?.data) out.contexts = { ...event.contexts, trace: { ...trace, data: scrubData(trace.data) } };
  return out as E;
}

export interface StreamedSpanLike { name: string; attributes?: Dict }

/** Performance spans (sent on their own in SDK v11): scrub the name and URL attributes. */
export function scrubSpan<S extends StreamedSpanLike>(span: S): S {
  return { ...span, name: scrubText(span.name), attributes: scrubData(span.attributes) };
}
