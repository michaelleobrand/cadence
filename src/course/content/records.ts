// Every playable record, in one registry, so pages work the same for any record.
import type { RecordId, Template, TrackContent, TrackId } from './types';
import * as transformations from './transformations';
import * as differentiation from './differentiation';
import { RECORDS } from './courseMap';

export interface RecordContent {
  id: RecordId;
  number: number;
  title: string;
  part: string;
  blurb: string;
  cambridge: string;
  jacaranda: string;
  tracks: TrackContent[];
  soundcheck: Template[];
  checkpoint: Template[];
  checkpointMinutes: number;
  checkpointPass: number;
  replayPool: Partial<Record<TrackId, Template[]>>;
}

const planned = (id: RecordId) => RECORDS.find((r) => r.id === id)!;

export const RECORD_CONTENT: Record<RecordId, RecordContent> = {
  transformations: {
    id: 'transformations', number: planned('transformations').number, title: 'Transformations', part: 'Functions and graphs',
    blurb: 'Moving, stretching and flipping graphs, and reading a rule backwards.',
    cambridge: 'Chapter 3', jacaranda: '3.3',
    tracks: transformations.TRACKS, soundcheck: transformations.SOUNDCHECK, checkpoint: transformations.CHECKPOINT,
    checkpointMinutes: transformations.CHECKPOINT_MINUTES, checkpointPass: transformations.CHECKPOINT_PASS, replayPool: transformations.REPLAY_POOL,
  },
  differentiation: {
    id: 'differentiation', number: planned('differentiation').number, title: 'Differentiation', part: 'Calculus',
    blurb: 'The gradient function of every standard function, the chain, product and quotient rules, and tangents and normals.',
    cambridge: 'Chapter 9', jacaranda: 'Topic 5 and 6.2',
    tracks: differentiation.TRACKS, soundcheck: differentiation.SOUNDCHECK, checkpoint: differentiation.CHECKPOINT,
    checkpointMinutes: differentiation.CHECKPOINT_MINUTES, checkpointPass: differentiation.CHECKPOINT_PASS, replayPool: differentiation.REPLAY_POOL,
  },
};

export const ALL_TRACKS: TrackContent[] = Object.values(RECORD_CONTENT).flatMap((r) => r.tracks);
export const TRACK_CONTENT = Object.fromEntries(ALL_TRACKS.map((t) => [t.id, t])) as Record<TrackId, TrackContent>;
