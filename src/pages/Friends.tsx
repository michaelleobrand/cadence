import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, Check, ChevronDown, Copy, Link2, MoreHorizontal, Play, Plus, Trophy, UserPlus, Users, Video, X } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import flameArt from '../assets/cvp/ui/flame.svg';
import { ArtImg, Avatar, Card, CardTitle, CheckBox, Modal, PresenceDot, ProgressBar, Tabs, Toggle } from '../components/ui';
import { useToast } from '../components/toast';
import { IS_ARTIFACT } from '../router';
import { useAuth } from '../cloud/auth';
import { useSocial } from '../cloud/social';
import { useCloud } from '../cloud/sync';
import { api, updateOwnRow, type FriendView, type ReportReason, type RoomView } from '../cloud/api';
import { avatarArt } from '../cloud/avatars';
import { friendlyError } from '../cloud/errors';
import { formatMinutes } from '../state/dates';
import { useAppState } from '../state/store';
import type { Presence } from '../state/types';
import { FriendsSample } from './FriendsSample';

type Tab = 'friends' | 'together' | 'leaderboard';

export function Friends() {
  const auth = useAuth();
  if (auth.status === 'ready') return <SocialFriends />;
  if (IS_ARTIFACT || auth.status === 'disabled') return <FriendsSample />;
  return <GuestFriends loading={auth.status === 'loading'} />;
}

function GuestFriends({ loading }: { loading: boolean }) {
  return (
    <div className="page paper">
      <PageHeader title="Friends" />
      <div className="grid-2 friends-grid">
        <Card className="friends-guest">
          <ArtImg name="botanical/corner-bough" className="card-bough" sizes="10rem" />
          <CardTitle icon={<Users />}>Study with friends</CardTitle>
          {loading ? <p className="muted">Checking your account…</p> : (
            <>
              <p className="set-note">Create a free account to add friends by username or invite link, see when they’re studying, and start a focus session together. Your timer keeps working as a guest.</p>
              <Link to="/signin" className="btn btn-primary">Sign in or create account</Link>
              <p className="fine">Profiles are private by default. There’s no public directory, nobody can see your email, and you choose what friends can see.</p>
            </>
          )}
        </Card>
        <Card className="together-card">
          <ArtImg name="botanical/corner-bough" className="card-bough" sizes="10rem" />
          <CardTitle icon={<Video />}>Study Together</CardTitle>
          <p className="muted-strong">Invite friends to a private focus session. No chat, video or voice: just the same timer, side by side.</p>
        </Card>
      </div>
    </div>
  );
}

function presenceOf(f: FriendView): Presence {
  return f.status && f.status !== 'offline' ? f.status : 'offline';
}

