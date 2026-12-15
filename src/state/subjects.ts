// One colour per subject, used wherever study blocks appear (calendar, day list, week).
// Tests and SACs always use terracotta, which no subject uses, so a test never looks like
// ordinary study. Subjects the app doesn't know get a stable colour from their name.

const KNOWN: Record<string, string> = {
  methods: '#55678f', // slate indigo
  'maths methods': '#55678f',
  'mathematical methods': '#55678f',
  specialist: '#3d6d88',
  'specialist maths': '#3d6d88',
  'general maths': '#5b7a95',
  chemistry: '#4a7c66', // sage green
  physics: '#3a7381', // deep teal
  biology: '#6b7d3a', // moss
  english: '#8a5776', // plum
  literature: '#8a5776',
  history: '#8b6440', // walnut
  psychology: '#7a68a0', // lavender
  review: '#9f7623', // ochre
};
const EXTRA = ['#3a7381', '#7a68a0', '#6b7d3a', '#9a5c5c', '#5b7a95', '#8b6440'];

/** Study with no subject: warm grey. */
export const NO_SUBJECT = '#86705e';
/** Tests and SACs. */
export const TEST_COLOR = '#b0522e';

export function subjectColor(subject?: string): string {
  const key = subject?.trim().toLowerCase();
  if (!key) return NO_SUBJECT;
  if (KNOWN[key]) return KNOWN[key];
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return EXTRA[h % EXTRA.length];
}
