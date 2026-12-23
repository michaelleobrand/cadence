# Methods course development record

The running record of the VCE Mathematical Methods course: what exists, how it was
verified, what is weak and what comes next. Update it at the end of every piece of work so
the next session can resume from here. Newest entries first in the log at the end.

Related documents: [STAGE_A_ASSESSMENT.md](STAGE_A_ASSESSMENT.md) (audit, plan and pilot
choice), [LEARNING_ENGINE.md](LEARNING_ENGINE.md) (how the engine decides),
[ENGINE_COMPARISON.md](ENGINE_COMPARISON.md) (simulated students), [CURRICULUM.md](CURRICULUM.md) (skill graph), [../METHODS_COURSE.md](../METHODS_COURSE.md)
(how the course works for students), [VERIFICATION_REPORT.md](VERIFICATION_REPORT.md)
(latest SymPy run).

## Status at a glance

| Record | Status | Tracks | Templates | Verified by SymPy |
| --- | --- | --- | --- | --- |
| 1 Functions toolkit | Planned | 0 of 6 | 0 | n/a |
| 2 Transformations | Playable (demo) | 4 of 4 | 38 | Yes |
| 3 Polynomials | Planned | 0 | 0 | n/a |
| 4 Exponentials and logarithms | Planned | 0 | 0 | n/a |
| 5 Circular functions | Planned | 0 | 0 | n/a |
| 6 Differentiation | **Pilot, awaiting review** | 4 of 4 | 34 | Yes: on every push, and 20,400 in a one-off run |
| Earlier skills | Used to check and refresh what the lessons rest on | n/a | 12 | Yes |
| 7 Using derivatives | Planned (next) | 0 | 0 | n/a |
| 8 to 13 (probability, integration, statistics) | Planned | 0 | 0 | n/a |

Stage: **B complete, C (your review) pending.** Do not start Stage D (expansion) until the
pilot is approved.

## How to resume

```bash
npm install
npx vitest run                       # all unit and content tests
npm run typecheck && npm run build   # types and production build
npx playwright test tests/e2e/course.spec.ts --project=desktop --trace off   # course browser tests
pip install sympy && npm run verify:maths   # independent SymPy check, writes VERIFICATION_REPORT.md
npm run compare:engines -- 24        # engine against simpler plans on simulated students
npm run build:tutor                  # after any change to course content, the engine or the tutor
```

Code map for the course (`src/course`):

| Path | What it is |
| --- | --- |
| `content/curriculum.ts` | Skill graph: 77 skills, objectives, misconceptions with kind and cause, prerequisites. |
| `content/ids.ts`, `content/records.ts` | Record and track ids, paths, and the registry of playable records. To add a record: add its tracks to `RECORD_TRACKS` and its content to `RECORD_CONTENT`. |
| `content/differentiation.ts` | The pilot: templates, four tracks, Soundcheck, Checkpoint, replay pool. |
| `content/slips.ts` | Every named slip: Coach and Examiner text, side-by-side fix, kind, cause. |
| `content/bank.ts` | Exports generated questions with metadata and verification claims. |
| `engine/calculus.ts` | Symbolic differentiator and the bug library that generates calculus slips. |
| `engine/expr.ts`, `engine/check.ts` | Parser, equivalence, line-by-line checking. |
| `content/refreshers.ts` | Questions on the earlier skills that the lessons rest on. |
| `learning/` | The learning engine. See [LEARNING_ENGINE.md](LEARNING_ENGINE.md). |
| `learning/sim/` | Simulated students and the engine comparison. Not part of the app. |
| `state/` | Saving, merging and reading progress. |
| `tutor/` | What the AI is told, and the checks on what it says. Runs on the server. |
| `beats/GradientExploreBeat.tsx` | Calculus explore: trace a tangent and watch the gradient function appear. |
| `../../scripts/verify_questions.py` | Independent SymPy verifier for the question bank. |

## What the pilot contains

Four tracks, each with the seven beats:

