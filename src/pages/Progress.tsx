import { useState } from 'react';
import { ChartColumn, Disc3 } from 'lucide-react';
import { RecordInspector } from '../components/RecordInspector';
import type { VinylRecord } from '../state/types';
import { PageHeader } from '../components/PageHeader';
import { ArtImg, Card, CardTitle, ProgressBar } from '../components/ui';
import { useAppState } from '../state/store';
import { addDays, formatDayLabel, startOfWeek, todayISO } from '../state/dates';
import { isReducedMotion, methodsProgress, sessionsThisWeek } from '../state/selectors';

export function Progress() {
  const state = useAppState();
  const today = todayISO();
  const start = startOfWeek(today, state.settings.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const mins = days.map((d) => state.sessionLog.filter((l) => l.date === d).reduce((a, l) => a + l.minutes, 0));
  const max = Math.max(60, ...mins);
  const total = state.sessionLog.reduce((a, l) => a + l.minutes, 0);
  const [open, setOpen] = useState<{ record: VinylRecord; from: HTMLElement } | null>(null);
  return (
    <div className="page paper">
      <PageHeader title="Progress" />
      <p className="placeholder-note">An early placeholder. Progress views will grow with the Methods course.</p>
      <div className="grid-2">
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
            <div><strong>{state.streak}</strong><span>day streak</span></div>
            <div><strong>{state.sessionLog.length}</strong><span>sessions</span></div>
            <div><strong>{Math.round(total / 60)}</strong><span>hours focused</span></div>
          </div>
          <div className="progress-row"><span>Methods</span><span>{methodsProgress(state)}%</span></div>
          <ProgressBar value={methodsProgress(state)} label="Methods progress" />
        </Card>
        <Card>
          <CardTitle icon={<Disc3 />} aside={<span className="muted">{state.records.length} records</span>}>Record Collection</CardTitle>
          <ul className="crate">
            {state.records.slice().reverse().map((r) => (
              <li key={r.id}>
                <button type="button" className={`crate-item${open?.record.id === r.id ? ' is-open' : ''}`} onClick={(e) => setOpen({ record: r, from: e.currentTarget })}
                  aria-label={`${r.title}, ${r.minutes} minutes. Open details`}>
                  <ArtImg name="records/collected-record" className="crate-record" sizes="5.5rem" />
                  <span className="crate-title">{r.title}</span>
                  <small>{r.minutes} min · {new Date(r.earnedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</small>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {open && <RecordInspector record={open.record} from={open.from} reduceMotion={isReducedMotion(state)} onClose={() => setOpen(null)} />}
    </div>
  );
}
