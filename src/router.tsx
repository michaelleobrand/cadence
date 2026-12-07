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
  '/calendar': 'calendar',
  '/store': 'store',
  '/settings': 'preferences', // "settings" is reserved by the viewer
  '/signin': 'signin',
};
const HASH_TO_PATH = Object.fromEntries(Object.entries(PATH_TO_HASH).map(([p, h]) => [h, p]));

function pathFromHash(): string {
  const h = window.location.hash.replace(/^#/, '');
  return HASH_TO_PATH[h] ?? '/';
}

function HashSync() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const want = PATH_TO_HASH[location.pathname] ?? 'home';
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
