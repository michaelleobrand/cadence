import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ChevronDown, MessageCircle, Plus, Trash2, Trophy, UserPlus, Video } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import flameArt from '../assets/cvp/ui/flame.svg';
import { ArtImg, Avatar, Card, CardTitle, CheckBox, DemoBadge, Modal, PresenceDot, ProgressBar, Tabs } from '../components/ui';
import { useToast } from '../components/toast';
import { avatarFor } from '../state/avatars';
import { useAppState, useDispatch } from '../state/store';
import type { Friend } from '../state/types';

type Tab = 'friends' | 'together' | 'leaderboard';
type Filter = 'online' | 'all';

const ACTIVITY = [
  { who: 'f-liam', text: 'started a 90 min study session', when: '10 m ago', day: 'today' },
  { who: 'f-chloe', text: 'completed Methods practice', when: '28 m ago', day: 'today' },
  { who: 'f-ethan', text: 'reached an 18-day streak', when: '1 h ago', day: 'today' },
  { who: 'f-sophie', text: 'started a 60 min study session', when: '1 h ago', day: 'today' },
  { who: 'f-noah', text: 'collected a new record', when: 'Yesterday', day: 'week' },
  { who: 'f-ava', text: 'finished a 45 min session', when: '2 d ago', day: 'week' },
];

