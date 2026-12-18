import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Check, Link2, Music, Play, Search, Square } from 'lucide-react';
import { useAppState, useDispatch } from '../../state/store';
import type { MusicSource, Settings } from '../../state/types';
import { AMBIENCES, endPreview, previewAmbience, previewingKind, subscribeAmbience, type Ambience } from '../ambience';
import { MUSIC_PICKS, picksFor } from './catalog';
import { canonicalUrl, describeRef, parseMusicLink, sameRef, serviceName, type MusicRef, type MusicService } from './links';
import { resolveMusicRef, useMusic } from './MusicDock';
import { searchableServices, searchMusic, searchRegion, type MusicResult } from './search';

export const SOURCES: { id: MusicSource; label: string }[] = [
  { id: 'builtin', label: 'Cadence' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'apple', label: 'Apple Music' },
];

export function usePreviewing() {
  return useSyncExternalStore(subscribeAmbience, previewingKind, () => null);
}

/** "Soft rain", "Spotify · Deep Focus", "YouTube · your link". */
export function musicSummary(settings: Settings): string {
  if (settings.musicSource === 'builtin') {
    return settings.ambience === 'off' ? 'Silence' : AMBIENCES.find((a) => a.id === settings.ambience)?.name ?? 'Silence';
  }
  const ref = resolveMusicRef(settings);
  if (!ref) return serviceName(settings.musicSource);
  const pick = pickFor(ref);
  return `${serviceName(settings.musicSource)} · ${pick ? pick.title : settings.musicTitle || 'your link'}`;
}

/** The curated pick a ref came from, if it is one. */
function pickFor(ref: MusicRef) {
  return MUSIC_PICKS.find((p) => { const r = parseMusicLink(p.url); return r.ok && sameRef(r.ref, ref); }) ?? null;
}

const SERVICE_NOTES: Record<MusicService, string> = {
  spotify: 'Signed in to Spotify in this browser? You’ll hear whole songs. If not, Spotify plays 30-second previews.',
  youtube: 'YouTube and YouTube Music links both work. A few songs are only allowed to play on YouTube itself.',
  apple: 'Apple Music subscribers can sign in inside the player for whole songs. Everyone else hears previews.',
};

/**
 * Choose what plays while you focus: Cadence's own soundscapes, or music from Spotify,
 * YouTube or Apple Music. The tabs only look; picking an option is what changes it.
 */
