import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, useParams } from 'react-router-dom';
import { AiProvider } from './ai/client';

// The course loads only when someone opens it, so the rest of the app stays as light as before.
const CourseMap = lazy(() => import('./pages/CourseMap').then((m) => ({ default: m.CourseMap })));
const RecordPage = lazy(() => import('./pages/RecordPage').then((m) => ({ default: m.RecordPage })));
const TrackPlayer = lazy(() => import('./pages/TrackPlayer').then((m) => ({ default: m.TrackPlayer })));
const SetPlayer = lazy(() => import('./pages/SetPlayer').then((m) => ({ default: m.SetPlayer })));
// The saved course and the learning engine load with it.
const CourseProvider = lazy(() => import('./state/CourseProvider').then((m) => ({ default: m.CourseProvider })));
const SkillPractice = lazy(() => import('./pages/SkillPractice').then((m) => ({ default: m.SkillPractice })));
const LinerNotes = lazy(() => import('./pages/LinerNotes').then((m) => ({ default: m.LinerNotes })));

/** Every Methods page shares one AI connection, checked once when the course is first opened. */
function MethodsLayout() {
  return (
    <AiProvider>
      <Suspense fallback={<div className="page course-loading" aria-busy="true" aria-label="Loading the course" />}>
        <CourseProvider><Outlet /></CourseProvider>
      </Suspense>
    </AiProvider>
  );
}

/** A fresh player per track, so moving to the next track starts cleanly. */
function TrackRoute() {
  const { trackId } = useParams();
  return <TrackPlayer key={trackId} />;
}

function SetRoute({ kind }: { kind: 'soundcheck' | 'checkpoint' }) {
  const { recordId } = useParams();
  return <SetPlayer key={`${kind}-${recordId}`} kind={kind} />;
}

function PracticeRoute() {
  const { skillId } = useParams();
  return <SkillPractice key={skillId} />;
}

/** The Methods course's pages, under /courses/methods. */
export const methodsRoutes = (
  <Route path="courses/methods" element={<MethodsLayout />}>
    <Route index element={<CourseMap />} />
    <Route path="lesson" element={<Navigate to="/courses/methods" replace />} />
    <Route path="replay" element={<SetPlayer key="replay" kind="replay" />} />
    <Route path="mixed" element={<SetPlayer key="mixed" kind="mixed" />} />
    <Route path="practise/:skillId" element={<PracticeRoute />} />
    <Route path="notes" element={<LinerNotes />} />
    <Route path=":recordId" element={<RecordPage />} />
    <Route path=":recordId/track/:trackId" element={<TrackRoute />} />
    <Route path=":recordId/soundcheck" element={<SetRoute kind="soundcheck" />} />
    <Route path=":recordId/checkpoint" element={<SetRoute kind="checkpoint" />} />
  </Route>
);
