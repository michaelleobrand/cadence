import { addDays, todayISO } from './dates';
import type { AppState, Friend, PlanEvent, Settings } from './types';
import { idleTimer } from '../timer/timerCore';

export const STATE_VERSION = 3;

export const defaultSettings: Settings = {
  language: 'en-AU',
  timeZone: 'Australia/Melbourne',
  weekStart: 'monday',
  focusMinutes: 45,
  shortBreakMinutes: 5,
  longBreakMinutes: 30,
  longBreakEvery: 4,
  autoStart: true,
  sound: true,
  volume: 0.6,
  uiSounds: true,
  ambience: 'rain',
  ambienceVolume: 0.45,
  musicSource: 'builtin',
  musicLink: '',
  musicTitle: '',
  weeklyGoal: 5,
  demoDuration: false,
  reduceMotion: 'system',
  paperTexture: true,
  sidebarPinned: 'auto',
  notifyReminders: true,
  notifyFriends: true,
  notifyTests: true,
  shareProgress: false,
};

// Synthetic friends only. Names and stats are illustrative.
function seedFriends(): Friend[] {
  return [
    { id: 'f-liam', name: 'Liam', presence: 'studying', statusText: 'Studying · 45 min', streak: 28, subject: 'Methods', progress: 82 },
    { id: 'f-chloe', name: 'Chloe', presence: 'studying', statusText: 'Studying · 1 h 20 m', streak: 24, subject: 'Methods', progress: 76 },
    { id: 'f-ethan', name: 'Ethan', presence: 'break', statusText: 'Taking a break', streak: 18, subject: 'Methods', progress: 68 },
    { id: 'f-sophie', name: 'Sophie', presence: 'offline', statusText: 'Last seen 1 h ago', streak: 12, subject: 'Methods', progress: 70 },
    { id: 'f-noah', name: 'Noah', presence: 'offline', statusText: 'Last seen 3 h ago', streak: 10, subject: 'Methods', progress: 64 },
    { id: 'f-ava', name: 'Ava', presence: 'offline', statusText: 'Last seen today', streak: 9, subject: 'Methods', progress: 61 },
    { id: 'f-mason', name: 'Mason', presence: 'offline', statusText: 'Last seen today', streak: 8, subject: 'Methods', progress: 58 },
    { id: 'f-isla', name: 'Isla', presence: 'offline', statusText: 'Last seen yesterday', streak: 7, subject: 'Methods', progress: 55 },
    { id: 'f-leo', name: 'Leo', presence: 'offline', statusText: 'Last seen today', streak: 6, subject: 'Methods', progress: 52 },
    { id: 'f-ruby', name: 'Ruby', presence: 'offline', statusText: 'Last seen 2 d ago', streak: 4, subject: 'Methods', progress: 47 },
    { id: 'f-hugo', name: 'Hugo', presence: 'offline', statusText: 'Last seen today', streak: 3, subject: 'Methods', progress: 41 },
    { id: 'f-zara', name: 'Zara', presence: 'offline', statusText: 'Last seen 4 d ago', streak: 2, subject: 'Methods', progress: 36 },
  ];
}

// Events are seeded relative to today so the prototype never goes stale.
function seedEvents(today: string): PlanEvent[] {
  let n = 0;
  const id = () => `e-seed-${++n}`;
  const t = (offset: number, subject: string | undefined, title: string, minutes: number, done = false): PlanEvent => ({
    id: id(), date: addDays(today, offset), subject, title, minutes, kind: 'task', done,
  });
  const test = (offset: number, title: string): PlanEvent => ({ id: id(), date: addDays(today, offset), title, kind: 'test', done: false });
  return [
    t(0, 'Methods', 'Practice: Differentiation', 60),
    t(0, 'Review', 'Flashcards (Mistakes)', 30),
    t(0, 'Methods', 'Mixed Questions', 75),
    t(-2, 'Methods', 'Induction Practice', 60, true),
    t(-2, undefined, 'Revise Notes', 30, true),
    t(1, undefined, 'Anki Review', 15),
    t(4, 'Methods', 'SAC revision: chain rule', 60),
    t(7, 'Chemistry', 'Organic reactions summary', 45),
    t(10, 'Methods', 'Practice exam, section A', 90),
    t(13, 'English', 'Essay plan', 40),
    t(17, 'Methods', 'Exam debrief', 30),
    t(25, 'Methods', 'Holiday review set', 45),
    test(5, 'Methods SAC 2'),
    test(11, 'Chemistry SAC'),
    test(17, 'Methods Exam (Practice)'),
    test(22, 'English Oral'),
  ];
}

export function createSeedState(now = new Date()): AppState {
  const today = todayISO(now);
  return {
    version: STATE_VERSION,
    studentName: 'Mia',
    settings: { ...defaultSettings },
    timer: idleTimer(defaultSettings),
    events: seedEvents(today),
    records: [
      { id: 'r-seed-1', sessionId: 'seed-1', earnedAt: now.getTime() - 4 * 86_400_000, minutes: 45, title: 'Side A · Limits', labelColor: '#e9c98f' },
      { id: 'r-seed-2', sessionId: 'seed-2', earnedAt: now.getTime() - 3 * 86_400_000, minutes: 45, title: 'Side B · Chain Rule', labelColor: '#e9c98f' },
      { id: 'r-seed-3', sessionId: 'seed-3', earnedAt: now.getTime() - 2 * 86_400_000, minutes: 60, title: 'Side A · Product Rule', labelColor: '#e9c98f' },
    ],
    sessionLog: [
      { date: addDays(today, -1), minutes: 45 },
      { date: addDays(today, -2), minutes: 60 },
      { date: addDays(today, -3), minutes: 45 },
      { date: addDays(today, -4), minutes: 45 },
      { date: addDays(today, -6), minutes: 30 },
      { date: addDays(today, -8), minutes: 45 },
      { date: addDays(today, -9), minutes: 60 },
    ],
    awardedSessionIds: [],
    streak: 12,
    lastStudyDate: addDays(today, -1),
    focusGoal: 'Methods - Practice Sets',
    sessionPlan: [
      { id: 'sp-1', label: 'Practice Set A', done: false },
      { id: 'sp-2', label: 'Review Mistakes', done: false },
      { id: 'sp-3', label: 'Summary Notes', done: false },
    ],
    friends: seedFriends(),
    rooms: [],
    store: { coins: 1250, owned: ['theme-classic', 'record-classic'], equipped: { theme: 'theme-classic', record: 'record-classic' } },
    courses: { methods: 72, english: 58, chemistry: 64, lessonAnswers: {}, lessonCompleted: false },
    notificationsRead: false,
  };
}