export function MusicPicker({ autoFocusTabs, initialView }: { autoFocusTabs?: boolean; initialView?: MusicSource }) {
  const { settings } = useAppState();
  const dispatch = useDispatch();
  const music = useMusic();
  const set = (patch: Partial<Settings>) => dispatch({ type: 'settings/update', patch });
  const [view, setView] = useState<MusicSource>(initialView ?? settings.musicSource);
  const previewing = usePreviewing();
  const id = useId();
  useEffect(() => () => endPreview(), []);

  const sources = music.available ? SOURCES : SOURCES.filter((s) => s.id === 'builtin');
  const current = settings.musicSource;

  return (
    <div className="music-picker">
      <div className="pill-tabs" role="tablist" aria-label="Where your focus sound comes from">
        {sources.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            id={`${id}-tab-${s.id}`}
            aria-selected={view === s.id}
            aria-controls={`${id}-panel`}
            className={`pill-tab${view === s.id ? ' is-active' : ''}`}
            autoFocus={autoFocusTabs && view === s.id}
            onClick={() => setView(s.id)}
          >
            {s.label}
            {current === s.id && <span className="pill-tab-dot" aria-label="(in use)" />}
          </button>
        ))}
      </div>

      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${view}`} className="music-panel" key={view}>
        {view === 'builtin'
          ? <SoundscapeList settings={settings} set={set} previewing={previewing} />
          : <ServiceList service={view} settings={settings} set={set} />}
      </div>
      {!music.available && <p className="fine">Spotify, YouTube and Apple Music play on the full Cadence site.</p>}
    </div>
  );
}

function SoundscapeList({ settings, set, previewing }: { settings: Settings; set: (p: Partial<Settings>) => void; previewing: Ambience | null }) {
  const inUse = settings.musicSource === 'builtin';
  const options: { id: Ambience; name: string; blurb: string }[] = [
    ...AMBIENCES,
    { id: 'off', name: 'Silence', blurb: 'Just the chime when the session ends' },
  ];
  return (
    <>
      <ul className="choice-list" role="radiogroup" aria-label="Cadence soundscapes">
        {options.map((o) => {
          const selected = inUse && settings.ambience === o.id;
          const isPreviewing = previewing === o.id;
          return (
            <li key={o.id} className={`choice${selected ? ' is-selected' : ''}`}>
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                className="choice-main"
                data-sfx="tab"
                onClick={() => set({ musicSource: 'builtin', ambience: o.id })}
              >
                <span className="choice-mark" aria-hidden="true">{selected && <Check strokeWidth={3} />}</span>
                <span className="choice-text">
                  <span className="choice-name">{o.name}</span>
                  <span className="choice-blurb">{o.blurb}</span>
                </span>
              </button>
              {o.id !== 'off' && (
                <button
                  type="button"
                  className={`choice-preview${isPreviewing ? ' is-on' : ''}`}
                  data-sfx="none"
                  aria-label={isPreviewing ? `Stop the ${o.name} preview` : `Hear ${o.name} for a few seconds`}
                  title={isPreviewing ? 'Stop' : 'Preview'}
                  onClick={() => (isPreviewing ? endPreview() : previewAmbience(o.id as Exclude<Ambience, 'off'>, settings.ambienceVolume, 10))}
                >
                  {isPreviewing ? <><span className="mini-eq" aria-hidden="true"><i /><i /><i /></span><Square aria-hidden="true" fill="currentColor" strokeWidth={0} /></> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <label className="range-row">
        <span>Soundscape volume</span>
        <input type="range" className="range" min={0} max={1} step={0.05} value={settings.ambienceVolume} onChange={(e) => set({ ambienceVolume: Number(e.target.value) })} />
      </label>
    </>
  );
}

/** True once Cadence's server says this service can search (its keys are set up). */
function useSearchable(service: MusicService): boolean {
  const [searchable, setSearchable] = useState(false);
  useEffect(() => {
    let live = true;
    void searchableServices().then((s) => { if (live) setSearchable(s[service]); });
    return () => { live = false; };
  }, [service]);
  return searchable;
}

function ServiceList({ service, settings, set }: { service: MusicService; settings: Settings; set: (p: Partial<Settings>) => void }) {
  const picks = picksFor(service);
  const active = settings.musicSource === service ? resolveMusicRef(settings) : null;
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [shownResults, setShownResults] = useState<MusicRef[]>([]);
  const fieldId = useId();
  const searchable = useSearchable(service);
  const activePick = active ? pickFor(active) : null;
  const ownLink = active && !activePick && !shownResults.some((r) => sameRef(r, active));

  const choose = (url: string, title = '') => set({ musicSource: service, musicLink: url, musicTitle: title });
  const useLink = () => {
    const r = parseMusicLink(draft, service);
    if (!r.ok) { setProblem(r.reason); return; }
    setProblem(null);
    setDraft('');
    choose(canonicalUrl(r.ref));
  };

  return (
    <>
      {searchable && <MusicSearch service={service} settings={settings} active={active} onChoose={choose} onResults={setShownResults} />}
      {searchable && <h3 className="music-sub">Cadence picks</h3>}
      <ul className="choice-list" role="radiogroup" aria-label={`${serviceName(service)} picks`}>
        {picks.map((p) => {
          const selected = activePick?.url === p.url;
          return (
            <li key={p.url} className={`choice${selected ? ' is-selected' : ''}`}>
              <button type="button" role="radio" aria-checked={selected} className="choice-main" data-sfx="tab" onClick={() => choose(p.url)}>
                <span className="choice-mark" aria-hidden="true">{selected && <Check strokeWidth={3} />}</span>
                <span className="choice-text">
                  <span className="choice-name">{p.title}</span>
                  <span className="choice-blurb">{p.blurb}</span>
                </span>
              </button>
            </li>
          );
        })}
        {ownLink && active && (
          <li className="choice is-selected">
            <span className="choice-main" role="radio" aria-checked="true">
              <span className="choice-mark" aria-hidden="true"><Check strokeWidth={3} /></span>
              <span className="choice-text">
                <span className="choice-name">{settings.musicTitle || 'Your link'}</span>
                <span className="choice-blurb">{describeRef(active)}</span>
              </span>
            </span>
          </li>
        )}
      </ul>
      <form className="link-form" onSubmit={(e) => { e.preventDefault(); useLink(); }}>
        <label htmlFor={fieldId} className="link-label"><Link2 aria-hidden="true" size="1rem" /> Or paste your own {serviceName(service)} link</label>
        <div className="link-row">
          <input
            id={fieldId}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder={service === 'spotify' ? 'open.spotify.com/playlist/…' : service === 'youtube' ? 'youtube.com/watch?v=…' : 'music.apple.com/…/playlist/…'}
            value={draft}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${fieldId}-err` : undefined}
            onChange={(e) => { setDraft(e.target.value); if (problem) setProblem(null); }}
          />
          <button type="submit" className="btn btn-outline btn-sm" disabled={!draft.trim()}>Use</button>
        </div>
        {problem && <p className="field-error" id={`${fieldId}-err`} role="alert">{problem}</p>}
      </form>
      <p className="fine">{SERVICE_NOTES[service]}</p>
    </>
  );
}

