// The study plan: today's parts with the reason for each, the days ahead, and whether the
// time left is enough. The plan is worked out afresh from the evidence every time, so
// missing a day never leaves a backlog of old tasks.
import { useId, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { COURSE_PATH, trackPath } from '../content/ids';
import { sayBlock, sayDay, sayOutlook } from '../learning/explain';
import { type Block, outlook, planDays } from '../learning/plan';
import { useCourseState } from '../state/CourseProvider';
import { planInput, spentToday } from '../state/standing';
import { practicePath } from './SkillEvidence';
import { Card } from '../../components/ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Monday first, as on a school timetable. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const MOST_MINUTES = 240;

function pathOf(b: Block): string {
  switch (b.kind) {
    case 'review': return `${COURSE_PATH}/replay`;
    case 'refresh': return practicePath(b.skill, b.forTrack);
    case 'lesson': return trackPath(b.track);
    case 'recheck': return practicePath(b.track);
    case 'exam': return `${COURSE_PATH}/mixed`;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const toInput = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export function StudyPlan() {
  const { state, learner, dispatch, now } = useCourseState();
  const id = useId();
  const { plan } = state.settings;
  const t = now();
  // Worked out again only when something it rests on has changed, not on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { days, out } = useMemo(() => { const i = planInput(state, learner, t); return { days: planDays(i, 7), out: outlook(i) }; }, [state, learner, Math.floor(t / 3_600_000)]);
  const [today, ...ahead] = days;
  const spent = Math.round(spentToday(state, t));
  const passed = plan.examAt !== null && plan.examAt <= t;
  const save = (p: Partial<typeof plan>) => dispatch({ type: 'plan', plan: { ...plan, ...p }, now: t });

  return (
    <Card className="study-plan">
      <h2 className="card-heading"><CalendarDays aria-hidden="true" /> Your plan</h2>
      <p className="fine">{passed ? 'Your exam date has passed. Set a new one below to plan ahead.' : sayOutlook(out, t)} This covers the two records you can play so far.</p>
      <h3 className="plan-title">Today{spent > 0 ? <span className="fine"> · {spent} min done</span> : null}</h3>
      {today?.blocks.length ? (
        <ol className="plan-today">
          {today.blocks.map((b, i) => {
            const s = sayBlock(b);
            return (
              <li key={i} className="plan-block">
                <div>
                  <p className="plan-block-title">{s.title} <span className="fine">· {Math.round(b.minutes)} min</span></p>
                  <p className="fine">{s.why}</p>
                </div>
                <Link className={`btn btn-sm ${i === 0 ? 'btn-primary' : 'btn-outline'}`} to={pathOf(b)} aria-label={`Go: ${s.title}`}>Go</Link>
              </li>
            );
          })}
        </ol>
      ) : <p>{spent > 0 ? 'That is today done. Coming back tomorrow does more than another hour tonight.' : 'Nothing planned today.'}</p>}
      {today && today.waiting > 0 && <p className="fine">{today.waiting} more {today.waiting === 1 ? 'replay is' : 'replays are'} waiting. New work gets a share of each day, so they are spread out, most faded first.</p>}
      {ahead.length > 0 && (
        <details className="plan-more">
          <summary>The days ahead</summary>
          <ol className="plan-week">
            {ahead.map((d) => (
              <li key={d.at}><span className="plan-day">{sayDay(d.at, t).replace(/^on /, '').replace(/^t/, 'T')}</span> <span>{d.blocks.length ? d.blocks.map((b) => sayBlock(b).title).join(', then ') : 'Day off'}</span></li>
            ))}
          </ol>
          <p className="fine">A forecast, not a promise. It changes with how each day goes.</p>
        </details>
      )}
      <details className="plan-more">
        <summary>Change my plan</summary>
        <div className="plan-settings">
          <label className="field" htmlFor={`${id}-exam`}>First written exam
            <input id={`${id}-exam`} type="date" value={plan.examAt === null ? '' : toInput(plan.examAt)} onChange={(e) => { const d = e.target.valueAsDate; save({ examAt: d ? new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 9).getTime() : null }); }} />
          </label>
          <p className="fine">VCAA's 2027 written exams start on 26 October. Put in the real date once the timetable is out.</p>
          <fieldset className="plan-minutes">
            <legend>Minutes each day</legend>
            {WEEK.map((d) => (
              <label key={d} className="field" htmlFor={`${id}-${d}`}><span aria-hidden="true">{DAYS[d].slice(0, 3)}</span><span className="sr-only">{DAYS[d]}</span>
                <input id={`${id}-${d}`} type="number" inputMode="numeric" min={0} max={MOST_MINUTES} step={5} value={plan.minutes[d]} onChange={(e) => save({ minutes: plan.minutes.map((m, i) => (i === d ? Math.max(0, Math.min(MOST_MINUTES, Math.round(Number(e.target.value) || 0))) : m)) })} />
              </label>
            ))}
          </fieldset>
        </div>
      </details>
    </Card>
  );
}
