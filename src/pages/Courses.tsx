import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { art } from '../assets/cvpArt';
import { PageHeader } from '../components/PageHeader';
import { Card, DemoBadge, Modal, ProgressBar, Tabs } from '../components/ui';
import { useAppState } from '../state/store';
import { tracksDone, useAccount } from '../course/state/key';
import { TRACK_ORDER } from '../course/content/ids';
import { TOTAL_TRACKS } from '../course/content/courseMap';

type Tab = 'mine' | 'all';

const methodsArt = art['courses/methods-instruments'];
const englishArt = art['courses/english-books'];
const chemArt = art['courses/chemistry-flasks'];
const recExam = art['courses/functions-and-graphs'];
const recChem = art['courses/chemistry-molecule'];
const recText = art['courses/english-open-book'];

const ALL = [
  { id: 'methods', name: 'VCE Mathematical Methods', status: 'Planned first course', live: true, art: methodsArt },
  { id: 'english', name: 'VCE English', status: 'Future (demo)', live: false, art: englishArt },
  { id: 'chemistry', name: 'VCE Chemistry', status: 'Future (demo)', live: false, art: chemArt },
  { id: 'specialist', name: 'VCE Specialist Mathematics', status: 'Future (demo)', live: false },
  { id: 'physics', name: 'VCE Physics', status: 'Future (demo)', live: false },
  { id: 'biology', name: 'VCE Biology', status: 'Future (demo)', live: false },
];

const RECS = [
  { id: 'exam', title: 'Methods Exam Mastery', tags: 'Past papers · Strategy · Common traps', art: recExam, live: true },
  { id: 'chem', title: 'Chemistry SAC Prep', tags: 'Key concepts · Practice · Explanations', art: recChem, live: false },
  { id: 'text', title: 'English Text Analysis', tags: 'Themes · Devices · Essay structure', art: recText, live: false },
];

export function Courses() {
  const { courses } = useAppState();
  const account = useAccount();
  const done = useMemo(() => { try { return tracksDone(window.localStorage, account); } catch { return 0; } }, [account]);
  const methodsPct = Math.round((done / TOTAL_TRACKS) * 100);
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('mine');
  const [future, setFuture] = useState<string | null>(null);

  const mine = [
    { id: 'methods', name: 'VCE Mathematical Methods', topic: `Transformations and Differentiation · ${done} of ${TRACK_ORDER.length} tracks done`, pct: methodsPct, art: methodsArt, live: true },
    { id: 'english', name: 'VCE English', topic: 'Area of Study 2: Creating Responses', pct: courses.english, art: englishArt, live: false },
    { id: 'chemistry', name: 'VCE Chemistry', topic: 'Unit 4: Organic Chemistry', pct: courses.chemistry, art: chemArt, live: false },
  ];

  return (
    <div className="page paper">
      <PageHeader title="Courses">
        <Tabs label="Course views" value={tab} onChange={setTab} tabs={[{ id: 'mine', label: 'My Courses' }, { id: 'all', label: 'All Courses' }]} />
      </PageHeader>
      <div className="grid-2 courses-grid">
        <Card className="course-card">
          {tab === 'mine' ? (
            <>
              <h2 className="card-heading">My Courses ({mine.length})</h2>
              <ul className="course-list">
                {mine.map((c) => (
                  <li key={c.id}>
                    <img src={c.art.src} srcSet={c.art.srcSet} sizes="12rem" loading="lazy" decoding="async" alt="" className="course-thumb" />
                    <div className="course-info">
                      <h3>{c.name} {!c.live && <DemoBadge>Demo</DemoBadge>}</h3>
                      <p className="muted-strong">{c.topic}</p>
                      <div className="course-progress">
                        <ProgressBar value={c.pct} label={`${c.name} progress`} />
                        <span>{c.pct}%</span>
                      </div>
                    </div>
                    <button type="button" className={`btn ${c.live ? 'btn-primary' : 'btn-outline'} btn-continue`} onClick={() => (c.live ? navigate('/courses/methods') : setFuture(c.name))}>Continue</button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <h2 className="card-heading">All Courses</h2>
              <ul className="all-courses">
                {ALL.map((c) => (
                  <li key={c.id}>
                    {c.art ? <img src={c.art.src} srcSet={c.art.srcSet} sizes="6rem" loading="lazy" decoding="async" alt="" className="course-thumb sm" /> : <span className="course-thumb sm placeholder" aria-hidden="true">{c.name.replace('VCE ', '').slice(0, 1)}</span>}
                    <div className="course-info">
                      <h3>{c.name}</h3>
                      <span className={`status-chip ${c.live ? 'is-live' : ''}`}>{c.status}</span>
                    </div>
                    <button type="button" className={`btn ${c.live ? 'btn-primary' : 'btn-outline'} btn-sm`} onClick={() => (c.live ? navigate('/courses/methods') : setFuture(c.name))}>{c.live ? 'Open' : 'Details'}</button>
                  </li>
                ))}
              </ul>
              <p className="fine">Only Mathematical Methods is planned for the first VCE release. Other subjects are shown for layout only.</p>
            </>
          )}
        </Card>
        <Card className="rec-card">
          <h2 className="card-heading">Recommended for You</h2>
          <ul className="rec-list">
            {RECS.map((r) => (
              <li key={r.id}>
                <img src={r.art.src} srcSet={r.art.srcSet} sizes="8rem" loading="lazy" decoding="async" alt="" className="rec-thumb" />
                <div>
                  <h3>{r.title}</h3>
                  <p className="muted-strong">{r.tags}</p>
                </div>
                <button type="button" className="round-btn" aria-label={`Open ${r.title}`} onClick={() => (r.live ? navigate('/courses/methods') : setFuture(r.title))}><ChevronRight aria-hidden="true" strokeWidth={1.6} /></button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Modal open={!!future} title={future ?? ''} onClose={() => setFuture(null)} footer={<button type="button" className="btn btn-primary" onClick={() => setFuture(null)}>OK</button>}>
        <p>This subject is a future idea shown for layout. Only VCE Mathematical Methods is planned for the first release, and its Transformations and Differentiation records are the playable ones in this prototype.</p>
      </Modal>
    </div>
  );
}
