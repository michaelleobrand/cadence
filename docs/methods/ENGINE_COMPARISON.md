# Engine comparison

Written by `npm run compare:engines`. Do not edit it by hand.

**These are invented students, not real ones.** The comparison can show that the engine's
rules work together and where they fall down. It cannot show how much a real student will
gain. Only real answers can do that.

Each simulated student has a true ability in every skill, some have a gap from earlier
years or a firm bad habit, and all of them forget. They learn by different equations from
the ones the engine assumes (`src/course/learning/sim/student.ts`), so the engine is not
marking its own homework. Three identical copies of each student get the same minutes a day
on the eight lessons:

- **Engine**: the learning engine and its study plan.
- **Old rules**: what the app did before. A three-step difficulty ladder, a two-question
  exam check that can be retaken at once, and reviews after 2, 7 and 21 days.
- **Plain plan**: teach a lesson, set five questions, ask one from every lesson so far, move
  on, then keep mixing lessons. It adapts to nothing, which makes it the opponent to beat.

The score is the true chance of a right answer on the lessons' exam questions on exam day.
Differences are in percentage points, with a 95% interval from 100 students in each row.
Students 1001 to 1100 are used here and were never looked at while the engine
was being changed.

## Under different assumptions about how people learn

| | Engine: exam score | Against the old rules | Against a plain plan | The same, weakest third of students | Each student's weakest lesson, against a plain plan | Passed when not ready: engine | Old rules |
|---|---|---|---|---|---|---|---|
| The usual assumptions | 57.9% | +5.6 ± 0.9 | +2.0 ± 0.7 | +4.0 ± 1.7 | +7.1 ± 1.8 | 1.2% | 14.7% |
| Each question teaches half as much | 49.0% | +5.1 ± 0.8 | +0.8 ± 0.7 | +3.0 ± 1.5 | +3.8 ± 1.2 | 2.1% | 26.5% |
| Each question teaches twice as much | 63.1% | +4.8 ± 0.8 | +2.4 ± 0.6 | +3.2 ± 1.6 | +4.8 ± 1.8 | 0.4% | 4.8% |
| Forgetting is twice as fast | 40.8% | +4.9 ± 0.7 | +0.2 ± 0.6 | +0.9 ± 1.2 | +2.3 ± 1.1 | 1.2% | 14.3% |
| Forgetting is three times slower | 73.9% | +3.9 ± 0.8 | +2.9 ± 0.9 | +6.1 ± 2.0 | +11.8 ± 2.5 | 1.0% | 14.4% |
| How hard a question is makes no difference to what it teaches | 61.1% | +5.3 ± 0.9 | +1.9 ± 0.6 | +2.4 ± 1.4 | +5.8 ± 1.8 | 1.1% | 11.0% |
| Repeating one skill in a day quickly stops helping | 55.1% | +5.6 ± 0.8 | +0.1 ± 0.7 | +0.9 ± 1.7 | +3.7 ± 1.7 | 2.0% | 21.9% |
| Difficulty labels are mostly wrong | 52.7% | +3.8 ± 0.9 | +0.2 ± 0.7 | +0.9 ± 1.8 | +6.5 ± 1.5 | 1.8% | 18.1% |

All of these use the first timetable below.

## With different timetables

| | Engine: exam score | Against the old rules | Against a plain plan | The same, weakest third of students | Each student's weakest lesson, against a plain plan | Passed when not ready: engine | Old rules |
|---|---|---|---|---|---|---|---|
| 20 minutes a day for 3 weeks, exam 30 days later | 57.9% | +5.6 ± 0.9 | +2.0 ± 0.7 | +4.0 ± 1.7 | +7.1 ± 1.8 | 1.2% | 14.7% |
| 10 minutes a day for 3 weeks, exam 30 days later | 39.8% | +2.7 ± 0.8 | +2.3 ± 1.0 | +5.5 ± 1.7 | +2.1 ± 0.9 | 1.3% | 10.5% |
| 20 minutes a day for 6 weeks, exam 3 days later | 87.9% | +2.4 ± 0.7 | +3.1 ± 1.1 | +6.2 ± 3.0 | +10.8 ± 3.2 | 1.0% | 14.6% |

Questions answered per student, on the usual assumptions: engine 207, old rules 175, plain plan 176.

## How to read this

- An interval that includes zero means the difference could be chance.
- "Passed when not ready" is the share of lessons called finished on a day when the student
  could do less than 55% of routine exam questions on them. The plain plan never says
  whether a student is ready, so it has no figure.
- The old rules are helped a little here: once everything is finished they had nothing left
  to offer, and the comparison lets the student keep practising anyway.
