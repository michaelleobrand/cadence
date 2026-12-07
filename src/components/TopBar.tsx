import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, Users } from 'lucide-react';
import { useAppState } from '../state/store';
import { friendsOnline } from '../state/selectors';
import { useAuth } from '../cloud/auth';
import { onlineCount, useSocial } from '../cloud/social';
import { avatarArt } from '../cloud/avatars';
import { IS_ARTIFACT } from '../router';

export function OnlinePill({ dark }: { dark?: boolean }) {
  const s = useAppState();
  const auth = useAuth();
  const social = useSocial();
  const signedIn = auth.status === 'ready';
  // Signed in: friends you can see online. The artifact preview keeps its labelled simulation.
  const n = signedIn ? onlineCount(social.friends) : IS_ARTIFACT ? friendsOnline(s) : null;
  const title = signedIn ? 'Friends online now (only those who share their status)' : IS_ARTIFACT ? 'Simulated in this preview' : 'Sign in to study with friends';
  return (
    <Link to="/friends" className={`online-pill ${dark ? 'is-dark' : ''}`} title={title}>
      <Users size="1.15rem" strokeWidth={1.6} aria-hidden="true" />
      <span>{n == null ? 'Friends' : `${n} online`}</span>
      {n != null && n > 0 && <span className="online-dot" aria-hidden="true" />}
    </Link>
  );
}

export function ProfileMenu() {
  const { studentName, store } = useAppState();
  const auth = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const signedIn = auth.status === 'ready';
  const profile = auth.summary?.profile;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const go = (to: string) => { setOpen(false); navigate(to); };
  const name = signedIn ? (profile?.display_name ?? studentName) : studentName;
  const pic = signedIn ? avatarArt(profile?.avatar_key) : null;
  return (
    <div className="profile" ref={ref}>
      <button type="button" className="profile-btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)} aria-label={`Profile menu for ${name}`}>
        <span className="profile-avatar" aria-hidden="true">{pic?.src ? <img src={pic.src} srcSet={pic.srcSet} sizes="3rem" alt="" /> : name.slice(0, 1)}</span>
        <ChevronDown size="1.1rem" aria-hidden="true" />
      </button>
      {open && (
        <div className="profile-menu card" role="menu">
          <div className="profile-head">
            <strong>{name}</strong>
            {signedIn
              ? <small>@{profile?.username} · {store.coins.toLocaleString()} coins</small>
              : <small>Guest on this device · {store.coins.toLocaleString()} demo coins</small>}
          </div>
          <button role="menuitem" type="button" onClick={() => go('/progress')}>Your progress</button>
          <button role="menuitem" type="button" onClick={() => go('/settings')}>Settings</button>
          {signedIn ? (
            <>
              <button role="menuitem" type="button" onClick={() => go('/settings?section=account')}>Account</button>
              <button role="menuitem" type="button" onClick={() => { setOpen(false); void auth.signOut(); }}>Sign out</button>
            </>
          ) : (
            <>
              {auth.status !== 'disabled' && <button role="menuitem" type="button" onClick={() => go('/signin')}>Sign in or create account</button>}
              <button role="menuitem" type="button" onClick={() => go('/settings?section=account')}>Reset demo data…</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
