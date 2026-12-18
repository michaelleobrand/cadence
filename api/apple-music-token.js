// GET /api/apple-music-token: a short-lived Apple Music developer token for MusicKit JS.
//
// With it, Cadence starts, pauses and follows the timer for Apple Music the same way it
// does for Spotify and YouTube. Without it (the default), the app falls back to Apple's
// plain embed, which works but can't be controlled from Cadence.
//
// Needs three environment variables in Vercel (never VITE_ ones, never in the code):
//   APPLE_MUSIC_TEAM_ID       10-character Team ID from the Apple Developer account
//   APPLE_MUSIC_KEY_ID        10-character Key ID of a key with the MusicKit service
//   APPLE_MUSIC_PRIVATE_KEY   the contents of that key's .p8 file
// Optional:
//   APPLE_MUSIC_ALLOWED_ORIGINS  comma-separated origins the token may be used from,
//                                e.g. https://cadence.example,https://www.cadence.example
// See docs/MUSIC.md for the steps.
import { createPrivateKey, sign } from 'node:crypto';

const LIFETIME_S = 12 * 60 * 60; // a developer token is visible to the browser by design; keep it short
let cached = null; // { token, exp }

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

export function makeDeveloperToken({ teamId, keyId, privateKey, origins, now = Math.floor(Date.now() / 1000) }) {
  const header = { alg: 'ES256', kid: keyId, typ: 'JWT' };
  const payload = { iss: teamId, iat: now, exp: now + LIFETIME_S };
  if (origins && origins.length) payload.origin = origins;
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const key = createPrivateKey({ key: privateKey, format: 'pem' });
  // JWTs want the raw 64-byte r||s signature, not DER.
  const signature = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' });
  return { token: `${input}.${b64url(signature)}`, exp: payload.exp };
}

export function GET() {
  const teamId = process.env.APPLE_MUSIC_TEAM_ID?.trim();
  const keyId = process.env.APPLE_MUSIC_KEY_ID?.trim();
  // Vercel keeps multi-line values, but a pasted key sometimes arrives with literal \n.
  const privateKey = process.env.APPLE_MUSIC_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  const headers = { 'cache-control': 'no-store' };
  if (!teamId || !keyId || !privateKey) {
    return Response.json({ error: 'not_configured' }, { status: 501, headers });
  }
  const now = Math.floor(Date.now() / 1000);
  if (!cached || cached.exp - now < 60 * 60) {
    try {
      const origins = (process.env.APPLE_MUSIC_ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
      cached = makeDeveloperToken({ teamId, keyId, privateKey, origins, now });
    } catch {
      // Never echo the key or the error detail: it could include key material.
      return Response.json({ error: 'bad_key' }, { status: 500, headers });
    }
  }
  return Response.json({ token: cached.token, expiresAt: cached.exp }, { headers });
}
