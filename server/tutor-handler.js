// What /api/tutor does with a request, with everything that touches the network passed in
// so that it can be tested on its own. The order matters: cheap checks first, and the
// paid call to Claude last.
import { CARE_MESSAGE, REPLY_SCHEMA, SYSTEM_PROMPT, briefFor, checkReply, needsCare, readAsk, userMessage } from './tutor.generated.js';

/** The model the course uses. Change it here only. */
export const MODEL = 'claude-opus-5-5';
const MAX_BODY = 24_000;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const no = (error, status) => json({ error }, status);

/** The request to Claude for one part. */
export const modelRequest = (brief) => ({
  model: MODEL,
  max_tokens: 2000,
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
  output_config: { effort: 'low', format: { type: 'json_schema', schema: REPLY_SCHEMA } },
  system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
  messages: [{ role: 'user', content: userMessage(brief) }],
});

/**
 * @param deps.live    is live AI switched on?
 * @param deps.student (token) => the signed-in student's id, or null
 * @param deps.take    (kind, id, token) => false when this student is over the limit
 * @param deps.ask     (request) => Claude's message. Throws { busy: true } when rate limited.
 * @param deps.log     (event) => void. Never given anything a student typed.
 */
export function createHandler({ live, student, take, ask, log }) {
  return async function handle(request) {
    if (!live()) return no('Live AI is not switched on.', 503);
    const raw = await request.text();
    if (raw.length > MAX_BODY) return no('Too long.', 413);
    let body;
    try { body = JSON.parse(raw); } catch { return no('Expected JSON.', 400); }
    const read = readAsk(body);
    if (!read.ok) return no(read.error, 400);
    const req = read.value;

    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
    const id = token && token.length <= 4096 ? await student(token) : null;
    if (!id) return no('Sign in for live AI.', 401);

    if (req.part === 'report') {
      if (!(await take('report', id, token))) return no('Too many reports today.', 429);
      log({ event: 'tutor-report', about: req.about, reply: req.reply });
      return json({ ok: true });
    }

    // Someone in trouble gets help at once, whatever their limit, and without the AI.
    if ('student' in req && needsCare(req.student)) return json({ text: CARE_MESSAGE, care: true });

    // Everything Claude is told is worked out here, from the question's own code.
    const made = briefFor(req);
    if (!made.ok) return no(made.error, 400);
    if (!(await take('reply', id, token))) return no("Today's live AI limit is used up.", 429);

    try {
      const message = await ask(modelRequest(made.brief));
      // Anything but a finished reply is no reply: refused, cut off, or not in the agreed form.
      if (message.stop_reason !== 'end_turn') { log({ event: 'tutor-no-reply', part: req.part, reason: message.stop_reason }); return no('No reply this time.', 502); }
      const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const checked = checkReply(made.brief, text);
      if (!checked.ok) { log({ event: 'tutor-reply-dropped', part: req.part, reason: checked.reason }); return no('No reply this time.', 502); }
      return json({ text: checked.text });
    } catch (error) {
      if (error?.busy) return no('Live AI is busy. Try again soon.', 503);
      log({ event: 'tutor-error', part: req.part, status: error?.status ?? null, name: error?.name ?? 'Error' });
      return no('No reply this time.', 502);
    }
  };
}

/** The standby limit, for when the database cannot be asked. Kept in memory, so each copy of the function counts for itself. */
export function createLimiter({ perDay, perMinute }) {
  const seen = new Map(); // id -> { day, count, minute, inMinute }
  return {
    take(id, now = Date.now()) {
      const day = Math.floor(now / 86_400_000);
      const minute = Math.floor(now / 60_000);
      const s = seen.get(id) ?? { day, count: 0, minute, inMinute: 0 };
      if (s.day !== day) { s.day = day; s.count = 0; }
      if (s.minute !== minute) { s.minute = minute; s.inMinute = 0; }
      const ok = s.count < perDay && s.inMinute < perMinute;
      if (ok) { s.count += 1; s.inMinute += 1; }
      seen.delete(id); seen.set(id, s);
      if (seen.size > 5000) seen.delete(seen.keys().next().value);
      return ok;
    },
  };
}

/** Asks the database whether this student may have another reply, and falls back to the standby limit if it cannot say. */
export function createTake({ url, key, fetch: get = fetch, standby = { reply: createLimiter({ perDay: 80, perMinute: 12 }), report: createLimiter({ perDay: 30, perMinute: 5 }) } }) {
  return async (kind, id, token) => {
    try {
      const res = await get(`${url()}/rest/v1/rpc/tutor_take`, {
        method: 'POST', headers: { apikey: key(), authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_kind: kind }), signal: AbortSignal.timeout(4000),
      });
      if (res.ok) return true;
      const body = await res.json().catch(() => null);
      if (body?.message === 'rate_limited') return false;
    } catch { /* the database is out of reach */ }
    return standby[kind].take(id);
  };
}
