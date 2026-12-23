# The learning engine

How Cadence decides what a student knows, what to ask next and when to bring something
back. The code is in `src/course/learning/` and does not depend on the interface, the
network or the AI. [ENGINE_COMPARISON.md](ENGINE_COMPARISON.md) compares it with simpler
approaches on simulated students.

**What is and is not known.** The mathematics below is checked by tests. The rules are
taken from published research where there is some. The numbers marked *judgement* are
starting points that only real students' answers can improve. Nothing here has been tried
with real students yet.

## One idea holds it together

The engine keeps a list of answers and works everything else out from it.

```
answer log  ->  learner  ->  diagnosis   ->  next question
 (events)       (belief,     (habit, weak    exam check
                memory)      earlier skill)  study plan
```

An answer is recorded once, when it is first given, with the question type, the seed that
rebuilds the exact question, the marks, any hints and any named mistake. Nothing is stored
about ability. So a belief can always be traced to answers, a better model can be applied to
old answers, and two devices can be merged without counting anything twice.

| File | What it decides |
|---|---|
| `events.ts` | What an answer record is, and how two logs merge |
| `skills.ts`, `items.ts` | Which skills each question needs, and how hard it makes each one work |
| `model.ts` | Belief about ability |
| `memory.ts` | What is fading, and when to review it |
| `misconceptions.ts`, `diagnose.ts` | Which mistake or earlier skill is behind the misses |
| `learner.ts` | Reads the log. Decides when a lesson is secure or gold |
| `select.ts` | The next question, the exam check, the Soundcheck and replays |
| `plan.ts` | What to do today, and whether the days left are enough |
| `explain.ts` | The reasons shown to the student |
| `params.ts` | Every number, with its reason |

## Ability

A question needs its own skill and the skills under it, and all of them must work:

> P(right) = g + (1 − g − e) × product over the skills of [ R × sigmoid(θ − b) ]

`g` is the chance of guessing it, `e` of a careless error, `R` the chance the skill is
remembered today, `θ` the student's ability and `b` how hard the question makes that skill
work.

**Why a product.** After a miss, it puts most of the blame on the skill least likely to have
worked. An average would let a strong skill hide a weak one.

**Why one belief over all skills together.** If a chain rule question goes wrong, the chain
rule or the composite functions under it may be at fault. When a direct question shows that
composites are fine, the chain rule should take back the blame. That needs the skills to be
linked. An early version kept them apart, and a student who missed seven in a row was still
called secure, because each miss was excused afresh.

Each answer updates the belief by Bayes' rule on a grid. `model.test.ts` checks whole
sequences against the exact answer. When a wrong answer names its own cause, only the skill
that failed is blamed.

**Learning is expected.** Each practice question with feedback also moves the belief up a
little and loosens it. Otherwise the first few answers would count for ever.

## Memory

Each skill has a *stability*: the days until the chance of recalling it falls to 90%.
Recalling something nearly forgotten multiplies stability by up to 4, and repeating it
minutes later adds almost nothing. That is the spacing effect. A miss brings the skill back
the next day, and shortens its stability only as far as the miss looks like forgetting.

## Mistakes

The checker names a mistake when a wrong answer matches one exactly. One slip is not a
habit, so each mistake has a probability. It rises when the tell-tale answer appears, and
falls when the student gets right a question that would have caught it. At 60% it is called
a habit. When two mistakes give the same wrong answer, they share the suspicion.

An earlier skill is called weak only on direct evidence: it was missed when asked about by
itself, or its own mistake turned up in later work. Unexplained misses in a lesson lead to a
direct question first, not to a verdict.

## Secure, and gold

A lesson is **secure** when Cadence is 75% sure that the student can do about two in three
routine exam questions, has been right on two kinds of question without help, at least one
written at exam level, and has no habit that the lesson's practice could clear.

- 75% comes from treating "passed but not ready" as three times as bad as "ready but held
  back": 3 ÷ (3 + 1).
- A long enough run of right exam-level answers settles it whatever came before, so a
  perfect paper always passes.
- A right answer can never take "secure" away.

