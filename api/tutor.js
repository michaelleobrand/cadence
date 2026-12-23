// /api/tutor: live replies for the Methods course's AI parts (Coach, Rival, Classmate,
// Examiner). The course works without it: every part has preset feedback, and the
// browser falls back to it whenever this function says no or fails.
//
// GET  -> { live: boolean }  whether live AI is switched on (a key is set).
// POST -> { text } one reply. Needs a signed-in Cadence account
//         (Authorization: Bearer <Supabase access token>).
//
// Needs one environment variable in Vercel (never a VITE_ one, never in the code):
//   ANTHROPIC_API_KEY   a Claude API key from the Claude Console
// It also reads the public Supabase URL and publishable key to check who is signed in.
//
// The browser says only which question it means and what the student typed. This function
// rebuilds the question, its solution and the verdict itself (server/tutor-handler.js),
// so only maths and the student's own words reach Claude: no names, emails or accounts.
import Anthropic from '@anthropic-ai/sdk';
import { createHandler, createTake } from '../server/tutor-handler.js';

const supabaseUrl = () => process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '';
const supabaseKey = () => process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const live = () => Boolean(process.env.ANTHROPIC_API_KEY && supabaseUrl() && supabaseKey());

export function GET() {
  return Response.json({ live: live() }, { headers: { 'cache-control': 'no-store' } });
}

/** The signed-in student's id, checked with Supabase Auth, or null. */
async function student(token) {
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

let client = null;
async function ask(request) {
  client ??= new Anthropic({ timeout: 18_000, maxRetries: 1 });
  try {
    return await client.beta.messages.create(request);
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) throw Object.assign(new Error('busy'), { busy: true });
    throw error;
  }
}

export const POST = createHandler({
  live, student, ask,
  take: createTake({ url: supabaseUrl, key: supabaseKey }),
  log: (event) => console.info(JSON.stringify(event)),
});