function ago(iso: string | null, offset = 0): string {
  if (!iso) return '';
  const m = Math.max(0, Math.round((Date.now() + offset - Date.parse(iso)) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} d ago`;
}

function statusText(f: FriendView, offset: number): string {
  if (f.status == null) return 'Status private';
  if (f.status === 'studying') return f.studying_since ? `Studying · ${formatMinutes(Math.max(1, Math.round((Date.now() + offset - Date.parse(f.studying_since)) / 60_000)))}` : 'Studying';
  if (f.status === 'break') return 'Taking a break';
  if (f.status === 'online') return 'Online';
  return f.last_seen_at ? `Last seen ${ago(f.last_seen_at, offset)}` : 'Offline';
}

function SocialFriends() {
  const social = useSocial();
  const cloud = useCloud();
  const auth = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { timer } = useAppState();
  const [tab, setTab] = useState<Tab>('friends');
  const [filter, setFilter] = useState<'online' | 'all'>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'remove' | 'block'; f: FriendView } | null>(null);
  const [reportFor, setReportFor] = useState<{ user_id: string; display_name: string } | null>(null);
  const me = auth.summary;

  useEffect(() => { if (tab === 'leaderboard') void social.refresh('leaderboard'); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => (filter === 'online' ? social.friends.filter((f) => presenceOf(f) !== 'offline') : social.friends), [social.friends, filter]);
  const maxWeek = Math.max(60, ...social.friends.map((f) => f.weekly_minutes ?? 0));

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); await social.refresh('all'); } catch (e) { toast(friendlyError(e)); }
  };

  const friendRow = (f: FriendView) => (
    <li key={f.user_id} className="friend-row">
      <Avatar name={f.display_name} {...avatarArt(f.avatar_key)} size="lg" />
      <div className="friend-name-block">
        <div className="friend-name"><PresenceDot presence={presenceOf(f)} /><span>{f.display_name}</span></div>
        <div className="muted friend-sub">@{f.username} · {statusText(f, cloud.clockOffset)}</div>
      </div>
      <div className="friend-streak">
        {f.streak != null ? <><img src={flameArt} alt="" aria-hidden="true" className="flame" width={64} height={80} /><span>{f.streak} {f.streak === 1 ? 'day' : 'days'}</span></> : <span className="muted">Streak private</span>}
      </div>
      <div className="friend-progress">
        {f.weekly_minutes != null ? (
          <>
            <div className="friend-progress-head"><span>This week</span><span>{formatMinutes(f.weekly_minutes)}</span></div>
            <ProgressBar value={(f.weekly_minutes / maxWeek) * 100} label={`${f.display_name} study time this week`} />
          </>
        ) : <span className="muted">Study time private</span>}
      </div>
      <div className="friend-actions friend-menu-wrap">
        <button type="button" className="round-btn" aria-label={`More options for ${f.display_name}`} aria-haspopup="menu" aria-expanded={menuFor === f.user_id}
          onClick={() => setMenuFor(menuFor === f.user_id ? null : f.user_id)}><MoreHorizontal aria-hidden="true" strokeWidth={1.5} /></button>
        {menuFor === f.user_id && (
          <div className="profile-menu card friend-menu" role="menu" onMouseLeave={() => setMenuFor(null)}>
            <button role="menuitem" type="button" onClick={() => { setMenuFor(null); setConfirm({ kind: 'remove', f }); }}>Remove friend</button>
            <button role="menuitem" type="button" onClick={() => { setMenuFor(null); setConfirm({ kind: 'block', f }); }}>Block</button>
            <button role="menuitem" type="button" onClick={() => { setMenuFor(null); setReportFor(f); }}>Report…</button>
          </div>
        )}
      </div>
    </li>
  );

  // Recent activity from what friends choose to share.
  const activity = useMemo(() => {
    const items: { key: string; f: FriendView; text: string; at: string }[] = [];
    for (const f of social.friends) {
      if (f.status === 'studying' && f.studying_since) items.push({ key: `${f.user_id}-s`, f, text: 'is studying now', at: f.studying_since });
      for (const r of f.recent_records ?? []) items.push({ key: `${f.user_id}-${r.earned_at}`, f, text: `collected “${r.title}” · ${r.minutes} min`, at: r.earned_at });
    }
    return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 8);
  }, [social.friends]);

  const incoming = social.requests.incoming;
  const liveRooms = social.rooms.filter((r) => r.status === 'lobby' || r.status === 'running');

  return (
    <div className="page paper">
      <PageHeader title="Friends" actions={<button type="button" className="btn btn-outline" onClick={() => setAddOpen(true)}><UserPlus size="1.15rem" aria-hidden="true" strokeWidth={1.6} />Add Friend</button>}>
        <Tabs label="Friends views" value={tab} onChange={setTab} tabs={[{ id: 'friends', label: 'My Friends' }, { id: 'together', label: `Study Together${liveRooms.length ? ` (${liveRooms.length})` : ''}` }, { id: 'leaderboard', label: 'Leaderboard' }]} />
        <span className="header-rule" aria-hidden="true" />
      </PageHeader>

      <div className="grid-2 friends-grid">
        <Card className="friends-list">
          {tab === 'friends' && (
            <>
              <CardTitle aside={
                <label className="select-quiet">
                  <span className="sr-only">Filter friends</span>
                  <select value={filter} onChange={(e) => setFilter(e.target.value as 'online' | 'all')}>
                    <option value="all">All Friends</option>
                    <option value="online">Online Now</option>
                  </select>
                  <ChevronDown size="1rem" aria-hidden="true" />
                </label>
              }>My Friends ({social.friends.length})</CardTitle>
              {!social.ready ? <p className="muted pad">Loading friends…</p>
                : social.friends.length === 0 ? (
                  <div className="empty">
                    <p>No friends yet. Add a classmate by their exact username, or send them a private invite link.</p>
                    <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}><UserPlus size="1.1rem" aria-hidden="true" />Add Friend</button>
                  </div>
                ) : shown.length === 0 ? <p className="muted pad">No friends are sharing an online status right now.</p>
                : <ul className="friend-rows">{shown.map(friendRow)}</ul>}
            </>
          )}
          {tab === 'together' && <RoomsPanel rooms={social.rooms} onCreate={() => setRoomOpen(true)} onJoin={(r) => { social.joinRoomTimer(r); navigate('/focus'); }} timerRoomId={timer.roomId ?? null} />}
          {tab === 'leaderboard' && (
            <>
              <CardTitle icon={<Trophy />} aside={<span className="muted">Study time this week</span>}>Friends Leaderboard</CardTitle>
              <ol className="leaderboard">
                {social.leaderboard.map((e, i) => (
                  <li key={e.user_id} className={e.is_me ? 'is-me' : ''}>
                    <span className="lb-rank">{i + 1}</span>
                    <Avatar name={e.display_name} {...avatarArt(e.avatar_key)} size="sm" />
                    <span className="lb-name">{e.display_name}{e.is_me ? ' (you)' : ''}</span>
                    <span className="lb-streak">{formatMinutes(e.minutes)}</span>
                  </li>
                ))}
              </ol>
              <div className="set-row lb-optin">
                <span className="set-label">Show me on my friends’ leaderboards</span>
                <Toggle label="Show me on my friends’ leaderboards" checked={Boolean(me?.privacy.show_on_leaderboard)} onChange={(v) => void act(async () => { await updateOwnRow('privacy_settings', auth.userId!, { show_on_leaderboard: v }); await auth.refresh(); }, v ? 'You’ll appear on friends’ leaderboards.' : 'You’re hidden from friends’ leaderboards.')} />
              </div>
              <p className="fine">Only friends who opt in appear. Minutes count only sessions timed online and verified by Cadence. Imported, offline and demo sessions don’t count.</p>
            </>
          )}
        </Card>

        <div className="stack">
          {(incoming.length > 0 || social.requests.outgoing.length > 0) && (
            <Card className="requests-card">
              <CardTitle icon={<UserPlus />}>Friend Requests</CardTitle>
              <ul className="request-list">
                {incoming.map((r) => (
                  <li key={r.id}>
                    <Avatar name={r.display_name} {...avatarArt(r.avatar_key)} size="sm" />
                    <div className="request-who"><strong>{r.display_name}</strong><small className="muted">@{r.username} wants to be friends</small></div>
                    <div className="room-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void act(() => api.respondRequest(r.id, true), `You and ${r.display_name} are now friends.`)}><Check size="1rem" aria-hidden="true" />Accept</button>
                      <button type="button" className="icon-btn" aria-label={`Decline ${r.display_name}`} title="Decline" onClick={() => void act(() => api.respondRequest(r.id, false), 'Request declined.')}><X size="1.05rem" /></button>
                      <button type="button" className="link-quiet" onClick={() => setReportFor(r)}>Report</button>
                    </div>
                  </li>
                ))}
                {social.requests.outgoing.map((r) => (
                  <li key={r.id}>
                    <Avatar name={r.username} size="sm" />
                    <div className="request-who"><strong>@{r.username}</strong><small className="muted">Request sent {ago(r.created_at)}</small></div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void act(() => api.cancelRequest(r.id), 'Request cancelled.')}>Cancel</button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card className="together-card">
            <ArtImg name="botanical/corner-bough" className="card-bough" sizes="10rem" />
            <CardTitle icon={<Video />}>Study Together</CardTitle>
            <p className="muted-strong">Start a private focus session with friends</p>
            <button type="button" className="btn btn-primary btn-wide" onClick={() => setRoomOpen(true)} disabled={social.friends.length === 0}><Plus size="1.2rem" aria-hidden="true" />Create Study Room</button>
          </Card>
          <Card className="activity-card">
            <CardTitle icon={<Activity />}>Friends’ Activity</CardTitle>
            {activity.length === 0 ? <p className="muted">Nothing shared yet. Friends choose whether to share what they study.</p> : (
              <ul className="activity">
                {activity.map((a) => (
                  <li key={a.key}>
                    <Avatar name={a.f.display_name} {...avatarArt(a.f.avatar_key)} size="sm" />
                    <PresenceDot presence={presenceOf(a.f)} />
                    <strong>{a.f.display_name}</strong>
                    <span className="activity-text">{a.text}</span>
                    <small>{ago(a.at, cloud.clockOffset)}</small>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <AddFriendModal open={addOpen} onClose={() => setAddOpen(false)} />
      <CreateRoomModal open={roomOpen} onClose={() => setRoomOpen(false)} friends={social.friends} onCreated={() => setTab('together')} />
      <ReportModal target={reportFor} onClose={() => setReportFor(null)} />

      <Modal open={confirm != null} title={confirm?.kind === 'block' ? `Block ${confirm?.f.display_name}?` : `Remove ${confirm?.f.display_name}?`} onClose={() => setConfirm(null)} footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={() => {
          const c = confirm!; setConfirm(null);
          void act(() => (c.kind === 'block' ? api.block(c.f.user_id) : api.removeFriend(c.f.user_id)), c.kind === 'block' ? `${c.f.display_name} is blocked.` : `${c.f.display_name} was removed.`);
        }}>{confirm?.kind === 'block' ? 'Block' : 'Remove'}</button>
      </>}>
        {confirm?.kind === 'block'
          ? <p>They’ll be removed from your friends, can’t send you requests or invites, and won’t see anything about you. They aren’t told. You can unblock them in Settings → Privacy &amp; Safety.</p>
          : <p>You’ll stop seeing each other’s activity. You can add each other again later.</p>}
      </Modal>
    </div>
  );
}

function RoomsPanel({ rooms, onCreate, onJoin, timerRoomId }: { rooms: RoomView[]; onCreate: () => void; onJoin: (r: RoomView) => void; timerRoomId: string | null }) {
  const social = useSocial();
  const toast = useToast();
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast(ok); await social.refresh('rooms'); } catch (e) { toast(friendlyError(e)); }
  };
  return (
    <>
      <CardTitle aside={<button type="button" className="btn btn-outline btn-sm" onClick={onCreate}><Plus size="1rem" aria-hidden="true" />New room</button>}>Study Rooms</CardTitle>
      {rooms.length === 0 ? (
        <div className="empty">
          <p>No rooms yet. Create one and invite up to five friends. Everyone runs the same timer and earns their own record.</p>
          <button type="button" className="btn btn-primary" onClick={onCreate}><Plus size="1.1rem" aria-hidden="true" />Create Study Room</button>
        </div>
      ) : (
        <ul className="room-list">
          {rooms.map((r) => {
            const joined = r.members.filter((m) => m.state === 'joined' || m.state === 'completed').length;
            const hidden = r.members.filter((m) => m.hidden).length;
            return (
              <li key={r.id} className="room-item">
                <div className="room-main">
                  <strong>{r.title}</strong>
                  <div className="muted">
                    {Math.round(r.planned_seconds / 60) || '<1'} min · {r.status === 'lobby' ? 'Waiting to start' : r.status === 'running' ? 'In session' : 'Finished'} · hosted by {r.is_host ? 'you' : r.host.display_name}
                  </div>
                  <ul className="room-members" aria-label="Participants">
                    {r.members.filter((m) => !m.hidden).map((m, i) => (
                      <li key={m.user_id ?? i} className={`room-member is-${m.state}`} title={`${m.display_name}: ${m.state === 'invited' ? 'invited' : m.state === 'joined' ? (r.status === 'running' ? 'studying' : 'ready') : 'finished'}`}>
                        <Avatar name={m.display_name ?? '?'} {...avatarArt(m.avatar_key)} size="sm" />
                        <span>{m.is_me ? 'You' : m.display_name}</span>
                        <small>{m.state === 'invited' ? 'invited' : m.state === 'completed' ? 'done ✓' : r.status === 'running' ? 'studying' : 'ready'}</small>
                      </li>
                    ))}
                    {hidden > 0 && <li className="room-member muted">+{hidden} other {hidden === 1 ? 'student' : 'students'}</li>}
                  </ul>
                  <small className="muted">{joined} joined</small>
                </div>
                <div className="room-actions">
                  {r.my_state === 'invited' && (
                    <>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void act(() => api.respondRoom(r.id, true), 'Joined. Your timer starts when the host begins.')}>Join</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void act(() => api.respondRoom(r.id, false))}>Decline</button>
                    </>
                  )}
                  {r.my_state === 'joined' && r.status === 'lobby' && r.is_host && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void act(() => api.startRoom(r.id), 'Starting in 5 seconds…')}><Play size="0.95rem" aria-hidden="true" />Start</button>
                  )}
                  {r.my_state === 'joined' && r.status === 'running' && timerRoomId !== r.id && !r.my_session_id && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onJoin(r)}>Join timer</button>
                  )}
                  {r.my_state === 'joined' && r.status === 'running' && timerRoomId === r.id && <Link to="/focus" className="btn btn-outline btn-sm">Open timer</Link>}
                  {(r.status === 'lobby' || r.status === 'running') && r.my_state !== 'completed' && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void act(() => api.leaveRoom(r.id), r.is_host && r.status === 'lobby' ? 'Room cancelled.' : 'You left the room.')}>{r.is_host && r.status === 'lobby' ? 'Cancel' : 'Leave'}</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="fine">Rooms are private and invite-only. No chat, camera or microphone. Each person’s session is timed and rewarded separately.</p>
    </>
  );
}

function AddFriendModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const social = useSocial();
  const toast = useToast();
  const [mode, setMode] = useState<'username' | 'link'>('username');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [link, setLink] = useState('');
  const linkRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!open) { setName(''); setMsg(''); setLink(''); } }, [open]);

  const send = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await api.sendRequest(name.trim());
      const m = {
        sent: `Request sent to @${name.trim().toLowerCase()}.`,
        accepted: 'They had already asked you, so you’re now friends.',
        already_friends: 'You’re already friends.',
        already_pending: 'You’ve already sent them a request.',
        not_found: 'No one is available with that exact username. Check the spelling with your friend.',
        self: 'That’s your own username.',
      }[r.status];
      setMsg(m);
      if (r.status === 'sent' || r.status === 'accepted') { setName(''); await social.refresh('all'); }
    } catch (e) { setMsg(friendlyError(e)); } finally { setBusy(false); }
  };

  const makeLink = async () => {
    setBusy(true);
    try {
      const r = await api.createInvite();
      setLink(`${window.location.origin}/invite#${r.token}`);
      await social.refresh('requests');
    } catch (e) { toast(friendlyError(e)); } finally { setBusy(false); }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast('Invite link copied.'); } catch { linkRef.current?.select(); toast('Select the link and copy it.'); }
  };

  return (
    <Modal open={open} title="Add a friend" onClose={onClose} footer={<button type="button" className="btn btn-ghost" onClick={onClose}>Done</button>}>
      <Tabs label="How to add" value={mode} onChange={setMode} tabs={[{ id: 'username', label: 'By username' }, { id: 'link', label: 'Invite link' }]} />
      {mode === 'username' ? (
        <form className="form-stack add-friend-form" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void send(); }}>
          <label className="field">
            <span>Their exact username</span>
            <input value={name} onChange={(e) => setName(e.target.value.replace(/\s/g, ''))} placeholder="e.g. quiet_owl" maxLength={20} autoComplete="off" spellCheck={false} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy || name.trim().length < 3}>Send request</button>
          {msg && <p className="form-ok" role="status">{msg}</p>}
          <p className="fine">There’s no search. Ask your friend for their username in person. They’ll need to accept before either of you sees anything.</p>
        </form>
      ) : (
        <div className="form-stack add-friend-form">
          {link ? (
            <>
              <label className="field"><span>Your invite link (works once, for 7 days)</span>
                <input ref={linkRef} readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              </label>
              <button type="button" className="btn btn-primary" onClick={() => void copy()}><Copy size="1rem" aria-hidden="true" />Copy link</button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void makeLink()}><Link2 size="1rem" aria-hidden="true" />Create invite link</button>
          )}
          <p className="fine">Share it only with someone you know, for example by message. Whoever opens it while signed in becomes your friend straight away.</p>
          {social.requests.invites.length > 0 && (
            <ul className="invite-list">
              {social.requests.invites.map((i) => (
                <li key={i.id}>
                  <span>Link created {ago(i.created_at)} · expires {new Date(i.expires_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</span>
                  <button type="button" className="link-quiet" onClick={async () => { try { await api.revokeInvite(i.id); await social.refresh('requests'); toast('Invite link cancelled.'); } catch (e) { toast(friendlyError(e)); } }}>Cancel link</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}

function CreateRoomModal({ open, onClose, friends, onCreated }: { open: boolean; onClose: () => void; friends: FriendView[]; onCreated: () => void }) {
  const social = useSocial();
  const toast = useToast();
  const { settings } = useAppState();
  const [title, setTitle] = useState('Methods practice room');
  const [minutes, setMinutes] = useState(45);
  const [invited, setInvited] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const lengths = settings.demoDuration ? [0, 25, 45, 60, 90] : [25, 45, 60, 90];
  useEffect(() => { if (open) setInvited([]); }, [open]);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.createRoom(title.trim(), minutes === 0 ? 10 : minutes * 60, invited);
      toast(`Room created. ${r.invited} ${r.invited === 1 ? 'friend' : 'friends'} invited.`);
      await social.refresh('rooms');
      onCreated(); onClose();
    } catch (e) { toast(friendlyError(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} title="Create a study room" onClose={onClose} footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button type="submit" form="room-form" className="btn btn-primary" disabled={busy || invited.length === 0 || !title.trim()}>Create room</button>
    </>}>
      <form id="room-form" className="form-stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="field"><span>Room name</span><input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={40} /></label>
        <label className="field"><span>Session length</span>
          <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {lengths.map((m) => <option key={m} value={m}>{m === 0 ? '10 s (demo)' : `${m} min`}</option>)}
          </select>
        </label>
        <fieldset className="field">
          <legend>Invite friends (up to five)</legend>
          {friends.length === 0 ? <p className="muted">Add a friend first.</p> : (
            <div className="invite-grid">
              {friends.map((f) => (
                <CheckBox key={f.user_id} checked={invited.includes(f.user_id)} label={f.display_name}
                  onChange={() => setInvited(invited.includes(f.user_id) ? invited.filter((x) => x !== f.user_id) : invited.length < 5 ? [...invited, f.user_id] : invited)} />
              ))}
            </div>
          )}
        </fieldset>
        <p className="fine">Only the friends you pick can see the room. No camera, microphone or messaging.</p>
      </form>
    </Modal>
  );
}

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'harassment', label: 'Bullying or harassment' },
  { value: 'inappropriate_name', label: 'Inappropriate username or display name' },
  { value: 'inappropriate_avatar', label: 'Inappropriate avatar' },
  { value: 'impersonation', label: 'Pretending to be someone else' },
  { value: 'spam', label: 'Spam' },
  { value: 'safety_concern', label: 'I’m worried about someone’s safety' },
  { value: 'other', label: 'Something else' },
];

export function ReportModal({ target, onClose }: { target: { user_id: string; display_name: string } | null; onClose: () => void }) {
  const social = useSocial();
  const toast = useToast();
  const [reason, setReason] = useState<ReportReason>('harassment');
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (target) { setReason('harassment'); setDetails(''); setBlock(true); } }, [target]);
  return (
    <Modal open={target != null} title={`Report ${target?.display_name ?? ''}`} onClose={onClose} footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button type="submit" form="report-form" className="btn btn-primary" disabled={busy}>Send report</button>
    </>}>
      <form id="report-form" className="form-stack" onSubmit={async (e) => {
        e.preventDefault(); if (!target) return; setBusy(true);
        try { await api.report(target.user_id, reason, details, block); toast('Thanks. Your report was sent to the Cadence team.'); await social.refresh('all'); onClose(); }
        catch (err) { toast(friendlyError(err)); } finally { setBusy(false); }
      }}>
        <label className="field"><span>What’s wrong?</span>
          <select value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}>
            {REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>
        <label className="field"><span>Anything else we should know? (optional)</span>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={4} />
        </label>
        <CheckBox checked={block} onChange={() => setBlock((b) => !b)} label="Also block them" />
        {reason === 'safety_concern' && <p className="set-note">If someone is in danger right now, call 000. You can also talk to a trusted adult, or contact Kids Helpline on 1800 55 1800 (any time, free).</p>}
        <p className="fine">Reports are private. The person isn’t told who reported them.</p>
      </form>
    </Modal>
  );
}
