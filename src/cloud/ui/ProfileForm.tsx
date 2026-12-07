import { useEffect, useState } from 'react';
import { api } from '../api';
import { AVATAR_KEYS, avatarArt } from '../avatars';
import { friendlyError } from '../errors';
import { CheckBox } from '../../components/ui';

export interface ProfileDraft { username: string; displayName: string; avatarKey: string }

/** Username, display name and illustrated avatar. Used for onboarding and in Settings. */
export function ProfileForm({ id, initial, onboarding, onSaved }: { id: string; initial: ProfileDraft; onboarding?: boolean; onSaved: (p: ProfileDraft) => void }) {
  const [d, setD] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [check, setCheck] = useState<{ state: 'idle' | 'checking' | 'ok' | 'bad'; msg?: string }>({ state: 'idle' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const uname = d.username.trim().toLowerCase();

  useEffect(() => {
    if (!uname || uname === initial.username) { setCheck({ state: 'idle' }); return; }
    if (!/^[a-z0-9_]{3,20}$/.test(uname)) { setCheck({ state: 'bad', msg: '3–20 letters, numbers or underscores.' }); return; }
    setCheck({ state: 'checking' });
    const t = window.setTimeout(() => {
      api.usernameAvailable(uname).then((r) => setCheck(r.available ? { state: 'ok', msg: 'Available' } : { state: 'bad', msg: r.reason === 'reserved' ? 'That name is reserved.' : r.reason === 'taken' ? 'Already taken.' : 'Not allowed.' }))
        .catch((e) => setCheck({ state: 'bad', msg: friendlyError(e) }));
    }, 500);
    return () => window.clearTimeout(t);
  }, [uname, initial.username]);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      await api.saveProfile(uname, d.displayName.trim(), d.avatarKey, onboarding ? confirm : false);
      onSaved({ ...d, username: uname });
    } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
  };

  const can = uname.length >= 3 && d.displayName.trim().length >= 1 && check.state !== 'bad' && check.state !== 'checking' && (!onboarding || confirm) && !busy;
  return (
    <form id={id} className="form-stack profile-form" onSubmit={(e) => { e.preventDefault(); if (can) void submit(); }}>
      <label className="field">
        <span>Username</span>
        <input value={d.username} onChange={(e) => setD({ ...d, username: e.target.value.replace(/\s/g, '') })} maxLength={20} autoComplete="off" spellCheck={false} placeholder="e.g. quiet_owl" aria-describedby={`${id}-uname-help`} />
        <small id={`${id}-uname-help`} className={`field-help ${check.state === 'bad' ? 'is-bad' : check.state === 'ok' ? 'is-ok' : ''}`}>
          {check.state === 'checking' ? 'Checking…' : check.msg ?? 'Friends add you with this exact name. Avoid your full name or school.'}
        </small>
      </label>
      <label className="field">
        <span>Display name</span>
        <input value={d.displayName} onChange={(e) => setD({ ...d, displayName: e.target.value })} maxLength={30} placeholder="What friends see, e.g. Mia" />
      </label>
      <fieldset className="field">
        <legend>Avatar</legend>
        <div className="avatar-picker" role="radiogroup" aria-label="Choose an avatar">
          {AVATAR_KEYS.map((k, i) => {
            const a = avatarArt(k);
            return (
              <label key={k} className={`avatar-choice ${d.avatarKey === k ? 'is-active' : ''}`}>
                <input type="radio" name={`${id}-avatar`} checked={d.avatarKey === k} onChange={() => setD({ ...d, avatarKey: k })} />
                <img src={a.src} srcSet={a.srcSet} sizes="4rem" alt={`Illustrated avatar ${i + 1}`} />
              </label>
            );
          })}
        </div>
      </fieldset>
      {onboarding && (
        <CheckBox checked={confirm} onChange={() => setConfirm((c) => !c)}
          label={<>I’m 13 or older, or my parent or guardian has agreed to me using Cadence, and I agree to the Terms and Privacy Notice.</>} />
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}