| Track | Explore | Practice ladder (levels 1 to 3) | Catch the slip | Exam check |
| --- | --- | --- | --- | --- |
| Derivatives of the standard functions | Trace sin(x)'s gradient: it is cos(x) | powers, roots and reciprocals; sums of e, log_e, sin, cos, tan; exact gradients; solving for a gradient | sign on d/dx cos | mixed-term derivative (2 marks), exact gradient (1) |
| Chain rule | Gradient of sin(3x) at 0 is 3 | linear insides; e and log_e of polynomials; roots; nested functions; gradient at a point | left out the inner derivative | polynomial inside (2), log_e gradient (1) |
| Product and quotient rules | Product of derivatives fails for x sin(x) | x^n e^(kx), x^n sin and cos, linear quotients, e^x/x and log_e(x)/x, products with chains, stationary points | quotient numerator reversed | quotient (2), exact gradient (1) |
| Tangents and normals | Horizontal tangents of x^3 - 3x | tangents to polynomials and transcendental curves, normals, parallel tangents, axis intercepts | normal gradient not inverted | tangent (2), normal (1) |

Plus prerequisite warm-ups (index form, exact values, perpendicular gradients), a
Soundcheck, an 18-minute Checkpoint (pass at 75%) and replays drawn across records.

Each generated question carries: subtopic, learning objective (from the skill graph),
difficulty 1 to 5, prerequisite skills, technology (Exam 1 or Exam 2), estimated minutes,
hints, a worked solution with reasons, every slip it can name, and a verification claim.

## Verification status

| Check | Scope | Result (23 December 2026) |
| --- | --- | --- |
| Generation-time self-check | Every calculus question: the stated answer must equal the engine's derivative, or the template throws | Enforced |
| Unit and content tests (`npx vitest run`) | The checker, the content of every template over many seeds, the learning engine, saving and merging, the tutor's checks | 511 pass |
| SymPy (`npm run verify:maths`) | 2,100 questions: 25 seeds of all 84 templates, both records and the earlier skills | All claims verified |
| SymPy, wide run | 600 seeds x 34 Differentiation templates, 20,400 questions (one-off) | All claims verified (20 December) |
| Mutation test of the verifier | Deliberately corrupted questions, one per claim kind | All flagged |
| Engine comparison (`npm run compare:engines`) | 100 simulated students in each of 10 settings | [ENGINE_COMPARISON.md](ENGINE_COMPARISON.md) |
| Database (`supabase/tests`) | Access rules and limits, including the tutor's | 138 pass in CI |
| Browser tests | The course as a guest, and the tutor signed in with the call to Claude replaced | Pass in CI |

Not verified by machine: the prose (key ideas, worked-example reasons, Rival, Classmate
and Coach texts). These were checked by reading, once by the author and once in an audit
pass (log, 20 December). They need a teacher's review.

## Known weaknesses and open issues

Honest list, most important first.

1. **Study design text not re-read.** The VCAA site was unreachable from the build
   environment. Alignment is from knowledge of the 2023 study design; items flagged
   `verify: true` in `curriculum.ts` need checking against the published PDF.
2. **No teacher review yet** of the pilot's prose and of the slip taxonomy.
3. **First practice question is not half done in Differentiation.** Transformations has
   faded first questions; Differentiation's first question is a full question (the beat
   now says so honestly). Adding faded variants is on the list.
4. **The learning engine has not met a real student.** Its numbers are published results or
   judgement, and the comparison uses invented students. See the list in
   [LEARNING_ENGINE.md](LEARNING_ENGINE.md).
5. **The Calendar page is not joined to the study plan.** The plan is inside the Methods
   course. The calendar still holds only the student's own and sample events.
6. **Progress is device-only.** It cannot follow a student across devices, and no teacher
   view exists. The answer log is ready to be synced, but storing students' answers on a
   server needs approval.
7. **Live AI has never been switched on.** The tutor's checks are tested against invented
   replies, not real ones. Read a sample of real replies before students use it.
8. **The word list for distress is short** and in English. It needs a review by someone who
   works with young people.
9. **Bundle:** course content is one shared chunk; split it per record before adding more.

