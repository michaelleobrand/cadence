// The engine's reasons in the student's words. Every choice Cadence makes for a student
// can be shown with its reason, so nothing here is decoration: each sentence comes from
// the code of the decision that was made.
import { SLIPS } from '../content/slips';
import type { SlipId } from '../content/types';
import type { Finding } from './diagnose';
import type { Judgement, Standing } from './learner';
import { TRACK_CONTENT } from '../content/records';
import { type Block, type Outlook, daysBetween } from './plan';
import type { Reason } from './select';
import { skillTitle } from './skills';

const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/** A mistake's name, for use inside a sentence. */
/** "a", "a and b", "a, b and c". */
export const listed = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

export const slipName = (id: SlipId) => lower(SLIPS[id].name);
/** A skill's name, for use inside a sentence. */
export const skillName = (id: string) => lower(skillTitle(id));

/** Why this question was chosen. null when there is nothing worth saying: an ordinary question at the right level. */
export function whyThis(r: Reason): string | null {
  switch (r.code) {
    case 'probe': return `Chosen to check one slip from earlier: ${slipName(r.slip)}.`;
    case 'check': return `A quick look at an earlier skill, ${skillName(r.skill)}. Some misses here could have come from it.`;
    case 'refresh': return `A refresher on ${skillName(r.skill)}. This lesson leans on it, and it has been slipping.`;
    case 'review': return `Due for a review: ${skillName(r.skill)}.`;
    case 'write': return 'One to write out in full. You pick the right answer from options more often than you write it.';
    case 'level': return r.chance > 0.85 ? 'One you should find comfortable.' : r.chance < 0.5 ? 'A stretch, on purpose.' : null;
    case 'measure': return null;
    case 'mixed': return `Mixed practice: ${skillName(r.skill)} has the most to gain today.`;
    case 'exam': return null;
  }
}

/** How sure Cadence is that a student can do routine exam questions on a skill. */
export function howSure(sure: number): string {
  if (sure >= 0.9) return 'Cadence is very sure of this';
  if (sure >= 0.75) return 'Cadence is fairly sure of this';
  if (sure >= 0.4) return 'It could go either way so far';
  return 'The answers so far say not yet';
}

export const STANDING_WORDS: Record<Standing, string> = { 'not-seen': 'No evidence yet', learning: 'Learning', secure: 'Secure', gold: 'Held up after a week' };

/** What would make a skill secure, most useful first. Empty when it is secure. */
export function whatIsMissing(j: Judgement): string[] {
  return j.missing.map((m) => {
    switch (m) {
      case 'misconception': return 'one slip keeps coming back, and it needs to go first';
      case 'evidence': return 'more right answers without help';
      case 'written': return 'an exam-level answer written out, not picked from options';
      case 'variety': return 'right answers on more than one kind of question';
    }
  }).sort((a, b) => Number(b.startsWith('one slip')) - Number(a.startsWith('one slip')));
}

/** One finding, as a line to show the student: what it is, what shows it, and what helps. */
export function sayFinding(f: Finding): { title: string; evidence: string; help: string } {
  switch (f.kind) {
    case 'habit': return { title: SLIPS[f.slip].name, evidence: f.seen > 1 ? `Seen ${f.seen} times, so it looks like a habit.` : 'It looks like a habit.', help: 'Practice picks questions that catch it, until your answers show it has gone.' };
    case 'watch': return { title: SLIPS[f.slip].name, evidence: `Seen ${f.seen === 1 ? 'once' : `${f.seen} times`}. It may have been a one-off.`, help: 'The next few questions will show which.' };
    case 'prerequisite': return { title: skillTitle(f.skill), evidence: `An earlier skill behind ${skillName(f.behind)}, and your answers show gaps in it.`, help: 'A few minutes on it first will make the lesson easier.' };
    case 'recognition': return { title: `Writing answers for ${skillName(f.skill)}`, evidence: `You picked ${f.choice.right} of ${f.choice.total} right from options, and wrote ${f.written.right} of ${f.written.total} right.`, help: 'Exam 1 has no options, so practice leans towards written answers.' };
    case 'careless': return { title: `Small slips in ${skillName(f.skill)}`, evidence: `${f.count} recent misses on questions you can do.`, help: 'You know this. A quick check of each answer is worth more than extra practice.' };
  }
}

/** A coming day, in words. */
export function sayDay(at: number, now: number): string {
  const n = daysBetween(now, at);
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n < 7) return `on ${new Date(at).toLocaleDateString('en-AU', { weekday: 'long' })}`;
  return `around ${new Date(at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}`;
}

const date = (t: number) => new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' });
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** One part of a day's plan: what to do, and why it is there. */
export function sayBlock(b: Block): { title: string; why: string } {
  switch (b.kind) {
    case 'review': return { title: `Replay ${b.skills.length === 1 ? 'one skill' : `${b.skills.length} skills`}`, why: `${list(b.skills.slice(0, 3).map(skillTitle))}${b.skills.length > 3 ? ` and ${b.skills.length - 3} more` : ''}. Due now, just before ${b.skills.length === 1 ? 'it fades' : 'they fade'}.` };
    case 'refresh': return { title: `Refresh ${skillName(b.skill)}`, why: `${TRACK_CONTENT[b.forTrack].title} leans on it, and your answers show gaps.` };
    case 'lesson': return { title: `${b.resume ? 'Continue' : 'Start'} ${TRACK_CONTENT[b.track].title}`, why: b.finishes ? 'The next track, start to finish.' : 'The next track. It carries on another day.' };
    case 'recheck': return { title: `Come back to ${TRACK_CONTENT[b.track].title}`, why: 'You have worked through it, but it is not secure yet. A few questions after a gap is what settles it.' };
    case 'exam': return { title: 'Mixed exam practice', why: 'Exam-level questions from every track you have done, starting with the one that has the most to gain.' };
  }
}

/** Where the plan is heading, said plainly when the time is not enough. */
export function sayOutlook(o: Outlook, now: number): string {
  if (!o.lessons) return o.daysLeft === null ? 'Every track here is done. Replays keep them fresh.' : `Every track here is done, with ${o.daysLeft} days to the exam. Replays and exam practice keep them fresh.`;
  const tracks = o.lessons === 1 ? 'The last track' : `The ${o.lessons} tracks left`;
  if (!o.tight) return o.doneBy === null ? 'Add some minutes to your week to get a plan.' : `${tracks} should be done around ${date(o.doneBy)}, going by how it usually runs${o.daysLeft === null ? '' : `, leaving ${Math.max(0, o.daysLeft - daysBetween(now, o.doneBy))} days for exam practice`}.`;
  if (o.needed === null) return `There is not enough time left to finish ${o.lessons === 1 ? 'the last track' : `all ${o.lessons} tracks`} and still revise. Take them in order, and keep up the replays.`;
  return `At this pace the tracks will not be done three weeks before the exam. About ${o.needed} minutes every day would do it.`;
}
