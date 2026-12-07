import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Card, Avatar } from '../components/ui';
import { useAuth } from '../cloud/auth';
import { api, type PublicProfile } from '../cloud/api';
import { avatarArt } from '../cloud/avatars';
import { friendlyError } from '../cloud/errors';

const PENDING_KEY = 'cadence.pendingInvite';

/** Invite links look like /invite#<token>. The token stays in the fragment, so it is never sent to a web server. */
export function Invite() {
  const auth = useAuth();
  const location = useLocation();
  const [result, setResult] = useState<{ status: string; friend?: PublicProfile } | null>(null);
  const [error, setError] = useState('');
  const tried = useRef(false);

  const token = (location.hash || window.location.hash).replace(/^#/, '') || sessionStorage.getItem(PENDING_KEY) || '';

  useEffect(() => {
    if (token) sessionStorage.setItem(PENDING_KEY, token);
    if (auth.status !== 'ready' || !token || tried.current) return;
    tried.current = true;
    api.redeemInvite(token).then((r) => { setResult(r); sessionStorage.removeItem(PENDING_KEY); }).catch((e) => setError(friendlyError(e)));
  }, [auth.status, token]);

  let body;
  if (!token) body = <p className="set-note">This invite link is incomplete. Ask your friend to send it again.</p>;
  else if (auth.status === 'guest' || auth.status === 'disabled') body = (
    <>
      <p className="set-note">A friend invited you to study together on Cadence. Sign in or create an account to accept. The invite waits on this device.</p>
      <Link to="/signin" className="btn btn-primary btn-wide">Sign in to accept</Link>
    </>
  );
  else if (auth.status !== 'ready') body = <p className="set-note">Finish setting up your profile to accept the invite.</p>;
  else if (error) body = <p className="form-error">{error}</p>;
  else if (!result) body = <p className="set-note">Checking the invite…</p>;
  else if (result.status === 'friends' || result.status === 'already_friends') body = (
    <>
      <div className="invite-friend">
        <Avatar name={result.friend?.display_name ?? '?'} {...avatarArt(result.friend?.avatar_key)} size="lg" />
        <div><strong>{result.friend?.display_name}</strong><div className="muted">@{result.friend?.username}</div></div>
      </div>
      <p className="set-note">{result.status === 'friends' ? 'You’re now friends.' : 'You’re already friends.'} You can study together and, if they choose to share it, see when they’re studying.</p>
      <Link to="/friends" className="btn btn-primary btn-wide">Open Friends</Link>
    </>
  );
  else if (result.status === 'own_invite') body = <p className="set-note">This is your own invite link. Send it to a friend you know.</p>;
  else body = <p className="set-note">This invite has expired, was already used, or was cancelled. Ask your friend for a new link.</p>;

  return (
    <div className="page paper auth-page">
      <Card className="auth-card">
        <h1 className="auth-title">Friend invite</h1>
        {body}
      </Card>
    </div>
  );
}
