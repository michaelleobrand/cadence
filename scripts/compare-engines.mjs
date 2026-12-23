// Runs the comparison in src/course/learning/sim/compare.ts and writes the report.
//   npm run compare:engines              100 students in each row, about four minutes
//   npm run compare:engines -- 24        fewer students, for a quick look (prints, writes nothing)
import { fork } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const REPORT = `${root}docs/methods/ENGINE_COMPARISON.md`;
const FULL = 100;
/** The published run uses students who were never looked at while the engine was being changed. */
const FIRST = 1001;

async function load() {
  const server = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  return { server, sim: await server.ssrLoadModule('/src/course/learning/sim/compare.ts') };
}

if (process.send) {
  // A worker: asks for one student at a time, so no worker sits idle.
  const { server, sim } = await load();
  process.on('message', async (job) => {
    if (!job) { await server.close(); process.exit(0); }
    process.send({ job, row: sim.meet(job.student, sim.WORLDS[job.world].world, sim.TIMETABLES[job.time].plan) });
  });
  process.send({ ready: true });
} else {
  const n = Number(process.argv[2] ?? FULL);
  const { server, sim } = await load();
  const sections = [
    ...Object.keys(sim.WORLDS).map((world) => ({ world, time: 'short' })),
    ...Object.keys(sim.TIMETABLES).filter((t) => t !== 'short').map((time) => ({ world: 'usual', time })),
  ];
  const jobs = sections.flatMap((s) => Array.from({ length: n }, (_, i) => ({ ...s, student: FIRST + i })));
  const rows = new Map(sections.map((s) => [`${s.world} ${s.time}`, []]));
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), 8) }, () => new Promise((done, fail) => {
    const w = fork(fileURLToPath(import.meta.url), []);
    w.on('message', (m) => {
      if (m.row) rows.get(`${m.job.world} ${m.job.time}`).push(m.row);
      w.send(jobs.shift() ?? null);
    });
    w.on('exit', (code) => (code ? fail(new Error(`A worker stopped with code ${code}.`)) : done()));
  })));
  for (const r of rows.values()) r.sort((a, b) => a.student - b.student);

  const pc = (x) => `${(100 * x).toFixed(1)}%`;
  const pts = (g) => `${g.mean >= 0 ? '+' : '−'}${Math.abs(100 * g.mean).toFixed(1)} ± ${(100 * g.give).toFixed(1)}`;
  const line = (says, r) => {
    const weak = sim.weakestThird(r);
    return `| ${says} | ${pc(sim.average(r, 'engine', 'exam'))} | ${pts(sim.gap(r, (x) => x.engine.exam - x.old.exam))} | ${pts(sim.gap(r, (x) => x.engine.exam - x.plain.exam))} | ${pts(sim.gap(weak, (x) => x.engine.exam - x.plain.exam))} | ${pts(sim.gap(r, (x) => x.engine.weakest - x.plain.weakest))} | ${pc(sim.falsePasses(r, 'engine'))} | ${pc(sim.falsePasses(r, 'old'))} |`;
  };
  const head = '| | Engine: exam score | Against the old rules | Against a plain plan | The same, weakest third of students | Each student\'s weakest lesson, against a plain plan | Passed when not ready: engine | Old rules |\n|---|---|---|---|---|---|---|---|';
  const usual = rows.get('usual short');
  const tables = {
    worlds: [head, ...Object.entries(sim.WORLDS).map(([k, w]) => line(w.says, rows.get(`${k} short`)))].join('\n'),
    times: [head, ...Object.entries(sim.TIMETABLES).map(([k, t]) => line(t.says, rows.get(`usual ${k}`)))].join('\n'),
    work: `Questions answered per student, on the usual assumptions: engine ${sim.average(usual, 'engine', 'questions').toFixed(0)}, old rules ${sim.average(usual, 'old', 'questions').toFixed(0)}, plain plan ${sim.average(usual, 'plain', 'questions').toFixed(0)}.`,
  };
  if (n === FULL) await writeFile(REPORT, report(tables));
  console.log(n === FULL ? `Wrote docs/methods/ENGINE_COMPARISON.md from ${n} students a row.\n` : '', `${tables.worlds}\n\n${tables.times}\n\n${tables.work}`);
  await server.close();
}

function report(t) {
  return `# Engine comparison

Written by \`npm run compare:engines\`. Do not edit it by hand.

**These are invented students, not real ones.** The comparison can show that the engine's
rules work together and where they fall down. It cannot show how much a real student will
gain. Only real answers can do that.

Each simulated student has a true ability in every skill, some have a gap from earlier
years or a firm bad habit, and all of them forget. They learn by different equations from
the ones the engine assumes (\`src/course/learning/sim/student.ts\`), so the engine is not
marking its own homework. Three identical copies of each student get the same minutes a day
on the eight lessons:

- **Engine**: the learning engine and its study plan.
- **Old rules**: what the app did before. A three-step difficulty ladder, a two-question
  exam check that can be retaken at once, and reviews after 2, 7 and 21 days.
- **Plain plan**: teach a lesson, set five questions, ask one from every lesson so far, move
  on, then keep mixing lessons. It adapts to nothing, which makes it the opponent to beat.

The score is the true chance of a right answer on the lessons' exam questions on exam day.
Differences are in percentage points, with a 95% interval from ${FULL} students in each row.
Students ${FIRST} to ${FIRST + FULL - 1} are used here and were never looked at while the engine
was being changed.

## Under different assumptions about how people learn

${t.worlds}

All of these use the first timetable below.

## With different timetables

${t.times}

${t.work}

## How to read this

- An interval that includes zero means the difference could be chance.
- "Passed when not ready" is the share of lessons called finished on a day when the student
  could do less than 55% of routine exam questions on them. The plain plan never says
  whether a student is ready, so it has no figure.
- The old rules are helped a little here: once everything is finished they had nothing left
  to offer, and the comparison lets the student keep practising anyway.
`;
}
