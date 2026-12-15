import { Navigate, Route, Routes } from 'react-router-dom';
import { AppRouter } from './router';
import { AppShell } from './components/AppShell';
import { ToastProvider } from './components/toast';
import { AppStateProvider } from './state/store';
import { AuthNoticeRedirect, AuthProvider } from './cloud/auth';
import { CloudProvider } from './cloud/sync';
import { SocialProvider } from './cloud/social';
import { Home } from './pages/Home';
import { Focus } from './pages/Focus';
import { Friends } from './pages/Friends';
import { Settings } from './pages/Settings';
import { Store } from './pages/Store';
import { Calendar } from './pages/Calendar';
import { Courses } from './pages/Courses';
import { Progress } from './pages/Progress';
import { NotFound } from './pages/NotFound';
import { ResetPassword, SignIn } from './pages/SignIn';
import { Invite } from './pages/Invite';
import { CourseProvider } from './course/state/CourseProvider';
import { AiProvider } from './course/ai/client';
import { CourseMap } from './course/pages/CourseMap';
import { RecordPage } from './course/pages/RecordPage';
import { SetPlayer } from './course/pages/SetPlayer';
import { LinerNotes } from './course/pages/LinerNotes';
import { TrackRoute } from './course/routes';

export default function App() {
  return (
    <AppStateProvider>
      <ToastProvider>
        <AuthProvider>
          <AppRouter>
            <AuthNoticeRedirect />
            <CloudProvider>
              <SocialProvider>
                <CourseProvider>
                <AiProvider>
                <Routes>
                  <Route element={<AppShell />}>
                    <Route index element={<Home />} />
                    <Route path="focus" element={<Focus />} />
                    <Route path="progress" element={<Progress />} />
                    <Route path="friends" element={<Friends />} />
                    <Route path="courses" element={<Courses />} />
                    <Route path="courses/methods" element={<CourseMap />} />
                    <Route path="courses/methods/lesson" element={<Navigate to="/courses/methods" replace />} />
                    <Route path="courses/methods/transformations" element={<RecordPage />} />
                    <Route path="courses/methods/transformations/track/:trackId" element={<TrackRoute />} />
                    <Route path="courses/methods/transformations/soundcheck" element={<SetPlayer key="soundcheck" kind="soundcheck" />} />
                    <Route path="courses/methods/transformations/checkpoint" element={<SetPlayer key="checkpoint" kind="checkpoint" />} />
                    <Route path="courses/methods/replay" element={<SetPlayer key="replay" kind="replay" />} />
                    <Route path="courses/methods/notes" element={<LinerNotes />} />
                    <Route path="calendar" element={<Calendar />} />
                    <Route path="store" element={<Store />} />
                    <Route path="settings" element={<Settings />} />
                    <Route path="signin" element={<SignIn />} />
                    <Route path="reset-password" element={<ResetPassword />} />
                    <Route path="invite" element={<Invite />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
                </AiProvider>
                </CourseProvider>
              </SocialProvider>
            </CloudProvider>
          </AppRouter>
        </AuthProvider>
      </ToastProvider>
    </AppStateProvider>
  );
}
