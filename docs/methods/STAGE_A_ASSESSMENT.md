# Stage A: audit, architecture and pilot recommendation

Written December 2026 for the VCE Mathematical Methods Units 3 and 4 course in Cadence.
This is the Stage A report the brief asked for: a curriculum coverage assessment, an
architectural analysis, a prioritised implementation plan and a pilot recommendation. The
pilot itself (Differentiation) is built on the same branch; its status is in
[DEVELOPMENT_RECORD.md](DEVELOPMENT_RECORD.md).

## 1. What was there before this work

| Area | State found |
| --- | --- |
| Course shape | 13 records (topics) on a course map, each listing planned tracks (skills). One record playable: **Transformations**, 4 tracks, 38 seeded question templates. |
| Learning loop | Seven beats per track (warm-up, explore, learn, practise, catch the slip, teach it back, exam check), Prove it, replays at 2, 7 and 21 days, gold after a week, Soundcheck diagnostic, timed Checkpoint, liner notes. |
| Maths engine | Own parser and evaluator, equivalence by random sampling, slips named by comparing the answer with mutated versions of the correct one. Graph and transformation-specific checkers. |
| AI | Coach, Rival, Classmate and Examiner parts through `api/tutor.js`, with preset fallbacks. The engine, not the AI, decides correctness. |
| Progress | Local storage only (`cadence.course.methods.v1`), a pure reducer. No server data for the course. |
| Tests | 141 unit tests (vitest) and course browser tests (Playwright), all passing at the start. |
| Hard-coded assumptions | One record everywhere: routes, Soundcheck and Checkpoint state, record page, liner notes, replays. Question objects had no curriculum metadata. Slips had no notion of kind or cause. No independent check of the generated maths. |

## 2. Curriculum coverage assessment

Source: VCAA VCE Mathematics Study Design, accredited from 2023 (version 1.1, 2025),
Mathematical Methods Units 3 and 4. The VCAA website is not reachable from the build
environment, so the alignment uses knowledge of the study design and secondary sources;
anything uncertain is flagged `verify: true` in `curriculum.ts` and listed in
[CURRICULUM.md](CURRICULUM.md). One 2026 change was found: from the 2027 exams, custom
CAS functions are restricted (VCAA Notice to Schools 52, May 2026). It does not affect the
pilot, but Exam 2 technique content written later must respect it.

| Area of study | Skills in the graph | Playable before | Playable now |
| --- | --- | --- | --- |
| Functions, relations and graphs | 17 | 4 (Transformations) | 4 |
| Algebra, number and structure | 10 | 0 | 0 (index and log laws, exact values used as prerequisites) |
| Calculus | 15 | 0 | 4 (Differentiation) |
| Data analysis, probability and statistics | 17 | 0 | 0 |
| **Total Units 3 and 4** | **59** | **4 (7%)** | **8 (14%)** |

Plus 18 Units 1 and 2 prerequisite skills, used for diagnosis (for example, a wrong normal
gradient is traced to straight-line geometry).

Gaps that matter most for exam outcomes, in order: the rest of calculus (using derivatives,
integration), probability and statistics (40% of the course, none playable), then the
function families (polynomials, exponentials, circular functions) that Exam 1 leans on.

## 3. Architectural analysis

What works and was kept:

- The seven-beat loop is sound learning design: retrieval, prediction before explanation,
  worked examples with fading, error analysis, self-explanation and spaced replays.
- Seeded templates with the answer and its slips computed together make every question
  checkable by machine. This is the right base for "verify, don't trust".
- Correctness decided by the engine, never by the AI.
- Progress as a pure reducer, which made the multi-record change safe to test.

What blocked scaling, and what was done:

| Blocker | Change made |
| --- | --- |
| One record hard-coded in routes, pages and state | Records and tracks keyed by id (`content/ids.ts`, `content/records.ts`); routes per record; Soundcheck and Checkpoint stored per record, with migration of old saves (tested). |
| Questions carried no curriculum data | `QuestionMeta`: subtopic, objective (from the skill graph), difficulty 1 to 5, prerequisites, technology (Exam 1 or 2), minutes. |
| No curriculum model | `curriculum.ts`: 77 skills with objectives, concepts, procedures, misconceptions (with kind and cause), prerequisites, related skills, mastery criteria, exam weight. Tested for consistency. |
| Slips were names only | Each slip now has a kind (an idea to rethink, a step to tighten, a notation mark, an earlier skill to refresh), the curriculum misconception it belongs to and, where it applies, the earlier skill that causes it. |
| Slips were hand-mutated per topic | For calculus, a "bug library" in the differentiator (`engine/calculus.ts`) produces the derivative with one rule misapplied, so a question's slips are generated, not typed. |
| Maths checked only by the engine that made it | `scripts/verify_questions.py` re-checks every generated question with SymPy, an independent computer algebra system. |
| Adaptivity was level only | `state/diagnosis.ts`: open slips, targeted practice, prerequisite refreshers, recognition versus production. |

Risks noted, not yet addressed:

- Progress is device-only. Teachers cannot see it, and students lose it across devices.
- The equivalence checker samples points; it is strong, but domain subtleties (for example
  `ln(x^2)` against `2ln(x)`) rely on the sample range. The SymPy step covers the content
  side, not student input.
- The course chunk is lazily loaded but `slips` content is one large chunk (214 kB); it will
  grow with each record and should be split per record.

## 4. Prioritised implementation plan

1. **Pilot one record to the full standard** (done here: Differentiation). Proves the
   architecture works beyond Transformations, and builds the reusable tools.
2. **Review gate** (now): your review of the pilot, then fixes.
3. **Using derivatives** (stationary points, curve sketching, optimisation, derivative
   graphs, Newton's method). Reuses the differentiator directly. Highest exam weight next.
4. **Integration**, then the **probability and statistics** records (discrete, binomial,
   continuous, normal, sampling). These need a distribution engine and verification
   claims of a new kind (probabilities, expected values), so plan a short engine spike.
5. **Function families** (functions toolkit, polynomials, exponentials, circular
   functions), reusing the Transformations graph tools.
6. Cross-record **interleaved replays** and a whole-course diagnostic once three or more
   records are live (replays already mix records).
7. Infrastructure alongside: per-record code splitting, SymPy check in CI, teacher view and
   synced progress (needs your approval: it touches the production database).

## 5. Pilot recommendation: Differentiation

Chosen over the alternatives because:

- It is the core of Exam 1 (technology free) and feeds most of Exam 2's calculus.
- Its misconceptions are well documented in VCAA examiners' reports and are mechanical
  enough to model exactly (left out the inner derivative, multiplied the derivatives,
  wrong sign on the derivative of cos, normal gradient not inverted, and so on).
- Every answer can be verified symbolically, so it is the best test of the verification
  pipeline.
- It is a different kind of mathematics from Transformations (symbolic, not graphical),
  so it tests whether the architecture generalises.

Alternatives considered: Binomial distribution (high value, but needs a new engine first),
Exponentials and logarithms (good, but overlaps Transformations' graph-based approach, so
it would test less).
