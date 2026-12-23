// The Cadence curriculum skill graph for VCE Mathematical Methods Units 3 and 4.
//
// One skill per track of every record in courseMap.ts (with the Differentiation record
// rebuilt as four tracks), plus the Units 1 and 2 skills the course leans on. Each skill
// carries measurable objectives, the misconceptions examiners keep reporting, and its
// prerequisites, so the app can diagnose a slip back to the weak skill that caused it.
//
// Aligned from memory to the VCAA VCE Mathematics Study Design (2023, v1.1 2025),
// Mathematical Methods Units 3 and 4. The VCAA site could not be fetched when this was
// written: skills marked `verify: true` should be checked against the study design.
// Human-readable summary: docs/methods/CURRICULUM.md.

export type AreaOfStudy = 'functions' | 'algebra' | 'calculus' | 'probability';
export type MisconceptionKind = 'conceptual' | 'procedural' | 'notation' | 'prerequisite';
export interface Misconception {
  id: string;
  text: string;
  kind: MisconceptionKind;
  /** skill whose weakness usually causes it, if a prerequisite */
  cause?: string;
}
export interface CurriculumSkill {
  id: string;
  title: string;
  record: string | null;
  track?: string;
  unit: '1/2' | '3/4';
  area: AreaOfStudy;
  objectives: string[];
  concepts: string[];
  procedures: string[];
  misconceptions: Misconception[];
  prerequisites: string[];
  related: string[];
  assessment: string[];
  technology: 'free' | 'cas' | 'both';
  examWeight: 'high' | 'medium' | 'low';
  verify?: boolean;
}

function mc(id: string, kind: MisconceptionKind, text: string, cause?: string): Misconception {
  return cause ? { id, kind, text, cause } : { id, kind, text };
}

// ---------------------------------------------------------------------------------------
// Units 1 and 2 prerequisite skills (record: null)
// ---------------------------------------------------------------------------------------

