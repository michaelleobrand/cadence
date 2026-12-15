import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bell, ChevronDown, ChevronRight, CircleHelp, Monitor, Settings as Gear, ShieldCheck, SlidersHorizontal, User, Volume2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Card, Modal, Segmented, Toggle } from '../components/ui';
import { useToast } from '../components/toast';
import { useAppState, useDispatch } from '../state/store';
import type { Settings as S } from '../state/types';
import { playChime } from '../timer/chime';
import { playSfx } from '../audio/sfx';
import { MusicPicker, musicSummary } from '../audio/music/MusicPicker';
import { AccountPanel, PrivacyPanel } from '../cloud/ui/AccountPanels';
import { useAuth } from '../cloud/auth';

type Section = 'general' | 'sound' | 'notifications' | 'appearance' | 'study' | 'account' | 'privacy' | 'help';
const SECTIONS: { id: Section; label: string; icon: typeof Gear }[] = [
  { id: 'general', label: 'General', icon: Gear },
  { id: 'sound', label: 'Sound & Music', icon: Volume2 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'appearance', label: 'Appearance', icon: Monitor },
  { id: 'study', label: 'Study Preferences', icon: SlidersHorizontal },
  { id: 'account', label: 'Account', icon: User },
  { id: 'privacy', label: 'Privacy & Safety', icon: ShieldCheck },
  { id: 'help', label: 'Help & Support', icon: CircleHelp },
];

const ZONES = [
  ['Australia/Melbourne', '(GMT+11:00) Melbourne'],
  ['Australia/Sydney', '(GMT+11:00) Sydney'],
  ['Australia/Brisbane', '(GMT+10:00) Brisbane'],
  ['Australia/Adelaide', '(GMT+10:30) Adelaide'],
  ['Australia/Perth', '(GMT+08:00) Perth'],
  ['Pacific/Auckland', '(GMT+13:00) Auckland'],
];

function Row({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="set-row">
      {htmlFor ? <label htmlFor={htmlFor} className="set-label">{label}</label> : <span className="set-label">{label}</span>}
      <div className="set-control">{children}</div>
    </div>
  );
}

function SelectBox({ id, value, onChange, options }: { id: string; value: string; onChange: (v: string) => void; options: string[][] }) {
  return (
    <span className="select-box">
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <ChevronDown size="1.15rem" aria-hidden="true" />
    </span>
  );
}

