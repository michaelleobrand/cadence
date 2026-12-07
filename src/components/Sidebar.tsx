import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Archive, Bell, BookOpen, CalendarDays, ChartColumn, GraduationCap, House, PanelLeftClose, PanelLeftOpen, Settings, Users } from 'lucide-react';
import { ArtImg } from './ui';
import { useAppState, useDispatch } from '../state/store';

const NAV = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/focus', label: 'Study', icon: BookOpen },
  { to: '/progress', label: 'Progress', icon: ChartColumn },
  { to: '/friends', label: 'Friends', icon: Users },
  { to: '/courses', label: 'Courses', icon: GraduationCap },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/store', label: 'Store', icon: Archive },
];

const NOTES = [
  { id: 1, text: 'Liam started a 90 min study session', when: '10 m ago' },
  { id: 2, text: 'Methods SAC 2 is coming up this week', when: 'Today' },
  { id: 3, text: 'You earned a record for your last session', when: 'Yesterday' },
];

export function Sidebar() {
  const { settings, notificationsRead, timer } = useAppState();
  const dispatch = useDispatch();
  const { pathname } = useLocation();
  const [notesOpen, setNotesOpen] = useState(false);
  const notesRef = useRef<HTMLDivElement>(null);
  const pinned = settings.sidebarPinned;
  const expanded = pinned === 'expanded' || (pinned === 'auto' && pathname === '/');
  // Opened automatically on Home (not pinned by the user): CSS folds it back to the rail when space is tight.
  const autoOpen = expanded && pinned === 'auto';

  useEffect(() => {
    if (!notesOpen) return;
    const onDown = (e: MouseEvent) => { if (!notesRef.current?.contains(e.target as Node)) setNotesOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setNotesOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [notesOpen]);

  const togglePin = () => dispatch({ type: 'settings/update', patch: { sidebarPinned: expanded ? 'compact' : 'expanded' } });
  const sessionLive = timer.status === 'running' || timer.status === 'paused';

  return (
    <div className={`sidebar-slot ${expanded ? 'is-expanded' : ''} ${autoOpen ? 'is-auto' : ''}`}>
      <nav className={`sidebar ${expanded ? 'is-expanded' : ''} ${autoOpen ? 'is-auto' : ''}`} aria-label="Main navigation">
        <NavLink to="/" className="brand" aria-label="Cadence home">
          <ArtImg name="branding/emblem-cream" className="brand-logo" sizes="4rem" eager />
          <span className="brand-word nav-text">cadence</span>
        </NavLink>
        <ul className="nav-list">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink to={to} end={end} className={({ isActive }) => `nav-item ${isActive ? 'is-active' : ''}`} title={label}>
                <Icon className="nav-icon" aria-hidden="true" strokeWidth={1.6} />
                <span className="nav-text">{label}</span>
                {to === '/focus' && sessionLive && <span className="nav-live" aria-label="Session in progress" />}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="nav-bottom">
          <div className="nav-rule" />
          <div className="notes-wrap" ref={notesRef}>
            <button
              type="button"
              className="nav-item"
              aria-expanded={notesOpen}
              aria-haspopup="true"
              title="Notifications"
              onClick={() => { setNotesOpen((o) => !o); dispatch({ type: 'notifications/read' }); }}
            >
              <Bell className="nav-icon" aria-hidden="true" strokeWidth={1.6} />
              {!notificationsRead && <span className="nav-badge" aria-hidden="true" />}
              <span className="nav-text">Notifications{!notificationsRead && <span className="sr-only"> (3 unread)</span>}</span>
            </button>
            {notesOpen && (
              <div className="notes-pop card" role="region" aria-label="Notifications">
                <h2 className="notes-title">Notifications <span className="demo-badge">Demo</span></h2>
                <ul>
                  {NOTES.map((n) => <li key={n.id}><span>{n.text}</span><small>{n.when}</small></li>)}
                </ul>
              </div>
            )}
          </div>
          <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'is-active' : ''}`} title="Settings">
            <Settings className="nav-icon" aria-hidden="true" strokeWidth={1.6} />
            <span className="nav-text">Settings</span>
          </NavLink>
          <button type="button" className="nav-item nav-pin" onClick={togglePin} aria-pressed={expanded} title={expanded ? 'Collapse sidebar' : 'Expand sidebar'}>
            {expanded ? <PanelLeftClose className="nav-icon" aria-hidden="true" strokeWidth={1.6} /> : <PanelLeftOpen className="nav-icon" aria-hidden="true" strokeWidth={1.6} />}
            <span className="nav-text">{expanded ? 'Collapse' : 'Keep open'}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
