import type { CSSProperties } from 'react';
import { ChartColumn, Clock3, Disc3, Flame } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ArtImg, Card, CardTitle, ProgressBar } from '../components/ui';
import { useAppState } from '../state/store';
import { addDays, formatDayLabel, startOfWeek, todayISO } from '../state/dates';
import { methodsProgress, sessionsThisWeek } from '../state/selectors';

export function Progress() {
  const state = useAppState();
  const today = todayISO();
  const start = startOfWeek(today, state.settings.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const mins = days.map((d) => state.sessionLog.filter((l) => l.date === d).reduce((a, l) => a + l.minutes, 0));
  const max = Math.max(60, ...mins);
  const total = state.sessionLog.reduce((a, l) => a + l.minutes, 0);
  return (
    <div className="page paper">
      <PageHeader title="Progress" />
      <p className="placeholder-note">Your week at a glance. More detail arrives with the Methods course.</p>
      <div className="grid-2 progress-grid">
        <Card>
          <CardTitle icon={<ChartColumn />} aside={<span className="muted">{sessionsThisWeek(state)} / {state.settings.weeklyGoal} sessions</span>}>This Week</CardTitle>
          <div className="bars" role="img" aria-label={`Minutes studied each day this week: ${mins.join(', ')}`}>
            {days.map((d, i) => (
              <div key={d} className={`bar-col ${d === today ? 'is-today' : ''}`}>
                <div className="bar-track"><div className="bar" style={{ height: `${(mins[i] / max) * 100}%` }} /></div>
                <span>{formatDayLabel(d).slice(0, 3)}</span>
                <small>{mins[i] ? `${mins[i]}m` : ''}</small>
              </div>
            ))}
          </div>
          <div className="stat-row">
            <div style={{ '--tone': '#b0522e' } as CSSProperties}><Flame aria-hidden="true" strokeWidth={1.8} /><strong>{state.streak}</strong><span>day streak</span></div>
            <div style={{ '--tone': '#55678f' } as CSSProperties}><Disc3 aria-hidden="true" strokeWidth={1.8} /><strong>{state.sessionLog.length}</strong><span>{state.sessionLog.length === 1 ? 'session' : 'sessions'}</span></div>
            <div style={{ '--tone': '#4a7c66' } as CSSProperties}><Clock3 aria-hidden="true" strokeWidth={1.8} /><strong>{Math.round(total / 60)}</strong><span>{Math.round(total / 60) === 1 ? 'hour focused' : 'hours focused'}</span></div>
          </div>
          <div className="progress-row"><span>Methods</span><span>{methodsProgress(state)}%</span></div>
          <ProgressBar value={methodsProgress(state)} label="Methods progress" />
        </Card>
        <Card>
          <CardTitle icon={<Disc3 />} aside={<span className="muted">{state.records.length} records</span>}>Record Collection</CardTitle>
          <ul className="crate">
            {state.records.slice().reverse().map((r) => (
              <li key={r.id} title={r.title}>
                <ArtImg name="records/collected-record" className="crate-record" sizes="5.5rem" />
                <span className="crate-title">{r.title}</span>
                <small>{r.minutes} min · {new Date(r.earnedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</small>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
