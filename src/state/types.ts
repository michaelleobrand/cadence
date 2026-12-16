import type { ISODate, WeekStart } from './dates';

export type Phase = 'focus' | 'shortBreak' | 'longBreak';
export type TimerStatus = 'idle' | 'running' | 'paused' | 'finished';

export interface TimerState {
  phase: Phase;
  status: TimerStatus;
  /** Planned length of the current interval in ms. */
  durationMs: number;
  /** Elapsed time banked before the current run segment. */
  accumulatedMs: number;
  /** Epoch ms when the current running segment began, else null. */
  runStartedAt: number | null;
  /** Unique id per interval, used to award a completed session exactly once. */
  sessionId: string;
  /** Focus sessions completed since the last long break. */
  cycle: number;
  /** Set when the last interval ended, to show a gentle message. */
  lastOutcome: 'completed' | 'skipped' | 'stopped' | null;
  /** Epoch ms of the first start of this interval (client clock). */
  firstStartedAt?: number | null;
  /** Shared study room this focus interval belongs to, if any. */
  roomId?: string | null;
}

export interface Settings {
  language: string;
  timeZone: string;
  weekStart: WeekStart;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakEvery: number;
  autoStart: boolean;
  /** The completion chime. */
  sound: boolean;
  /** Master volume for the chime and interface sounds, 0 to 1. */
  volume: number;
  /** Small sounds when you tap, tick off a task or finish a session. */
  uiSounds: boolean;
  /** Built-in soundscape that plays while focus runs. */
  ambience: 'off' | 'rain' | 'vinyl' | 'brown' | 'lofi';
  ambienceVolume: number;
  /** Where focus music comes from: the built-in soundscape or a linked service. */
  musicSource: MusicSource;
  /** Spotify, YouTube (Music) or Apple Music link for the linked service. */
  musicLink: string;
  /** The title of a search result chosen as the link, for showing it by name. */
  musicTitle: string;
  weeklyGoal: number;
  /** Development-only 10 second focus length for testing completion. */
  demoDuration: boolean;
  reduceMotion: 'system' | 'on' | 'off';
  paperTexture: boolean;
  sidebarPinned: 'auto' | 'expanded' | 'compact';
  notifyReminders: boolean;
  notifyFriends: boolean;
  notifyTests: boolean;
  shareProgress: boolean;
}

export type MusicSource = 'builtin' | 'spotify' | 'youtube' | 'apple';

export type EventKind = 'task' | 'test';

export interface PlanEvent {
  id: string;
  date: ISODate;
  title: string;
  /** Subject prefix shown in bold, e.g. "Methods". */
  subject?: string;
  minutes?: number;
  kind: EventKind;
  done: boolean;
}

export interface VinylRecord {
  id: string;
  sessionId: string;
  earnedAt: number;
  minutes: number;
  title: string;
  labelColor: string;
  /** Planned focus length in seconds (newer records). */
  plannedSeconds?: number;
  /** Client epoch ms when the interval first started (newer records). */
  startedAt?: number;
  /** Demo-length (under 5 minutes) sessions never count socially or for rewards. */
  demo?: boolean;
  /** Where the record came from once an account is linked. */
  cloud?: 'synced' | 'pending';
}

export interface SessionLog {
  date: ISODate;
  minutes: number;
  demo?: boolean;
}

export type Presence = 'online' | 'studying' | 'break' | 'offline';

export interface Friend {
  id: string;
  name: string;
  avatar?: string;
  presence: Presence;
  statusText: string;
  streak: number;
  subject: string;
  progress: number;
  addedLocally?: boolean;
}

export interface StudyRoom {
  id: string;
  name: string;
  minutes: number;
  invited: string[];
  createdAt: number;
}

export interface StoreState {
  coins: number;
  owned: string[];
  equipped: { theme?: string; record?: string; profile?: string };
}

export interface CourseProgress {
  methods: number;
  english: number;
  chemistry: number;
  lessonAnswers: Record<string, string>;
  lessonCompleted: boolean;
}

export interface AppState {
  version: number;
  studentName: string;
  settings: Settings;
  timer: TimerState;
  events: PlanEvent[];
  records: VinylRecord[];
  sessionLog: SessionLog[];
  awardedSessionIds: string[];
  streak: number;
  lastStudyDate: ISODate | null;
  focusGoal: string;
  sessionPlan: { id: string; label: string; done: boolean }[];
  friends: Friend[];
  rooms: StudyRoom[];
  store: StoreState;
  courses: CourseProgress;
  notificationsRead: boolean;
}
