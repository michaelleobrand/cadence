import { describe, expect, it } from 'vitest';
import {
  AuthApiError,
  AuthImplicitGrantRedirectError,
  AuthPKCECodeVerifierMissingError,
  AuthRetryableFetchError,
  AuthUnknownError,
  AuthWeakPasswordError,
} from '@supabase/supabase-js';
import {
  ACCOUNT_EXISTS,
  AUTH_SERVER_FAULT,
  AUTH_UNREACHABLE,
  CONFIRMED_ELSEWHERE,
  GOOGLE_NOT_READY,
  authErrorMessage,
  authErrorStatus,
  isAuthOutage,
} from '../cloud/authErrors';

describe('account server outages', () => {
  it('treats gateway errors, failed requests and unreadable replies as the server being unavailable', () => {
    // What students got on 14 December while the project was starting: HTTP 526 from the gateway.
    for (const e of [
      new AuthRetryableFetchError('HTTP 526', 526),
      new AuthRetryableFetchError('HTTP 503', 503),
      new AuthRetryableFetchError('Failed to fetch', 0),
      new AuthUnknownError('Unexpected token < in JSON', new SyntaxError('Unexpected token')),
    ]) {
      expect(isAuthOutage(e)).toBe(true);
      expect(authErrorMessage(e)).toBe(AUTH_UNREACHABLE);
    }
  });

  it('says the fault is on our side when the server answers with HTTP 500', () => {
    const e = new AuthRetryableFetchError('Database error saving new user', 500);
    expect(isAuthOutage(e)).toBe(true);
    expect(authErrorMessage(e)).toBe(AUTH_SERVER_FAULT);
    expect(authErrorStatus(e)).toBe(500);
  });

  it('does not count refusals or link problems as outages', () => {
    expect(isAuthOutage(new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'))).toBe(false);
    expect(isAuthOutage(new AuthImplicitGrantRedirectError('Email link is invalid or has expired', { error: 'access_denied', code: 'otp_expired' }))).toBe(false);
    expect(isAuthOutage(new Error('boom'))).toBe(false);
    expect(authErrorStatus(new Error('boom'))).toBe(0);
  });
});

describe('auth error messages', () => {
  it('words the server’s error codes for students', () => {
    const cases: [string, number, string][] = [
      ['invalid_credentials', 400, 'That email and password don’t match.'],
      ['email_not_confirmed', 400, 'Please confirm your email first. Open the link we sent you, then sign in.'],
      ['user_already_exists', 422, ACCOUNT_EXISTS],
      ['signup_disabled', 422, 'New accounts are turned off right now.'],
      ['over_email_send_rate_limit', 429, 'Too many emails were sent just now. Please wait a while, then try again.'],
      ['over_request_rate_limit', 429, 'Too many attempts. Please wait a few minutes, then try again.'],
      ['email_address_invalid', 400, 'That email address can’t be used. Please try a different one.'],
      ['provider_disabled', 400, GOOGLE_NOT_READY],
    ];
    for (const [code, status, text] of cases) expect(authErrorMessage(new AuthApiError('server words', status, code))).toBe(text);
  });

  it('explains that the test email sender only writes to the team, without repeating the address', () => {
    const e = new AuthApiError('Email address "someone@school.edu" cannot be used as it is not authorized', 400, 'email_address_not_authorized');
    const text = authErrorMessage(e);
    expect(text).toMatch(/only the team’s addresses get emails/);
    expect(text).not.toContain('someone@school.edu');
  });

  it('asks for a stronger password', () => {
    expect(authErrorMessage(new AuthWeakPasswordError('Password should be at least 6 characters.', 422, ['length']))).toMatch(/stronger password/);
  });

  it('explains expired and cancelled email links and Google returns', () => {
    expect(authErrorMessage(new AuthImplicitGrantRedirectError('Email link is invalid or has expired', { error: 'access_denied', code: 'otp_expired' })))
      .toBe('That link has expired or was already used. Please ask for a new one.');
    expect(authErrorMessage(new AuthImplicitGrantRedirectError('User cancelled', { error: 'access_denied', code: 'unspecified_code' })))
      .toBe('Sign-in was cancelled, or the link has expired. Please try again.');
    expect(authErrorMessage(new AuthImplicitGrantRedirectError('Something odd', { error: 'server_error', code: 'unspecified_code' })))
      .toBe('That sign-in didn’t finish. Please try again.');
    expect(authErrorMessage(new AuthPKCECodeVerifierMissingError())).toBe(CONFIRMED_ELSEWHERE);
  });

  it('keeps the old wording for servers that send no error code', () => {
    expect(authErrorMessage(new AuthApiError('Invalid login credentials', 400, undefined))).toBe('That email and password don’t match.');
    expect(authErrorMessage(new AuthApiError('Email rate limit exceeded', 429, undefined))).toBe('Too many attempts. Please wait a few minutes, then try again.');
    expect(authErrorMessage(new AuthApiError('Unable to validate email address: invalid format', 400, 'validation_failed')))
      .toBe('Unable to validate email address: invalid format');
  });
});
