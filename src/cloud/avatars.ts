import { art } from '../assets/cvpArt';

// The six illustrated portraits from the Cadence Visual Production package,
// offered as neutral avatar choices. Keys match the database check constraint.
export const AVATAR_KEYS = ['avatar-1', 'avatar-2', 'avatar-3', 'avatar-4', 'avatar-5', 'avatar-6'] as const;
export type AvatarKey = (typeof AVATAR_KEYS)[number];

const ART: Record<AvatarKey, keyof typeof art> = {
  'avatar-1': 'avatars/additional-student',
  'avatar-2': 'avatars/chloe',
  'avatar-3': 'avatars/ethan',
  'avatar-4': 'avatars/liam',
  'avatar-5': 'avatars/noah',
  'avatar-6': 'avatars/sophie',
};

export function avatarArt(key?: string | null): { src?: string; srcSet?: string } {
  const k = (AVATAR_KEYS as readonly string[]).includes(key ?? '') ? (key as AvatarKey) : 'avatar-1';
  const a = art[ART[k]];
  return { src: a.src, srcSet: a.srcSet };
}
