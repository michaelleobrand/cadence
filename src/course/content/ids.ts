// Which tracks belong to which record. Kept apart from the content itself so progress
// code can list every track without loading any questions.
import type { RecordId, TrackId } from './types';

export const RECORD_TRACKS: Record<RecordId, TrackId[]> = {
  transformations: ['translations', 'dilations', 'combining', 'backwards'],
  differentiation: ['derivative-toolkit', 'chain-rule', 'product-quotient', 'tangents-normals'],
};

export const RECORD_IDS = Object.keys(RECORD_TRACKS) as RecordId[];

/** Every playable track, record by record, in course order. */
export const TRACK_ORDER: TrackId[] = RECORD_IDS.flatMap((r) => RECORD_TRACKS[r]);

const OWNER = Object.fromEntries(RECORD_IDS.flatMap((r) => RECORD_TRACKS[r].map((t) => [t, r]))) as Record<TrackId, RecordId>;

export const recordOfTrack = (t: TrackId): RecordId => OWNER[t];
export const isRecordId = (s: string | undefined): s is RecordId => !!s && Object.hasOwn(RECORD_TRACKS, s);
export const isTrackId = (s: string | undefined): s is TrackId => !!s && Object.hasOwn(OWNER, s);

export const COURSE_PATH = '/courses/methods';
export const recordPath = (r: RecordId) => `${COURSE_PATH}/${r}`;
export const trackPath = (t: TrackId) => `${recordPath(recordOfTrack(t))}/track/${t}`;
