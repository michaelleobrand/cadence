import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TimerEngine } from '../timer/useTimer';
import { SoundEffects } from '../audio/SoundEffects';
import { MusicProvider } from '../audio/music/MusicDock';
import { useAppState } from '../state/store';
import { isReducedMotion } from '../state/selectors';
import { CloudDialogs } from '../cloud/ui/CloudDialogs';
import { CloudStatus } from '../cloud/ui/CloudStatus';
import { StudyPresentationProvider, useStudyPresentation } from '../compact/StudyPresentation';

export function AppShell() {
  return (
    <StudyPresentationProvider>
      <ShellFrame />
    </StudyPresentationProvider>
  );
}

function ShellFrame() {
  const { immersiveChrome } = useStudyPresentation();
  const state = useAppState();
  const { pathname } = useLocation();
  const reduce = isReducedMotion(state);
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduce);
    document.documentElement.classList.toggle('no-texture', !state.settings.paperTexture);
  }, [reduce, state.settings.paperTexture]);
  useEffect(() => { window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }, [pathname]);
  return (
    <div className={`shell cadence-theme${immersiveChrome ? ' is-immersive' : ''}`}>
      <MusicProvider>
        <a href="#main" className="skip-link">Skip to content</a>
        <TimerEngine />
        <SoundEffects />
        <Sidebar />
        <main id="main" tabIndex={-1} className="main">
          <Outlet />
        </main>
        <CloudDialogs />
        <CloudStatus />
      </MusicProvider>
    </div>
  );
}