**Gold** means four in five, shown again after at least a week.

The **exam check** asks 2 to 6 questions and stops when the answer is clear. A miss always
needs one more question before a pass. If a pass looks less likely than about one in three,
the student is told "not today" and the lesson comes back after a gap. They can still
choose to sit it.

## The next question

Each candidate gets a score with named reasons: how close it is to a 75% chance of success,
how recently that type was seen, whether it can test a suspected habit, and whether it is
written. The choice is the same for the same history, so it can be tested and explained.

A weak earlier skill comes before the lesson that rests on it, never twice in a row. Mixed
practice goes to the finished lesson with the most to gain, and never repeats a lesson at
once.

## The study plan

Each day: reviews that are due, then any weak earlier skill the next lesson needs, then one
return visit to a lesson that is not secure, then new lessons. In the last three weeks mixed
exam practice takes over. Reviews are also timed to hold until exam day.

A lesson that is not secure does not hold up the next one unless it is too weak to build
on. Drilling one skill again and again in a short time is the usual sign of a student
getting nowhere, and students who came back after a longer gap did better ([Kai 2018][6]).

## What the simulations changed

Simulated students found faults that ordinary tests had missed. All are fixed and covered
by tests.

| Found | Fixed |
|---|---|
| The practice count started again on every visit. One student did 40 questions on a lesson before its exam check | It counts the lesson, not the visit |
| "One return visit a day" was forgotten each time the plan refreshed, so a weaker student could get four, and no new lesson | The limit is read from the answer log |
| Students with almost no chance were sent into the exam check | "Not today", with a choice to sit it anyway |
| A perfect exam check could still fail a student with early misses | A long enough unbroken run settles it |
| Five skills had only one kind of question and could never be secure | The bar is the number of kinds that exist |
| The finishing date was a third too early | It allows for a return visit |

## Every number

`docs.test.ts` fails if this table and `params.ts` disagree.

| Setting | Value | Why |
|---|---|---|
| `WRITTEN_GUESS` | 0.02 | Answers are typed, so guessing right is rare. Judgement |
| `CARELESS` | 0.05 | Published models use 5 to 10% |
| `SUPPORT_B` | -0.75 | An earlier skill inside a question is used at a routine level. Judgement |
| `SHARED_ABILITY` | 0.4 | Students strong in one skill tend to be strong in the next. Judgement |
| `HINTED_WEIGHT` | 0.25 | A right answer after a hint says little. Judgement |
| `MAX_HINTS_FOR_EVIDENCE` | 2 | After more hints it says nothing. Judgement |
| `LEARNING_GAIN.practice` | 0.1 | Students went from about 65% to 80% right in 7 to 8 tries ([Koedinger 2023][1]) |
| `LEARNING_NOISE.practice` | 0.04 | Nobody gains exactly the usual amount. Judgement |
| `LEARNING_NOISE.test` | 0.015 | The same, with no feedback until the end. Judgement |
| `DAILY_NOISE` | 0.004 | Belief loosens slowly while a skill goes unused. Judgement |
| `MEMORY.first` | 2 | Days to the first review. Judgement |
| `MEMORY.gain` | 1.5 | A success exactly when due makes the next gap 2.5 times longer. Judgement |
| `MEMORY.maxOverdue` | 2 | An overdue success can earn up to twice that. Judgement |
| `MEMORY.lapse` | 0.4 | What is left of stability after certain forgetting. Judgement |
| `MEMORY.target` | 0.9 | Review when recall has fallen to 90%, the usual setting for schedulers of this kind |
| `MEMORY.supportCredit` | 0.5 | A skill used inside another question is only half reviewed. Judgement |
| `MEMORY.retryDays` | 1 | A miss comes back the next day |
| `MASTERY.able` | 0.65 | Extra drilling in one sitting adds little that lasts ([Rohrer and Taylor 2006][2]), so the rest is left to spaced review |
| `MASTERY.goldAble` | 0.8 | Clearly above secure. Judgement |
| `MASTERY.sure` | 0.75 | From the cost of each kind of error, above |
| `MASTERY.run.able` | 0.5 | The run must be unlikely for a student right half the time |
| `MASTERY.run.chance` | 0.025 | How unlikely: one in forty |
| `MASTERY.notYet` | 0.2 | The exam check stops early below this. Judgement |
| `MASTERY.templates` | 2 | Being right on one kind of question may be recognising it |
| `MASTERY.goldDays` | 7 | Gold has to survive a week |
| `EXAM_CHECK.min` | 2 | The length of the old check |
| `EXAM_CHECK.max` | 6 | About ten minutes. Judgement |
| `EXAM_CHECK.from` | 0.33 | Below this, a return visit is a better use of the time |
| `MISCONCEPTION.prior` | 0.05 | Judgement |
| `MISCONCEPTION.shows` | 0.7 | Chance that a habit shows when it can. Judgement |
| `MISCONCEPTION.pattern` | 0.6 | Called a habit at or above this. Judgement |
| `MISCONCEPTION.clear` | 0.25 | No longer mentioned below this. Judgement |
| `SELECT.target` | 0.75 | A compromise. In one experiment harder practice taught more, while easier practice kept more students going ([Papoušek, Stanislav and Pelánek][3]). A simple learning model gives 85% ([Wilson 2019][4]) |
| `SELECT.suspect` | 1 | One miss that was surely an earlier skill's fault. Judgement |
| `PRACTICE.min` | 4 | Judgement |
| `PRACTICE.max` | 8 | 5 and 6 did as well in simulation, so this is not critical |
| `PRACTICE.minAgain` | 2 | Judgement |
| `PRACTICE.maxAgain` | 4 | In simulation 2, 4 and 6 differed by about half a point |
| `PLAN.reviewMinutes` | 2.5 | One question, and a second after a miss |
| `PLAN.recheckMinutes` | 8 | Two to four questions |
| `PLAN.reviewShare` | 0.6 | A review backlog cannot stop new lessons. 0.4 did as well in simulation |
| `PLAN.revisionDays` | 21 | Mixed exam practice in the last three weeks. Judgement |