const UNITS_12: CurriculumSkill[] = [
  {
    id: 'algebra-basics',
    title: 'Expanding, factorising and algebraic fractions',
    record: null, unit: '1/2', area: 'algebra',
    objectives: [
      'Students can expand and factorise expressions, including difference of two squares and perfect squares.',
      'Students can simplify algebraic fractions by factorising and cancelling common factors.',
    ],
    concepts: ['Factorising undoes expanding', 'Only common factors (not terms) cancel in a fraction'],
    procedures: ['Take out a common factor', 'Factorise monic and non-monic quadratic trinomials', 'Add fractions over a common denominator'],
    misconceptions: [
      mc('ab-cancel-terms', 'procedural', 'Cancels a term rather than a factor, e.g. simplifies (x + 6)/3 to x + 2.'),
      mc('ab-square-binomial', 'procedural', 'Expands (a + b)^2 as a^2 + b^2, dropping the 2ab term.'),
      mc('ab-sign-bracket', 'procedural', 'Loses a sign when subtracting a bracket: a - (b - c) written as a - b - c.'),
    ],
    prerequisites: [], related: ['quadratics', 'polynomial-basics'],
    assessment: ['Factorises fully (no common factor left) and checks by expanding'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'linear-equations',
    title: 'Linear equations, inequalities and literal equations',
    record: null, unit: '1/2', area: 'algebra',
    objectives: [
      'Students can solve linear equations and inequalities, reversing the inequality when multiplying or dividing by a negative.',
      'Students can rearrange a formula to make a given pronumeral the subject.',
    ],
    concepts: ['Equivalent equations', 'Inequality direction under negative scaling'],
    procedures: ['Inverse operations on both sides', 'Transposing literal equations'],
    misconceptions: [
      mc('le-flip', 'procedural', 'Does not reverse the inequality sign after dividing both sides by a negative number.'),
      mc('le-partial-divide', 'procedural', 'Divides only one term by a coefficient, e.g. 2x + 4 = 10 becomes x + 4 = 5.'),
    ],
    prerequisites: ['algebra-basics'], related: ['coordinate-geometry'],
    assessment: ['Solves and rearranges with every step reversible and inequality direction correct'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'coordinate-geometry',
    title: 'Straight lines, gradient and coordinate geometry',
    record: null, unit: '1/2', area: 'functions',
    objectives: [
      'Students can find the gradient and equation of a line from two points or a point and a gradient.',
      'Students can use m1 * m2 = -1 for perpendicular lines and equal gradients for parallel lines.',
      'Students can find distance and midpoint between two points.',
    ],
    concepts: ['Gradient as rise over run, a constant rate of change', 'Perpendicular gradients are negative reciprocals'],
    procedures: ['y - y1 = m(x - x1)', 'Distance and midpoint formulas'],
    misconceptions: [
      mc('cg-run-rise', 'procedural', 'Computes gradient as change in x over change in y.'),
      mc('cg-perp-sign', 'procedural', 'Takes the reciprocal but not the negative for a perpendicular gradient (gives 1/m).'),
      mc('cg-vertical', 'conceptual', 'Writes a vertical line as y = c or claims its gradient is 0.'),
    ],
    prerequisites: ['linear-equations'], related: ['rates-of-change'],
    assessment: ['Writes the equation of a line through a point with a parallel or perpendicular condition'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'simultaneous-linear',
    title: 'Simultaneous linear equations',
    record: null, unit: '1/2', area: 'algebra',
    objectives: [
      'Students can solve a pair of linear equations by substitution or elimination.',
      'Students can interpret the solution as the intersection point of two lines.',
    ],
    concepts: ['A solution satisfies both equations at once', 'Parallel distinct lines have no intersection'],
    procedures: ['Elimination', 'Substitution'],
    misconceptions: [
      mc('sl-one-value', 'conceptual', 'Finds x and stops, without finding the corresponding y value.'),
      mc('sl-eliminate-sign', 'procedural', 'Adds equations when the coefficients have the same sign (so nothing is eliminated).'),
    ],
    prerequisites: ['linear-equations'], related: ['coordinate-geometry'],
    assessment: ['Solves and verifies by substitution into both equations'],
    technology: 'both', examWeight: 'medium',
  },
  {
    id: 'quadratics',
    title: 'Quadratic equations and graphs',
    record: null, unit: '1/2', area: 'algebra',
    objectives: [
      'Students can solve quadratic equations by factorising, completing the square and the quadratic formula.',
      'Students can use the discriminant to decide the number of real solutions.',
      'Students can sketch a parabola showing intercepts and turning point.',
    ],
    concepts: ['Discriminant b^2 - 4ac decides 0, 1 or 2 real roots', 'Turning point form y = a(x - h)^2 + k', 'Axis of symmetry x = -b/(2a)'],
    procedures: ['Null factor law', 'Completing the square', 'Quadratic formula'],
    misconceptions: [
      mc('q-divide-x', 'procedural', 'Divides both sides of x^2 = 3x by x and loses the solution x = 0.'),
      mc('q-nfl-nonzero', 'conceptual', 'Applies the null factor law to a product equal to a non-zero number, e.g. (x - 1)(x - 2) = 6 gives x = 7 or x = 8.'),
      mc('q-tp-sign', 'procedural', 'Reads the turning point of y = (x + 3)^2 - 1 as (3, -1).'),
    ],
    prerequisites: ['algebra-basics'], related: ['polynomial-basics', 'function-notation'],
    assessment: ['Chooses an efficient method and gives exact solutions', 'States the discriminant condition for a given number of solutions'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'function-notation',
    title: 'Relations, functions and function notation',
    record: null, unit: '1/2', area: 'functions',
    objectives: [
      'Students can decide whether a relation is a function using the vertical line test.',
      'Students can evaluate f(a), f(a + h) and solve f(x) = k.',
      'Students can write sets of numbers in interval notation.',
    ],
    concepts: ['A function assigns exactly one output to each input', 'f: D -> R, f(x) = rule as the full specification', 'One-to-one versus many-to-one'],
    procedures: ['Substitution into function rules', 'Interval and set notation'],
    misconceptions: [
      mc('fn-multiply', 'notation', 'Reads f(x + h) as f(x) + h or as f times (x + h).'),
      mc('fn-interval-ends', 'notation', 'Uses round brackets on an included endpoint or square brackets on infinity.'),
    ],
    prerequisites: ['algebra-basics'], related: ['coordinate-geometry'],
    assessment: ['Evaluates and solves with function notation; writes domains in correct interval notation'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'index-laws',
    title: 'Index laws and rational exponents',
    record: null, unit: '1/2', area: 'algebra',
    objectives: [
      'Students can simplify expressions with integer and rational indices.',
      'Students can convert between surd and index form, e.g. 1/sqrt(x) = x^(-1/2).',
    ],
    concepts: ['a^m a^n = a^(m+n), (a^m)^n = a^(mn), a^0 = 1, a^(-n) = 1/a^n', 'a^(p/q) is the qth root of a^p'],
    procedures: ['Rewrite roots and reciprocals as powers before differentiating or integrating'],
    misconceptions: [
      mc('il-multiply-powers', 'procedural', 'Multiplies indices when multiplying like bases: x^2 * x^3 = x^6.'),
      mc('il-negative-base', 'conceptual', 'Treats a negative index as a negative number: 2^(-3) = -8.'),
      mc('il-sum-power', 'procedural', 'Distributes a power over a sum: (x + y)^2 = x^2 + y^2, or sqrt(x + 9) = sqrt(x) + 3.'),
    ],
    prerequisites: ['algebra-basics'], related: ['power-functions', 'exponential-log-intro'],
    assessment: ['Writes expressions in the form ax^n ready for calculus'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'polynomial-basics',
    title: 'Polynomials and cubic graphs',
    record: null, unit: '1/2', area: 'algebra',
    objectives: [
      'Students can add, subtract and multiply polynomials and identify degree and leading coefficient.',
      'Students can sketch a factorised cubic showing intercepts and end behaviour.',
    ],
    concepts: ['Degree and leading term determine end behaviour', 'Roots of P(x) = 0 are x-intercepts'],
    procedures: ['Expanding products of polynomials', 'Sketching from factored form'],
    misconceptions: [
      mc('pb-end-behaviour', 'conceptual', 'Draws a negative cubic rising to the right (ignores the sign of the leading coefficient).'),
      mc('pb-intercept-sign', 'procedural', 'Reads the x-intercepts of y = (x + 2)(x - 1)^2 as x = 2 and x = -1.'),
    ],
    prerequisites: ['quadratics'], related: ['function-notation'],
    assessment: ['Sketches a cubic with correct intercepts and shape'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'power-functions',
    title: 'Power functions: hyperbola, truncus and square root',
    record: null, unit: '1/2', area: 'functions',
    objectives: [
      'Students can sketch y = 1/x, y = 1/x^2, y = sqrt(x) and simple translations, with asymptotes and endpoints.',
      'Students can state the maximal domain and range of these functions.',
    ],
    concepts: ['Asymptotes as values the graph approaches but does not reach', 'x^n shape depends on whether n is positive, negative, odd, even or fractional'],
    procedures: ['Locate asymptotes from the rule', 'Find the maximal domain'],
    misconceptions: [
      mc('pf-truncus-shape', 'conceptual', 'Draws y = 1/x^2 with a branch below the x-axis (confuses it with the hyperbola).'),
      mc('pf-asymptote-cross', 'conceptual', 'Believes a graph can never cross any asymptote, including horizontal ones far from the origin.'),
    ],
    prerequisites: ['function-notation', 'index-laws'], related: ['quadratics'],
    assessment: ['Sketches with labelled asymptotes and states domain and range'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'exponential-log-intro',
    title: 'Exponential functions and the logarithm as an index',
    record: null, unit: '1/2', area: 'algebra',
    objectives: [
      'Students can convert between a^x = y and log_a(y) = x.',
      'Students can evaluate simple logarithms exactly, e.g. log_2(8) = 3.',
    ],
    concepts: ['A logarithm is an index', 'log_e is the inverse of e^x'],
    procedures: ['Switch between index and log form'],
    misconceptions: [
      mc('el-log-divide', 'notation', 'Treats log_2(8) as 8/2 or as log times 8.'),
      mc('el-log-negative', 'conceptual', 'Accepts log of zero or a negative number as a real value.'),
    ],
    prerequisites: ['index-laws'], related: ['power-functions'],
    assessment: ['Converts and evaluates logs without a calculator'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'trig-ratios',
    title: 'Trigonometric ratios, radians and the unit circle',
    record: null, unit: '1/2', area: 'functions',
    objectives: [
      'Students can convert between degrees and radians.',
      'Students can define sine and cosine as coordinates on the unit circle and tangent as their ratio.',
    ],
    concepts: ['pi radians = 180 degrees', '(cos t, sin t) on the unit circle', 'tan t = sin t / cos t', 'sin^2 t + cos^2 t = 1'],
    procedures: ['Radian conversion', 'Right-angled triangle ratios'],
    misconceptions: [
      mc('tr-degree-mode', 'procedural', 'Works in degrees (or with the calculator in degree mode) when the question is in radians.'),
      mc('tr-swap', 'conceptual', 'Associates sine with the x-coordinate and cosine with the y-coordinate.'),
    ],
    prerequisites: ['coordinate-geometry'], related: [],
    assessment: ['Locates any angle on the unit circle and reads the signs of sin, cos and tan'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'rates-of-change',
    title: 'Average and instantaneous rates of change',
    record: null, unit: '1/2', area: 'calculus',
    objectives: [
      'Students can calculate an average rate of change as the gradient of a secant over an interval.',
      'Students can estimate an instantaneous rate of change from a graph or a shrinking interval.',
    ],
    concepts: ['Average rate = (f(b) - f(a))/(b - a)', 'Instantaneous rate as the limit of average rates', 'Units of a rate'],
    procedures: ['Secant gradients', 'Tangent drawing and estimation'],
    misconceptions: [
      mc('rc-average-of-rates', 'conceptual', 'Averages the two endpoint gradients (or the two function values) instead of using (f(b) - f(a))/(b - a).', 'coordinate-geometry'),
      mc('rc-units', 'notation', 'Gives a rate without units or with the units inverted.'),
    ],
    prerequisites: ['coordinate-geometry', 'function-notation'], related: ['first-principles'],
    assessment: ['Distinguishes average from instantaneous rate in context, with units'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'first-principles',
    title: 'The derivative from first principles',
    record: null, unit: '1/2', area: 'calculus',
    objectives: [
      'Students can state f\'(x) = lim (h -> 0) of (f(x + h) - f(x))/h.',
      'Students can use the definition to differentiate simple polynomials.',
    ],
    concepts: ['Derivative as the limit of secant gradients', 'Differentiability needs a unique tangent (no corner, cusp or break)'],
    procedures: ['Expand f(x + h), cancel, factor out h, then let h -> 0'],
    misconceptions: [
      mc('fp-sub-h-zero', 'procedural', 'Substitutes h = 0 before cancelling the h in the denominator, giving 0/0.'),
      mc('fp-expand', 'prerequisite', 'Writes f(x + h) as f(x) + h when expanding.', 'function-notation'),
    ],
    prerequisites: ['rates-of-change', 'algebra-basics'], related: ['polynomial-derivatives'],
    assessment: ['Completes a first-principles derivation with correct limit notation'],
    technology: 'free', examWeight: 'low',
  },
  {
    id: 'polynomial-derivatives',
    title: 'Differentiating polynomials',
    record: null, unit: '1/2', area: 'calculus',
    objectives: [
      'Students can differentiate polynomials term by term using d/dx(x^n) = n x^(n-1).',
      'Students can find the gradient of a curve at a point and where the gradient takes a given value.',
    ],
    concepts: ['The derivative is the gradient function', 'Derivative of a constant is 0'],
    procedures: ['Power rule with linearity', 'Evaluate f\'(a)'],
    misconceptions: [
      mc('pd-constant', 'procedural', 'Differentiates a constant term to itself, or a linear term 5x to 5x.'),
      mc('pd-product-terms', 'procedural', 'Differentiates a product of brackets factor by factor without expanding.'),
    ],
    prerequisites: ['first-principles', 'index-laws'], related: ['coordinate-geometry'],
    assessment: ['Differentiates and interprets f\'(a) as a gradient'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'antidifferentiation-intro',
    title: 'Antidifferentiating polynomials',
    record: null, unit: '1/2', area: 'calculus',
    objectives: [
      'Students can find antiderivatives of polynomials, including the constant of integration.',
      'Students can use a known point to find the constant.',
    ],
    concepts: ['Antidifferentiation reverses differentiation', 'A family of antiderivatives differing by a constant'],
    procedures: ['Raise the power by one and divide by the new power'],
    misconceptions: [
      mc('ai-no-c', 'notation', 'Omits + c in an indefinite antiderivative, then cannot use a given point.'),
      mc('ai-multiply-power', 'procedural', 'Multiplies by the new power instead of dividing: antiderivative of x^2 as 3x^3.'),
    ],
    prerequisites: ['polynomial-derivatives'], related: [],
    assessment: ['Finds a specific antiderivative from a given point'],
    technology: 'free', examWeight: 'low',
  },
  {
    id: 'probability-basics',
    title: 'Probability rules, Venn diagrams and tables',
    record: null, unit: '1/2', area: 'probability',
    objectives: [
      'Students can use the addition rule and complements to find probabilities.',
      'Students can represent events with Venn diagrams, two-way tables and Karnaugh maps.',
    ],
    concepts: ['Pr(A u B) = Pr(A) + Pr(B) - Pr(A n B)', 'Pr(A\') = 1 - Pr(A)', 'Mutually exclusive means Pr(A n B) = 0'],
    procedures: ['Complete a probability table from partial information'],
    misconceptions: [
      mc('pr-double-count', 'procedural', 'Adds Pr(A) and Pr(B) for events that overlap, so the intersection is counted twice.'),
      mc('pr-exclusive-independent', 'conceptual', 'Treats mutually exclusive and independent as the same thing.'),
    ],
    prerequisites: [], related: [],
    assessment: ['Completes a table or Venn diagram consistent with all given information'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'conditional-independence-12',
    title: 'Conditional probability, independence and tree diagrams',
    record: null, unit: '1/2', area: 'probability',
    objectives: [
      'Students can calculate Pr(A | B) = Pr(A n B)/Pr(B).',
      'Students can test for independence using Pr(A n B) = Pr(A) Pr(B).',
      'Students can use tree diagrams and the law of total probability.',
    ],
    concepts: ['Conditioning restricts the sample space', 'Independence: knowing B does not change Pr(A)'],
    procedures: ['Multiply along branches, add across branches'],
    misconceptions: [
      mc('ci-reverse', 'conceptual', 'Confuses Pr(A | B) with Pr(B | A).'),
      mc('ci-denominator', 'procedural', 'Divides by Pr(A) instead of Pr(B) when finding Pr(A | B).'),
    ],
    prerequisites: ['probability-basics'], related: ['counting'],
    assessment: ['Sets up and evaluates conditional probabilities from trees and tables'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'counting',
    title: 'Combinations and Pascal\'s triangle',
    record: null, unit: '1/2', area: 'probability',
    objectives: [
      'Students can evaluate nCr by formula and by Pascal\'s triangle.',
      'Students can decide when order matters in a selection.',
    ],
    concepts: ['nCr = n!/(r!(n - r)!)', 'nCr = nC(n - r)'],
    procedures: ['Count selections with and without restrictions'],
    misconceptions: [
      mc('ct-order', 'conceptual', 'Uses arrangements (order matters) when counting unordered selections.'),
      mc('ct-arith', 'procedural', 'Forgets to divide by r! when evaluating nCr by hand.'),
    ],
    prerequisites: ['probability-basics'], related: [],
    assessment: ['Evaluates small nCr exactly without technology'],
    technology: 'free', examWeight: 'low',
  },
];

// ---------------------------------------------------------------------------------------
// Units 3 and 4 skills, one per track
// ---------------------------------------------------------------------------------------

const UNITS_34: CurriculumSkill[] = [
  // ---- Record 1: Functions toolkit --------------------------------------------------
  {
    id: 'domain-range',
    title: 'Domain, range and function notation',
    record: 'functions', track: 'Domain, range and function notation', unit: '3/4', area: 'functions',
    objectives: [
      'Students can state the maximal (implied) domain of polynomial, power, exponential, logarithmic and circular functions and combinations of them.',
      'Students can find the range of a function over a restricted domain, using turning points and endpoints.',
      'Students can write functions in full f: D -> R notation.',
    ],
    concepts: ['A function is defined by its rule and its domain', 'Range comes from the graph over the domain, not just endpoint values'],
    procedures: ['Exclude values giving division by zero, even roots of negatives or logs of non-positives', 'Sketch to find range'],
    misconceptions: [
      mc('dr-endpoints-only', 'conceptual', 'Finds the range of f(x) = x^2 on [-1, 2] as [1, 4] by evaluating only the endpoints.'),
      mc('dr-log-domain', 'prerequisite', 'Gives the maximal domain of log_e(2 - x) as (2, inf) (solves the inequality in the wrong direction).', 'linear-equations'),
      mc('dr-closed-open', 'notation', 'Uses a closed bracket at an asymptote value in the range.', 'function-notation'),
    ],
    prerequisites: ['function-notation', 'power-functions', 'quadratics'], related: ['composite', 'log-graphs'],
    assessment: ['States maximal domain and range in interval notation for a combination of functions'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'composite',
    title: 'Composite functions',
    record: 'functions', track: 'Composite functions', unit: '3/4', area: 'functions',
    objectives: [
      'Students can form f(g(x)) and state when it exists: the range of g must be a subset of the domain of f.',
      'Students can state the domain of f o g (equal to the domain of g) and find its range.',
      'Students can restrict the domain of g so a composite is defined.',
    ],
    concepts: ['f o g means apply g first', 'Existence condition ran g subset of dom f', 'f o g and g o f are generally different'],
    procedures: ['Substitute g(x) into f', 'Compare range and domain intervals'],
    misconceptions: [
      mc('co-order', 'notation', 'Applies f first when forming f(g(x)).'),
      mc('co-domain-check', 'conceptual', 'Checks dom g against ran f (the wrong pair) when deciding whether f o g exists.'),
      mc('co-range', 'conceptual', 'Assumes ran(f o g) equals ran f without restricting f to the range of g.', 'domain-range'),
    ],
    prerequisites: ['domain-range'], related: ['chain-rule', 'inverse'],
    assessment: ['Justifies existence of a composite with a range-domain statement and gives its domain'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'inverse',
    title: 'Inverse functions',
    record: 'functions', track: 'Inverse functions', unit: '3/4', area: 'functions',
    objectives: [
      'Students can explain that only a one-to-one function has an inverse function, and restrict a domain to make one.',
      'Students can find the rule of f^(-1), with dom f^(-1) = ran f and ran f^(-1) = dom f.',
      'Students can sketch f^(-1) by reflecting in y = x and find intersections of f and f^(-1).',
    ],
    concepts: ['Inverse swaps inputs and outputs', 'f(f^(-1)(x)) = x on dom f^(-1)', 'f^(-1)(x) is not 1/f(x)'],
    procedures: ['Swap x and y and solve for y', 'Choose the correct branch of a square root using the range'],
    misconceptions: [
      mc('in-reciprocal', 'notation', 'Interprets f^(-1)(x) as 1/f(x).'),
      mc('in-branch', 'procedural', 'Keeps the plus-or-minus when solving for y and does not choose the branch from ran f^(-1).'),
      mc('in-yx-always', 'conceptual', 'Finds intersections of f and f^(-1) only by solving f(x) = x, which can miss points when f is decreasing.'),
      mc('in-domain', 'conceptual', 'Gives the domain of f^(-1) from its rule alone instead of the range of f.', 'domain-range'),
    ],
    prerequisites: ['domain-range', 'composite'], related: ['log-graphs', 'dilations'],
    assessment: ['Gives the inverse in full function notation with correct domain'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'algebra-of-functions',
    title: 'Sums, products and piecewise functions',
    record: 'functions', track: 'Sums, products and piecewise functions', unit: '3/4', area: 'functions',
    objectives: [
      'Students can form f + g, f - g and f g with domain dom f n dom g.',
      'Students can sketch a sum of functions by addition of ordinates.',
      'Students can define and sketch hybrid (piecewise) functions and find parameters that make them continuous.',
    ],
    concepts: ['Combined functions exist only where both do', 'Continuity at a join: both pieces give the same value there'],
    procedures: ['Addition of ordinates', 'Equate pieces at a boundary to solve for a parameter'],
    misconceptions: [
      mc('af-union', 'conceptual', 'Uses the union instead of the intersection of the domains for f + g.'),
      mc('af-endpoints', 'notation', 'Includes a boundary point in both pieces of a hybrid function, or in neither.'),
    ],
    prerequisites: ['domain-range'], related: ['piecewise-densities', 'derivative-graphs'],
    assessment: ['Sketches a hybrid function with open and closed endpoints shown correctly'],
    technology: 'both', examWeight: 'medium',
  },
  {
    id: 'parameter-systems',
    title: 'Simultaneous equations with a parameter',
    record: 'functions', track: 'Simultaneous equations with a parameter', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can find values of a parameter for which a system of two (or three) linear equations has a unique solution, no solution or infinitely many solutions.',
      'Students can interpret each case geometrically (intersecting, parallel or coincident lines).',
    ],
    concepts: ['Unique solution when gradients differ (determinant non-zero)', 'No solution: parallel and distinct; infinitely many: same line'],
    procedures: ['Set gradients equal (or determinant to zero), then test the intercepts', 'Use CAS for three-variable systems'],
    misconceptions: [
      mc('ps-stop-at-gradient', 'conceptual', 'Sets gradients equal and declares "no solution" without checking whether the lines coincide.'),
      mc('ps-unique-set', 'notation', 'Gives the unique-solution case as the single excluded value, e.g. "k = 2" instead of "k in R \\ {2, -2}".'),
    ],
    prerequisites: ['simultaneous-linear', 'linear-equations'], related: ['polynomial-parameters'],
    assessment: ['Classifies all parameter values into the three cases with justification'],
    technology: 'both', examWeight: 'medium',
  },
  {
    id: 'functional-equations',
    title: 'Functional equations',
    record: 'functions', track: 'Functional equations', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can verify whether a given function satisfies a functional equation such as f(x + y) = f(x) f(y) or f(xy) = f(x) + f(y).',
      'Students can produce a counterexample to show a property fails.',
    ],
    concepts: ['A functional equation must hold for all values in the domain', 'Exponential and log functions are characterised by such properties'],
    procedures: ['Evaluate each side separately and compare', 'Choose simple test values for a counterexample'],
    misconceptions: [
      mc('fe-one-value', 'conceptual', 'Checks a single numerical case and claims the equation holds for all x and y.'),
      mc('fe-distribute', 'prerequisite', 'Assumes f(x + y) = f(x) + f(y) for every f, e.g. (x + y)^2 = x^2 + y^2.', 'index-laws'),
    ],
    prerequisites: ['domain-range', 'index-laws'], related: ['index-log-laws'],
    assessment: ['Shows both sides are equal in general, or gives a counterexample'],
    technology: 'free', examWeight: 'low', verify: true,
  },

  // ---- Record 2: Transformations ------------------------------------------------------
  {
    id: 'translations',
    title: 'Translations',
    record: 'transformations', track: 'Translations', unit: '3/4', area: 'functions',
    objectives: [
      'Students can apply y = f(x - h) + k as a translation of h units in the positive x direction and k units in the positive y direction.',
      'Students can map points and asymptotes under a translation.',
    ],
    concepts: ['Replacing x by x - h moves the graph h to the right', 'Mapping (x, y) -> (x + h, y + k)'],
    procedures: ['Write the image rule', 'Track key points and asymptotes'],
    misconceptions: [
      mc('tl-sign', 'procedural', 'Translates y = f(x + 3) three units to the right.'),
      mc('tl-outside-inside', 'conceptual', 'Confuses adding inside the function (horizontal) with adding outside (vertical).'),
    ],
    prerequisites: ['domain-range'], related: ['exponential-graphs', 'sin-cos-graphs'],
    assessment: ['Writes the image rule and the mapping for a translation'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'dilations',
    title: 'Dilations and reflections',
    record: 'transformations', track: 'Dilations and reflections', unit: '3/4', area: 'functions',
    objectives: [
      'Students can apply a dilation of factor a from the x-axis (y = a f(x)) and of factor b from the y-axis (y = f(x/b)).',
      'Students can apply reflections in the x-axis (y = -f(x)) and y-axis (y = f(-x)).',
    ],
    concepts: ['A dilation from the y-axis stretches parallel to the x-axis', 'Mapping (x, y) -> (bx, y) for factor b from the y-axis'],
    procedures: ['Replace x by x/b for a horizontal dilation', 'Reflect key points'],
    misconceptions: [
      mc('dl-factor-inverse', 'procedural', 'Writes y = f(3x) for a dilation of factor 3 from the y-axis (should be f(x/3)).'),
      mc('dl-axis-language', 'conceptual', 'Confuses "from the x-axis" (vertical stretch) with "parallel to the x-axis" (horizontal stretch).'),
      mc('dl-asymptote', 'procedural', 'Moves a horizontal asymptote under a dilation from the y-axis.'),
    ],
    prerequisites: ['domain-range'], related: ['translations', 'sin-cos-graphs'],
    assessment: ['States a dilation using the "factor ... from the ... axis" convention and gives its mapping'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'combining',
    title: 'Combining transformations',
    record: 'transformations', track: 'Combining transformations', unit: '3/4', area: 'functions',
    objectives: [
      'Students can apply a sequence of transformations in a given order and write the image rule.',
      'Students can use the mapping (x, y) -> (x\', y\') to find the image of a curve by substitution.',
    ],
    concepts: ['Order matters when a dilation and a translation act in the same direction', 'Transformations of the plane act on every point'],
    procedures: ['Write x\' and y\' in terms of x and y, rearrange for x and y, substitute into the original rule'],
    misconceptions: [
      mc('cb-order', 'conceptual', 'Applies the steps in the wrong order, e.g. translates then dilates when the question dilates first.'),
      mc('cb-bracket', 'procedural', 'Writes f(2x - 1) for "dilate by 1/2 from the y-axis then translate 1 right" (should be f(2(x - 1)) = f(2x - 2)).'),
    ],
    prerequisites: ['translations', 'dilations'], related: ['backwards'],
    assessment: ['Produces the image rule from a described sequence by mapping substitution'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'backwards',
    title: 'Reading a rule backwards',
    record: 'transformations', track: 'Reading a rule backwards', unit: '3/4', area: 'functions',
    objectives: [
      'Students can describe a sequence of transformations that maps y = f(x) onto a given image such as y = a f(b(x - h)) + k.',
      'Students can find the sequence that maps an image back to the original.',
    ],
    concepts: ['Factorise the coefficient of x inside before reading the horizontal translation', 'Sequences are not unique'],
    procedures: ['Factor out b inside the function', 'Undo transformations in reverse order with inverse operations'],
    misconceptions: [
      mc('bw-factorise', 'procedural', 'Reads y = f(3x - 6) as a translation of 6 right (does not factor to f(3(x - 2))).'),
      mc('bw-reverse-order', 'conceptual', 'Reverses a sequence but keeps the original order of steps.', 'combining'),
    ],
    prerequisites: ['combining'], related: ['inverse'],
    assessment: ['Gives a complete, correctly ordered sequence that is verified by mapping one point'],
    technology: 'both', examWeight: 'high',
  },

  // ---- Record 3: Polynomials ------------------------------------------------------------
  {
    id: 'factor-theorem',
    title: 'Division and the factor theorem',
    record: 'polynomials', track: 'Division and the factor theorem', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can divide a polynomial by a linear factor and state quotient and remainder.',
      'Students can use the remainder and factor theorems: P(a) is the remainder on division by (x - a), and P(a) = 0 exactly when (x - a) is a factor.',
      'Students can fully factorise cubics and quartics.',
    ],
    concepts: ['P(x) = (x - a)Q(x) + P(a)', 'Rational root candidates come from factors of the constant term (over the leading coefficient)'],
    procedures: ['Long or synthetic division', 'Test candidates, then factorise the quotient'],
    misconceptions: [
      mc('ft-sign', 'procedural', 'Tests P(-2) to check whether (x - 2) is a factor.'),
      mc('ft-partial', 'procedural', 'Stops after one linear factor and leaves a factorisable quadratic quotient.', 'quadratics'),
    ],
    prerequisites: ['polynomial-basics', 'algebra-basics'], related: ['polynomial-parameters'],
    assessment: ['Factorises a cubic completely and states all real roots'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'polynomial-graphs',
    title: 'Graphs of cubics and quartics',
    record: 'polynomials', track: 'Graphs of cubics and quartics', unit: '3/4', area: 'functions',
    objectives: [
      'Students can sketch cubics and quartics from factored or turning-point form, showing intercepts and end behaviour.',
      'Students can relate root multiplicity to the graph: crossing, touching (even) or a stationary point of inflection (triple).',
    ],
    concepts: ['Multiplicity controls the shape at an intercept', 'y = a(x - h)^3 + k has a stationary point of inflection at (h, k)'],
    procedures: ['Read intercepts and multiplicities', 'Use transformations of y = x^3 and y = x^4'],
    misconceptions: [
      mc('pg-repeated-cross', 'conceptual', 'Draws the graph crossing the axis at a repeated (squared) factor.'),
      mc('pg-tp-midpoint', 'conceptual', 'Places a turning point exactly midway between two x-intercepts for a cubic.'),
    ],
    prerequisites: ['factor-theorem', 'combining'], related: ['stationary-points', 'derivative-graphs'],
    assessment: ['Sketch shows all intercepts, correct behaviour at each, and correct end behaviour'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'polynomial-rules',
    title: 'Finding rules from graphs',
    record: 'polynomials', track: 'Finding rules from graphs', unit: '3/4', area: 'functions',
    objectives: [
      'Students can determine the rule of a polynomial from intercepts, a turning point or a given point.',
      'Students can set up and solve simultaneous equations for unknown coefficients.',
    ],
    concepts: ['Choose the form that uses the given features (factored, turning point, general)'],
    procedures: ['Substitute a known point to find the leading coefficient', 'Solve systems for a, b, c, d with CAS'],
    misconceptions: [
      mc('pr-forget-a', 'procedural', 'Writes y = (x + 1)(x - 2)^2 from the intercepts and forgets to find the leading coefficient a.'),
      mc('pr-wrong-multiplicity', 'conceptual', 'Uses a single factor where the graph touches the axis.', 'polynomial-graphs'),
    ],
    prerequisites: ['polynomial-graphs', 'simultaneous-linear'], related: ['circular-models'],
    assessment: ['Finds a rule consistent with every feature of the graph'],
    technology: 'both', examWeight: 'medium',
  },
  {
    id: 'polynomial-parameters',
    title: 'Polynomial equations with parameters',
    record: 'polynomials', track: 'Polynomial equations with parameters', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can find parameter values for which a polynomial equation has a given number of solutions.',
      'Students can solve literal polynomial equations and state the general solution in terms of a parameter.',
    ],
    concepts: ['Number of solutions as intersections of y = P(x) with a horizontal line y = k', 'Discriminant conditions after factoring out a known root'],
    procedures: ['Factor out a known linear factor, then apply the discriminant to the quadratic quotient', 'Use turning-point heights as boundary values'],
    misconceptions: [
      mc('pp-discriminant-sign', 'prerequisite', 'Uses discriminant > 0 for "exactly one solution".', 'quadratics'),
      mc('pp-double-root', 'conceptual', 'Forgets that the quadratic factor could share a root with the known linear factor, changing the count.'),
    ],
    prerequisites: ['factor-theorem', 'quadratics', 'parameter-systems'], related: ['polynomial-graphs'],
    assessment: ['States complete parameter sets for each number of solutions'],
    technology: 'both', examWeight: 'medium',
  },
  {
    id: 'bisection',
    title: 'Bisection, in pseudocode',
    record: 'polynomials', track: 'Bisection, in pseudocode', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can carry out the bisection method by hand for a few iterations from a sign change.',
      'Students can read, trace and complete pseudocode for bisection, including the stopping condition.',
    ],
    concepts: ['A continuous function changing sign on [a, b] has a root there', 'Each step halves the interval, so the error is at most (b - a)/2^n'],
    procedures: ['Evaluate f at the midpoint and keep the half with a sign change', 'Trace variables through a loop'],
    misconceptions: [
      mc('bs-keep-wrong-half', 'procedural', 'Keeps the half-interval with no sign change.'),
      mc('bs-discontinuous', 'conceptual', 'Treats a sign change across an asymptote as evidence of a root.', 'power-functions'),
      mc('bs-loop-trace', 'procedural', 'Updates a variable before using its old value when tracing pseudocode.'),
    ],
    prerequisites: ['polynomial-graphs'], related: ['newtons-method'],
    assessment: ['Traces three iterations correctly and states the resulting interval'],
    technology: 'both', examWeight: 'low', verify: true,
  },

  // ---- Record 4: Exponentials and logarithms ------------------------------------------
  {
    id: 'index-log-laws',
    title: 'Index and log laws',
    record: 'exponentials', track: 'Index and log laws', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can apply log_a(xy) = log_a x + log_a y, log_a(x/y) = log_a x - log_a y and log_a(x^n) = n log_a x.',
      'Students can simplify and evaluate expressions involving e and log_e exactly.',
    ],
    concepts: ['Log laws are index laws written in log form', 'e^(log_e x) = x for x > 0 and log_e(e^x) = x'],
    procedures: ['Combine logs into a single log', 'Evaluate exactly'],
    misconceptions: [
      mc('ll-log-sum', 'procedural', 'Writes log(a + b) = log a + log b.'),
      mc('ll-log-quotient', 'procedural', 'Writes log a / log b = log a - log b.'),
      mc('ll-power-coefficient', 'procedural', 'Writes (log x)^2 = 2 log x.'),
    ],
    prerequisites: ['index-laws', 'exponential-log-intro'], related: ['functional-equations', 'derivative-toolkit'],
    assessment: ['Simplifies log expressions to a single exact term'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'exponential-equations',
    title: 'Exponential equations',
    record: 'exponentials', track: 'Exponential equations', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can solve exponential and log equations exactly, including those that reduce to a quadratic in e^x.',
      'Students can reject solutions outside the domain (e.g. e^x = -2 or log of a negative).',
    ],
    concepts: ['e^x > 0 for all real x', 'Hidden quadratics: e^(2x) = (e^x)^2'],
    procedures: ['Take logs of both sides', 'Substitute u = e^x and factorise'],
    misconceptions: [
      mc('ee-hidden', 'prerequisite', 'Does not recognise e^(2x) - 5e^x + 6 = 0 as a quadratic in e^x.', 'quadratics'),
      mc('ee-reject', 'conceptual', 'Keeps e^x = -1 and writes x = log_e(-1).'),
      mc('ee-log-check', 'procedural', 'Solves log_e(x) + log_e(x - 2) = log_e 3 and keeps x = -1 without checking the domain.'),
    ],
    prerequisites: ['index-log-laws', 'quadratics'], related: ['binomial-find-n-p', 'exponential-models'],
    assessment: ['Gives exact solutions and justifies any rejected value'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'exponential-graphs',
    title: 'Graphs of exponentials',
    record: 'exponentials', track: 'Graphs of exponentials', unit: '3/4', area: 'functions',
    objectives: [
      'Students can sketch y = A e^(k(x - h)) + c showing the asymptote y = c, the y-intercept and any x-intercept exactly.',
      'Students can state the range of a transformed exponential.',
    ],
    concepts: ['Horizontal asymptote moves only with vertical translation', 'k < 0 reflects in the y-axis'],
    procedures: ['Solve for exact intercepts with logs', 'Apply transformations to y = e^x'],
    misconceptions: [
      mc('eg-asymptote', 'conceptual', 'Draws the asymptote of y = e^x - 3 at y = 0.'),
      mc('eg-intercept', 'procedural', 'Gives the y-intercept of y = 2e^x - 3 as (0, 2).'),
    ],
    prerequisites: ['index-log-laws', 'combining'], related: ['log-graphs', 'translations'],
    assessment: ['Sketch with labelled asymptote equation and exact intercepts'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'log-graphs',
    title: 'Graphs of logarithms',
    record: 'exponentials', track: 'Graphs of logarithms', unit: '3/4', area: 'functions',
    objectives: [
      'Students can sketch y = a log_e(b(x - h)) + k with the vertical asymptote x = h and exact intercepts.',
      'Students can find the inverse of an exponential function as a logarithmic function, and vice versa.',
    ],
    concepts: ['log_e x is the inverse of e^x, so its graph is a reflection in y = x', 'The domain is set by the argument being positive'],
    procedures: ['Solve argument > 0 for the domain', 'Swap x and y to find inverses'],
    misconceptions: [
      mc('lg-asymptote', 'procedural', 'Places the asymptote of y = log_e(x + 2) at x = 2.'),
      mc('lg-dilation-asymptote', 'conceptual', 'Moves the asymptote of y = log_e(3x) to x = 1/3 (a dilation from the y-axis keeps x = 0).', 'dilations'),
    ],
    prerequisites: ['exponential-graphs', 'inverse'], related: ['domain-range'],
    assessment: ['Sketch with asymptote, exact intercept and correct domain'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'exponential-models',
    title: 'Exponential models',
    record: 'exponentials', track: 'Exponential models', unit: '3/4', area: 'functions',
    objectives: [
      'Students can model growth and decay with A(t) = A0 e^(kt) (+ c) and find parameters from data.',
      'Students can answer questions about doubling time, half-life and long-term behaviour.',
    ],
    concepts: ['k > 0 growth, k < 0 decay', 'The asymptote is the long-run value'],
    procedures: ['Two data points give two equations; divide to eliminate A0', 'Solve for t with logs or CAS'],
    misconceptions: [
      mc('em-units', 'conceptual', 'Uses a time value in the wrong units (e.g. hours versus minutes) or measured from the wrong starting time.'),
      mc('em-rounding', 'procedural', 'Rounds k early and carries the error into later answers.'),
    ],
    prerequisites: ['exponential-equations', 'exponential-graphs'], related: ['rates-of-change-34'],
    assessment: ['Finds a model from data and interprets parameters in context with units'],
    technology: 'cas', examWeight: 'medium',
  },

  // ---- Record 5: Circular functions ----------------------------------------------------
  {
    id: 'exact-values',
    title: 'Exact values and the unit circle',
    record: 'circular', track: 'Exact values and the unit circle', unit: '3/4', area: 'functions',
    objectives: [
      'Students can give exact values of sin, cos and tan at multiples of pi/6 and pi/4.',
      'Students can use symmetry, e.g. sin(pi - x) = sin x and cos(-x) = cos x, to evaluate in any quadrant.',
    ],
    concepts: ['Signs in each quadrant', 'Symmetry and complementary angle properties'],
    procedures: ['Find the related acute angle and attach the sign'],
    misconceptions: [
      mc('ev-sign', 'procedural', 'Gives cos(2pi/3) = 1/2 (drops the negative in the second quadrant).'),
      mc('ev-swap', 'procedural', 'Swaps sin(pi/6) and cos(pi/6).', 'trig-ratios'),
    ],
    prerequisites: ['trig-ratios'], related: ['derivative-toolkit'],
    assessment: ['Evaluates exact values in all four quadrants without technology'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'trig-equations',
    title: 'Solving trig equations',
    record: 'circular', track: 'Solving trig equations', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can solve equations such as 2 sin(2x) = sqrt(3) over a given domain, finding every solution.',
      'Students can solve equations of the form sin(x) = k cos(x) by dividing to get tan(x).',
    ],
    concepts: ['Scale the domain with the argument (x in [0, 2pi] gives 2x in [0, 4pi])', 'Number of solutions depends on the number of cycles'],
    procedures: ['Find the base angle, list solutions in the adjusted domain, then solve for x'],
    misconceptions: [
      mc('te-domain', 'procedural', 'Does not extend the domain for the argument 2x, so finds only half the solutions.'),
      mc('te-quadrants', 'conceptual', 'Gives only the principal value from the inverse function.'),
      mc('te-divide-cos', 'procedural', 'Divides by cos x in sin x cos x = cos x and loses solutions where cos x = 0.'),
    ],
    prerequisites: ['exact-values'], related: ['general-solutions', 'stationary-points'],
    assessment: ['Lists all solutions in the domain, exactly'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'sin-cos-graphs',
    title: 'Graphs of sine and cosine',
    record: 'circular', track: 'Graphs of sine and cosine', unit: '3/4', area: 'functions',
    objectives: [
      'Students can sketch y = a sin(n(x - h)) + k and y = a cos(n(x - h)) + k over a given domain, showing endpoints and intercepts.',
      'Students can state amplitude |a|, period 2pi/n and range [k - |a|, k + |a|].',
    ],
    concepts: ['Period is set by the coefficient of x', 'Vertical translation sets the mean line'],
    procedures: ['Mark quarter-period points', 'Solve for exact x-intercepts'],
    misconceptions: [
      mc('sc-period', 'procedural', 'Gives the period of sin(3x) as 6pi (multiplies instead of dividing).'),
      mc('sc-phase', 'procedural', 'Reads sin(2x - pi) as a horizontal translation of pi instead of pi/2.', 'backwards'),
      mc('sc-endpoints', 'notation', 'Omits endpoint coordinates or open/closed circles on a restricted domain.'),
    ],
    prerequisites: ['exact-values', 'combining'], related: ['tan-graphs', 'circular-models'],
    assessment: ['Sketch with correct period, amplitude, mean line, intercepts and endpoints'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'tan-graphs',
    title: 'Graphs of tangent',
    record: 'circular', track: 'Graphs of tangent', unit: '3/4', area: 'functions',
    objectives: [
      'Students can sketch y = a tan(n(x - h)) + k with period pi/n and vertical asymptotes.',
      'Students can find the equations of asymptotes over a given domain.',
    ],
    concepts: ['tan x is undefined where cos x = 0', 'Period pi/n, not 2pi/n'],
    procedures: ['Solve n(x - h) = pi/2 + m pi for asymptotes'],
    misconceptions: [
      mc('tg-period', 'procedural', 'Uses period 2pi/n for a tangent graph.', 'sin-cos-graphs'),
      mc('tg-asymptote', 'conceptual', 'Draws asymptotes where sin x = 0 instead of where cos x = 0.'),
    ],
    prerequisites: ['sin-cos-graphs'], related: ['derivative-toolkit'],
    assessment: ['Sketch with all asymptotes labelled over the domain'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'general-solutions',
    title: 'General solutions',
    record: 'circular', track: 'General solutions', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can write general solutions: for cos x = a, x = 2k pi +/- arccos(a); for tan x = a, x = k pi + arctan(a); for sin x = a, x = 2k pi + arcsin(a) or x = (2k + 1) pi - arcsin(a), with k an integer.',
      'Students can use a general solution to find specific solutions or count solutions.',
    ],
    concepts: ['Periodicity generates infinitely many solutions', 'k ranges over the integers'],
    procedures: ['Write the general form then substitute integer k'],
    misconceptions: [
      mc('gs-k-real', 'notation', 'Omits "k in Z" or writes k in R.'),
      mc('gs-period', 'procedural', 'Uses 2k pi for tangent, missing half of the solutions.', 'tan-graphs'),
    ],
    prerequisites: ['trig-equations'], related: ['circular-models'],
    assessment: ['States a correct general solution with the integer condition'],
    technology: 'both', examWeight: 'low', verify: true,
  },
  {
    id: 'circular-models',
    title: 'Modelling with circular functions',
    record: 'circular', track: 'Modelling with circular functions', unit: '3/4', area: 'functions',
    objectives: [
      'Students can build a sine or cosine model from a context (tides, temperature, Ferris wheel) given maximum, minimum and period.',
      'Students can answer interval and time questions from a model, e.g. how long the depth exceeds a value.',
    ],
    concepts: ['Mean value = (max + min)/2, amplitude = (max - min)/2', 'n = 2pi / period'],
    procedures: ['Find parameters from features', 'Solve model = value with CAS and interpret'],
    misconceptions: [
      mc('cm-period-n', 'procedural', 'Uses the period itself as n in sin(nt).', 'sin-cos-graphs'),
      mc('cm-duration', 'conceptual', 'Gives a time of day when asked for a duration, or the reverse.'),
    ],
    prerequisites: ['sin-cos-graphs', 'trig-equations'], related: ['exponential-models', 'rates-of-change-34'],
    assessment: ['Model matches all given features; answers interpreted in context with units'],
    technology: 'cas', examWeight: 'medium',
  },

  // ---- Record 6: Differentiation (rebuilt pilot, four tracks) -------------------------
  {
    id: 'derivative-toolkit',
    title: 'Derivatives of the standard functions',
    record: 'differentiation', track: 'Derivatives of the standard functions', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can differentiate x^n for rational n, e^(kx), log_e(kx), sin(kx), cos(kx) and tan(kx), and linear combinations of them.',
      'Students can interpret f\'(x) as the gradient function and evaluate f\'(a) exactly.',
      'Students can rewrite roots and reciprocals as powers before differentiating.',
    ],
    concepts: [
      'd/dx x^n = n x^(n-1); d/dx e^(kx) = k e^(kx); d/dx log_e(kx) = 1/x (x > 0)',
      'd/dx sin(kx) = k cos(kx); d/dx cos(kx) = -k sin(kx); d/dx tan(kx) = k / cos^2(kx)',
      'Linearity: the derivative of a f + b g is a f\' + b g\'',
      'Radians are required for the circular-function derivatives',
    ],
    procedures: ['Rewrite to power form', 'Apply standard results term by term', 'Use Leibniz and function notation interchangeably'],
    misconceptions: [
      mc('dt-cos-sign', 'procedural', 'Differentiates cos x as sin x (drops the negative).'),
      mc('dt-log-k', 'procedural', 'Differentiates log_e(3x) as 3/x instead of 1/x.'),
      mc('dt-ekx', 'procedural', 'Differentiates e^(3x) as e^(3x) or 3x e^(3x - 1) (treats it as a power function).'),
      mc('dt-root-form', 'prerequisite', 'Differentiates 2/sqrt(x) without rewriting as 2x^(-1/2), e.g. as 1/sqrt(x).', 'index-laws'),
    ],
    prerequisites: ['first-principles', 'polynomial-derivatives', 'index-log-laws', 'exact-values', 'exponential-equations'],
    related: ['antiderivatives', 'tan-graphs'],
    assessment: ['Differentiates every standard form correctly and evaluates gradients exactly without technology'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'chain-rule',
    title: 'Chain rule',
    record: 'differentiation', track: 'Chain rule', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can differentiate composite functions using dy/dx = dy/du * du/dx, or (f(g(x)))\' = f\'(g(x)) g\'(x).',
      'Students can differentiate (ax + b)^n, e^(g(x)), log_e(g(x)) and sin(g(x)) forms.',
    ],
    concepts: ['Differentiate the outer function, keep the inner, multiply by the inner derivative', 'd/dx log_e(g(x)) = g\'(x)/g(x)'],
    procedures: ['Identify inner and outer functions', 'Use substitution u = g(x)'],
    misconceptions: [
      mc('cr-omit-inner', 'procedural', 'Omits the inner derivative: d/dx (2x + 1)^5 = 5(2x + 1)^4.'),
      mc('cr-change-inner', 'procedural', 'Differentiates the inside as well as multiplying: d/dx sin(x^2) = cos(2x) * 2x.'),
      mc('cr-composite', 'prerequisite', 'Cannot identify which function is inside, e.g. treats sin^2 x as sin(x^2).', 'composite'),
    ],
    prerequisites: ['derivative-toolkit', 'composite'], related: ['product-quotient', 'integration-by-recognition'],
    assessment: ['Differentiates nested functions, showing u and du/dx where helpful'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'product-quotient',
    title: 'Product and quotient rules',
    record: 'differentiation', track: 'Product and quotient rules', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can apply (uv)\' = u\'v + uv\' and (u/v)\' = (u\'v - uv\')/v^2.',
      'Students can combine product, quotient and chain rules and simplify the result by factorising.',
    ],
    concepts: ['The derivative of a product is not the product of derivatives', 'The order in the quotient rule numerator matters'],
    procedures: ['Name u and v, find u\' and v\'', 'Factorise common factors such as e^x or (x + 1)^n'],
    misconceptions: [
      mc('pq-product-of-derivs', 'conceptual', 'Writes (uv)\' = u\'v\'.'),
      mc('pq-quotient-order', 'procedural', 'Reverses the numerator of the quotient rule, giving uv\' - u\'v.'),
      mc('pq-simplify', 'prerequisite', 'Cannot factorise the result to find where it equals zero.', 'algebra-basics'),
    ],
    prerequisites: ['derivative-toolkit', 'chain-rule'], related: ['chain-rule', 'integration-by-recognition'],
    assessment: ['Differentiates and simplifies to a factorised form ready for solving f\'(x) = 0'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'tangents-normals',
    title: 'Tangents and normals',
    record: 'differentiation', track: 'Tangents and normals', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can find the equation of the tangent y - f(a) = f\'(a)(x - a) at a point on a curve.',
      'Students can find the normal using gradient -1/f\'(a), including the vertical normal when f\'(a) = 0.',
      'Students can find points where the tangent has a given gradient or passes through a given external point.',
    ],
    concepts: ['The tangent touches the curve with the same gradient at that point', 'Normal is perpendicular to the tangent'],
    procedures: ['Evaluate f(a) and f\'(a), substitute into the point-gradient form'],
    misconceptions: [
      mc('tn-gradient-function', 'conceptual', 'Uses f\'(x) (still containing x) as the gradient in the line equation.'),
      mc('tn-perp', 'prerequisite', 'Uses 1/f\'(a) or -f\'(a) as the normal gradient.', 'coordinate-geometry'),
      mc('tn-point', 'procedural', 'Uses f\'(a) as the y-coordinate of the point of tangency.'),
    ],
    prerequisites: ['chain-rule', 'coordinate-geometry'], related: ['linear-approximation', 'newtons-method'],
    assessment: ['Gives tangent and normal equations exactly'],
    technology: 'both', examWeight: 'high',
  },

  // ---- Record 7: Using derivatives ----------------------------------------------------
  {
    id: 'derivative-graphs',
    title: 'Graphs of derivative functions',
    record: 'derivatives', track: 'Graphs of derivative functions', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can sketch the graph of f\' from the graph of f, and identify features of f from the graph of f\'.',
      'Students can identify where a function is not differentiable (corners, cusps, discontinuities, endpoints).',
    ],
    concepts: ['Stationary points of f are x-intercepts of f\'', 'f increasing where f\' > 0', 'A stationary point of inflection of f is a touching x-intercept of f\''],
    procedures: ['Read gradient sign intervals', 'Mark open circles on f\' where f is not differentiable'],
    misconceptions: [
      mc('dg-copy-shape', 'conceptual', 'Sketches f\' with the same turning points as f (copies the shape).'),
      mc('dg-hybrid-join', 'conceptual', 'Includes the join point of a hybrid function in the domain of f\' where the pieces meet at a corner.', 'algebra-of-functions'),
    ],
    prerequisites: ['derivative-toolkit', 'polynomial-graphs'], related: ['stationary-points', 'antiderivatives'],
    assessment: ['Matches every turning point and sign interval between f and f\''],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'stationary-points',
    title: 'Stationary points',
    record: 'derivatives', track: 'Stationary points', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can find stationary points by solving f\'(x) = 0 and determine their nature with a sign diagram or the second derivative.',
      'Students can state intervals where a function is strictly increasing or decreasing.',
      'Students can find points of inflection using the second derivative.',
    ],
    concepts: ['Local maximum, local minimum, stationary point of inflection', 'f\'\'(a) = 0 alone does not prove an inflection'],
    procedures: ['Solve f\'(x) = 0', 'Sign test either side', 'Second derivative test'],
    misconceptions: [
      mc('sp-x-only', 'procedural', 'Gives only the x-coordinate of a stationary point.'),
      mc('sp-strict-intervals', 'notation', 'Excludes the stationary point from a strictly increasing interval (VCAA accepts the closed interval, e.g. [0, inf) for x^2).'),
      mc('sp-second-zero', 'conceptual', 'Concludes a stationary point of inflection whenever f\'\'(a) = 0 (fails for x^4).'),
      mc('sp-factorise', 'prerequisite', 'Cannot solve f\'(x) = 0 because the derivative is left unfactorised.', 'product-quotient'),
    ],
    prerequisites: ['chain-rule', 'product-quotient', 'polynomial-graphs'], related: ['derivative-graphs', 'trig-equations'],
    assessment: ['Finds coordinates and nature of all stationary points with justification'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'optimisation',
    title: 'Maximum and minimum problems',
    record: 'derivatives', track: 'Maximum and minimum problems', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can write a quantity as a function of one variable using a constraint, with its practical domain.',
      'Students can find absolute maxima and minima on a closed interval, checking endpoints.',
    ],
    concepts: ['Absolute extremum may occur at an endpoint', 'The practical domain limits the answer'],
    procedures: ['Eliminate a variable using the constraint', 'Compare stationary and endpoint values'],
    misconceptions: [
      mc('op-endpoint', 'conceptual', 'Reports a local maximum as the absolute maximum without checking endpoints.'),
      mc('op-answer-question', 'procedural', 'Gives the x value that maximises when the question asks for the maximum value (or the reverse).'),
      mc('op-domain', 'prerequisite', 'Omits or misstates the practical domain of the model.', 'domain-range'),
    ],
    prerequisites: ['stationary-points', 'domain-range'], related: ['circular-models'],
    assessment: ['Sets up the function and domain, justifies the extremum, answers in context'],
    technology: 'cas', examWeight: 'high',
  },
  {
    id: 'rates-of-change-34',
    title: 'Rates of change',
    record: 'derivatives', track: 'Rates of change', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can find and interpret instantaneous rates of change in context, with units.',
      'Students can distinguish average and instantaneous rates of change over an interval.',
    ],
    concepts: ['The derivative measures how fast a quantity changes at an instant', 'Sign of the rate shows increase or decrease'],
    procedures: ['Differentiate the model and evaluate', 'Average rate from function values'],
    misconceptions: [
      mc('rr-average', 'prerequisite', 'Finds the average rate as the mean of two instantaneous rates.', 'rates-of-change'),
      mc('rr-value-vs-rate', 'conceptual', 'Evaluates the model instead of its derivative when asked how fast it changes.'),
    ],
    prerequisites: ['chain-rule', 'rates-of-change'], related: ['exponential-models', 'circular-models'],
    assessment: ['States rate with units and direction of change'],
    technology: 'both', examWeight: 'medium',
  },
  {
    id: 'linear-approximation',
    title: 'Approximations',
    record: 'derivatives', track: 'Approximations', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can use f(a + h) ~ f(a) + h f\'(a) to approximate a value.',
      'Students can decide whether the approximation over- or underestimates from the concavity of the graph.',
    ],
    concepts: ['The tangent line is the best linear approximation near a point', 'Accuracy falls as h grows'],
    procedures: ['Choose a convenient a', 'Evaluate the linear approximation'],
    misconceptions: [
      mc('la-choose-a', 'procedural', 'Chooses a so that f(a) is not exactly known, defeating the method.'),
      mc('la-h-sign', 'procedural', 'Uses h = +0.1 when approximating f(a - 0.1).'),
    ],
    prerequisites: ['tangents-normals'], related: ['newtons-method', 'trapezium-rule'],
    assessment: ['Produces an approximation and explains its accuracy'],
    technology: 'free', examWeight: 'low', verify: true,
  },
  {
    id: 'newtons-method',
    title: 'Newton\'s method, in pseudocode',
    record: 'derivatives', track: 'Newton\'s method, in pseudocode', unit: '3/4', area: 'algebra',
    objectives: [
      'Students can apply x(n+1) = x(n) - f(x(n))/f\'(x(n)) to approximate a root.',
      'Students can trace and complete pseudocode for Newton\'s method, including a tolerance-based stopping rule.',
      'Students can explain when the method fails or converges to an unexpected root (e.g. f\'(x0) = 0 or near a turning point).',
    ],
    concepts: ['Each iterate is the x-intercept of the tangent at the previous one', 'Choice of starting value matters'],
    procedures: ['Iterate by hand or CAS', 'Trace loops and conditions'],
    misconceptions: [
      mc('nm-sign', 'procedural', 'Adds f(x)/f\'(x) instead of subtracting it.'),
      mc('nm-stationary', 'conceptual', 'Does not recognise that a starting value at a stationary point gives division by zero.', 'tangents-normals'),
      mc('nm-loop', 'procedural', 'Misreads a while condition and stops one iteration early or late.', 'bisection'),
    ],
    prerequisites: ['tangents-normals', 'bisection'], related: ['linear-approximation'],
    assessment: ['Traces iterations correctly and explains a failure case'],
    technology: 'cas', examWeight: 'medium',
  },

  // ---- Record 8: Integration -----------------------------------------------------------
  {
    id: 'antiderivatives',
    title: 'Antiderivatives',
    record: 'integration', track: 'Antiderivatives', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can antidifferentiate x^n (n not -1), (ax + b)^n, 1/(ax + b), e^(kx), sin(kx) and cos(kx).',
      'Students can find a particular antiderivative from a given point or condition.',
    ],
    concepts: [
      'Integral of (ax + b)^n is (ax + b)^(n+1)/(a(n + 1)) + c, n not -1',
      'Integral of 1/(ax + b) is (1/a) log_e(ax + b) + c for ax + b > 0',
      'Integral of sin(kx) is -cos(kx)/k + c; of cos(kx) is sin(kx)/k + c; of e^(kx) is e^(kx)/k + c',
    ],
    procedures: ['Rewrite as powers', 'Divide by the inner coefficient for linear inner functions', 'Use a condition to find c'],
    misconceptions: [
      mc('ad-sin-sign', 'procedural', 'Antidifferentiates sin x as cos x (sign error).'),
      mc('ad-inner-multiply', 'procedural', 'Multiplies by k instead of dividing when antidifferentiating e^(kx) or cos(kx).', 'chain-rule'),
      mc('ad-reciprocal-power', 'procedural', 'Applies the power rule to 1/x, giving x^0/0.'),
      mc('ad-nonlinear-inner', 'conceptual', 'Uses the linear-inner shortcut for a non-linear inner function, e.g. integral of e^(x^2) as e^(x^2)/(2x).'),
    ],
    prerequisites: ['antidifferentiation-intro', 'derivative-toolkit', 'chain-rule'], related: ['derivative-graphs'],
    assessment: ['Antidifferentiates every standard form and checks by differentiating'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'definite-integrals',
    title: 'Definite integrals',
    record: 'integration', track: 'Definite integrals', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can evaluate definite integrals exactly using the fundamental theorem of calculus.',
      'Students can apply properties: linearity, reversing limits changes sign, and splitting the interval.',
    ],
    concepts: ['Integral from a to b of f equals F(b) - F(a)', 'A definite integral is a signed area', 'Integral of f\' from a to b is the net change f(b) - f(a)'],
    procedures: ['Substitute limits with brackets', 'Use given integral values with properties'],
    misconceptions: [
      mc('di-order', 'procedural', 'Calculates F(a) - F(b).'),
      mc('di-constant-k', 'procedural', 'Treats the integral of (f(x) + 2) from 1 to 4 as (integral of f) + 2, forgetting to multiply 2 by the interval width.'),
      mc('di-exact', 'prerequisite', 'Cannot simplify the exact result, e.g. log_e(e^3) or sin(pi/3).', 'index-log-laws'),
    ],
    prerequisites: ['antiderivatives'], related: ['area', 'pdfs'],
    assessment: ['Evaluates exactly and uses integral properties correctly'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'area',
    title: 'Area under and between curves',
    record: 'integration', track: 'Area under and between curves', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can find the area between a curve and the x-axis, splitting the integral at x-intercepts.',
      'Students can find the area between two curves as the integral of (upper - lower) between intersection points.',
    ],
    concepts: ['Area is never negative; regions below the axis give negative integrals', 'Upper minus lower holds even when both are below the axis'],
    procedures: ['Find intercepts or intersections first', 'Split and take absolute values or reverse limits'],
    misconceptions: [
      mc('ar-no-split', 'conceptual', 'Integrates straight across an x-intercept so positive and negative areas cancel.'),
      mc('ar-lower-upper', 'procedural', 'Subtracts the upper curve from the lower and reports a negative area.'),
      mc('ar-intersections', 'prerequisite', 'Uses wrong limits because the intersection points were not found.', 'polynomial-graphs'),
    ],
    prerequisites: ['definite-integrals', 'polynomial-graphs'], related: ['trapezium-rule', 'pdfs'],
    assessment: ['Correct integral setup with limits and a positive area in square units'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'integration-by-recognition',
    title: 'Integration by recognition',
    record: 'integration', track: 'Integration by recognition', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can differentiate a given function and use the result to find an antiderivative of a related function.',
      'Students can rearrange the derivative to isolate the required integrand, handling leftover terms and constants.',
    ],
    concepts: ['If F\'(x) = f(x) then the integral of f is F + c', 'Linearity lets you integrate both sides of a derivative result'],
    procedures: ['Differentiate (usually by product or chain rule)', 'Integrate both sides and rearrange'],
    misconceptions: [
      mc('ir-leftover', 'procedural', 'Forgets to antidifferentiate the leftover term, e.g. from d/dx(x log_e x) = log_e x + 1 concludes integral of log_e x is x log_e x.'),
      mc('ir-scale', 'procedural', 'Does not divide by the constant factor in the derivative result.'),
      mc('ir-product', 'prerequisite', 'Makes a product-rule error in the given derivative and carries it through.', 'product-quotient'),
    ],
    prerequisites: ['antiderivatives', 'product-quotient', 'chain-rule'], related: ['continuous-mean-median-variance'],
    assessment: ['Links the "hence" part to the earlier derivative and gives an exact antiderivative'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'average-value',
    title: 'Average value',
    record: 'integration', track: 'Average value', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can calculate the average value of a function on [a, b] as (1/(b - a)) times the integral from a to b.',
      'Students can distinguish average value of a function from average rate of change.',
    ],
    concepts: ['Average value is the height of the rectangle with the same area over [a, b]'],
    procedures: ['Integrate then divide by the interval width'],
    misconceptions: [
      mc('av-rate-confusion', 'conceptual', 'Computes (f(b) - f(a))/(b - a), the average rate of change, instead of the average value.', 'rates-of-change'),
      mc('av-endpoints', 'conceptual', 'Averages f(a) and f(b).'),
    ],
    prerequisites: ['definite-integrals'], related: ['rates-of-change-34'],
    assessment: ['Correct formula, exact value and interpretation in context'],
    technology: 'both', examWeight: 'medium',
  },
  {
    id: 'trapezium-rule',
    title: 'The trapezium rule, in pseudocode',
    record: 'integration', track: 'The trapezium rule, in pseudocode', unit: '3/4', area: 'calculus',
    objectives: [
      'Students can approximate a definite integral with the trapezium rule: (h/2)[f(x0) + 2f(x1) + ... + 2f(x(n-1)) + f(xn)].',
      'Students can also use left- and right-endpoint rectangles and compare the estimates.',
      'Students can read, trace and complete pseudocode for the trapezium rule and judge over- or underestimation from concavity.',
    ],
    concepts: ['Strip width h = (b - a)/n', 'Concave up gives a trapezium overestimate'],
    procedures: ['Tabulate x and f(x)', 'Accumulate a sum in a loop'],
    misconceptions: [
      mc('tz-double-ends', 'procedural', 'Doubles the first and last function values as well as the interior ones.'),
      mc('tz-count', 'procedural', 'Confuses the number of strips with the number of points, so h is wrong.'),
      mc('tz-concavity', 'conceptual', 'Says trapezia always overestimate.'),
    ],
    prerequisites: ['definite-integrals'], related: ['area', 'linear-approximation'],
    assessment: ['Correct numerical estimate with justification of over/underestimate'],
    technology: 'both', examWeight: 'medium',
  },

  // ---- Record 9: Discrete random variables --------------------------------------------
  {
    id: 'probability-review',
    title: 'Probability review',
    record: 'discrete', track: 'Probability review', unit: '3/4', area: 'probability',
    objectives: [
      'Students can apply the addition rule, multiplication rule and law of total probability.',
      'Students can use tables, trees and Venn diagrams to find probabilities of compound events.',
    ],
    concepts: ['Independence versus mutual exclusivity', 'Sampling with and without replacement'],
    procedures: ['Complete a probability table', 'Tree diagrams with conditional branches'],
    misconceptions: [
      mc('rv-replace', 'conceptual', 'Keeps probabilities constant across draws made without replacement.'),
      mc('rv-independent', 'prerequisite', 'Multiplies probabilities of events that are not independent.', 'conditional-independence-12'),
    ],
    prerequisites: ['probability-basics', 'conditional-independence-12'], related: ['conditional-probability-34'],
    assessment: ['Solves multi-stage problems with a correct representation'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'discrete-distributions',
    title: 'Discrete distributions',
    record: 'discrete', track: 'Discrete distributions', unit: '3/4', area: 'probability',
    objectives: [
      'Students can decide whether a table or rule defines a discrete probability distribution (all 0 <= p(x) <= 1 and the sum is 1).',
      'Students can find probabilities of events such as Pr(X >= 2) and unknown parameters in a distribution.',
    ],
    concepts: ['A random variable assigns numbers to outcomes', 'Sum of probabilities is 1'],
    procedures: ['Solve for a missing parameter using the sum', 'Construct a distribution from an experiment'],
    misconceptions: [
      mc('dd-inequality', 'notation', 'Includes or excludes the boundary wrongly: Pr(X > 2) taken as Pr(X >= 2).'),
      mc('dd-negative-p', 'conceptual', 'Accepts a parameter value that makes some p(x) negative.'),
    ],
    prerequisites: ['probability-review'], related: ['binomial-probabilities'],
    assessment: ['Valid distribution with justified parameter values'],
    technology: 'free', examWeight: 'high',
  },
  {
    id: 'discrete-mean-variance',
    title: 'Mean and variance',
    record: 'discrete', track: 'Mean and variance', unit: '3/4', area: 'probability',
    objectives: [
      'Students can calculate E(X) = sum of x p(x), Var(X) = E(X^2) - [E(X)]^2 and the standard deviation.',
      'Students can use E(aX + b) = aE(X) + b and Var(aX + b) = a^2 Var(X).',
    ],
    concepts: ['Expected value as a long-run average', 'Variance measures spread and is unaffected by adding a constant'],
    procedures: ['Tabulate x p(x) and x^2 p(x)'],
    misconceptions: [
      mc('mv-ex2', 'procedural', 'Computes [E(X)]^2 in place of E(X^2).'),
      mc('mv-linear-var', 'procedural', 'Writes Var(2X + 3) = 2 Var(X) + 3.'),
      mc('mv-sd', 'notation', 'Reports variance when the standard deviation is asked for.'),
    ],
    prerequisites: ['discrete-distributions'], related: ['binomial-mean-variance', 'linear-change-variable'],
    assessment: ['Exact mean, variance and standard deviation from a table'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'conditional-probability-34',
    title: 'Conditional probability',
    record: 'discrete', track: 'Conditional probability', unit: '3/4', area: 'probability',
    objectives: [
      'Students can calculate conditional probabilities involving random variables, e.g. Pr(X = 3 | X >= 2).',
      'Students can reverse a conditional with a tree diagram (Bayes-style reasoning).',
    ],
    concepts: ['Pr(A | B) = Pr(A n B)/Pr(B)', 'When A is a subset of B, A n B = A'],
    procedures: ['Identify the intersection event', 'Use the law of total probability for the denominator'],
    misconceptions: [
      mc('cp-numerator', 'procedural', 'Uses Pr(X = 3) times Pr(X >= 2) as the numerator.'),
      mc('cp-reverse', 'prerequisite', 'Confuses Pr(A | B) with Pr(B | A).', 'conditional-independence-12'),
    ],
    prerequisites: ['probability-review', 'discrete-distributions'], related: ['binomial-probabilities', 'standard-normal'],
    assessment: ['Correct conditional setup with intersection and denominator identified'],
    technology: 'both', examWeight: 'high',
  },

  // ---- Record 10: Binomial distribution -----------------------------------------------
  {
    id: 'binomial-probabilities',
    title: 'Binomial probabilities',
    record: 'binomial', track: 'Binomial probabilities', unit: '3/4', area: 'probability',
    objectives: [
      'Students can recognise a binomial situation (fixed n, independent trials, two outcomes, constant p).',
      'Students can calculate Pr(X = x) = nCx p^x (1 - p)^(n - x) by hand and cumulative probabilities with CAS.',
    ],
    concepts: ['X ~ Bi(n, p)', 'Complement: Pr(X >= 1) = 1 - (1 - p)^n'],
    procedures: ['By-hand formula for small n', 'CAS binomial pdf and cdf with correct bounds'],
    misconceptions: [
      mc('bp-no-ncr', 'procedural', 'Omits nCx, giving the probability of one particular order only.', 'counting'),
      mc('bp-bounds', 'procedural', 'Uses CAS cdf from 0 to 3 for Pr(X < 3).'),
      mc('bp-not-binomial', 'conceptual', 'Applies the binomial model to sampling without replacement from a small population.'),
    ],
    prerequisites: ['discrete-distributions', 'counting', 'conditional-independence-12'], related: ['conditional-probability-34', 'sample-proportions'],
    assessment: ['Defines the random variable and its distribution, then computes correctly'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'binomial-mean-variance',
    title: 'Mean and variance of a binomial',
    record: 'binomial', track: 'Mean and variance of a binomial', unit: '3/4', area: 'probability',
    objectives: [
      'Students can use E(X) = np, Var(X) = np(1 - p) and sd(X) = sqrt(np(1 - p)).',
      'Students can find n and p from a given mean and variance.',
    ],
    concepts: ['1 - p = Var(X)/E(X)'],
    procedures: ['Divide variance by mean to find 1 - p'],
    misconceptions: [
      mc('bm-sd-var', 'notation', 'Uses the standard deviation where the variance is given.'),
      mc('bm-q', 'procedural', 'Solves Var/E = p rather than 1 - p.'),
    ],
    prerequisites: ['binomial-probabilities', 'discrete-mean-variance'], related: ['sample-proportion-distribution'],
    assessment: ['Correct n and p from summary statistics'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'binomial-find-n-p',
    title: 'Finding n and p',
    record: 'binomial', track: 'Finding n and p', unit: '3/4', area: 'probability',
    objectives: [
      'Students can find the least n such that Pr(X >= 1) exceeds a value, solving 1 - (1 - p)^n > c with logs or CAS.',
      'Students can find p given a probability statement, using CAS where needed.',
    ],
    concepts: ['n must be a whole number, so round up', 'log of a number less than 1 is negative, so dividing reverses the inequality'],
    procedures: ['Rearrange to (1 - p)^n < 1 - c and take logs', 'CAS solve then interpret'],
    misconceptions: [
      mc('bn-round', 'procedural', 'Rounds n down (to the nearest integer) when the least n is required.'),
      mc('bn-flip', 'prerequisite', 'Does not reverse the inequality after dividing by log_e(0.9) < 0.', 'linear-equations'),
      mc('bn-logs', 'prerequisite', 'Cannot isolate n in an exponent.', 'exponential-equations'),
    ],
    prerequisites: ['binomial-probabilities', 'index-log-laws'], related: ['exponential-equations'],
    assessment: ['Least integer n with justification'],
    technology: 'cas', examWeight: 'medium',
  },

  // ---- Record 11: Continuous random variables -----------------------------------------
  {
    id: 'pdfs',
    title: 'Probability density functions',
    record: 'continuous', track: 'Probability density functions', unit: '3/4', area: 'probability',
    objectives: [
      'Students can verify a probability density function: f(x) >= 0 and the total integral is 1.',
      'Students can calculate Pr(a < X < b) as an integral and find unknown constants.',
    ],
    concepts: ['Probability is area under the density curve', 'Pr(X = a) = 0, so < and <= give the same probability'],
    procedures: ['Integrate over the support', 'Solve for a constant from total area 1'],
    misconceptions: [
      mc('pd-value-prob', 'conceptual', 'Reads f(a) as Pr(X = a).'),
      mc('pd-nonneg', 'conceptual', 'Checks only that the area is 1 and not that f(x) >= 0 over the support.'),
      mc('pd-limits', 'prerequisite', 'Integrates outside the support where f(x) = 0.', 'definite-integrals'),
    ],
    prerequisites: ['definite-integrals', 'discrete-distributions'], related: ['area'],
    assessment: ['Justifies validity and computes probabilities with correct limits'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'continuous-mean-median-variance',
    title: 'Mean, median and variance',
    record: 'continuous', track: 'Mean, median and variance', unit: '3/4', area: 'probability',
    objectives: [
      'Students can calculate E(X) as the integral of x f(x), and Var(X) = E(X^2) - [E(X)]^2.',
      'Students can find the median m by solving the integral of f from the lower bound to m equal to 0.5, and other percentiles similarly.',
    ],
    concepts: ['Mean is the balance point; median splits area in half', 'Skewness separates mean and median'],
    procedures: ['Set up integrals with the right integrand', 'Solve for m and reject values outside the support'],
    misconceptions: [
      mc('cm-median-mean', 'conceptual', 'Finds the median by computing the mean (or taking the midpoint of the support).'),
      mc('cm-ex2', 'procedural', 'Integrates x f(x) and squares it as E(X^2).'),
      mc('cm-reject', 'procedural', 'Keeps a median solution outside the support.'),
    ],
    prerequisites: ['pdfs', 'discrete-mean-variance'], related: ['integration-by-recognition'],
    assessment: ['Mean, median and variance with correct integral setup'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'linear-change-variable',
    title: 'Linear changes of variable',
    record: 'continuous', track: 'Linear changes of variable', unit: '3/4', area: 'probability',
    objectives: [
      'Students can use E(aX + b) = aE(X) + b and Var(aX + b) = a^2 Var(X) for continuous random variables.',
      'Students can interpret the effect of a change of units on a distribution.',
    ],
    concepts: ['Adding a constant shifts but does not spread', 'Scaling by a scales sd by |a|'],
    procedures: ['Apply the linear results to summary statistics'],
    misconceptions: [
      mc('lc-var-b', 'procedural', 'Adds b to the variance.', 'discrete-mean-variance'),
      mc('lc-sd-square', 'procedural', 'Multiplies the standard deviation by a^2.'),
    ],
    prerequisites: ['continuous-mean-median-variance', 'discrete-mean-variance'], related: ['standard-normal'],
    assessment: ['Correct mean and sd after a linear change'],
    technology: 'free', examWeight: 'medium',
  },
  {
    id: 'piecewise-densities',
    title: 'Piecewise densities',
    record: 'continuous', track: 'Piecewise densities', unit: '3/4', area: 'probability',
    objectives: [
      'Students can work with densities defined in pieces, splitting integrals at the boundaries.',
      'Students can find unknown constants and the median of a piecewise density, deciding which piece the median lies in.',
    ],
    concepts: ['Probability over an interval crossing a boundary is the sum of pieces'],
    procedures: ['Compute the area of the first piece to locate the median'],
    misconceptions: [
      mc('pw-one-piece', 'procedural', 'Integrates only one piece across an interval that crosses a boundary.', 'algebra-of-functions'),
      mc('pw-median-piece', 'conceptual', 'Searches for the median in the wrong piece without checking the cumulative area at the boundary.'),
    ],
    prerequisites: ['pdfs', 'algebra-of-functions'], related: ['continuous-mean-median-variance'],
    assessment: ['Correct split integrals and justified median location'],
    technology: 'both', examWeight: 'medium',
  },

  // ---- Record 12: Normal distribution -------------------------------------------------
  {
    id: 'standard-normal',
    title: 'Standard normal probabilities',
    record: 'normal', track: 'Standard normal probabilities', unit: '3/4', area: 'probability',
    objectives: [
      'Students can standardise with Z = (X - mu)/sigma and find normal probabilities with CAS.',
      'Students can use symmetry and the 68-95-99.7% rule without technology.',
    ],
    concepts: ['Z ~ N(0, 1)', 'Symmetry: Pr(Z < -a) = Pr(Z > a)'],
    procedures: ['Standardise', 'Sketch and shade the required region'],
    misconceptions: [
      mc('sn-variance', 'notation', 'Uses the variance as sigma when the distribution is written N(mu, sigma^2).'),
      mc('sn-symmetry', 'conceptual', 'Writes Pr(Z < -1) = -Pr(Z < 1).'),
    ],
    prerequisites: ['pdfs', 'linear-change-variable'], related: ['conditional-probability-34'],
    assessment: ['Correct probability with a labelled sketch'],
    technology: 'both', examWeight: 'high',
  },
  {
    id: 'inverse-normal',
    title: 'Inverse normal',
    record: 'normal', track: 'Inverse normal', unit: '3/4', area: 'probability',
    objectives: [
      'Students can find k such that Pr(X < k) = p (or Pr(X > k) = p) with CAS.',
      'Students can find symmetric intervals containing a given proportion.',
    ],
    concepts: ['Inverse normal returns a value from a left-tail area'],
    procedures: ['Convert a right-tail statement to a left-tail area', 'k = mu + z sigma'],
    misconceptions: [
      mc('iv-tail', 'procedural', 'Enters the right-tail area into a left-tail inverse normal command.'),
      mc('iv-z-x', 'conceptual', 'Gives the z value when the answer is required in the units of X.'),
    ],
    prerequisites: ['standard-normal'], related: ['confidence-intervals'],
    assessment: ['Correct value with tail direction shown on a sketch'],
    technology: 'cas', examWeight: 'high',
  },
  {
    id: 'normal-find-parameters',
    title: 'Finding the mean or standard deviation',
    record: 'normal', track: 'Finding the mean or standard deviation', unit: '3/4', area: 'probability',
    objectives: [
      'Students can find an unknown mu or sigma from a probability statement using (k - mu)/sigma = z.',
      'Students can find both parameters from two statements by solving simultaneous equations.',
    ],
    concepts: ['Each probability statement gives one linear equation in mu and sigma'],
    procedures: ['Inverse normal for z, then solve'],
    misconceptions: [
      mc('np-z-sign', 'procedural', 'Uses a positive z for a value below the mean.'),
      mc('np-sim', 'prerequisite', 'Sets up the two equations correctly but cannot solve them.', 'simultaneous-linear'),
    ],
    prerequisites: ['inverse-normal', 'simultaneous-linear'], related: ['parameter-systems'],
    assessment: ['Correct parameters, checked against the given probabilities'],
    technology: 'cas', examWeight: 'medium',
  },

  // ---- Record 13: Sampling and confidence intervals ----------------------------------
  {
    id: 'sample-proportions',
    title: 'Sample proportions',
    record: 'sampling', track: 'Sample proportions', unit: '3/4', area: 'probability',
    objectives: [
      'Students can distinguish population proportion p from sample proportion p-hat and explain sampling variability.',
      'Students can find the exact distribution of p-hat for small samples from X ~ Bi(n, p), with P-hat = X/n.',
    ],
    concepts: ['A statistic varies from sample to sample; a parameter is fixed', 'Random sampling avoids bias'],
    procedures: ['Convert Pr(P-hat > a) to a binomial statement Pr(X > na)'],
    misconceptions: [
      mc('sp-strict', 'procedural', 'Converts Pr(P-hat > 0.3) with n = 10 to Pr(X >= 3) instead of Pr(X > 3).', 'binomial-probabilities'),
      mc('sp-param-stat', 'conceptual', 'Calls p-hat the population proportion.'),
    ],
    prerequisites: ['binomial-mean-variance', 'probability-review'], related: ['binomial-probabilities'],
    assessment: ['Exact sampling probability via the binomial'],
    technology: 'both', examWeight: 'medium',
  },
  {
    id: 'sample-proportion-distribution',
    title: 'Distribution of the sample proportion',
    record: 'sampling', track: 'Distribution of the sample proportion', unit: '3/4', area: 'probability',
    objectives: [
      'Students can state E(P-hat) = p and sd(P-hat) = sqrt(p(1 - p)/n).',
      'Students can use the approximate normal distribution of P-hat for large n to find probabilities.',
    ],
    concepts: ['For large n (np and n(1 - p) both reasonably large), P-hat is approximately normal', 'Quadrupling n halves the standard deviation'],
    procedures: ['Normal approximation with mean p and sd sqrt(p(1 - p)/n)'],
    misconceptions: [
      mc('spd-approx-exact', 'conceptual', 'Uses the normal approximation when the question asks for the exact (binomial) probability.'),
      mc('spd-sd-n', 'procedural', 'Uses sqrt(np(1 - p)) (the sd of X) as the sd of P-hat.', 'binomial-mean-variance'),
    ],
    prerequisites: ['sample-proportions', 'standard-normal', 'binomial-probabilities'], related: ['confidence-intervals'],
    assessment: ['Correct parameters and approximation choice'],
    technology: 'cas', examWeight: 'medium',
  },
  {
    id: 'confidence-intervals',
    title: 'Confidence intervals',
    record: 'sampling', track: 'Confidence intervals', unit: '3/4', area: 'probability',
    objectives: [
      'Students can calculate an approximate confidence interval p-hat +/- z sqrt(p-hat(1 - p-hat)/n), with z about 1.96 for 95%.',
      'Students can interpret a confidence interval correctly and find the sample size for a given margin of error.',
    ],
    concepts: ['About 95% of intervals built this way contain p', 'Margin of error shrinks as n grows (proportional to 1/sqrt(n))'],
    procedures: ['Compute margin of error', 'Solve for n and round up'],
    misconceptions: [
      mc('ci-interpret', 'conceptual', 'Says there is a 95% probability that p lies in this particular interval.'),
      mc('ci-p-phat', 'procedural', 'Uses the unknown p instead of p-hat in the standard error.'),
      mc('ci-z', 'prerequisite', 'Uses z = 1.645 for a 95% interval (a one-tailed value).', 'inverse-normal'),
    ],
    prerequisites: ['sample-proportion-distribution', 'inverse-normal'], related: ['normal-find-parameters'],
    assessment: ['Correct interval and an interpretation that refers to the method, not the single interval'],
    technology: 'cas', examWeight: 'high',
  },
];

export const SKILLS: CurriculumSkill[] = [...UNITS_12, ...UNITS_34];

export const SKILL_BY_ID: Record<string, CurriculumSkill> = Object.fromEntries(
  SKILLS.map((s) => [s.id, s]),
);

/** A recommended teaching sequence of record ids, with the reason. */
export const RECORD_SEQUENCE: { record: string; why: string }[] = [
  { record: 'functions', why: 'Domain, composites and inverses are the language every later record uses; composite functions must come before the chain rule.' },
  { record: 'transformations', why: 'One transformation toolkit is then reused on every family (polynomial, exponential, log, circular) instead of being retaught.' },
  { record: 'polynomials', why: 'Familiar functions to practise sketching and parameter reasoning; bisection introduces pseudocode early, ready for Newton\'s method.' },
  { record: 'exponentials', why: 'Log laws and exponential equations are needed for the derivative toolkit and later for finding n in binomial problems.' },
  { record: 'circular', why: 'Completes the function families so the derivative toolkit can cover all standard functions at once.' },
  { record: 'differentiation', why: 'All standard derivatives together, then chain, product and quotient rules, then tangents: the core of Exam 1.' },
  { record: 'derivatives', why: 'Applications straight after the rules while they are fresh; Newton\'s method reuses tangents and the bisection pseudocode.' },
  { record: 'discrete', why: 'Departs from textbook order: discrete probability needs no calculus, so it is brought forward to break up the calculus block and give probability a spaced first exposure in Unit 3.' },
  { record: 'binomial', why: 'Follows discrete distributions directly; reuses log equations (finding n) as interleaved practice.' },
  { record: 'integration', why: 'Antidifferentiation returns after a gap, which forces retrieval of the derivative toolkit; required before continuous random variables.' },
  { record: 'continuous', why: 'Applies definite integrals and mirrors the discrete mean and variance results learned earlier.' },
  { record: 'normal', why: 'A special continuous distribution; standardisation uses the linear change of variable results.' },
  { record: 'sampling', why: 'Draws on binomial and normal together; finishes the course and leads into exam revision.' },
];
