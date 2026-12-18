import * as Sentry from '@sentry/react';
import { scrubBreadcrumb, scrubEvent, scrubSpan } from './scrub';

const DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined;

/** True once Sentry is reporting errors. Off for local development, guests' artifact builds and tests. */
export const sentryEnabled = Boolean(DSN);

/**
 * Starts error reporting when a DSN is configured (VITE_SENTRY_DSN, set in Vercel).
 *
 * Privacy: no user identity, IP address, cookies, headers, request bodies, query strings or URL
 * fragments are collected, console output is never sent, and every URL is cut down to its
 * origin and path before anything leaves the browser (see scrub.ts).
 */
export function initSentry() {
  if (!DSN) return;
  Sentry.init({
    dsn: DSN,
    environment: (import.meta.env.VITE_VERCEL_ENV as string | undefined) ?? import.meta.env.MODE,
    release: (import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA as string | undefined) || undefined,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
    },
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: 0.2,
    // Only our own origin gets trace headers. Adding them to Supabase calls would fail CORS.
    tracePropagationTargets: [/^\/(?!\/)/],
    beforeBreadcrumb: (b) => scrubBreadcrumb(b),
    beforeSend: (event) => scrubEvent(event),
    beforeSendSpan: (span) => scrubSpan(span),
  });
}

export type AuthAction = 'sign-in' | 'sign-up' | 'google' | 'password-reset' | 'new-password' | 'email-link';

/**
 * Reports that the account server failed or didn't answer while a student was signing in or up.
 * These errors are caught and shown on the page, so without this nobody would hear about them.
 * Sends only the step, the HTTP status (0 when no reply arrived) and the error's class name:
 * never the email address, the server's message text or the page address.
 */
export function reportAuthOutage(action: AuthAction, status: number, errorName: string) {
  if (!sentryEnabled) return;
  Sentry.captureMessage('Account server problem', {
    level: 'warning',
    tags: { auth_action: action, auth_status: String(status), auth_error: errorName },
    fingerprint: ['account-server-problem', action, String(status)],
  });
}

/** React 19 root error hooks, so errors React catches are reported too. */
export const reactRootOptions = sentryEnabled
  ? {
      onUncaughtError: Sentry.reactErrorHandler(),
      onCaughtError: Sentry.reactErrorHandler((error, info) => console.error(error, info.componentStack)),
      onRecoverableError: Sentry.reactErrorHandler(),
    }
  : undefined;
