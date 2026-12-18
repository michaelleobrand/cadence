import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArtImg, Card, Tabs } from '../components/ui';
import { useAuth } from '../cloud/auth';
import { useToast } from '../components/toast';

type Mode = 'signin' | 'signup' | 'reset';

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

export function SignIn() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');

  useEffect(() => { if (auth.status === 'ready' || auth.status === 'needs-profile') navigate('/', { replace: true }); }, [auth.status, navigate]);
  // A note about the email link or Google sign-in the student came back from lasts until they act or leave.
  const { clearNotice } = auth;
  useEffect(() => clearNotice, [clearNotice]);

  if (auth.status === 'disabled') {
    return (
      <div className="page paper auth-page">
        <Card className="auth-card">
          <ArtImg name="branding/vertical-logo-dark" className="auth-logo" sizes="9rem" eager alt="Cadence" />
          <p className="set-note">Accounts aren’t available in this preview. Everything here runs as a guest on this device. Run the full app with a Supabase project configured to sign in.</p>
          <Link to="/" className="btn btn-primary btn-wide">Continue as guest</Link>
        </Card>
      </div>
    );
  }

  // The auth calls throw errors already worded for students (cloud/authErrors.ts).
  const say = (e: unknown) => setError(e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

  const submit = async () => {
    setError(''); setSent(''); auth.clearNotice(); setBusy(true);
    try {
      if (mode === 'signin') await auth.signInWithPassword(email, password);
      else if (mode === 'signup') {
        const r = await auth.signUp(email, password);
        if (r.needsConfirmation) setSent('Check your email for a link to confirm your account. Open it in this browser to sign straight in.');
      } else {
        await auth.sendPasswordReset(email);
        setSent('If that email has an account, a reset link is on its way.');
      }
    } catch (e) {
      say(e);
    } finally { setBusy(false); }
  };

  const google = async () => {
    setError(''); setSent(''); auth.clearNotice(); setBusy(true);
    try { await auth.signInWithGoogle(); } catch (e) { say(e); setBusy(false); }
  };

  return (
    <div className="page paper auth-page">
      <ArtImg name="botanical/header-bough" className="auth-bough" sizes="26rem" eager />
      <Card className="auth-card">
        <ArtImg name="branding/vertical-logo-dark" className="auth-logo" sizes="9rem" eager alt="Cadence" />
        {mode !== 'reset' && (
          <Tabs label="Account" value={mode} onChange={(m) => { setMode(m); setError(''); setSent(''); auth.clearNotice(); }} tabs={[{ id: 'signin', label: 'Sign in' }, { id: 'signup', label: 'Create account' }]} />
        )}
        {mode === 'reset' && <h1 className="auth-title">Reset your password</h1>}
        {auth.notice && <p className={auth.notice.tone === 'error' ? 'form-error' : 'form-ok'} role={auth.notice.tone === 'error' ? 'alert' : 'status'}>{auth.notice.text}</p>}
        <form className="form-stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label className="field"><span>Email</span>
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {mode !== 'reset' && (
            <label className="field"><span>Password</span>
              <input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={mode === 'signup' ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
              {mode === 'signup' && <small className="field-help">At least 8 characters.</small>}
            </label>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          {sent && <p className="form-ok" role="status">{sent}</p>}
          <button type="submit" className="btn btn-primary btn-wide" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
          </button>
        </form>
        {mode !== 'reset' && (
          <>
            <div className="auth-or" aria-hidden="true"><span>or</span></div>
            <button type="button" className="btn btn-outline btn-wide" disabled={busy} onClick={() => void google()}><GoogleMark /> Continue with Google</button>
          </>
        )}
        <div className="auth-links">
          {mode === 'signin' && <button type="button" className="link-quiet" onClick={() => { setMode('reset'); setError(''); setSent(''); auth.clearNotice(); }}>Forgot password?</button>}
          {mode === 'reset' && <button type="button" className="link-quiet" onClick={() => { setMode('signin'); setError(''); setSent(''); }}>Back to sign in</button>}
          <Link to="/" className="link-quiet">Continue as a guest</Link>
        </div>
        <p className="fine">Guests can use the focus timer on this device. An account adds sync across devices, friends and studying together. We never show your email to other students.</p>
      </Card>
    </div>
  );
}

export function ResetPassword() {
  const auth = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const can = auth.session != null;
  return (
    <div className="page paper auth-page">
      <Card className="auth-card">
        <h1 className="auth-title">Choose a new password</h1>
        {!can ? <p className="set-note">Open the reset link from your email on this device to continue.</p> : (
          <form className="form-stack" onSubmit={async (e) => {
            e.preventDefault(); setError('');
            try { await auth.updatePassword(pw); toast('Password updated.'); navigate('/'); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
          }}>
            <label className="field"><span>New password</span><input type="password" minLength={8} required autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button type="submit" className="btn btn-primary btn-wide">Save password</button>
          </form>
        )}
      </Card>
    </div>
  );
}
