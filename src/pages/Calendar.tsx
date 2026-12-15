import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, Flag, Pencil, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Card, CheckBox, Modal, ProgressBar, Tabs } from '../components/ui';
import { useAppState, useDispatch } from '../state/store';
import type { EventKind, PlanEvent } from '../state/types';
import { addDays, countdownLabel, daysBetween, formatDayLabel, formatMinutes, fromISO, monthName, shortMonth, startOfWeek, toISO, todayISO, weekdayLabels, type ISODate } from '../state/dates';
import { upcomingTests } from '../state/selectors';
import { NO_SUBJECT, TEST_COLOR, subjectColor } from '../state/subjects';

type View = 'month' | 'week';
type Draft = { id?: string; date: ISODate; title: string; subject: string; minutes: number; kind: EventKind };

const tone = (e: Pick<PlanEvent, 'kind' | 'subject'>) => ({ '--tone': e.kind === 'test' ? TEST_COLOR : subjectColor(e.subject) }) as CSSProperties;
const monthKey = (d: ISODate) => d.slice(0, 7);
/** Tests first, then unfinished study, then finished study. */
const order = (a: PlanEvent, b: PlanEvent) => (a.kind === b.kind ? Number(a.done) - Number(b.done) : a.kind === 'test' ? -1 : 1);