/** Synthetic friends, shown only in the Claude artifact preview (which cannot reach a backend). */
export function FriendsSample() {
  const state = useAppState();
  const dispatch = useDispatch();
  const toast = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('friends');
  const [filter, setFilter] = useState<Filter>('online');
  const [actDay, setActDay] = useState<'today' | 'week'>('today');
  const [addOpen, setAddOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [room, setRoom] = useState({ name: 'Methods practice room', minutes: 45, invited: [] as string[] });

  const sorted = useMemo(() => {
    const rank = { studying: 0, online: 1, break: 2, offline: 3 } as const;
    return [...state.friends].sort((a, b) => rank[a.presence] - rank[b.presence] || b.streak - a.streak);
  }, [state.friends]);
  // "Online now" lists everyone available first and keeps the list full, like the reference.
  const shown = filter === 'online' ? sorted.filter((f) => f.presence !== 'offline').concat(sorted.filter((f) => f.presence === 'offline')).slice(0, 5) : sorted;
  const byId = (id: string) => state.friends.find((f) => f.id === id);
  const demo = (what: string) => toast(`${what} is a demo. Nothing is sent in this prototype.`);

  const friendRow = (f: Friend) => (
    <li key={f.id} className="friend-row">
      <Avatar name={f.name} {...avatarFor(f)} size="lg" />
      <div className="friend-name"><PresenceDot presence={f.presence} /><span>{f.name}</span></div>
      <div className="friend-streak"><img src={flameArt} alt="" aria-hidden="true" className="flame" width={64} height={80} /><span>{f.streak} days</span></div>
      <div className="friend-progress">
        <div className="friend-progress-head"><span>{f.subject}</span><span>{f.progress}%</span></div>
        <ProgressBar value={f.progress} label={`${f.name} ${f.subject} progress`} />
      </div>
      <div className="friend-actions">
        <button type="button" className="round-btn" aria-label={`Message ${f.name} (demo)`} title="Message (demo)" onClick={() => demo('Messaging')}><MessageCircle aria-hidden="true" strokeWidth={1.5} /></button>
        <button type="button" className="round-btn" aria-label={`Video study with ${f.name} (demo)`} title="Video study (demo)" onClick={() => demo('Video study')}><Video aria-hidden="true" strokeWidth={1.5} /></button>
      </div>
    </li>
  );

  return (
    <div className="page paper">
      <PageHeader
        title="Friends"
        actions={<button type="button" className="btn btn-outline" onClick={() => setAddOpen(true)}><UserPlus size="1.15rem" aria-hidden="true" strokeWidth={1.6} />Add Friend</button>}
      >
        <Tabs label="Friends views" value={tab} onChange={setTab} tabs={[{ id: 'friends', label: 'My Friends' }, { id: 'together', label: 'Study Together' }, { id: 'leaderboard', label: 'Leaderboard' }]} />
        <span className="header-rule" aria-hidden="true" />
      </PageHeader>

      <div className="grid-2 friends-grid">
        <Card className="friends-list">
          {tab === 'friends' && (
            <>
              <CardTitle aside={
                <label className="select-quiet">
                  <span className="sr-only">Filter friends</span>
                  <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
                    <option value="online">Online Now</option>
                    <option value="all">All Friends</option>
                  </select>
                  <ChevronDown size="1rem" aria-hidden="true" />
                </label>
              }>My Friends ({state.friends.length}) <DemoBadge>Sample</DemoBadge></CardTitle>
              <ul className="friend-rows">{shown.map(friendRow)}</ul>
            </>
          )}
          {tab === 'together' && (
            <>
              <CardTitle aside={<DemoBadge>Local demo</DemoBadge>}>Study Rooms</CardTitle>
              {state.rooms.length === 0 ? (
                <div className="empty">
                  <p>No rooms yet. Create one and your invited friends would see it here.</p>
                  <button type="button" className="btn btn-primary" onClick={() => setRoomOpen(true)}><Plus size="1.1rem" aria-hidden="true" />Create Study Room</button>
                </div>
              ) : (
                <ul className="room-list">
                  {state.rooms.map((r) => (
                    <li key={r.id}>
                      <div>
                        <strong>{r.name}</strong>
                        <div className="muted">{r.minutes} min · {r.invited.length ? r.invited.map((id) => byId(id)?.name).filter(Boolean).join(', ') : 'Just you'}</div>
                      </div>
                      <div className="room-actions">
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/focus')}>Open timer</button>
                        <button type="button" className="icon-btn" aria-label={`Delete ${r.name}`} onClick={() => dispatch({ type: 'room/delete', id: r.id })}><Trash2 size="1.05rem" /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {tab === 'leaderboard' && (
            <>
              <CardTitle icon={<Trophy />} aside={<span className="muted">By streak</span>}>Leaderboard</CardTitle>
              <ol className="leaderboard">
                {[...state.friends, { id: 'me', name: `${state.studentName} (you)`, streak: state.streak, presence: 'online', progress: 72 } as Friend]
                  .sort((a, b) => b.streak - a.streak).slice(0, 8).map((f, i) => (
                    <li key={f.id} className={f.id === 'me' ? 'is-me' : ''}>
                      <span className="lb-rank">{i + 1}</span>
                      <Avatar name={f.name} {...avatarFor(f)} size="sm" />
                      <span className="lb-name">{f.name}</span>
                      <span className="lb-streak"><img src={flameArt} alt="" aria-hidden="true" className="flame" width={64} height={80} />{f.streak} days</span>
                    </li>
                  ))}
              </ol>
              <p className="fine">Leaderboards would be opt-in and age-appropriate in a real release.</p>
            </>
          )}
        </Card>

        <div className="stack">
          <Card className="together-card">
            <ArtImg name="botanical/corner-bough" className="card-bough" sizes="10rem" />
            <CardTitle icon={<Video />}>Study Together</CardTitle>
            <p className="muted-strong">Start a focused session with friends</p>
            <button type="button" className="btn btn-primary btn-wide" onClick={() => setRoomOpen(true)}><Plus size="1.2rem" aria-hidden="true" />Create Study Room</button>
          </Card>
          <Card className="activity-card">
            <CardTitle icon={<Activity />} aside={
              <label className="select-quiet">
                <span className="sr-only">Activity range</span>
                <select value={actDay} onChange={(e) => setActDay(e.target.value as 'today' | 'week')}>
                  <option value="today">Today</option>
                  <option value="week">This week</option>
                </select>
                <ChevronDown size="1rem" aria-hidden="true" />
              </label>
            }>Friends’ Activity</CardTitle>
            <ul className="activity">
              {ACTIVITY.filter((a) => actDay === 'week' || a.day === 'today').map((a, i) => {
                const f = byId(a.who);
                if (!f) return null;
                return (
                  <li key={i}>
                    <Avatar name={f.name} {...avatarFor(f)} size="sm" />
                    <PresenceDot presence={f.presence} />
                    <strong>{f.name}</strong>
                    <span className="activity-text">{a.text}</span>
                    <small>{a.when}</small>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>

      <Modal open={addOpen} title="Add a friend" onClose={() => setAddOpen(false)} footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => setAddOpen(false)}>Cancel</button>
        <button type="submit" form="add-friend" className="btn btn-primary" disabled={!newName.trim()}>Add (demo)</button>
      </>}>
        <form id="add-friend" onSubmit={(e) => { e.preventDefault(); if (!newName.trim()) return; dispatch({ type: 'friend/add', name: newName.trim().slice(0, 24) }); toast(`${newName.trim()} added locally. No request was sent.`); setNewName(''); setAddOpen(false); setFilter('all'); }}>
          <label className="field">
            <span>Friend’s name or class code</span>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Harper" maxLength={24} />
          </label>
          <p className="fine">Prototype only: this adds a placeholder to this device. A real version would need consent and safety controls for students under 18.</p>
        </form>
      </Modal>

      <Modal open={roomOpen} title="Create a study room" onClose={() => setRoomOpen(false)} footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => setRoomOpen(false)}>Cancel</button>
        <button type="submit" form="room-form" className="btn btn-primary">Create room</button>
      </>}>
        <form id="room-form" className="form-stack" onSubmit={(e) => { e.preventDefault(); dispatch({ type: 'room/create', room }); setRoomOpen(false); setTab('together'); toast('Room created on this device (demo). No one was notified.'); }}>
          <label className="field"><span>Room name</span><input value={room.name} onChange={(e) => setRoom({ ...room, name: e.target.value })} required maxLength={40} /></label>
          <label className="field"><span>Session length</span>
            <select value={room.minutes} onChange={(e) => setRoom({ ...room, minutes: Number(e.target.value) })}>
              {[25, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
          <fieldset className="field">
            <legend>Invite (demo)</legend>
            <div className="invite-grid">
              {state.friends.filter((f) => f.presence !== 'offline').map((f) => (
                <CheckBox key={f.id} checked={room.invited.includes(f.id)} label={f.name}
                  onChange={() => setRoom({ ...room, invited: room.invited.includes(f.id) ? room.invited.filter((x) => x !== f.id) : [...room.invited, f.id] })} />
              ))}
            </div>
          </fieldset>
          <p className="fine">No camera, microphone or messaging is used. Rooms stay on this device.</p>
        </form>
      </Modal>
    </div>
  );
}