[1]: https://hechingerreport.org/proof-points-the-myth-of-the-quick-learner/
[2]: https://doi.org/10.1002/acp.1266
[3]: https://www.fi.muni.cz/~xpelanek/publications/its-target-difficulty.pdf
[4]: https://pmc.ncbi.nlm.nih.gov/articles/PMC6831579
[5]: https://pmc.ncbi.nlm.nih.gov/articles/PMC7201105
[6]: https://learninganalytics.upenn.edu/ryanbaker/ShiminJEDM.pdf

## What is still weak

1. **No real data.** Difficulty comes from the author's labels, not from how often students
   get a question right. Replacing the labels with measured difficulty is the first thing to
   do once there are answers.
2. **The gain over a plain plan is modest**: 0 to 3 points on simulated students, depending
   on what is assumed about learning. The clearer benefits are that each student's weakest
   lesson does better, and that it rarely says "finished" too early.
3. **The skill map was not checked line by line against the study design**, because the VCAA
   document could not be opened from the build environment.
4. **Two records of thirteen have content**, so the engine has only been run on eight
   lessons and the earlier skills under them.
5. **The evidence for spacing is mixed for maths procedures.** Most studies favour it, but
   [one with 235 university students][5] found no benefit. Cadence's own data should settle
   how much weight it deserves here.
6. **A very long history is slow to open.** Beliefs are worked out from the whole log each
   time a course opens: 0.4 seconds for 3,000 answers and 1.6 for 10,000 on a fast computer,
   and several times that on a slow phone. Saving a snapshot alongside the log would fix it.
7. **Written answers only.** It marks a final answer and typed lines of working. It cannot
   see working on paper.

## Changing it

1. Change one number in `params.ts` or one rule, with its reason.
2. Run `npx vitest run src/course/learning`. Tests state the behaviour in words.
3. Run `npm run compare:engines -- 24` for a quick look, and without the number for the
   published report. Do not tune to the simulation: its students are invented.
4. Update the table above, and rebuild the tutor bundle (`npm run build:tutor`).
