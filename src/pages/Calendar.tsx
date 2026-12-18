import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Card, CardTitle, CheckBox, Modal, ProgressBar, Tabs } from '../components/ui';
import { useAppState, useDispatch } from '../state/store';
import type { EventKind, PlanEvent } from '../state/types';
import { addDays, countdownLabel, daysBetween, formatDayLabel, fromISO, monthGrid, monthName, shortMonth, startOfWeek, todayISO, weekdayLabels, type ISODate } from '../state/dates';
import { upcomingTests } from '../state/selectors';

type View = 'month' | 'week' | 'agenda';
type Draft = { id?: string; date: ISODate; title: string; subject: string; minutes: number; kind: EventKind };

export function Calendar() {
  const state = useAppState();
  const dispatch = useDispatch();
  const today = todayISO();
  const [view, setView] = useState<View>('month');
  const [selected, setSelected] = useState<ISODate>(today);
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [draft, setDraft] = useState<Draft | null>(null);
  const weekStart = state.settings.weekStart;

  const byDate = useMemo(() => {
    const map = new Map<ISODate, PlanEvent[]>();
    for (const e of state.events) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [state.events]);

  const weeks = monthGrid(cursor.y, cursor.m, weekStart);
  const dayEvents = (byDate.get(selected) ?? []).slice().sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'test' ? -1 : 1));
  const tasks = dayEvents.filter((e) => e.kind === 'task');
  const totalMin = tasks.reduce((a, t) => a + (t.minutes ?? 0), 0);
  const doneMin = tasks.filter((t) => t.done).reduce((a, t) => a + (t.minutes ?? 0), 0);
  const dayPct = totalMin ? Math.round((doneMin / totalMin) * 100) : 0;
  const upcoming = upcomingTests(state, today).slice(0, 3);

  const [turn, setTurn] = useState<'next' | 'prev' | null>(null);
  const shiftMonth = (n: number) => { setTurn(n > 0 ? 'next' : 'prev'); setCursor(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; }); };
  const pick = (d: ISODate) => { setSelected(d); const dt = fromISO(d); setCursor({ y: dt.getFullYear(), m: dt.getMonth() }); };
  const goToday = () => pick(today);
  const openNew = () => setDraft({ date: selected, title: '', subject: 'Methods', minutes: 30, kind: 'task' });
  const openEdit = (e: PlanEvent) => setDraft({ id: e.id, date: e.date, title: e.title, subject: e.subject ?? '', minutes: e.minutes ?? 30, kind: e.kind });
  const save = () => {
    if (!draft || !draft.title.trim()) return;
    const payload = { date: draft.date, title: draft.title.trim(), subject: draft.subject.trim() || undefined, minutes: draft.kind === 'task' ? draft.minutes : undefined, kind: draft.kind };
    if (draft.id) dispatch({ type: 'event/update', id: draft.id, patch: payload });
    else dispatch({ type: 'event/add', event: payload });
    setDraft(null);
  };

  const dayTitle = selected === today ? `Today · ${formatDayLabel(selected).replace(/^(\w+),/, '$1,')}` : formatDayLabel(selected);

  const dots = (d: ISODate) => {
    const evs = byDate.get(d) ?? [];
    const hasTest = evs.some((e) => e.kind === 'test');
    const tasks = evs.filter((e) => e.kind === 'task');
    const hasTask = tasks.some((e) => !e.done);
    const hasDone = tasks.length > 0 && tasks.every((e) => e.done);
    return (
      <span className="cal-dots" aria-hidden="true">
        {hasTask && <span className="cal-dot is-study" />}
        {hasDone && <span className="cal-dot is-complete" />}
        {hasTest && <span className="cal-dot is-test" />}
      </span>
    );
  };
  const describe = (d: ISODate) => {
    const evs = byDate.get(d) ?? [];
    const t = evs.filter((e) => e.kind === 'test').length;
    const k = evs.filter((e) => e.kind === 'task').length;
    return `${formatDayLabel(d)}${d === today ? ', today' : ''}${k ? `, ${k} task${k > 1 ? 's' : ''}` : ''}${t ? `, ${t} test${t > 1 ? 's' : ''}` : ''}`;
  };

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(selected, weekStart), i));
  const agenda = state.events.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 14);
  const agendaGroups = agenda.reduce<[ISODate, PlanEvent[]][]>((acc, e) => {
    const last = acc[acc.length - 1];
    if (last && last[0] === e.date) last[1].push(e); else acc.push([e.date, [e]]);
    return acc;
  }, []);

  return (
    <div className="page paper">
      <PageHeader title="Calendar">
        <Tabs label="Calendar view" value={view} onChange={setView} tabs={[{ id: 'month', label: 'Month' }, { id: 'week', label: 'Week' }, { id: 'agenda', label: 'Agenda' }]} />
      </PageHeader>

      <div className="grid-2 calendar-grid">
        <Card className="cal-card">
          {view === 'month' && (
            <>
              <div className="cal-head">
                <button type="button" className="icon-btn" onClick={() => shiftMonth(-1)} aria-label="Previous month"><ChevronLeft size="1.6rem" strokeWidth={1.5} /></button>
                <h2 aria-live="polite">{monthName(cursor.m)} {cursor.y}</h2>
                <button type="button" className="icon-btn" onClick={() => shiftMonth(1)} aria-label="Next month"><ChevronRight size="1.6rem" strokeWidth={1.5} /></button>
              </div>
              <table key={`${cursor.y}-${cursor.m}`} className={`cal-grid${turn ? ` cal-turn-${turn}` : ''}`} role="grid" aria-label={`${monthName(cursor.m)} ${cursor.y}`}>
                <thead><tr>{weekdayLabels(weekStart).map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
                <tbody>
                  {weeks.map((w, i) => (
                    <tr key={i}>
                      {w.map((d, j) => (
                        <td key={j}>
                          {d && (
                            <button type="button" className={`cal-day ${d === selected ? 'is-selected' : ''} ${d === today ? 'is-today' : ''}`} onClick={() => setSelected(d)} aria-pressed={d === selected} aria-label={describe(d)}>
                              <span className="cal-num">{fromISO(d).getDate()}</span>
                              {dots(d)}
                            </button>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {view === 'week' && (
            <>
              <div className="cal-head">
                <button type="button" className="icon-btn" onClick={() => pick(addDays(selected, -7))} aria-label="Previous week"><ChevronLeft size="1.6rem" strokeWidth={1.5} /></button>
                <h2>Week of {formatDayLabel(weekDays[0])}</h2>
                <button type="button" className="icon-btn" onClick={() => pick(addDays(selected, 7))} aria-label="Next week"><ChevronRight size="1.6rem" strokeWidth={1.5} /></button>
              </div>
              <div className="week-grid">
                {weekDays.map((d) => (
                  <button type="button" key={d} className={`week-col ${d === selected ? 'is-selected' : ''} ${d === today ? 'is-today' : ''}`} onClick={() => setSelected(d)} aria-pressed={d === selected}>
                    <span className="week-day">{formatDayLabel(d).split(',')[0]}</span>
                    <span className="week-num">{fromISO(d).getDate()}</span>
                    <span className="week-items">
                      {(byDate.get(d) ?? []).map((e) => <span key={e.id} className={`week-item ${e.kind === 'test' ? 'is-test' : ''} ${e.done ? 'is-done' : ''}`}>{e.subject ? `${e.subject}: ` : ''}{e.title}</span>)}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {view === 'agenda' && (
            <>
              <div className="cal-head"><h2>Coming up</h2></div>
              <ol className="agenda">
                {agendaGroups.map(([d, evs]) => (
                  <li key={d}>
                    <button type="button" className="agenda-date" onClick={() => setSelected(d)}>
                      <strong>{fromISO(d).getDate()}</strong><span>{shortMonth(fromISO(d).getMonth())}</span>
                    </button>
                    <ul>{evs.map((e) => <li key={e.id} className={e.kind === 'test' ? 'is-test' : ''}>{e.subject && <strong>{e.subject} · </strong>}{e.title}{e.minutes ? <span className="muted"> · {e.minutes} min</span> : null}{e.kind === 'test' && <span className="pill-soft">{countdownLabel(daysBetween(today, e.date))}</span>}</li>)}</ul>
                  </li>
                ))}
              </ol>
            </>
          )}
          {(selected !== today || cursor.m !== fromISO(today).getMonth() || cursor.y !== fromISO(today).getFullYear()) && <button type="button" className="link-quiet cal-today" onClick={goToday}>Back to today</button>}
        </Card>

        <div className="stack">
          <Card className="day-card">
            <div className="day-head">
              <h2>{dayTitle}</h2>
              <button type="button" className="btn btn-outline btn-sm" onClick={openNew}><Plus size="1rem" aria-hidden="true" />Add</button>
            </div>
            <ul className="day-list">
              {dayEvents.map((e) => (
                <li key={e.id} className={e.done ? 'is-done' : ''}>
                  {e.kind === 'task'
                    ? <CheckBox checked={e.done} onChange={() => dispatch({ type: 'event/toggle', id: e.id })} label={<>{e.subject ? `${e.subject} — ` : ''}{e.title}</>} />
                    : <span className="day-test"><CalendarDays size="1.1rem" aria-hidden="true" /> {e.title}</span>}
                  <span className="day-min">{e.kind === 'task' ? `${e.minutes} min` : 'Test'}</span>
                  <span className="day-actions">
                    <button type="button" className="icon-btn tiny" aria-label={`Edit ${e.title}`} onClick={() => openEdit(e)}><Pencil size="0.9rem" /></button>
                    <button type="button" className="icon-btn tiny" aria-label={`Delete ${e.title}`} onClick={() => dispatch({ type: 'event/delete', id: e.id })}><Trash2 size="0.9rem" /></button>
                  </span>
                </li>
              ))}
              {dayEvents.length === 0 && <li className="muted empty-day">Nothing planned. Add a study block or a test.</li>}
            </ul>
            {tasks.length > 0 && (
              <div className="day-progress">
                <span>Day Progress</span>
                <ProgressBar value={dayPct} label="Day progress" />
                <span>{dayPct}%</span>
              </div>
            )}
          </Card>
          <Card className="upcoming-card">
            <CardTitle icon={<CalendarDays />}>Upcoming</CardTitle>
            <ul className="upcoming">
              {upcoming.map((t) => (
                <li key={t.id}>
                  <button type="button" className="date-chip" onClick={() => pick(t.date)} aria-label={`Show ${formatDayLabel(t.date)}`}>
                    <strong>{fromISO(t.date).getDate()}</strong><span>{shortMonth(fromISO(t.date).getMonth())}</span>
                  </button>
                  <span className="upcoming-title">{t.title}</span>
                  <span className="pill-soft">{countdownLabel(t.days)}</span>
                </li>
              ))}
              {upcoming.length === 0 && <li className="muted">No tests coming up.</li>}
            </ul>
          </Card>
        </div>
      </div>

      <Modal open={!!draft} title={draft?.id ? 'Edit event' : 'Add to your plan'} onClose={() => setDraft(null)} footer={<>
        {draft?.id && <button type="button" className="btn btn-ghost danger" onClick={() => { dispatch({ type: 'event/delete', id: draft.id! }); setDraft(null); }}>Delete</button>}
        <span className="spacer" />
        <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>Cancel</button>
        <button type="submit" form="event-form" className="btn btn-primary" disabled={!draft?.title.trim()}>Save</button>
      </>}>
        {draft && (
          <form id="event-form" className="form-stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <fieldset className="field">
              <legend>Type</legend>
              <div className="radio-row">
                {(['task', 'test'] as const).map((k) => (
                  <label key={k} className={`chip ${draft.kind === k ? 'is-active' : ''}`}><input type="radio" name="kind" checked={draft.kind === k} onChange={() => setDraft({ ...draft, kind: k })} />{k === 'task' ? 'Study block' : 'Test / SAC'}</label>
                ))}
              </div>
            </fieldset>
            <label className="field"><span>Title</span><input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder={draft.kind === 'task' ? 'e.g. Practice: Integration' : 'e.g. Methods SAC 3'} required autoFocus /></label>
            <div className="field-row">
              <label className="field"><span>Subject</span><input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} /></label>
              <label className="field"><span>Date</span><input type="date" value={draft.date} onChange={(e) => e.target.value && setDraft({ ...draft, date: e.target.value })} /></label>
              {draft.kind === 'task' && <label className="field"><span>Minutes</span><input type="number" min={5} max={240} step={5} value={draft.minutes} onChange={(e) => setDraft({ ...draft, minutes: Math.max(5, Number(e.target.value) || 5) })} /></label>}
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
