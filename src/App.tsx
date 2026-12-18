import { Route, Routes } from 'react-router-dom';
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
import { methodsRoutes } from './course/routes';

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
                  <Routes>
                    <Route element={<AppShell />}>
                      <Route index element={<Home />} />
                      <Route path="focus" element={<Focus />} />
                      <Route path="progress" element={<Progress />} />
                      <Route path="friends" element={<Friends />} />
                      <Route path="courses" element={<Courses />} />
                      {methodsRoutes}
                      <Route path="calendar" element={<Calendar />} />
                      <Route path="store" element={<Store />} />
                      <Route path="settings" element={<Settings />} />
                      <Route path="signin" element={<SignIn />} />
                      <Route path="reset-password" element={<ResetPassword />} />
                      <Route path="invite" element={<Invite />} />
                      <Route path="*" element={<NotFound />} />
                    </Route>
                  </Routes>
                </CourseProvider>
              </SocialProvider>
            </CloudProvider>
          </AppRouter>
        </AuthProvider>
      </ToastProvider>
    </AppStateProvider>
  );
}
