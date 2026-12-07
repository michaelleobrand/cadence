/** Errors from the server functions use short codes. These are the words students see. */
const MESSAGES: Record<string, string> = {
  not_authenticated: 'Please sign in again.',
  not_onboarded: 'Finish setting up your profile first.',
  rate_limited: 'That’s a lot in a short time. Please wait a little and try again.',
  invalid_username: 'Usernames are 3–20 letters, numbers or underscores.',
  username_reserved: 'That username is reserved. Try another.',
  username_taken: 'That username is taken. Try another.',
  invalid_display_name: 'Display names are 1–30 characters.',
  invalid_avatar: 'Choose one of the illustrated avatars.',
  age_confirmation_required: 'Please confirm the age and agreement statement.',
  request_not_found: 'That request is no longer waiting.',
  too_many_pending: 'You have many requests waiting. Cancel some before sending more.',
  too_many_invites: 'You already have several active invite links. Revoke one first.',
  invalid_user: 'That person isn’t available.',
  invalid_session: 'This session couldn’t be found.',
  invalid_duration: 'That session length isn’t allowed.',
  room_not_running: 'That study session isn’t running.',
  room_ended: 'That shared session has finished.',
  room_not_startable: 'This room can’t be started.',
  no_eligible_invitees: 'None of those friends can be invited right now.',
  invalid_invitees: 'Invite between one and five friends.',
  invalid_title: 'Room names are 1–40 characters.',
  invite_not_found: 'That invitation has ended.',
  not_owned: 'You don’t own that item yet.',
  invalid_item: 'That item isn’t available.',
  network: 'You seem to be offline. We’ll keep trying.',
};

export class CloudError extends Error {
  code: string;
  network: boolean;
  constructor(code: string, network = false, detail?: string) {
    super(detail ?? code);
    this.code = code;
    this.network = network;
  }
}

export function friendlyError(e: unknown): string {
  if (e instanceof CloudError) return MESSAGES[e.code] ?? 'Something went wrong. Please try again.';
  if (e instanceof Error && MESSAGES[e.message]) return MESSAGES[e.message];
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string') {
    return (e as { message: string }).message;
  }
  return 'Something went wrong. Please try again.';
}
