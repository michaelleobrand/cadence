// Search Spotify, YouTube and Apple Music through Cadence's own server (api/music-search.js),
// which holds the keys. A service shows a search box only once its keys are set up.
import type { MusicService } from './links';

export interface MusicResult {
  id: string;
  kind: 'playlist' | 'album' | 'song' | 'video';
  title: string;
  /** "Playlist · Spotify", "1:02:11 · Lofi Girl". */
  subtitle: string;
  image: string | null;
  /** The service's own share link, as a person would paste it. */
  url: string;
}

export type SearchOutcome = { ok: true; results: MusicResult[] } | { ok: false; message: string };

type Services = Record<MusicService, boolean>;
const NONE: Services = { spotify: false, youtube: false, apple: false };
let services: Promise<Services> | null = null;

/** Which services can search. Asked once per visit; anything odd means none can. */
export function searchableServices(): Promise<Services> {
  services ??= fetch('/api/music-search', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok || !res.headers.get('content-type')?.includes('json')) return NONE;
      const body = (await res.json()) as { services?: Partial<Services> };
      return { ...NONE, ...body.services };
    })
    .catch(() => NONE);
  return services;
}

/** "AU", "US": where the person is, so results are ones they can play. */
export function searchRegion(timeZone: string, language: string): string {
  if (timeZone.startsWith('Australia/')) return 'AU';
  const m = /-([A-Z]{2})$/.exec(language) ?? /-([A-Z]{2})\b/.exec(typeof navigator === 'undefined' ? '' : navigator.language);
  return m ? m[1] : 'US';
}

const SERVICE: Record<MusicService, string> = { spotify: 'Spotify', youtube: 'YouTube', apple: 'Apple Music' };

export async function searchMusic(service: MusicService, query: string, region: string, signal?: AbortSignal): Promise<SearchOutcome> {
  const q = query.replace(/\s+/g, ' ').trim();
  const params = new URLSearchParams({ service, q: q.toLowerCase(), region });
  try {
    const res = await fetch(`/api/music-search?${params}`, { signal, headers: { accept: 'application/json' } });
    const body = (await res.json().catch(() => ({}))) as { results?: MusicResult[]; error?: string };
    if (res.ok && Array.isArray(body.results)) return { ok: true, results: body.results };
    switch (body.error) {
      case 'quota':
        return { ok: false, message: service === 'youtube'
          ? 'YouTube searches are used up for today. They come back tomorrow; a pasted link still works.'
          : `${SERVICE[service]} is busy right now. Try again in a minute, or paste a link.` };
      case 'slow_down':
        return { ok: false, message: 'That’s a lot of searches in a row. Try again in a minute.' };
      case 'not_configured':
        return { ok: false, message: `Search isn’t set up for ${SERVICE[service]} yet. Paste a link instead.` };
      default:
        return { ok: false, message: `Couldn’t reach ${SERVICE[service]}. Try again, or paste a link.` };
    }
  } catch (e) {
    if ((e as { name?: string }).name === 'AbortError') throw e;
    return { ok: false, message: 'You seem to be offline. Try again when you’re connected.' };
  }
}
