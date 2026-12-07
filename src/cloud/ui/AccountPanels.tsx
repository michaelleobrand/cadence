import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Modal, Toggle } from '../../components/ui';
import { useToast } from '../../components/toast';
import { useAuth } from '../auth';
import { api, updateOwnRow, type PrivacySettings, type PublicProfile } from '../api';
import { friendlyError } from '../errors';
import { ProfileForm } from './ProfileForm';
import { useSocial } from '../social';

function Row({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="set-row">
      <span className="set-label">{label}{hint && <small className="set-hint">{hint}</small>}</span>
      <div className="set-control">{children}</div>
    </div>
  );
}

export function AccountPanel({ onReset }: { onReset: () => void }) {
  const auth = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const p = auth.summary?.profile;

  if (auth.status === 'disabled' || auth.status === 'guest' || auth.status === 'loading') {
    return (
      <Card className="set-card">
        <h2 className="set-title">Account</h2>
        <p className="set-note">{auth.status === 'disabled' ? 'Accounts aren’t available in this preview. Everything is saved only in this browser.' : 'You’re using Cadence as a guest. Your timer, records and settings are saved only in this browser.'}</p>
        {auth.status === 'guest' && <Row label="Sync, friends and studying together"><Link to="/signin" className="btn btn-primary">Sign in or create account</Link></Row>}
        <Row label="Guest data on this device"><button type="button" className="btn btn-outline" onClick={onReset}>Reset demo data</button></Row>
      </Card>
    );
  }

  const exportData = async () => {
    setBusy(true);
    try {
      const data = await api.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `cadence-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      toast('Your data was downloaded.');
    } catch (e) { toast(friendlyError(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <Card className="set-card">
        <h2 className="set-title">Profile</h2>
        {editing && p ? (
          <>
            <ProfileForm id="edit-profile" initial={{ username: p.username ?? '', displayName: p.display_name ?? '', avatarKey: p.avatar_key }} onSaved={() => { setEditing(false); void auth.refresh(); toast('Profile updated.'); }} />
            <div className="set-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
              <button type="submit" form="edit-profile" className="btn btn-primary">Save</button>
            </div>
          </>
        ) : (
          <>
            <Row label="Display name">{p?.display_name}</Row>
            <Row label="Username">@{p?.username}</Row>
            <Row label="Edit profile"><button type="button" className="btn btn-outline" onClick={() => setEditing(true)}>Edit</button></Row>
          </>
        )}
      </Card>
      <Card className="set-card">
        <h2 className="set-title">Account</h2>
        <Row label="Email" hint="Only you can see this.">{auth.email ?? 'Signed in with Google'}</Row>
        <Row label="Sign out"><button type="button" className="btn btn-outline" onClick={() => void auth.signOut()}>Sign out</button></Row>
        <Row label="Sign out other devices" hint="Ends every other signed-in session.">
          <button type="button" className="btn btn-outline" onClick={async () => { try { await auth.signOut('others'); toast('Other devices were signed out.'); } catch (e) { toast(friendlyError(e)); } }}>Sign out others</button>
        </Row>
        <Row label="Download my data" hint="Everything Cadence stores about you, as a JSON file.">
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void exportData()}>Download</button>
        </Row>
        <Row label="Delete account" hint="Permanently removes your account and study history.">
          <button type="button" className="btn btn-outline btn-danger" onClick={() => { setConfirmText(''); setDeleteOpen(true); }}>Delete…</button>
        </Row>
      </Card>
      <Modal open={deleteOpen} title="Delete your account?" onClose={() => setDeleteOpen(false)} footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => setDeleteOpen(false)}>Keep my account</button>
        <button type="button" className="btn btn-primary" disabled={busy || confirmText.trim().toLowerCase() !== (p?.username ?? '')} onClick={async () => {
          setBusy(true);
          try { await api.deleteAccount(); await auth.signOut('local'); toast('Your account was deleted.'); }
          catch (e) { toast(friendlyError(e)); } finally { setBusy(false); setDeleteOpen(false); }
        }}>Delete forever</button>
      </>}>
        <p>This permanently deletes your profile, friends, study sessions, records and coins. It can’t be undone. Reports you made, or that were made about you, are kept for safety review without a link to your account.</p>
        <label className="field"><span>Type your username (<strong>{p?.username}</strong>) to confirm</span><input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" /></label>
      </Modal>
    </>
  );
}

const PRIVACY_ROWS: { key: keyof PrivacySettings; label: string; hint: string }[] = [
  { key: 'share_online', label: 'Show friends when I’m online', hint: 'Online, offline and last seen.' },
  { key: 'share_studying', label: 'Show friends when I’m studying', hint: 'Needs “online” on. Shows studying or on a break, and for how long.' },
  { key: 'share_weekly_minutes', label: 'Share my study time this week', hint: 'Verified minutes only.' },
  { key: 'share_streak', label: 'Share my study streak', hint: '' },
  { key: 'share_records', label: 'Share records I collect', hint: 'Your three most recent records.' },
  { key: 'show_on_leaderboard', label: 'Appear on friends’ weekly leaderboard', hint: '' },
  { key: 'allow_friend_requests', label: 'Allow friend requests by username', hint: 'Invite links you create still work.' },
  { key: 'allow_room_invites', label: 'Allow friends to invite me to study rooms', hint: '' },
];

export function PrivacyPanel() {
  const auth = useAuth();
  const social = useSocial();
  const toast = useToast();
  const [blocked, setBlocked] = useState<(PublicProfile & { blocked_at: string })[]>([]);
  const signedIn = auth.status === 'ready';
  const priv = auth.summary?.privacy;
  useEffect(() => { if (signedIn) api.blocked().then(setBlocked).catch(() => {}); }, [signedIn]);

  if (!signedIn || !priv) return null;

  const set = async (key: keyof PrivacySettings, v: boolean) => {
    try { await updateOwnRow('privacy_settings', auth.userId!, { [key]: v }); await auth.refresh(); }
    catch (e) { toast(friendlyError(e)); }
  };

  return (
    <>
      <Card className="set-card">
        <h2 className="set-title">What friends can see</h2>
        <p className="set-note">Everything is off until you turn it on, and only accepted friends ever see it. Your email, age, school and goals are never shown.</p>
        {PRIVACY_ROWS.map((r) => (
          <Row key={r.key} label={r.label} hint={r.hint || undefined}>
            <Toggle label={r.label} checked={Boolean(priv[r.key])} onChange={(v) => void set(r.key, v)} />
          </Row>
        ))}
      </Card>
      <Card className="set-card">
        <h2 className="set-title">Blocked people</h2>
        {blocked.length === 0 ? <p className="set-note">You haven’t blocked anyone.</p> : (
          <ul className="blocked-list">
            {blocked.map((b) => (
              <li key={b.user_id}>
                <span><strong>{b.display_name}</strong> <span className="muted">@{b.username}</span></span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={async () => {
                  try { await api.unblock(b.user_id); setBlocked(blocked.filter((x) => x.user_id !== b.user_id)); void social.refresh('all'); toast(`${b.display_name} is unblocked.`); }
                  catch (e) { toast(friendlyError(e)); }
                }}>Unblock</button>
              </li>
            ))}
          </ul>
        )}
        <p className="fine">Blocking removes the friendship and stops requests and room invites in both directions. To report someone, use the menu beside their name on the Friends page.</p>
      </Card>
    </>
  );
}
