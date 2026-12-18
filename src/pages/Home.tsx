import type { CSSProperties } from 'react';
import { RollingNumber } from '../components/RollingNumber';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, ChartColumn, ChevronRight, ClipboardList, Play, Target, Users } from 'lucide-react';
import flameArt from '../assets/cvp/ui/flame.svg';
import { OnlinePill, ProfileMenu } from '../components/TopBar';
import { ArtImg, Avatar, Card, CardTitle, CheckBox, PresenceDot, ProgressBar } from '../components/ui';
import { avatarFor } from '../state/avatars';
import { subjectColor } from '../state/subjects';
import { useAppState, useDispatch } from '../state/store';
import { isReducedMotion, methodsProgress, sessionsThisWeek, todaysTasks, upcomingTests } from '../state/selectors';
import { countdownLabel, formatMinutes } from '../state/dates';
import { formatClock } from '../timer/timerCore';
import { useTimerView } from '../timer/useTimer';
import { unlockAudio } from '../timer/chime';
import { useAuth } from '../cloud/auth';
import { useSocial } from '../cloud/social';
import { avatarArt } from '../cloud/avatars';
import { IS_ARTIFACT } from '../router';
import type { Presence } from '../state/types';
import { useStudyPresentation } from '../compact/StudyPresentation';