const SEARCH_HINT: Record<MusicService, string> = {
  spotify: 'Lo-fi beats, Hans Zimmer, Deep Focus…',
  youtube: 'Rain sounds, study with me, lo-fi radio…',
  apple: 'Piano, film scores, Pure Focus…',
};

type SearchState =
  | { status: 'idle' }
  | { status: 'loading'; q: string }
  | { status: 'done'; q: string; results: { result: MusicResult; ref: MusicRef; url: string }[] }
  | { status: 'error'; message: string };

/** Search the service through Cadence's server. Choosing a result uses it like a pasted link. */
function MusicSearch({ service, settings, active, onChoose, onResults }: {
  service: MusicService;
  settings: Settings;
  active: MusicRef | null;
  onChoose: (url: string, title: string) => void;
  onResults: (refs: MusicRef[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  const pending = useRef<AbortController | null>(null);
  const fieldId = useId();
  useEffect(() => () => pending.current?.abort(), []);

  const run = async () => {
    const q = query.replace(/\s+/g, ' ').trim();
    if (q.length < 2) return;
    pending.current?.abort();
    const ac = new AbortController();
    pending.current = ac;
    setState({ status: 'loading', q });
    try {
      const out = await searchMusic(service, q, searchRegion(settings.timeZone, settings.language), ac.signal);
      if (ac.signal.aborted) return;
      if (!out.ok) { setState({ status: 'error', message: out.message }); onResults([]); return; }
      // Keep only results the players can load, saved the same way as a pasted link.
      const results = out.results.flatMap((result) => {
        const r = parseMusicLink(result.url, service);
        return r.ok ? [{ result, ref: r.ref, url: canonicalUrl(r.ref) }] : [];
      });
      setState({ status: 'done', q, results });
      onResults(results.map((r) => r.ref));
    } catch {
      /* replaced by a newer search, or the picker closed */
    }
  };

  return (
    <div className="music-search">
      <form role="search" className="link-form" onSubmit={(e) => { e.preventDefault(); void run(); }}>
        <label htmlFor={fieldId} className="link-label"><Search aria-hidden="true" size="1rem" /> Search {serviceName(service)}</label>
        <div className="link-row">
          <input
            id={fieldId}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            maxLength={100}
            placeholder={SEARCH_HINT[service]}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="submit" className="btn btn-outline btn-sm" disabled={query.trim().length < 2 || state.status === 'loading'}>Search</button>
        </div>
      </form>
      <div className="search-status" aria-live="polite">
        {state.status === 'loading' && <p className="fine">Searching {serviceName(service)}…</p>}
        {state.status === 'error' && <p className="field-error">{state.message}</p>}
        {state.status === 'done' && state.results.length === 0 && <p className="fine">Nothing found for “{state.q}”. Try other words.</p>}
        {state.status === 'done' && state.results.length > 0 && <p className="sr-only">{state.results.length} results for “{state.q}”.</p>}
      </div>
      {state.status === 'done' && state.results.length > 0 && (
        <ul className="choice-list search-results" role="radiogroup" aria-label={`${serviceName(service)} results for ${state.q}`}>
          {state.results.map(({ result, ref, url }) => {
            const selected = !!active && sameRef(ref, active);
            return (
              <li key={`${result.kind}-${result.id}`} className={`choice has-art${selected ? ' is-selected' : ''}`}>
                <button type="button" role="radio" aria-checked={selected} className="choice-main" data-sfx="tab" onClick={() => onChoose(url, result.title)}>
                  <span className="choice-mark" aria-hidden="true">{selected && <Check strokeWidth={3} />}</span>
                  <span className={`choice-art${service === 'youtube' && result.kind === 'video' ? ' is-wide' : ''}`} aria-hidden="true">
                    {result.image ? <img src={result.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : <Music />}
                  </span>
                  <span className="choice-text">
                    <span className="choice-name">{result.title}</span>
                    <span className="choice-blurb">{result.subtitle}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
