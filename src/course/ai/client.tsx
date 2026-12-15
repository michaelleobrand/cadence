// The course's AI, from the browser side. Each part (Coach, Rival, Classmate, Examiner)
// sends only the maths: the question, the verified solution, the engine's verdict and the
// student's own words as data. No names, emails or ages. If live AI is unavailable
// (offline preview, signed out, no key, daily cap, any error) every call resolves to null
// and the course shows its preset feedback instead, saying so on screen.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CLOUD_ENABLED, supabase } from '../../cloud/client';
import { useSignedIn } from '../../cloud/auth';

export type AiRole = 'coach' | 'ask' | 'why' | 'rival' | 'classmate' | 'examiner';

export interface AiRequest {
  role: AiRole;
  /** The question as the course writes it. */
  question: string;
  /** Verified worked solution lines. */
  solution: string[];
  /** The verified final answer, so the server can stop replies that give it away. */
  answer?: string;
  /** The engine's tag, when the student's work matches a known slip. */
  slip?: { name: string; preset: string };
  /** The student's own line, answer, question or explanation. Treated as data. */
  student?: string;
  /** What the engine decided, in words. */
  verdict?: string;
  /** Role-specific extras, such as the step being asked about or the points an explanation should cover. */
  extra?: Record<string, string>;
}

export interface AiReply { text: string; followUp?: string; note?: string }

export type AiStatus =
  | { live: true }
  | { live: false; reason: 'preview' | 'signed-out' | 'not-configured' | 'checking' | 'limit' | 'error' };

interface AiCtx {
  status: AiStatus;
  call: (req: AiRequest) => Promise<AiReply | null>;
  report: (text: string, context: string) => Promise<boolean>;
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

  const call = useCallback(async (req: AiRequest): Promise<AiReply | null> => {
    if (!status.live) return null;
    const t = await token();
    if (!t) return null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      const r = await fetch('/api/tutor', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
        body: JSON.stringify(req),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (r.status === 429) { setStatus({ live: false, reason: 'limit' }); return null; }
      if (!r.ok) return null;
      const j = (await r.json()) as Partial<AiReply>;
      return typeof j.text === 'string' && j.text.trim() ? { text: j.text.trim(), followUp: j.followUp, note: j.note } : null;
    } catch {
      return null;
    }
  }, [status.live]);

  const report = useCallback(async (text: string, context: string): Promise<boolean> => {
    const t = await token();
    if (!t) return false;
    try {
      const r = await fetch('/api/tutor', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
        body: JSON.stringify({ role: 'report', question: context.slice(0, 2000), solution: [], student: text.slice(0, 2000) }),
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