export function Home() {
  const state = useAppState();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { timer, remaining } = useTimerView();
  const tasks = todaysTasks(state);
  const totalMin = tasks.reduce((a, t) => a + (t.minutes ?? 0), 0);
  const doneCount = tasks.filter((t) => t.done).length;
  const nextTest = upcomingTests(state)[0];
  const weekly = sessionsThisWeek(state);
  const goal = state.settings.weeklyGoal;
  const methods = methodsProgress(state);
  const live = timer.status === 'running' || timer.status === 'paused';
  // One slot per weekly-goal session; extra sessions extend the row (it scrolls when full).
  const slots = Math.min(Math.max(goal, weekly, 1), 14);
  const shelf = state.records.slice(-slots);
  const auth = useAuth();
  const social = useSocial();
  const signedIn = auth.status === 'ready';
  type Mini = { id: string; name: string; presence: Presence; statusText: string; pic: { src?: string; srcSet?: string } };
  const friends: Mini[] = signedIn
    ? social.friends.slice(0, 3).map((f) => ({
        id: f.user_id, name: f.display_name,
        presence: f.status && f.status !== 'offline' ? f.status : 'offline',
        statusText: f.status == null ? 'Status private' : f.status === 'studying' ? 'Studying now' : f.status === 'break' ? 'On a break' : f.status === 'online' ? 'Online' : 'Offline',
        pic: avatarArt(f.avatar_key),
      }))
    : IS_ARTIFACT || auth.status === 'disabled'
      ? state.friends.filter((f) => !f.addedLocally).slice(0, 3).map((f) => ({ id: f.id, name: f.name, presence: f.presence, statusText: f.statusText, pic: avatarFor(f) }))
      : [];

  const study = useStudyPresentation();
  const running = timer.status === 'running';
  const paused = timer.status === 'paused';
  const onBreak = timer.phase !== 'focus';
  // The button always says what is true now and does exactly that: a running session is
  // still ticking, so it only takes you back; a paused one resumes; otherwise it starts.
  const studyLabel = running ? (onBreak ? 'Break' : 'Focusing') : paused ? 'Resume' : 'Study';
  const studyHint = running ? `Back to your ${onBreak ? 'break' : 'focus session'}, ${formatClock(remaining)} left`
    : paused ? `Resume your ${onBreak ? 'break' : 'focus session'}, ${formatClock(remaining)} left` : 'Start a focus session';
  const startStudy = () => {
    unlockAudio();
    study.enterImmersive(); // full screen where the browser allows, from this click
    if (paused) dispatch({ type: 'timer/resume', now: Date.now() });
    else if (!live) dispatch({ type: 'timer/start', now: Date.now() });
    navigate('/focus');
  };

  return (
    <div className="home paper">
      {/* Hero scene: one coordinate system (the room art's width). The room, the
          turntable, the Study button and the streak card are all placed in the
          art's own units, so they move and scale together. */}
      <div className="home-scene">
        <ArtImg name="environment/home-study-room" className="home-room" sizes="(min-width: 1100px) 100vw, 100vw" eager />
        <div className="home-player">
          <ArtImg name="vinyl/home-angled-turntable" className="home-tt" sizes="(min-width: 1100px) 40vw, 80vw" eager />
          <button type="button" className={`start-study cadence-study-button${running ? ' is-live' : ''}`} onClick={startStudy} aria-label={studyHint} title={studyHint} data-sfx={running ? 'nav' : 'none'}>
            {running
              ? <span className="live-bars" aria-hidden="true"><i /><i /><i /></span>
              : <Play className="start-icon" aria-hidden="true" fill="currentColor" strokeWidth={0} />}
            <span>{studyLabel}{live && <span className="start-time"> · {formatClock(remaining)}</span>}</span>
          </button>
        </div>

        <div className="home-top">
          <OnlinePill />
          <ProfileMenu />
        </div>
      </div>

      <div className="streak-card cadence-streak" aria-label={`${state.streak} day streak`}>
        <img src={flameArt} alt="" aria-hidden="true" className="streak-flame" width={64} height={80} />
        <div>
          <strong><RollingNumber value={state.streak} reduceMotion={isReducedMotion(state)} milestone={[7, 14, 30, 50, 100, 365].includes(state.streak)} /></strong>
          <span>day streak</span>
        </div>
      </div>

      <div className="home-side">
        <Card className="next-test">
          <ArtImg name="botanical/corner-bough" className="card-bough" sizes="12rem" />
          <CardTitle icon={<CalendarDays />}>Next Test</CardTitle>
          {nextTest ? (
            <div className="next-test-body">
              <Link to="/calendar" className="next-test-name">{nextTest.title}</Link>
              <div className="next-test-count" aria-label={`in ${countdownLabel(nextTest.days)}`}>
                <strong>{nextTest.days}</strong>
                <span>{nextTest.days === 1 ? 'day' : 'days'}</span>
              </div>
            </div>
          ) : <p className="muted">No tests scheduled.</p>}
        </Card>
        <Card className="weekly-goal">
          <CardTitle icon={<Target />} aside={<span className="weekly-count">{weekly} / {goal} sessions</span>}>Weekly Goal</CardTitle>
          <ProgressBar value={(weekly / goal) * 100} label="Weekly goal progress" />
          {weekly >= goal && <p className="goal-met">Goal reached this week. Lovely work.</p>}
        </Card>
      </div>

      <div className="home-cards">
        <Card className="plan-card">
          <CardTitle icon={<ClipboardList />} aside={<span className="muted">{tasks.length} tasks · ~{formatMinutes(totalMin)}</span>}>Today’s Plan</CardTitle>
          <ul className="plan-list">
            {tasks.map((t) => (
              <li key={t.id} className={t.done ? 'is-done' : ''} style={{ '--tone': subjectColor(t.subject) } as CSSProperties}>
                <CheckBox
                  shape="round"
                  checked={t.done}
                  onChange={() => dispatch({ type: 'event/toggle', id: t.id })}
                  label={<>{t.subject && <strong>{t.subject}</strong>}{t.subject && <span className="dot-sep"> · </span>}<span>{t.title}</span></>}
                />
                <span className="plan-min">{t.minutes} min</span>
              </li>
            ))}
            {tasks.length === 0 && <li className="muted">Nothing planned today. Add a task in the calendar.</li>}
          </ul>
        </Card>

        <Card className="progress-card">
          <CardTitle icon={<ChartColumn />} aside={<Link to="/progress" className="link-quiet">{doneCount}/{tasks.length} today</Link>}>Your Progress</CardTitle>
          <div className="progress-row">
            <span>Methods</span>
            <span>{methods}%</span>
          </div>
          <ProgressBar value={methods} label="Methods course progress" />
          <div className="record-shelf" aria-label={`${weekly} of ${goal} records collected this week`}>
            <div className="shelf-records" style={{ ['--slots' as string]: slots }}>
              {Array.from({ length: slots }, (_, i) => {
                const earned = i < weekly;
                const rec = shelf[i];
                return (
                  <span key={i} className={`shelf-record ${earned ? 'is-earned' : ''}`} title={earned ? rec?.title ?? 'Session record' : 'Not yet earned'}>
                    <ArtImg name={earned ? 'records/collected-record' : 'records/placeholder-record'} sizes="4.5rem" />
                  </span>
                );
              })}
            </div>
            <ArtImg name="records/empty-shelf" className="shelf-board" sizes="(min-width: 1100px) 30vw, 90vw" />
          </div>
        </Card>

        <Card className="friends-card">
          <CardTitle icon={<Users />} aside={<Link to="/friends" className="icon-btn" aria-label="Open friends"><ChevronRight size="1.3rem" /></Link>}>Friends</CardTitle>
          {friends.length === 0 && (
            <p className="muted friend-mini-empty">
              {signedIn ? <>No friends yet. <Link to="/friends" className="link-quiet">Add a friend</Link></> : <><Link to="/signin" className="link-quiet">Sign in</Link> to study with friends.</>}
            </p>
          )}
          <ul className="friend-mini">
            {friends.map((f) => (
              <li key={f.id}>
                <Avatar name={f.name} {...f.pic} />
                <div>
                  <div className="friend-mini-name"><PresenceDot presence={f.presence} /> {f.name}</div>
                  <div className="muted">{f.statusText}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