function relativeDay(today: ISODate, d: ISODate): string {
  const n = daysBetween(today, d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n > 0 ? `In ${n} days` : `${-n} days ago`;
}

/**
 * The plan for the weeks ahead. Month and Week are two zoom levels of one calendar: they
 * share the selected day, and the day itself is always open on the right. Coming up lists
 * the tests and SACs, so nothing important hides behind a third view.
 */
export function Calendar() {
  const state = useAppState();
  const dispatch = useDispatch();
  const today = todayISO();
  const locale = state.settings.language;
  const weekStart = state.settings.weekStart;
  const [view, setView] = useState<View>('month');
  const [selected, setSelected] = useState<ISODate>(today);
  const [shown, setShown] = useState<string>(monthKey(today)); // the month on screen, "YYYY-MM"
  const [slide, setSlide] = useState<'next' | 'prev' | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef(false);

  const byDate = useMemo(() => {
    const map = new Map<ISODate, PlanEvent[]>();
    for (const e of state.events) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    for (const list of map.values()) list.sort(order);
    return map;
  }, [state.events]);
  const eventsOn = (d: ISODate) => byDate.get(d) ?? [];

  // Moving the selection also moves the month (and remembers which way, for the slide).
  const select = (d: ISODate, opts: { focus?: boolean } = {}) => {
    const k = monthKey(d);
    if (k !== shown) { setSlide(k > shown ? 'next' : 'prev'); setShown(k); }
    setSelected(d);
    focusAfter.current = Boolean(opts.focus);
  };
  useEffect(() => {
    if (!focusAfter.current) return;
    focusAfter.current = false;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${selected}"]`)?.focus();
  }, [selected, view, shown]);

  const [sy, sm] = shown.split('-').map(Number);
  const first = `${shown}-01`;
  const gridStart = startOfWeek(first, weekStart);
  const daysInMonth = new Date(sy, sm, 0).getDate();
  const weeksCount = Math.ceil((daysBetween(gridStart, first) + daysInMonth) / 7);
  const cells = Array.from({ length: weeksCount * 7 }, (_, i) => addDays(gridStart, i));
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(selected, weekStart), i));

  const step = (n: number) => {
    if (view === 'week') { select(addDays(selected, n * 7)); return; }
    const d = new Date(sy, sm - 1 + n, 1);
    const k = toISO(d).slice(0, 7);
    setSlide(n > 0 ? 'next' : 'prev');
    setShown(k);
    // Keep the same day of the month where it exists, so the day panel follows along.
    const day = Math.min(fromISO(selected).getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
    setSelected(`${k}-${String(day).padStart(2, '0')}`);
  };
  const onTodayScreen = view === 'month' ? shown === monthKey(today) : weekDays.includes(today);

  const onGridKey = (e: KeyboardEvent<HTMLElement>, d: ISODate) => {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: view === 'month' ? -7 : -1, ArrowDown: view === 'month' ? 7 : 1 };
    let next: ISODate | null = null;
    if (e.key in moves) next = addDays(d, moves[e.key]);
    else if (e.key === 'Home') next = startOfWeek(d, weekStart);
    else if (e.key === 'End') next = addDays(startOfWeek(d, weekStart), 6);
    else if (e.key === 'PageUp' || e.key === 'PageDown') {
      const dt = fromISO(d);
      next = toISO(new Date(dt.getFullYear(), dt.getMonth() + (e.key === 'PageUp' ? -1 : 1), Math.min(dt.getDate(), 28)));
    }
    if (!next) return;
    e.preventDefault();
    select(next, { focus: true });
  };

  const title = view === 'month'
    ? `${monthName(sm - 1)} ${sy}`
    : (() => {
      const a = fromISO(weekDays[0]); const b = fromISO(weekDays[6]);
      return a.getMonth() === b.getMonth()
        ? `${a.getDate()} – ${b.getDate()} ${shortMonth(b.getMonth())} ${b.getFullYear()}`
        : `${a.getDate()} ${shortMonth(a.getMonth())} – ${b.getDate()} ${shortMonth(b.getMonth())} ${b.getFullYear()}`;
    })();

  const describe = (d: ISODate) => {
    const evs = eventsOn(d);
    const tests = evs.filter((e) => e.kind === 'test').map((e) => e.title);
    const tasks = evs.filter((e) => e.kind === 'task');
    const done = tasks.filter((e) => e.done).length;
    return [
      formatDayLabel(d) + (d === today ? ', today' : ''),
      tests.length ? `${tests.length > 1 ? 'tests' : 'test'}: ${tests.join(', ')}` : '',
      tasks.length ? `${tasks.length} study block${tasks.length > 1 ? 's' : ''}${done ? `, ${done} done` : ''}` : '',
    ].filter(Boolean).join('; ');
  };

  // The selected day.
  const dayEvents = eventsOn(selected);
  const tasks = dayEvents.filter((e) => e.kind === 'task');
  const totalMin = tasks.reduce((a, t) => a + (t.minutes ?? 0), 0);
  const doneMin = tasks.filter((t) => t.done).reduce((a, t) => a + (t.minutes ?? 0), 0);
  const dayPct = totalMin ? Math.round((doneMin / totalMin) * 100) : 0;
  const dayTests = dayEvents.filter((e) => e.kind === 'test');
  const summary = [
    tasks.length ? `${tasks.length} study block${tasks.length > 1 ? 's' : ''}` : '',
    totalMin ? formatMinutes(totalMin) : '',
    dayTests.length ? `${dayTests.length} test${dayTests.length > 1 ? 's' : ''}` : '',
  ].filter(Boolean).join(' · ');
  const longDate = fromISO(selected).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const upcoming = upcomingTests(state, today).slice(0, 4);

  // Subjects present this month, for the key under the grid.
  const legend = useMemo(() => {
    const seen = new Map<string, string>();
    let tests = false;
    for (const e of state.events) {
      if (monthKey(e.date) !== shown) continue;
      if (e.kind === 'test') { tests = true; continue; }
      const name = e.subject?.trim() || 'Other';
      if (!seen.has(name)) seen.set(name, e.subject ? subjectColor(e.subject) : NO_SUBJECT);
    }
    const subjects = [...seen.entries()].sort(([a], [b]) => (a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b)));
    return { subjects, tests };
  }, [state.events, shown]);

  const subjects = useMemo(() => [...new Set(['Methods', 'Chemistry', 'English', 'Review', ...state.events.map((e) => e.subject).filter((s): s is string => Boolean(s))])], [state.events]);
  const openNew = (date = selected) => setDraft({ date, title: '', subject: 'Methods', minutes: 30, kind: 'task' });
  const openEdit = (e: PlanEvent) => setDraft({ id: e.id, date: e.date, title: e.title, subject: e.subject ?? '', minutes: e.minutes ?? 30, kind: e.kind });
  const save = () => {
    if (!draft || !draft.title.trim()) return;
    const payload = { date: draft.date, title: draft.title.trim(), subject: draft.subject.trim() || undefined, minutes: draft.kind === 'task' ? draft.minutes : undefined, kind: draft.kind };
    if (draft.id) dispatch({ type: 'event/update', id: draft.id, patch: payload });
    else dispatch({ type: 'event/add', event: payload });
    if (draft.date !== selected) select(draft.date);
    setDraft(null);
  };

  return (
    <div className="page paper">
      <PageHeader title="Calendar" />

      <div className={`grid-2 calendar-grid is-${view}`}>
        <Card className="cal-card">
          <div className="cal-bar">
            <h2 className="cal-title" aria-live="polite">{title}</h2>
            <div className="cal-nav">
              {!onTodayScreen && <button type="button" className="cal-today-btn" onClick={() => select(today)}>Today</button>}
              <button type="button" className="icon-btn" onClick={() => step(-1)} aria-label={view === 'month' ? 'Previous month' : 'Previous week'}><ChevronLeft size="1.4rem" strokeWidth={1.7} /></button>
              <button type="button" className="icon-btn" onClick={() => step(1)} aria-label={view === 'month' ? 'Next month' : 'Next week'}><ChevronRight size="1.4rem" strokeWidth={1.7} /></button>
            </div>
            <Tabs className="cal-zoom" label="Calendar view" value={view} onChange={setView} tabs={[{ id: 'month', label: 'Month' }, { id: 'week', label: 'Week' }]} />
          </div>

          {view === 'month' ? (
            <div className="cal-month" ref={gridRef}>
              <div className="cal-dow" aria-hidden="true">{weekdayLabels(weekStart).map((d, i) => <span key={d} className={(weekStart === 'monday' ? i >= 5 : i === 0 || i === 6) ? 'is-weekend' : undefined}>{d}</span>)}</div>
              <div key={shown} className={`cal-days${slide ? ` slide-${slide}` : ''}`} role="grid" aria-label={title}>
                {Array.from({ length: weeksCount }, (_, w) => (
                  <div key={w} role="row" className="cal-week">
                    {cells.slice(w * 7, w * 7 + 7).map((d) => {
                      const evs = eventsOn(d);
                      const out = monthKey(d) !== shown;
                      const dt = fromISO(d);
                      const weekend = dt.getDay() === 0 || dt.getDay() === 6;
                      const testEvs = evs.filter((e) => e.kind === 'test');
                      const taskEvs = evs.filter((e) => e.kind === 'task');
                      const visible = [...testEvs, ...taskEvs];
                      const max = visible.length > 3 ? 2 : 3;
                      const cls = ['cal-day', d === today && 'is-today', d === selected && 'is-selected', out && 'is-out', weekend && 'is-weekend', d < today && 'is-past', testEvs.length && 'has-test'].filter(Boolean).join(' ');
                      return (
                        <div role="gridcell" key={d} className="cal-cell" aria-selected={d === selected}>
                          <button type="button" className={cls} data-date={d} tabIndex={d === selected ? 0 : -1} onClick={() => select(d)} onKeyDown={(e) => onGridKey(e, d)} aria-label={describe(d)} aria-current={d === today ? 'date' : undefined}>
                            <span className="cal-num">{dt.getDate()}</span>
                            {testEvs.length > 0 && <Flag className="cal-flag" aria-hidden="true" strokeWidth={2.4} />}
                            {visible.length > 0 && (
                              <span className="cal-marks" aria-hidden="true">
                                {visible.slice(0, max).map((e) => (
                                  <span key={e.id} className={`cal-chip${e.kind === 'test' ? ' is-test' : ''}${e.done ? ' is-done' : ''}`} style={tone(e)}>
                                    {e.kind !== 'test' && e.done ? <Check className="cal-chip-icon" strokeWidth={3} /> : null}
                                    <span className="cal-chip-text">{e.kind === 'test' ? e.title : e.subject ?? e.title}</span>
                                  </span>
                                ))}
                                {visible.length > max && <span className="cal-more">+{visible.length - max}</span>}
                              </span>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
              {(legend.subjects.length > 0 || legend.tests) && (
                <ul className="cal-legend" aria-label="Colour key">
                  {legend.subjects.map(([name, color]) => <li key={name} style={{ '--tone': color } as CSSProperties}><span className="cal-key" aria-hidden="true" />{name}</li>)}
                  {legend.tests && <li className="is-test" style={{ '--tone': TEST_COLOR } as CSSProperties}><Flag aria-hidden="true" strokeWidth={2.4} />Test or SAC</li>}
                  <li className="is-done"><Check aria-hidden="true" strokeWidth={3} />Done</li>
                </ul>
              )}
            </div>
          ) : (
            <div className="wk-grid" ref={gridRef} role="list" aria-label={`Week of ${formatDayLabel(weekDays[0])}`}>
              {weekDays.map((d) => {
                const evs = eventsOn(d);
                const mins = evs.filter((e) => e.kind === 'task').reduce((a, e) => a + (e.minutes ?? 0), 0);
                const dt = fromISO(d);
                const cls = ['wk-col', d === today && 'is-today', d === selected && 'is-selected', (dt.getDay() === 0 || dt.getDay() === 6) && 'is-weekend', d < today && 'is-past'].filter(Boolean).join(' ');
                return (
                  // A click anywhere on the row's paper selects the day; the date button is the keyboard way in.
                  <div key={d} role="listitem" className={cls} onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) select(d); }}>
                    <button type="button" className="wk-head" data-date={d} tabIndex={d === selected ? 0 : -1} onClick={() => select(d)} onKeyDown={(e) => onGridKey(e, d)} aria-pressed={d === selected} aria-label={describe(d)}>
                      <span className="wk-dow">{dt.toLocaleDateString(locale, { weekday: 'short' })}</span>
                      <span className="wk-num">{dt.getDate()}</span>
                    </button>
                    <ul className="wk-list">
                      {evs.map((e) => (
                        <li key={e.id}>
                          <button type="button" className={`wk-ev${e.kind === 'test' ? ' is-test' : ''}${e.done ? ' is-done' : ''}`} style={tone(e)} onClick={() => { select(d); openEdit(e); }} aria-label={`Edit ${e.kind === 'test' ? 'test' : 'study block'}: ${e.subject ? `${e.subject}, ` : ''}${e.title}`}>
                            {e.kind === 'test' && <Flag className="wk-ev-icon" aria-hidden="true" strokeWidth={2.4} />}
                            <span className="wk-ev-title">{e.title}</span>
                            <span className="wk-ev-meta">
                              {e.kind === 'test'
                                ? <span>{countdownLabel(daysBetween(today, d))}</span>
                                : <>{e.subject && <span>{e.subject}</span>}{e.minutes ? <span>{e.minutes} min</span> : null}</>}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="wk-foot">
                      {mins > 0 && <span className="wk-total">{formatMinutes(mins)}</span>}
                      <button type="button" className="wk-add" onClick={() => { select(d); openNew(d); }} aria-label={`Add to ${formatDayLabel(d)}`} title="Add"><Plus aria-hidden="true" size="1rem" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <div className="stack">
          <Card className="day-card">
            <div className="day-head">
              <div className={`day-badge${selected === today ? ' is-today' : ''}`} aria-hidden="true">
                <span className="day-badge-dow">{fromISO(selected).toLocaleDateString(locale, { weekday: 'short' })}</span>
                <span className="day-badge-num">{fromISO(selected).getDate()}</span>
              </div>
              <div className="day-heading">
                <span className="day-eyebrow">{relativeDay(today, selected)}</span>
                <h2>{longDate}</h2>
                <p className="day-summary">{summary || 'Nothing planned yet'}</p>
              </div>
              <button type="button" className="btn btn-outline btn-sm day-add" onClick={() => openNew()}><Plus size="1rem" aria-hidden="true" /><span className="day-add-label">Add</span></button>
            </div>
            <ul className="day-list">
              {dayEvents.map((e) => (
                <li key={e.id} className={`day-row${e.kind === 'test' ? ' is-test' : ''}${e.done ? ' is-done' : ''}`} style={tone(e)}>
                  {e.kind === 'task'
                    ? <CheckBox checked={e.done} onChange={() => dispatch({ type: 'event/toggle', id: e.id })} label={e.title} />
                    : <span className="day-test"><Flag size="1.05rem" aria-hidden="true" strokeWidth={2.2} />{e.title}</span>}
                  <span className="day-meta">
                    {e.kind === 'task'
                      ? <>{e.subject && <span className="day-subject">{e.subject}</span>}<span className="day-min">{e.minutes} min</span></>
                      : <span className="day-count">{countdownLabel(daysBetween(today, e.date))}</span>}
                  </span>
                  <span className="day-actions">
                    <button type="button" className="icon-btn tiny" aria-label={`Edit ${e.title}`} onClick={() => openEdit(e)}><Pencil size="0.9rem" /></button>
                    <button type="button" className="icon-btn tiny" aria-label={`Delete ${e.title}`} onClick={() => dispatch({ type: 'event/delete', id: e.id })}><Trash2 size="0.9rem" /></button>
                  </span>
                </li>
              ))}
              {dayEvents.length === 0 && (
                <li className="day-empty">
                  <span>A free day.</span>
                  <button type="button" className="link-quiet" onClick={() => openNew()}>Plan a study block</button>
                </li>
              )}
            </ul>
            {tasks.length > 0 && (
              <div className="day-progress">
                <span>{doneMin ? `${formatMinutes(doneMin)} of ${formatMinutes(totalMin)} done` : 'Not started'}</span>
                <ProgressBar value={dayPct} label="Day progress" />
                <span className="day-pct">{dayPct}%</span>
              </div>
            )}
          </Card>

          <Card className="upcoming-card">
            <div className="upcoming-head">
              <Flag aria-hidden="true" strokeWidth={2} />
              <h2>Coming up</h2>
              <span className="upcoming-sub">Tests and SACs</span>
            </div>
            <ul className="upcoming">
              {upcoming.map((t) => (
                <li key={t.id}>
                  <button type="button" className={`upcoming-row${t.days <= 7 ? ' is-soon' : ''}`} onClick={() => select(t.date)} aria-label={`${t.title}, ${formatDayLabel(t.date)}, ${countdownLabel(t.days)}`}>
                    <span className="date-chip"><strong>{fromISO(t.date).getDate()}</strong><span>{shortMonth(fromISO(t.date).getMonth())}</span></span>
                    <span className="upcoming-title">{t.title}</span>
                    <span className="upcoming-count">{countdownLabel(t.days)}</span>
                  </button>
                </li>
              ))}
              {upcoming.length === 0 && <li className="muted upcoming-none">No tests coming up.</li>}
            </ul>
          </Card>
        </div>
      </div>

      <Modal open={!!draft} title={draft?.id ? 'Edit' : 'Add to your plan'} onClose={() => setDraft(null)} footer={<>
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
              <label className="field">
                <span>Subject</span>
                <span className="subject-input" style={{ '--tone': draft.kind === 'test' ? TEST_COLOR : subjectColor(draft.subject) } as CSSProperties}>
                  <input value={draft.subject} list="subject-options" onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
                </span>
              </label>
              <label className="field"><span>Date</span><input type="date" value={draft.date} onChange={(e) => e.target.value && setDraft({ ...draft, date: e.target.value })} /></label>
              {draft.kind === 'task' && <label className="field"><span>Minutes</span><input type="number" min={5} max={240} step={5} value={draft.minutes} onChange={(e) => setDraft({ ...draft, minutes: Math.max(5, Number(e.target.value) || 5) })} /></label>}
            </div>
            <datalist id="subject-options">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
          </form>
        )}
      </Modal>
    </div>
  );
}
