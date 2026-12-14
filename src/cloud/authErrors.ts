import {
  isAuthApiError,
  isAuthError,
  isAuthImplicitGrantRedirectError,
  isAuthRetryableFetchError,
  isAuthWeakPasswordError,
} from '@supabase/supabase-js';

// Sign-in, sign-up and email-link problems, in students' words.
// Error codes: https://supabase.com/docs/guides/auth/debugging/error-codes

/** The account server didn't answer: offline, a network error, or Supabase down, paused or starting up. */
export const AUTH_UNREACHABLE = 'Cadence couldn’t reach its account server just now. Please try again in a minute.';
/** The account server answered with a fault of its own (HTTP 500), such as a failing database trigger. */
export const AUTH_SERVER_FAULT = 'Something went wrong on our side. Please try again in a minute.';
export const GOOGLE_NOT_READY = 'Google sign-in isn’t set up yet. Please use your email for now.';
export const ACCOUNT_EXISTS = 'There’s already an account with that email. Try signing in instead.';
/** A confirmation link opened in another browser: the email is confirmed, but this browser can't finish signing in. */
export const CONFIRMED_ELSEWHERE = 'If you just confirmed your email, you can sign in now.';
const FALLBACK = 'Something went wrong. Please try again.';

const BY_CODE: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match.',
  email_not_confirmed: 'Please confirm your email first. Open the link we sent you, then sign in.',
  user_already_exists: ACCOUNT_EXISTS,
  email_exists: ACCOUNT_EXISTS,
  weak_password: 'Please choose a stronger password: at least 8 characters, and not a common one.',
  same_password: 'Your new password needs to be different from your current one.',
  signup_disabled: 'New accounts are turned off right now.',
  email_provider_disabled: 'New accounts are turned off right now.',
  provider_disabled: GOOGLE_NOT_READY,
  over_request_rate_limit: 'Too many attempts. Please wait a few minutes, then try again.',
  over_email_send_rate_limit: 'Too many emails were sent just now. Please wait a while, then try again.',
  email_address_invalid: 'That email address can’t be used. Please try a different one.',
  // Supabase's built-in email sender only writes to members of the project's Supabase team.
  email_address_not_authorized: 'We can’t send email to that address yet. While Cadence is being tested, only the team’s addresses get emails.',
  otp_expired: 'That link has expired or was already used. Please ask for a new one.',
  flow_state_expired: 'That took too long to finish. Please try again.',
  flow_state_not_found: 'That took too long to finish. Please try again.',
  bad_code_verifier: CONFIRMED_ELSEWHERE,
  session_expired: 'Please sign in again.',
  session_not_found: 'Please sign in again.',
  user_banned: 'This account can’t sign in right now.',
};

/**
 * True when the account server failed or didn't answer, rather than turning the request down.
 * supabase-js reports offline and blocked requests, HTTP 5xx and Cloudflare's 52x gateway errors
 * as AuthRetryableFetchError, and a reply that isn't the server's JSON as AuthUnknownError.
 */
export function isAuthOutage(e: unknown): boolean {
  if (isAuthRetryableFetchError(e)) return true;
  if (!isAuthError(e)) return false;
  if (e.name === 'AuthUnknownError') return true;
  return isAuthApiError(e) && e.status >= 500;
}

/** The HTTP status behind an auth error, or 0 when no reply arrived. */
export function authErrorStatus(e: unknown): number {
  return isAuthError(e) && typeof e.status === 'number' ? e.status : 0;
}

/** What to tell the student about a failed sign-in, sign-up, password reset or email link. */
export function authErrorMessage(e: unknown): string {
  if (isAuthOutage(e)) {
    const status = authErrorStatus(e);
    return status === 500 || status === 501 ? AUTH_SERVER_FAULT : AUTH_UNREACHABLE;
  }
  if (!isAuthError(e)) return e instanceof Error && e.message ? e.message : FALLBACK;
  // Errors carried back in an email link or OAuth redirect keep their code in `details`.
  const code = isAuthImplicitGrantRedirectError(e) ? e.details?.code : e.code;
  if (code && BY_CODE[code]) return BY_CODE[code];
  if (isAuthWeakPasswordError(e)) return BY_CODE.weak_password;
  if (isAuthImplicitGrantRedirectError(e)) {
    return e.details?.error === 'access_denied'
      ? 'Sign-in was cancelled, or the link has expired. Please try again.'
      : 'That sign-in didn’t finish. Please try again.';
  }
  if (e.name === 'AuthPKCECodeVerifierMissingError') return CONFIRMED_ELSEWHERE;
  if (/invalid login credentials/i.test(e.message)) return BY_CODE.invalid_credentials;
  if (/rate limit/i.test(e.message)) return BY_CODE.over_request_rate_limit;
  return e.message || FALLBACK;
}
