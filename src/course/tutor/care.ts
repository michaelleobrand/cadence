// If a student writes that they are unsafe or thinking about hurting themselves, they get
// this message straight away: no AI, no limit, no waiting, signed in or not. The AI is told
// to respond the same way to anything less direct.
const SIGNS = [
  /\b(kill|hurt|harm|cut|cutting)(ing)? ?my ?self\b/, /\bself[- ]?harm/, /\bsuicid/, /\bend(ing)? (my life|it all)\b/, /\btake my (own )?life\b/,
  /\b(want|wanna|going|wish i could|rather) (to )?die\b/, /\bwish i (was|were) dead\b/, /\bbetter off (dead|without me)\b/,
  /\b(don'?t|do not|dont) want to (be alive|live|be here any ?more|wake up)\b/, /\bno (reason|point) (to|in) liv(e|ing)\b/,
  /\b(hits|hitting|beats|beating|abuses|abusing|touches|touching) me\b/, /\bnot safe at home\b/, /\bkms\b/,
];

export const needsCare = (text: string): boolean => { const t = text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' '); return SIGNS.some((s) => s.test(t)); };

export const CARE_MESSAGE = 'That matters more than any maths. Please talk to someone now, such as a parent, a teacher you trust, or a counsellor. Kids Helpline is free and open any time on 1800 55 1800, and Lifeline is on 13 11 14. If you are in danger, call 000.';