## Design decisions

- **Engine decides, AI explains.** Unchanged from the demo. The AI never marks.
- **Slips are generated, not typed.** The calculus bug library applies one wrong rule at a
  time, so every misconception the course names is one the checker can detect, and
  verification can prove each slip answer differs from the right one.
- **Two independent checks of the maths.** The app's own engine (sampling) and SymPy
  (symbolic) are separate implementations; a bug would have to exist in both.
- **Only a question that could have caught a slip counts towards clearing it.** Otherwise
  easy questions would "fix" a quotient-rule slip.
- **Answers are stored, beliefs are not.** What Cadence thinks of a student is worked out
  from the answer log every time, so it can always be explained and improved.
- **A lesson that is not secure does not block the next one** unless it is too weak to
  build on. It comes back after a gap.
- **Kinds of slip are shown to students** in plain words (an idea to rethink, a step to
  tighten, a notation mark, an earlier skill to refresh) because the right response differs.
- **Exam notation:** log_e(x) is rendered with a subscript e; students may type ln, loge or
  log_e. f'(x) and dy/dx are both accepted as left-hand sides.
- **Records sequence:** discrete and binomial distributions move before integration (see
  CURRICULUM.md for the reasoning).

## Next steps (after your review)

1. Fix anything the review finds.
2. Decide whether students' answers may be stored on the server. Until then the engine cannot
   follow a student across devices or be calibrated on real answers.
3. Faded first questions for each Differentiation track.
4. Using derivatives (record 7), reusing the differentiator; add SymPy claim kinds for
   stationary points and nature.
5. Then the plan in STAGE_A_ASSESSMENT.md section 4.

## Log

### 22 and 23 December 2026: learning engine rebuilt

- Audit of the engine found it too easily fooled: pressing a track took a student who is
  right 40% of the time about two tries, a skill stayed "secure" after 20 wrong answers in a
  row, and two answers copied from hints cleared a slip.
- Replaced progress, diagnosis, question choice, reviews and mastery with one engine that
  works from an answer log ([LEARNING_ENGINE.md](LEARNING_ENGINE.md)). Added a study plan,
  12 question types on earlier skills, and checks that every skill can be reached and made
  secure.
- Kept the core of the checker, the question templates, the seven beats and the look of the
  course. The checker no longer marks an answer wrong because of how it was typed: it asks
  for brackets when a line can be read two ways, and accepts exact values with a decimal in
  them, such as 1.5π.
- Saves are now separate for each account, survive two open tabs, and set damaged data aside.
- The AI tutor's server rebuilds each question itself, checks every reply, and limits use in
  the database. Live AI is still off.
- Simulated students exposed faults that unit tests had not. They are listed in
  LEARNING_ENGINE.md, with the fixes.

### 20 December 2026: audit pass and documentation

- The independent audit agent ran out of budget before reporting; its probe script was
  recovered and the audit completed by hand. Findings fixed:
  - `cos^2(3x)` and `cos²(3x)` were refused by the parser; now read as `(cos(3x))^2`.
  - Exact answers shown unsimplified (`4/(2*2)`, `8/10`) in two templates; now in lowest
    terms, with a test over all templates.
  - A prompt showed `1e^(2x)`; coefficient 1 now omitted, with a test.
  - The chain rule explore promised a faint comparison curve that was not drawn; text fixed.
  - SymPy wide run: 20,400 questions (600 seeds per template), all claims verified.
  - Probed equivalent student forms (factorised and expanded products, `sin x` without
    brackets, `log_e`, `sin/cos` for `tan`, point-gradient lines): all accepted.
- Wrote STAGE_A_ASSESSMENT.md and this record.

### 18 December 2026: pilot built

- Curriculum skill graph (77 skills), Differentiation record (4 tracks, 34 templates),
  bug-library differentiator, question metadata, SymPy verifier, multi-record app,
  gradient-tracing explore, slip kinds and causes in feedback, diagnosis and targeted
  practice, browser checks and fixes (f'(a) rendering, accessible record links,
  keyboard-operable trace).
