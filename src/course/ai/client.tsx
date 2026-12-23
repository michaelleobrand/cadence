// The course's AI, from the browser side. Each part (Coach, Rival, Classmate, Examiner)
// says only which question it is about and what the student typed; the server looks up the
// maths. No names, emails or ages. If live AI is unavailable (offline preview, signed out,
// no key, daily cap, any error) every call resolves to null and the course shows its preset
// feedback instead, saying so on screen.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CLOUD_ENABLED, supabase } from '../../cloud/client';
import { useSignedIn } from '../../cloud/auth';
import { type TutorAsk, aboutAsk } from '../tutor/ask';
import { CARE_MESSAGE, needsCare } from '../tutor/care';

/** `care` marks the message for a student who may be in trouble: Cadence's own words, not the AI's. */
export interface AiReply { text: string; care?: boolean }

export type AiStatus =
  | { live: true }
  | { live: false; reason: 'preview' | 'signed-out' | 'not-configured' | 'checking' | 'limit' | 'error' };

interface AiCtx {
  status: AiStatus;
  call: (ask: TutorAsk) => Promise<AiReply | null>;
  report: (reply: string, ask: TutorAsk) => Promise<boolean>;
}

const Ctx = createContext<AiCtx | null>(null);

async function token(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

// Asked once per visit: is live AI switched on (is there a key on the server)? A failed
// check is forgotten, so the next course visit asks again.
let liveCheck: Promise<boolean> | null = null;
function checkLive(): Promise<boolean> {
  liveCheck ??= fetch('/api/tutor', { method: 'GET', headers: { accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { live?: boolean } | null) => j?.live === true)
    .catch(() => { liveCheck = null; return false; });
  return liveCheck;
}

export function AiProvider({ children }: { children: ReactNode }) {
  const signedIn = useSignedIn();
  const [status, setStatus] = useState<AiStatus>(() => (CLOUD_ENABLED ? { live: false, reason: 'checking' } : { live: false, reason: 'preview' }));

  useEffect(() => {
    if (!CLOUD_ENABLED) { setStatus({ live: false, reason: 'preview' }); return; }
    if (!signedIn) { setStatus({ live: false, reason: 'signed-out' }); return; }
    let cancelled = false;
    setStatus({ live: false, reason: 'checking' });
    void checkLive().then((live) => { if (!cancelled) setStatus(live ? { live: true } : { live: false, reason: 'not-configured' }); });
    return () => { cancelled = true; };
  }, [signedIn]);

  const call = useCallback(async (ask: TutorAsk): Promise<AiReply | null> => {
    // Works with live AI off, too.
    if ('student' in ask && needsCare(ask.student)) return { text: CARE_MESSAGE, care: true };
    if (!status.live) return null;
    const t = await token();
    if (!t) return null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      const r = await fetch('/api/tutor', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
        body: JSON.stringify(ask),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (r.status === 429) { setStatus({ live: false, reason: 'limit' }); return null; }
      if (!r.ok) return null;
      const j = (await r.json()) as Partial<AiReply>;
      return typeof j.text === 'string' && j.text.trim() ? { text: j.text.trim(), ...(j.care === true && { care: true }) } : null;
    } catch {
      return null;
    }
  }, [status.live]);

  const report = useCallback(async (reply: string, ask: TutorAsk): Promise<boolean> => {
    const t = await token();
    if (!t) return false;
    try {
      const r = await fetch('/api/tutor', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
        body: JSON.stringify({ part: 'report', about: aboutAsk(ask), reply }),
      });
      return r.ok;
    } catch {
      return false;
    }
  }, []);

  const value = useMemo(() => ({ status, call, report }), [status, call, report]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAi(): AiCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAi outside AiProvider');
  return c;
}

export function aiStatusText(s: AiStatus): string {
  if (s.live) return 'Live AI';
  switch (s.reason) {
    case 'preview': return 'Preset feedback: live AI is off in this preview';
    case 'signed-out': return 'Preset feedback: sign in for live AI';
    case 'not-configured': return 'Preset feedback: live AI is not switched on yet';
    case 'checking': return 'Checking for live AI…';
    case 'limit': return "Preset feedback: today's AI limit is used up";
    case 'error': return 'Preset feedback: live AI is unavailable';
  }
}
