import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, MemoryRouter, useLocation, useNavigate } from 'react-router-dom';

// The artifact viewer only passes plain #name hashes, so the artifact build uses
// an in-memory router mirrored to a simple hash per page.
export const IS_ARTIFACT = import.meta.env.VITE_ARTIFACT === '1';

const PATH_TO_HASH: Record<string, string> = {
  '/': 'home',
  '/focus': 'focus',
  '/progress': 'progress',
  '/friends': 'friends',
  '/courses': 'courses',
  '/courses/methods/lesson': 'lesson',
  '/courses/methods': 'methods',
  '/courses/methods/transformations': 'transformations',
  '/courses/methods/transformations/soundcheck': 'soundcheck',
  '/courses/methods/transformations/checkpoint': 'checkpoint',
  '/courses/methods/replay': 'replay',
  '/courses/methods/notes': 'liner-notes',
  '/calendar': 'calendar',
  '/store': 'store',
  '/settings': 'preferences', // "settings" is reserved by the viewer
  '/signin': 'signin',
};
const HASH_TO_PATH = Object.fromEntries(Object.entries(PATH_TO_HASH).map(([p, h]) => [h, p]));

// Course tracks have their own pages: /courses/methods/transformations/track/<id> ↔ #track-<id>.
const TRACK_PATH = /^\/courses\/methods\/transformations\/track\/([a-z-]+)$/;
const TRACK_HASH = /^track-([a-z-]+)$/;

function hashFor(pathname: string): string {
  const fixed = PATH_TO_HASH[pathname];
  if (fixed) return fixed;
  const m = TRACK_PATH.exec(pathname);
  return m ? `track-${m[1]}` : 'home';
}

function pathFromHash(): string {
  const h = window.location.hash.replace(/^#/, '');
  if (HASH_TO_PATH[h]) return HASH_TO_PATH[h];
  const m = TRACK_HASH.exec(h);
  return m ? `/courses/methods/transformations/track/${m[1]}` : '/';
}

function HashSync() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const want = hashFor(location.pathname);
    if (window.location.hash.replace(/^#/, '') !== want) {
      try { window.history.replaceState(null, '', `#${want}`); } catch { window.location.hash = want; }
    }
  }, [location.pathname]);
  useEffect(() => {
    const onHash = () => { const p = pathFromHash(); if (p !== location.pathname) navigate(p); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [location.pathname, navigate]);
  return null;
}

export function AppRouter({ children }: { children: ReactNode }) {
  if (!IS_ARTIFACT) return <BrowserRouter>{children}</BrowserRouter>;
  return (
    <MemoryRouter initialEntries={[pathFromHash()]}>
      <HashSync />
      {children}
    </MemoryRouter>
  );
}
