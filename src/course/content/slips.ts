// The slips VCAA examiner reports keep naming for transformations, written once. Each one
// carries the preset Coach feedback (shown instantly, and whenever live AI is off), the
// Examiner's note on what it costs, and a two-line fix used when hints are not working.
import type { SlipId, SlipKind } from './types';

export interface Slip {
  /** Short name, used on Catch the slip and in liner notes. */
  name: string;
  /** Preset Coach feedback: what went wrong and the tell, in one or two sentences. */
  coach: string;
  /** What it costs on the exam. */
  examiner: string;
  /** A tiny worked contrast, wrong then right. */
  fix: { wrong: string; right: string; note: string };
  /** Conceptual, procedural, notation or prerequisite: decides what kind of help comes next. */
  kind?: SlipKind;
  /** The matching misconception id in curriculum.ts. */
  misconception?: string;
  /** For prerequisite slips: the earlier skill (curriculum.ts id) worth revisiting. */
  cause?: string;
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
  // ------------------------------------------------------------ differentiation
  'power-up': {
    name: 'Raised the power instead of lowering it',
    coach: 'The power rule always lowers the index by one: $x^n$ becomes $n x^(n - 1)$. With a negative index that means further from zero: $x^(-2)$ becomes $-2x^(-3)$.',
    examiner: 'The answer mark goes. Reports note this most with negative and fractional powers.',
    fix: { wrong: 'd/dx of $x^(-2)$: $-2x^(-1)$', right: 'd/dx of $x^(-2)$: $-2x^(-3)$', note: '$-2 - 1 = -3$: subtracting one moves a negative index further down.' },
    kind: 'prerequisite', misconception: 'dt-root-form', cause: 'index-laws',
  },
  'power-coefficient': {
    name: 'Lowered the power but lost the coefficient',
    coach: 'The old index comes down in front as a multiplier: $x^n$ becomes $n x^(n - 1)$, not just $x^(n - 1)$.',
    examiner: 'The answer mark goes.',
    fix: { wrong: 'd/dx of $x^5$: $x^4$', right: 'd/dx of $x^5$: $5x^4$', note: 'Bring the 5 down, then lower the power.' },
    kind: 'procedural', misconception: 'dt-root-form',
  },
  'trig-sign': {
    name: 'Wrong sign on a sine or cosine derivative',
    coach: 'Sine differentiates to plus cosine; cosine differentiates to minus sine. Picture $y = cos(x)$ just after $x = 0$: it is going down, so its gradient is negative there.',
    examiner: 'The answer mark goes, and every later step that uses the derivative is affected.',
    fix: { wrong: 'd/dx of $cos(x)$: $sin(x)$', right: 'd/dx of $cos(x)$: $-sin(x)$', note: 'At $x = pi/2$ cosine is falling at its steepest, and $-sin(pi/2) = -1$ agrees.' },
    kind: 'procedural', misconception: 'dt-cos-sign',
  },
  'log-k': {
    name: 'Kept the k in the derivative of log_e(kx)',
    coach: 'By the chain rule, $log_e(kx)$ differentiates to $k/(kx) = 1/x$. The k cancels, because $log_e(kx) = log_e(k) + log_e(x)$ is just $log_e(x)$ shifted up.',
    examiner: 'The answer mark goes.',
    fix: { wrong: 'd/dx of $ln(3x)$: $3/x$', right: 'd/dx of $ln(3x)$: $1/x$', note: '$ln(3x) = ln(3) + ln(x)$, and the constant $ln(3)$ differentiates to 0.' },
    kind: 'conceptual', misconception: 'dt-log-k',
  },
  'exp-power': {
    name: 'Treated e^(kx) like a power of x',
    coach: 'The power rule is for $x^n$, where the base varies. In $e^(kx)$ the base is fixed and the index varies, so $e^(kx)$ differentiates to $k e^(kx)$.',
    examiner: 'No marks for the derivative: this is a different rule, not a slip in the right one.',
    fix: { wrong: 'd/dx of $e^(3x)$: $3x e^(3x - 1)$', right: 'd/dx of $e^(3x)$: $3e^(3x)$', note: 'The exponential keeps its shape: only the inner derivative, 3, comes out in front.' },
    kind: 'conceptual', misconception: 'dt-ekx',
  },
  'omit-inner': {
    name: 'Left out the inner derivative',
    coach: 'With a function inside a function, differentiate the outside, keep the inside, then multiply by the derivative of the inside.',
    examiner: 'Reports name a missing inner derivative as the most common chain rule error. The answer mark goes.',
    fix: { wrong: 'd/dx of $(2x + 1)^5$: $5(2x + 1)^4$', right: 'd/dx of $(2x + 1)^5$: $10(2x + 1)^4$', note: 'The inside, $2x + 1$, changes twice as fast as x, so multiply by 2.' },
    kind: 'procedural', misconception: 'cr-omit-inner',
  },
  'inner-differentiated': {
    name: 'Changed the inside as well as multiplying',
    coach: 'Keep the inner function exactly as it is when you differentiate the outside: $sin(x^2)$ gives $cos(x^2)$ times $2x$, not $cos(2x)$ times $2x$.',
    examiner: 'The answer mark goes.',
    fix: { wrong: 'd/dx of $sin(x^2)$: $2x cos(2x)$', right: 'd/dx of $sin(x^2)$: $2x cos(x^2)$', note: 'The inner derivative appears once, as a multiplier, and nowhere else.' },
    kind: 'conceptual', misconception: 'cr-change-inner', cause: 'composite',
  },
  'product-of-derivatives': {
    name: 'Multiplied the two derivatives',
    coach: 'The derivative of a product is not the product of the derivatives. Use $u′v + uv′$: each factor takes a turn being differentiated while the other waits.',
    examiner: 'No marks: this is not the product rule.',
    fix: { wrong: 'd/dx of $x^2 sin(x)$: $2x cos(x)$', right: 'd/dx of $x^2 sin(x)$: $2x sin(x) + x^2 cos(x)$', note: 'Test it on $x · x = x^2$: multiplying derivatives would give $1 · 1 = 1$, not $2x$.' },
    kind: 'conceptual', misconception: 'pq-product-of-derivs',
  },
  'quotient-order': {
    name: 'Subtracted the quotient rule the wrong way round',
    coach: 'The numerator is $u′v - uv′$: derivative of the top first. Swapping the order flips the sign of the whole answer.',
    examiner: 'The answer mark goes. Because only the sign changes, the error often survives into later parts.',
    fix: { wrong: 'd/dx of $x/(x + 1)$: $-1/(x + 1)^2$', right: 'd/dx of $x/(x + 1)$: $1/(x + 1)^2$', note: 'Check: $x/(x + 1)$ increases for $x > -1$, so the derivative must be positive.' },
    kind: 'procedural', misconception: 'pq-quotient-order',
  },
  'quotient-square': {
    name: 'Forgot to square the denominator',
    coach: 'The quotient rule divides by $v^2$, not $v$.',
    examiner: 'The answer mark goes.',
    fix: { wrong: 'd/dx of $x/(x + 1)$: $1/(x + 1)$', right: 'd/dx of $x/(x + 1)$: $1/(x + 1)^2$', note: 'Write the rule out in full before substituting: $(u′v - uv′)/v^2$.' },
    kind: 'procedural', misconception: 'pq-quotient-order',
  },
  'tangent-gradient-function': {
    name: 'Used the gradient function, not a number',
    coach: 'A tangent is a straight line, so its gradient is one number: $f′(a)$, the derivative evaluated at the point. Leaving x in it makes a curve.',
    examiner: 'No marks for the equation: it is not a line.',
    fix: { wrong: 'Tangent to $y = x^2$ at $x = 1$: $y - 1 = 2x(x - 1)$', right: 'Tangent to $y = x^2$ at $x = 1$: $y - 1 = 2(x - 1)$', note: 'Substitute $x = 1$ into $2x$ first: the gradient is 2.' },
    kind: 'conceptual', misconception: 'tn-gradient-function',
  },
  'tangent-point': {
    name: 'Used the gradient as the y-coordinate',
    coach: 'The tangent passes through $(a, f(a))$, a point on the curve. $f′(a)$ is its gradient, not a coordinate.',
    examiner: 'The method mark may stand; the answer mark goes.',
    fix: { wrong: 'At $x = 1$ on $y = x^3$: through $(1, 3)$', right: 'At $x = 1$ on $y = x^3$: through $(1, 1)$', note: 'The point comes from f; the gradient comes from f′.' },
    kind: 'procedural', misconception: 'tn-point',
  },
  'normal-perpendicular': {
    name: 'Used the wrong gradient for the normal',
    coach: 'Perpendicular gradients multiply to −1, so the normal gradient is $-1/f′(a)$: flip and change sign.',
    examiner: 'The answer mark goes.',
    fix: { wrong: 'Tangent gradient 2: normal gradient $-2$', right: 'Tangent gradient 2: normal gradient $-1/2$', note: '$2 × (-1/2) = -1$.' },
    kind: 'prerequisite', misconception: 'tn-perp', cause: 'coordinate-geometry',
  },
  'normal-reciprocal': {
    name: 'Flipped the gradient but kept its sign',
    coach: 'The normal gradient is the negative reciprocal, $-1/f′(a)$. A reciprocal alone is not perpendicular.',
    examiner: 'The answer mark goes.',
    fix: { wrong: 'Tangent gradient 2: normal gradient $1/2$', right: 'Tangent gradient 2: normal gradient $-1/2$', note: 'Perpendicular gradients have opposite signs.' },
    kind: 'prerequisite', misconception: 'tn-perp', cause: 'coordinate-geometry',
  },
  'tangent-for-normal': {
    name: 'Gave the tangent instead of the normal',
    coach: 'The normal is perpendicular to the tangent at the same point. Find the tangent gradient, then use $-1/f′(a)$.',
    examiner: 'No marks for the equation.',
    fix: { wrong: 'Normal to $y = x^2$ at $(1, 1)$: $y = 2x - 1$', right: 'Normal to $y = x^2$ at $(1, 1)$: $y = -x/2 + 3/2$', note: 'Same point, perpendicular gradient.' },
    kind: 'conceptual', misconception: 'tn-perp',
  },
  // ------------------------------------------------------------ earlier skills
  'composite-order': {
    name: 'Put the functions together the wrong way round',
    coach: '$f(g(x))$ means g acts first, and its whole output goes into f. Read it from the inside out.',
    examiner: 'The answer mark goes, and in calculus it makes the chain rule start from the wrong inside function.',
    fix: { wrong: '$f(x) = sqrt(x)$, $g(x) = x + 9$: $f(g(x)) = sqrt(x) + 9$', right: '$f(x) = sqrt(x)$, $g(x) = x + 9$: $f(g(x)) = sqrt(x + 9)$', note: 'Replace the x in f with all of g(x), in brackets.' },
    kind: 'conceptual', misconception: 'co-order',
  },
  'index-multiply': {
    name: 'Multiplied the indices instead of adding them',
    coach: 'Multiplying powers of the same base adds the indices. Indices only multiply when a power is raised to a power.',
    examiner: 'The answer mark goes, and every derivative built on it is wrong.',
    fix: { wrong: '$x^2 × x^3 = x^6$', right: '$x^2 × x^3 = x^5$', note: 'Count the factors: two x’s and three more make five.' },
    kind: 'conceptual', misconception: 'il-multiply-powers',
  },
  'line-point-sign': {
    name: 'Lost a sign putting the point into the line',
    coach: 'The line through $(h, k)$ with gradient m is $y - k = m(x - h)$: subtract each coordinate, sign and all.',
    examiner: 'The answer mark goes. Substituting the point back in takes seconds and catches it.',
    fix: { wrong: 'Through $(2, 1)$, gradient 3: $y = 3(x + 2) + 1$', right: 'Through $(2, 1)$, gradient 3: $y = 3(x - 2) + 1$', note: 'At $x = 2$ the right line gives 1. The wrong one gives 13.' },
    kind: 'procedural',
  },
  'exact-sign': {
    name: 'Right size, wrong sign for the quadrant',
    coach: 'The special triangles give the size. The quadrant gives the sign: cosine is the x-coordinate on the unit circle, sine is the y-coordinate, and tangent is y over x.',
    examiner: 'The answer mark goes.',
    fix: { wrong: '$cos(2pi/3) = 1/2$', right: '$cos(2pi/3) = -1/2$', note: '$2pi/3$ is in the second quadrant, left of the y-axis, so its x-coordinate is negative.' },
    kind: 'conceptual', misconception: 'ev-sign',
  },
  'exact-swap': {
    name: 'Swapped the sine and cosine values',
    coach: 'At $pi/6$ the point on the unit circle is wide and low, so cosine is the larger one. At $pi/3$ it is narrow and high, so sine is.',
    examiner: 'The answer mark goes.',
    fix: { wrong: '$sin(pi/6) = sqrt(3)/2$', right: '$sin(pi/6) = 1/2$', note: 'A small angle has a small sine.' },
    kind: 'procedural', misconception: 'ev-swap',
  },
  'log-divide': {
    name: 'Divided inside the logarithm',
    coach: 'Take the logarithm of both sides first, then divide the whole logarithm: $kx = ln(a)$ gives $x = ln(a)/k$.',
    examiner: 'The answer mark goes.',
    fix: { wrong: '$e^(2x) = 6$: $x = ln(3)$', right: '$e^(2x) = 6$: $x = ln(6)/2$', note: 'The 2 multiplies x, not the 6.' },
    kind: 'procedural',
  },
  'log-add': {
    name: 'Added inside the logarithm',
    coach: 'Adding logarithms multiplies what is inside: $ln(a) + ln(b) = ln(ab)$. A number in front becomes a power.',
    examiner: 'The answer mark goes. Reports name this in most years.',
    fix: { wrong: '$ln(2) + ln(3) = ln(5)$', right: '$ln(2) + ln(3) = ln(6)$', note: 'Logarithms are indices, and multiplying numbers adds their indices.' },
    kind: 'conceptual', misconception: 'll-log-sum',
  },
  'square-binomial': {
    name: 'Lost the middle term when squaring',
    coach: 'Squaring a bracket means multiplying it by itself, so the cross term appears twice: $(a + b)^2 = a^2 + 2ab + b^2$.',
    examiner: 'The answer mark goes, and it usually spoils everything after it.',
    fix: { wrong: '$(x + 3)^2 = x^2 + 9$', right: '$(x + 3)^2 = x^2 + 6x + 9$', note: 'Try $x = 1$: $4^2 = 16$, but $1 + 9 = 10$.' },
    kind: 'conceptual', misconception: 'ab-square-binomial',
  },
  'domain-sign': {
    name: 'Solved the inside inequality the wrong way',
    coach: 'Set what is inside the root to be at least zero (or, inside a logarithm, more than zero), then solve. Dividing by a negative turns the inequality around.',
    examiner: 'The answer mark goes. Test one x-value from your interval in the function.',
    fix: { wrong: 'Domain of $ln(2 - x)$: $(2, inf)$', right: 'Domain of $ln(2 - x)$: $(-inf, 2)$', note: 'Try $x = 3$: $ln(-1)$ does not exist.' },
    kind: 'procedural', misconception: 'dr-log-domain',
  },
  'constant-kept': {
    name: 'Kept the constant when differentiating',
    coach: 'A constant only moves the graph up or down, so it adds nothing to the gradient. Its derivative is 0.',
    examiner: 'The answer mark goes.',
    fix: { wrong: 'd/dx of $x^2 + 5$: $2x + 5$', right: 'd/dx of $x^2 + 5$: $2x$', note: '$y = x^2$ and $y = x^2 + 5$ have the same steepness at every x.' },
    kind: 'conceptual', misconception: 'pd-constant',
  },
};

const TRANSFORM_KINDS: Partial<Record<SlipId, SlipKind>> = {
  'dilation-axis': 'conceptual', 'dilation-reciprocal': 'conceptual', 'reflection-axis': 'conceptual', order: 'conceptual',
  'mapping-swap': 'conceptual', 'xy-swap': 'conceptual', 'range-endpoint': 'conceptual', 'range-direction': 'conceptual',
  'point-brackets': 'notation', 'interval-brackets': 'notation', 'interval-order': 'notation', 'infinity-bracket': 'notation',
  'dropped-brackets': 'notation',
};

export const slipName = (id: SlipId) => SLIPS[id].name;
export const slipKind = (id: SlipId): SlipKind => SLIPS[id].kind ?? TRANSFORM_KINDS[id] ?? 'procedural';

/** Plain words for each kind, for feedback that says what sort of mistake it was. */
export const KIND_WORDS: Record<SlipKind, string> = {
  conceptual: 'An idea to rethink',
  procedural: 'A step to tighten',
  notation: 'A notation mark',
  prerequisite: 'Earlier skill to refresh',
};
