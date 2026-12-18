import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, useParams } from 'react-router-dom';
import { AiProvider } from './ai/client';

// The course loads only when someone opens it, so the rest of the app stays as light as before.
const CourseMap = lazy(() => import('./pages/CourseMap').then((m) => ({ default: m.CourseMap })));
const RecordPage = lazy(() => import('./pages/RecordPage').then((m) => ({ default: m.RecordPage })));
const TrackPlayer = lazy(() => import('./pages/TrackPlayer').then((m) => ({ default: m.TrackPlayer })));
const SetPlayer = lazy(() => import('./pages/SetPlayer').then((m) => ({ default: m.SetPlayer })));
const LinerNotes = lazy(() => import('./pages/LinerNotes').then((m) => ({ default: m.LinerNotes })));

/** Every Methods page shares one AI connection, checked once when the course is first opened. */
function MethodsLayout() {
  return (
    <AiProvider>
      <Suspense fallback={<div className="page course-loading" aria-busy="true" aria-label="Loading the course" />}>
        <Outlet />
      </Suspense>
    </AiProvider>
  );
}

/** A fresh player per track, so moving to the next track starts cleanly. */
function TrackRoute() {
  const { trackId } = useParams();
  return <TrackPlayer key={trackId} />;
}

/** The Methods course's pages, under /courses/methods. */
export const methodsRoutes = (
  <Route path="courses/methods" element={<MethodsLayout />}>
    <Route index element={<CourseMap />} />
    <Route path="lesson" element={<Navigate to="/courses/methods" replace />} />
    <Route path="transformations" element={<RecordPage />} />
    <Route path="transformations/track/:trackId" element={<TrackRoute />} />
    <Route path="transformations/soundcheck" element={<SetPlayer key="soundcheck" kind="soundcheck" />} />
    <Route path="transformations/checkpoint" element={<SetPlayer key="checkpoint" kind="checkpoint" />} />
    <Route path="replay" element={<SetPlayer key="replay" kind="replay" />} />
    <Route path="notes" element={<LinerNotes />} />
  </Route>
);