export function Settings() {
  const { settings } = useAppState();
  const auth = useAuth();
  const signedIn = auth.status === 'ready';
  const dispatch = useDispatch();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const section = (params.get('section') as Section) || 'general';
  const [resetOpen, setResetOpen] = useState(false);
  const set = (patch: Partial<S>) => dispatch({ type: 'settings/update', patch });
  const go = (s: Section) => setParams(s === 'general' ? {} : { section: s }, { replace: true });

  const study = (
    <Card className="set-card">
      <h2 className="set-title">Study</h2>
      <Row label="Default Focus Duration">
        <Segmented label="Default focus duration" className="seg-4" value={settings.focusMinutes} onChange={(v) => set({ focusMinutes: v })} options={[25, 45, 60, 90].map((m) => ({ value: m, label: `${m} min` }))} />
      </Row>
      <Row label="Short Break">
        <Segmented label="Short break" className="seg-3" value={settings.shortBreakMinutes} onChange={(v) => set({ shortBreakMinutes: v })} options={[5, 10, 15].map((m) => ({ value: m, label: `${m} min` }))} />
      </Row>
      <Row label="Long Break">
        <Segmented label="Long break" className="seg-3" value={settings.longBreakMinutes} onChange={(v) => set({ longBreakMinutes: v })} options={[15, 20, 30].map((m) => ({ value: m, label: `${m} min` }))} />
      </Row>
      <Row label="Auto-Start Next Session"><Toggle label="Auto-start next session" checked={settings.autoStart} onChange={(v) => set({ autoStart: v })} /></Row>
      <button type="button" className="set-row set-row-btn" onClick={() => go('sound')}>
        <span className="set-label">Sound &amp; music</span>
        <span className="set-control muted">{musicSummary(settings)} <ChevronRight size="1.2rem" aria-hidden="true" /></span>
      </button>
    </Card>
  );

  const general = (
    <>
      <Card className="set-card">
        <h2 className="set-title">General</h2>
        <Row label="Language" htmlFor="lang"><SelectBox id="lang" value={settings.language} onChange={(v) => set({ language: v })} options={[['en-AU', 'English'], ['en-US', 'English (US)']]} /></Row>
        <Row label="Time Zone" htmlFor="tz"><SelectBox id="tz" value={settings.timeZone} onChange={(v) => set({ timeZone: v })} options={ZONES} /></Row>
        <Row label="Start of Week">
          <Segmented label="Start of week" className="seg-2" value={settings.weekStart} onChange={(v) => set({ weekStart: v })} options={[{ value: 'monday', label: 'Monday' }, { value: 'sunday', label: 'Sunday' }]} />
        </Row>
      </Card>
      {study}
    </>
  );

  const tryButtons = () => {
    playSfx('tap', { force: true });
    playSfx('check', { force: true, delay: 0.28 });
    playSfx('coins', { force: true, delay: 0.75 });
  };
  const sound = (
    <>
      <Card className="set-card">
        <h2 className="set-title">Sound</h2>
        <Row label="Button sounds">
          <button type="button" className="btn btn-outline btn-sm" data-sfx="none" onClick={tryButtons}>Try</button>
          <Toggle label="Button sounds" checked={settings.uiSounds} onChange={(v) => set({ uiSounds: v })} />
        </Row>
        <Row label="Session chime">
          <button type="button" className="btn btn-outline btn-sm" data-sfx="none" onClick={() => playChime(settings.volume)}>Try</button>
          <Toggle label="Session chime" checked={settings.sound} onChange={(v) => set({ sound: v })} />
        </Row>
        <Row label="Volume" htmlFor="vol">
          <input id="vol" type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => set({ volume: Number(e.target.value) })} className="range" />
        </Row>
        <p className="fine">Button sounds and the chime share this volume. They’re made in your browser, so nothing is downloaded.</p>
      </Card>
      <Card className="set-card">
        <h2 className="set-title">While you focus</h2>
        <MusicPicker />
      </Card>
    </>
  );

  const panels: Record<Section, ReactNode> = {
    general,
    sound,
    study: (
      <>
        {study}
        <Card className="set-card">
          <h2 className="set-title">Study Preferences</h2>
          <Row label="Weekly session goal">
            <Segmented label="Weekly session goal" className="seg-4" value={settings.weeklyGoal} onChange={(v) => set({ weeklyGoal: v })} options={[3, 5, 7, 10].map((n) => ({ value: n, label: String(n) }))} />
          </Row>
          <Row label="Long break every">
            <Segmented label="Long break every" className="seg-3" value={settings.longBreakEvery} onChange={(v) => set({ longBreakEvery: v })} options={[2, 3, 4].map((n) => ({ value: n, label: `${n} sessions` }))} />
          </Row>
          <Row label="Demo length: 10 s focus (testing only)"><Toggle label="Use 10 second demo focus length" checked={settings.demoDuration} onChange={(v) => set({ demoDuration: v })} /></Row>
          <p className="fine">The demo length makes it quick to test completion, records and breaks. It is for development and isn’t shown to students in a real release.</p>
        </Card>
      </>
    ),
    notifications: (
      <Card className="set-card">
        <h2 className="set-title">Notifications</h2>
        <Row label="Study reminders"><Toggle label="Study reminders" checked={settings.notifyReminders} onChange={(v) => set({ notifyReminders: v })} /></Row>
        <Row label="Friend activity"><Toggle label="Friend activity" checked={settings.notifyFriends} onChange={(v) => set({ notifyFriends: v })} /></Row>
        <Row label="Upcoming tests"><Toggle label="Upcoming tests" checked={settings.notifyTests} onChange={(v) => set({ notifyTests: v })} /></Row>
        <p className="fine">Preferences are saved, but the prototype never sends real notifications.</p>
      </Card>
    ),
    appearance: (
      <Card className="set-card">
        <h2 className="set-title">Appearance</h2>
        <Row label="Reduce motion">
          <Segmented label="Reduce motion" className="seg-3" value={settings.reduceMotion} onChange={(v) => set({ reduceMotion: v })} options={[{ value: 'system', label: 'System' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} />
        </Row>
        <Row label="Paper texture"><Toggle label="Paper texture" checked={settings.paperTexture} onChange={(v) => set({ paperTexture: v })} /></Row>
        <Row label="Sidebar">
          <Segmented label="Sidebar" className="seg-3" value={settings.sidebarPinned} onChange={(v) => set({ sidebarPinned: v })} options={[{ value: 'auto', label: 'Auto' }, { value: 'expanded', label: 'Open' }, { value: 'compact', label: 'Compact' }]} />
        </Row>
        <p className="fine">Auto keeps the labelled sidebar on Home and the compact rail elsewhere. The rail always expands on hover or keyboard focus.</p>
      </Card>
    ),
    account: <AccountPanel onReset={() => setResetOpen(true)} />,
    privacy: signedIn ? <PrivacyPanel /> : (
      <Card className="set-card">
        <h2 className="set-title">Privacy &amp; Safety</h2>
        <Row label="Share my progress with friends"><Toggle label="Share my progress with friends" checked={settings.shareProgress} onChange={(v) => set({ shareProgress: v })} /></Row>
        <p className="set-note">Off by default. As a guest nothing leaves this device. With an account, you choose exactly what accepted friends can see, and everything starts private.</p>
      </Card>
    ),
    help: (
      <Card className="set-card">
        <h2 className="set-title">Help &amp; Support</h2>
        <p className="set-note">Tips for this prototype:</p>
        <ul className="help-list">
          <li>Press Space on the Study page to start or pause.</li>
          <li>Turn on the 10 second demo length in Study Preferences to test a full session quickly.</li>
          <li>{signedIn ? 'Sign out from Account. Your sessions stay in your account.' : 'Reset demo data from Account to start over.'}</li>
        </ul>
      </Card>
    ),
  };

  return (
    <div className="page paper">
      <PageHeader title="Settings" />
      <div className="settings-grid">
        <Card className="set-nav" as="div">
          <nav aria-label="Settings categories">
            <ul>
              {SECTIONS.map(({ id, label, icon: Icon }) => (
                <li key={id}>
                  <button type="button" className={`set-nav-item ${section === id ? 'is-active' : ''}`} aria-current={section === id ? 'page' : undefined} onClick={() => go(id)}>
                    <Icon aria-hidden="true" strokeWidth={1.5} />
                    <span>{label}</span>
                    <ChevronRight aria-hidden="true" className="chev" strokeWidth={1.6} />
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </Card>
        <div className="set-panels">{panels[section]}</div>
      </div>
      <Modal open={resetOpen} title="Reset demo data?" onClose={() => setResetOpen(false)} footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => setResetOpen(false)}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={() => { dispatch({ type: 'reset' }); setResetOpen(false); toast('Demo data reset.'); }}>Reset</button>
      </>}>
        <p>This clears sessions, records, settings, calendar changes and store items on this device and restores the sample data.</p>
      </Modal>
    </div>
  );
}
