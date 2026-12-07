import { art } from '../assets/cvpArt';

export type StoreCategory = 'themes' | 'records' | 'profile';

export interface StoreItem {
  id: string;
  name: string;
  category: StoreCategory;
  price: number;
  art: string;
  /** 1x/2x srcset for the supplied artwork. */
  srcSet: string;
  blurb: string;
  /** Records tint the Focus label. */
  labelColor?: string;
}

const pic = (k: keyof typeof art) => ({ art: art[k].src, srcSet: art[k].srcSet });

// Placeholder items and demo prices. No real purchases or music rights implied.
export const CATALOG: StoreItem[] = [
  { id: 'theme-tokyo-dusk', name: 'Tokyo Dusk', category: 'themes', price: 300, ...pic('store/tokyo-dusk'), blurb: 'Violet evening light over rooftops and power lines.' },
  { id: 'theme-forest-study', name: 'Forest Study', category: 'themes', price: 300, ...pic('store/forest-study'), blurb: 'A green window, dappled light and a stack of notes.' },
  { id: 'theme-winter-library', name: 'Winter Library', category: 'themes', price: 300, ...pic('store/winter-library'), blurb: 'Snow over a lantern-lit village. Quiet and warm.' },
  { id: 'record-bach', name: 'Bach Focus Set', category: 'records', price: 200, ...pic('store/bach-focus-set'), blurb: 'A blossom-print sleeve with a cream label.', labelColor: '#f0d2c4' },
  { id: 'record-classical', name: 'Classical Focus', category: 'records', price: 200, ...pic('store/classical-focus'), blurb: 'Misty mountains and a sage label.', labelColor: '#c9caa4' },
  { id: 'record-rainy', name: 'Rainy Day', category: 'records', price: 150, ...pic('store/rainy-day'), blurb: 'Rain on a dark window with a slate label.', labelColor: '#b9bfc0' },
  { id: 'profile-bookshelf', name: 'Book Shelf', category: 'profile', price: 200, ...pic('store/bookshelf'), blurb: 'A little shelf for your profile card.' },
  { id: 'profile-streak-frame', name: 'Streak Frame', category: 'profile', price: 150, ...pic('store/streak-frame'), blurb: 'A laurel frame around your streak count.' },
  { id: 'profile-vinyl-badge', name: 'Vinyl Badge', category: 'profile', price: 150, ...pic('store/vinyl-badge'), blurb: 'A small record badge beside your name.' },
];

export function recordLabelColor(id?: string): string {
  return CATALOG.find((i) => i.id === id)?.labelColor ?? '#ecd09b';
}
