import { art } from '../assets/cvpArt';
import type { Friend } from './types';

// Supplied portraits for the seeded demo friends. Other identities keep their
// initial avatar. Resolved at render time so older saves pick up new artwork.
const PORTRAITS: Record<string, keyof typeof art> = {
  'f-liam': 'avatars/liam',
  'f-chloe': 'avatars/chloe',
  'f-ethan': 'avatars/ethan',
  'f-sophie': 'avatars/sophie',
  'f-noah': 'avatars/noah',
};

export function avatarFor(f: Pick<Friend, 'id' | 'avatar'>): { src?: string; srcSet?: string } {
  const key = PORTRAITS[f.id];
  if (key) return { src: art[key].src, srcSet: art[key].srcSet };
  return { src: f.avatar };
}
