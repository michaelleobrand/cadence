import { useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { api } from '../api';
import { friendlyError } from '../errors';
import { loadImportState, saveImportState } from '../sync';
import { Modal } from '../../components/ui';
import { useToast } from '../../components/toast';
import { ProfileForm } from './ProfileForm';

/** First-run profile setup, then an optional, one-time import of genuine guest history. */
export function CloudDialogs() {
  const auth = useAuth();
  const toast = useToast();
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const uid = auth.userId;
  const imp = uid ? loadImportState(uid) : null;

  useEffect(() => {
    if (auth.status !== 'ready' || !uid) return;
    const s = loadImportState(uid);
    if (!s.decided && s.candidates.length > 0) setImportOpen(true);
  }, [auth.status, uid]);

  const decide = async (doImport: boolean) => {
    if (!uid) return;
    const s = loadImportState(uid);
    if (doImport) {
      setBusy(true);
      try {
        const r = await api.importHistory(s.candidates);
        toast(r.imported ? `${r.imported} study ${r.imported === 1 ? 'session' : 'sessions'} added to your account.` : 'Those sessions were already in your account.');
        await auth.refresh();
      } catch (e) { toast(friendlyError(e)); setBusy(false); return; }
      setBusy(false);
    }
    saveImportState(uid, { decided: true, candidates: [] });
    setImportOpen(false);
  };

  const minutes = imp?.candidates.reduce((a, c) => a + c.minutes, 0) ?? 0;
  return (
    <>
      <Modal open={auth.status === 'needs-profile'} title="Set up your Cadence profile" onClose={() => { void auth.signOut(); }} footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => { void auth.signOut(); }}>Sign out</button>
        <button type="submit" form="onboarding" className="btn btn-primary">Save profile</button>
      </>}>
        <p className="set-note">Your profile is private by default. Friends only see what you choose to share in Privacy &amp; Safety, and nobody can browse or search for you.</p>
        <ProfileForm id="onboarding" onboarding initial={{ username: '', displayName: '', avatarKey: 'avatar-1' }} onSaved={() => { void auth.refresh(); toast('Profile saved. Welcome to Cadence.'); }} />
      </Modal>
      <Modal open={importOpen} title="Bring your study history?" onClose={() => setImportOpen(false)} footer={<>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void decide(false)}>Don’t import</button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void decide(true)}>{busy ? 'Importing…' : 'Import'}</button>
      </>}>
        <p>We found {imp?.candidates.length ?? 0} study {imp?.candidates.length === 1 ? 'session' : 'sessions'} ({minutes} min) that you completed on this device as a guest.</p>
        <p className="fine">Sample data and 10-second demo sessions are left out. Imported sessions join your history and streak, but don’t earn coins or count on leaderboards, because they weren’t timed online. Importing twice never creates duplicates.</p>
      </Modal>
    </>
  );
}
