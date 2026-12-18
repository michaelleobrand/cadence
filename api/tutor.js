// /api/tutor: live replies for the Methods course's AI parts (Coach, Rival, Classmate,
// Examiner). The course works without it: every part has preset feedback, and the
// browser falls back to it whenever this function says no or fails.
//
// GET  -> { live: boolean }  whether live AI is switched on (a key is set).
// POST -> { text, followUp? } one reply. Needs a signed-in Cadence account
//         (Authorization: Bearer <Supabase access token>).
//
// Needs one environment variable in Vercel (never a VITE_ one, never in the code):
//   ANTHROPIC_API_KEY   a Claude API key from the Claude Console
// It also reads the public Supabase URL and publishable key to check who is signed in.
//
// Only maths reaches Claude: the question, the verified solution, the engine's verdict
// and the student's own words. No names, emails or account details.
import Anthropic from '@anthropic-ai/sdk';
import { MODEL, REPLY_SCHEMA, SYSTEM_PROMPT, buildUserMessage, checkReply, createLimiter, readRequest } from '../server/tutor.js';

const limiter = createLimiter();
const reportLimiter = createLimiter({ perDay: 30, perMinute: 5 });
let client = null;

const supabaseUrl = () => process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '';
const supabaseKey = () => process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const live = () => Boolean(process.env.ANTHROPIC_API_KEY && supabaseUrl() && supabaseKey());

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export function GET() {
  return json({ live: live() });
}

/** The signed-in user's id, checked with Supabase Auth, or null. */
async function userId(request) {
  const auth = request.headers.get('authorization') ?? '';
  const token = /^Bearer\s+(.+)$/i.exec(auth)?.[1];
  if (!token || token.length > 4096) return null;
  try {
    const res = await fetch(`${supabaseUrl()}/auth/v1/user`, {
      headers: { apikey: supabaseKey(), authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const user = await res.json();
    return typeof user?.id === 'string' ? user.id : null;
  } catch {
    return null;
  }
}

export async function POST(request) {
  if (!live()) return json({ error: 'Live AI is not switched on.' }, 503);
  const raw = await request.text();
  if (raw.length > 24_000) return json({ error: 'Too long.' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'Expected JSON.' }, 400); }
  const read = readRequest(body);
  if (!read.ok) return json({ error: read.error }, 400);
  const req = read.value;

  const id = await userId(request);
  if (!id) return json({ error: 'Sign in for live AI.' }, 401);

  // A student flagged an AI reply. Kept in the function logs for review: the reply and
  // the question only.
  if (req.role === 'report') {
    if (!reportLimiter.take(id)) return json({ error: 'Too many reports today.' }, 429);
    console.warn(JSON.stringify({ event: 'tutor-report', reply: req.student ?? '', context: req.question }));
    return json({ ok: true });
  }

  if (!limiter.take(id)) return json({ error: "Today's live AI limit is used up." }, 429);

  client ??= new Anthropic({ timeout: 18_000, maxRetries: 1 });
  try {
    const message = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: REPLY_SCHEMA } },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: buildUserMessage(req) }],
    });
    if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') {
      return json({ error: 'No reply this time.' }, 502);
    }
    const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const checked = checkReply(req, text);
    if (!checked.ok) {
      console.info(JSON.stringify({ event: 'tutor-reply-dropped', role: req.role, reason: checked.reason }));
      return json({ error: 'No reply this time.' }, 502);
    }
    return json(checked.reply);
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'Live AI is busy. Try again soon.' }, 503);
    if (error instanceof Anthropic.APIError) {
      console.error(JSON.stringify({ event: 'tutor-api-error', status: error.status ?? null }));
    } else {
      console.error(JSON.stringify({ event: 'tutor-error', message: error instanceof Error ? error.message : String(error) }));
    }
    return json({ error: 'No reply this time.' }, 502);
  }
}
