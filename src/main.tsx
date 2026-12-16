import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initSentry, reactRootOptions } from './observability/sentry';
import './styles/base.css';
import './assets/cvp/ui/cadence-theme.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/calendar.css';
import './styles/social.css';
import './styles/sound.css';
import './styles/responsive.css';
import './styles/course.css';

initSentry();

createRoot(document.getElementById('root')!, reactRootOptions).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
