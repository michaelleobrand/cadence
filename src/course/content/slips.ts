// The slips VCAA examiner reports keep naming for transformations, written once. Each one
// carries the preset Coach feedback (shown instantly, and whenever live AI is off), the
// Examiner's note on what it costs, and a two-line fix used when hints are not working.
import type { SlipId } from './types';

export interface Slip {
  /** Short name, used on Catch the slip and in liner notes. */
  name: string;
  /** Preset Coach feedback: what went wrong and the tell, in one or two sentences. */
  coach: string;
  /** What it costs on the exam. */
  examiner: string;
  /** A tiny worked contrast, wrong then right. */
  fix: { wrong: string; right: string; note: string };
}

export const SLIPS: Record<SlipId, Slip> = {
  'inside-sign': {
    name: 'Moved the wrong way inside the bracket',
    coach: 'Inside the bracket, signs work backwards: moving right by h means x − h, and moving left means x + h.',
    examiner: 'The answer mark goes, and anything built on it (asymptotes, image points) is marked wrong too.',
    fix: { wrong: '3 units right: $y = (x + 3)^2$', right: '3 units right: $y = (x - 3)^2$', note: 'Check: $x = 3$ now gives what $x = 0$ gave before, so the graph moved right.' },
  },
  'vertical-sign': {
    name: 'Moved the wrong way up or down',
    coach: 'Outside the function, signs mean what they say: up k is + k, down k is − k.',
    examiner: 'The answer mark goes. Examiners see this most when a question mixes directions.',
    fix: { wrong: '2 units down: $y = x^2 + 2$', right: '2 units down: $y = x^2 - 2$', note: 'Every y-value drops by 2, so subtract 2 from the whole function.' },
  },
  'dilation-axis': {
    name: 'Dilated from the wrong axis',
    coach: '"From the x-axis" stretches up and down, so it multiplies y. "From the y-axis" stretches sideways, so it changes x.',
    examiner: 'The answer mark goes. Reports call out confusion between "from the x-axis" and "from the y-axis" nearly every year.',
    fix: { wrong: 'Factor 2 from the x-axis: $y = (x/2)^2$', right: 'Factor 2 from the x-axis: $y = 2x^2$', note: 'Distance from the x-axis is the y-value, so the y-values double.' },
  },
  'dilation-reciprocal': {
    name: 'Used bx instead of x/b',
    coach: 'A dilation by factor b from the y-axis replaces x with x/b. Multiplying x by b squashes the graph instead of stretching it.',
    examiner: 'The answer mark goes, even when the rest of the working is right.',
    fix: { wrong: 'Factor 3 from the y-axis: $y = sqrt(3x)$', right: 'Factor 3 from the y-axis: $y = sqrt(x/3)$', note: 'The point $(1, 1)$ should move to $(3, 1)$: only $sqrt(x/3)$ gives 1 at $x = 3$.' },
  },
  'reflection-axis': {
    name: 'Reflected in the wrong axis',
    coach: 'Reflection in the x-axis flips up and down: y becomes −y, so the rule is −f(x). Reflection in the y-axis flips left and right: f(−x).',
    examiner: 'The answer mark goes. For some graphs both reflections look alike, so check with a point.',
    fix: { wrong: 'Reflect in the x-axis: $y = sqrt(-x)$', right: 'Reflect in the x-axis: $y = -sqrt(x)$', note: 'Reflecting in the x-axis sends $(4, 2)$ to $(4, -2)$.' },
  },
  order: {
    name: 'Did the steps in a different order',
    coach: 'Apply the steps in the order given. A dilation after a translation stretches the translation too.',
    examiner: 'The answer mark goes. A different order is only right if it lands on the same graph.',
    fix: { wrong: 'Dilate ×2 from the y-axis, then 3 right: $y = (x/2 - 3)^2$', right: 'Dilate ×2 from the y-axis, then 3 right: $y = ((x - 3)/2)^2$', note: '$(x/2 - 3)^2$ is what you get translating first: the dilation doubled the 3.' },
  },
  'dropped-brackets': {
    name: 'Dropped the brackets',
    coach: 'Replace x with the whole expression, in brackets: f(−(x − 2)), not f(−x − 2).',
    examiner: 'Examiners treat a missing bracket as a wrong answer, not a typo.',
    fix: { wrong: '$y = f(-x - 2)$', right: '$y = f(-(x - 2)) = f(2 - x)$', note: 'The minus applies to all of $x - 2$.' },
  },
  'factorise-inside': {
    name: "Didn't factorise inside first",
    coach: 'Take the coefficient of x out first: f(2x − 6) = f(2(x − 3)). The translation is 3, not 6.',
    examiner: 'Reading the translation straight off an unfactorised bracket is the most common way to lose this mark.',
    fix: { wrong: '$y = (2x - 6)^2$: 6 units right', right: '$y = (2(x - 3))^2$: 3 units right', note: 'The turning point is where $2x - 6 = 0$, which is $x = 3$.' },
  },
  'missed-translation': {
    name: 'Missed a translation',
    coach: 'Check the constant outside the function: it is a vertical translation, and it has to be in your answer.',
    examiner: 'An incomplete sequence loses the mark, even if every step you wrote is right.',
    fix: { wrong: '$y = 2(x - 1)^2 + 3$: dilate, then 1 right', right: '$y = 2(x - 1)^2 + 3$: dilate, 1 right, then 3 up', note: 'Read the outside of the function as carefully as the inside.' },
  },
  'point-direction': {
    name: 'Moved the point the wrong way',
    coach: 'Put the point into the change exactly as it is written. Under $(x, y) → (x - 4, y + 3)$, the point $(1, 2)$ goes to $(1 - 4, 2 + 3)$. In words, right and up add; left and down take away.',
    examiner: 'The answer mark goes. Undoing the mapping is a different question.',
    fix: { wrong: '$(2, 1)$ under $(x, y) → (x + 3, y)$ gives $(-1, 1)$', right: '$(2, 1)$ under $(x, y) → (x + 3, y)$ gives $(5, 1)$', note: 'Substitute $x = 2$ into $x + 3$.' },
  },
  'point-brackets': {
    name: 'Used the wrong brackets for a point',
    coach: 'Coordinates take round brackets, like (3, −2). Square brackets mean an interval.',
    examiner: 'Examiners do not accept coordinates in square brackets.',
    fix: { wrong: '$[3, -2]$', right: '$(3, -2)$', note: 'Round brackets for points, every time.' },
  },
  'interval-brackets': {
    name: 'Wrong bracket at an endpoint',
    coach: 'A square bracket means the endpoint is reached, a round one means it is not. Check whether the graph actually gets there.',
    examiner: 'Reports single out wrong bracket types every year. It costs the answer mark.',
    fix: { wrong: 'Range of $y = sqrt(x) + 2$: $(2, inf)$', right: 'Range of $y = sqrt(x) + 2$: $[2, inf)$', note: '$y = 2$ is reached at $x = 0$, so the bracket is square.' },
  },
  'interval-order': {
    name: 'Endpoints in the wrong order',
    coach: 'Write the smaller endpoint first: (−∞, 2], never [2, −∞).',
    examiner: 'Endpoints written backwards are marked wrong.',
    fix: { wrong: '$[2, -inf)$', right: '$(-inf, 2]$', note: 'Left to right on the number line.' },
  },
  'infinity-bracket': {
    name: 'Square bracket at infinity',
    coach: 'Infinity is never reached, so it always takes a round bracket.',
    examiner: 'A square bracket at ∞ is marked wrong.',
    fix: { wrong: '$[0, inf]$', right: '$[0, inf)$', note: 'Round bracket next to ∞, always.' },
  },
  'range-direction': {
    name: 'Range points the wrong way',
    coach: 'A reflection in the x-axis turns a range like [0, ∞) into (−∞, 0]. Check the sign in front of the function.',
    examiner: 'The answer mark goes. Sketch the graph quickly: it shows which way the range runs.',
    fix: { wrong: 'Range of $y = -sqrt(x) + 1$: $[1, inf)$', right: 'Range of $y = -sqrt(x) + 1$: $(-inf, 1]$', note: 'The minus flips the graph down, so values are at most 1.' },
  },
  'range-endpoint': {
    name: 'Wrong endpoint for the range',
    coach: 'The range only changes with the vertical steps, y → ay + k. A horizontal translation never moves it.',
    examiner: 'The answer mark goes. Using the horizontal translation for the range is a common slip.',
    fix: { wrong: 'Range of $y = sqrt(x - 3) + 1$: $[3, inf)$', right: 'Range of $y = sqrt(x - 3) + 1$: $[1, inf)$', note: 'The 3 moves the graph sideways; only the + 1 lifts it.' },
  },
  'mapping-swap': {
    name: 'Substituted the mapping the wrong way',
    coach: 'To find the image rule, make the original x and y the subject (x = (x′ − h)/b), then substitute. Putting the mapping straight in goes backwards.',
    examiner: 'Answers built from the wrong substitution score no marks for the rule.',
    fix: { wrong: '$(x, y) → (2x + 1, y)$ on $y = x^2$: $y = (2x + 1)^2$', right: '$(x, y) → (2x + 1, y)$ on $y = x^2$: $y = ((x - 1)/2)^2$', note: 'From $x′ = 2x + 1$, the original $x = (x′ - 1)/2$.' },
  },
  'xy-swap': {
    name: 'Swapped the horizontal and vertical changes',
    coach: 'Horizontal changes go inside, with x. Vertical changes go outside, on the whole function.',
    examiner: 'The answer mark goes.',
    fix: { wrong: '2 right, 5 up: $y = (x - 5)^2 + 2$', right: '2 right, 5 up: $y = (x - 2)^2 + 5$', note: 'Inside is sideways, outside is up and down.' },
  },
};

export const slipName = (id: SlipId) => SLIPS[id].name;
