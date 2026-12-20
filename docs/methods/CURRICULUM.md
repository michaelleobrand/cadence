# Cadence Methods curriculum architecture

The machine-readable source is `src/course/content/curriculum.ts` (tested by
`curriculum.test.ts`). This document summarises it. If they disagree, the code wins.

- **77 skills**: 59 Units 3 and 4 skills (one per track across the 13 records) and 18 Units 1
  and 2 prerequisite skills (`record: null`).
- Each skill has 2 to 4 measurable objectives, its concepts and procedures, 2 to 4 diagnostic
  misconceptions (with a `cause` skill when the slip usually comes from weak prior
  knowledge), prerequisites, interleaving partners (`related`), mastery criteria, the exam
  it mostly appears in (`free` = Exam 1, `cas` = Exam 2, `both`) and an exam weight.
- **Source and caveat.** The skills are aligned to the VCAA VCE Mathematics Study Design
  (accredited from 2023, v1.1 2025), Mathematical Methods Units 3 and 4. The VCAA website
  could not be reached from the build environment, so the alignment comes from knowledge of
  the study design, not a fresh reading. Items we are not sure of are flagged
  `verify: true` (listed at the end) and should be checked against the published document.

## Changes to the course map

The curriculum departs from `courseMap.ts` in three places (the course map itself is
unchanged):

- **Differentiation** is rebuilt as four tracks: `derivative-toolkit` (Derivatives of the
  standard functions), `chain-rule`, `product-quotient` and `tangents-normals`.
- **Graphs of derivative functions** moves to Using derivatives (`derivative-graphs`), where
  it sits next to stationary points.
- **The derivative from first principles** becomes a Units 1 and 2 prerequisite
  (`first-principles`). It is Unit 1/2 content, and Units 3 and 4 assume it.

## Study design alignment

Assessment (from the study design): Unit 3 SAC 20%, Unit 4 SAC 20%, Exam 1 (technology
free, 1 hour, 40 marks) 20%, Exam 2 (CAS assumed, 2 hours, 20 multiple-choice questions plus
extended response, 80 marks) 40%.

| Area of study | Records | Units 3 and 4 skills |
| --- | --- | --- |
| Functions, relations and graphs | Functions toolkit (domain, composites, inverses, combined and hybrid functions), Transformations, Polynomials (graphs, rules), Exponentials (graphs, models), Circular functions (graphs, models) | 17 |
| Algebra, number and structure | Simultaneous equations with a parameter, functional equations, factor theorem, polynomial equations with parameters, index and log laws, exponential and trig equations, general solutions; algorithms: bisection, Newton's method | 10 |
| Calculus | Differentiation, Using derivatives (less Newton's method), Integration (trapezium rule included) | 15 |
| Data analysis, probability and statistics | Discrete random variables, Binomial, Continuous random variables, Normal, Sampling and confidence intervals | 17 |

Some records straddle areas: Functions toolkit carries two algebra tracks, Polynomials three,
Exponentials two, Circular functions two and Using derivatives one (Newton's method).
Pseudocode (bisection, Newton's method, the trapezium rule) is taught inside the record whose mathematics it uses, so students meet
algorithms in context rather than as a separate unit.

## Recommended sequence

| # | Record | Why here |
| --- | --- | --- |
| 1 | Functions toolkit (`functions`) | Domain, composites and inverses are the language every later record uses; composite functions must come before the chain rule. |
| 2 | Transformations (`transformations`) | One transformation toolkit is then reused on every family (polynomial, exponential, log, circular) instead of being retaught. |
| 3 | Polynomials (`polynomials`) | Familiar functions to practise sketching and parameter reasoning; bisection introduces pseudocode early, ready for Newton's method. |
| 4 | Exponentials and logarithms (`exponentials`) | Log laws and exponential equations are needed for the derivative toolkit and later for finding n in binomial problems. |
| 5 | Circular functions (`circular`) | Completes the function families so the derivative toolkit can cover all standard functions at once. |
| 6 | Differentiation (`differentiation`) | All standard derivatives together, then chain, product and quotient rules, then tangents: the core of Exam 1. |
| 7 | Using derivatives (`derivatives`) | Applications straight after the rules while they are fresh; Newton's method reuses tangents and the bisection pseudocode. |
| 8 | Discrete random variables (`discrete`) | Departs from textbook order: discrete probability needs no calculus, so it is brought forward to break up the calculus block and give probability a spaced first exposure in Unit 3. |
| 9 | Binomial distribution (`binomial`) | Follows discrete distributions directly; reuses log equations (finding n) as interleaved practice. |
| 10 | Integration (`integration`) | Antidifferentiation returns after a gap, which forces retrieval of the derivative toolkit; required before continuous random variables. |
| 11 | Continuous random variables (`continuous`) | Applies definite integrals and mirrors the discrete mean and variance results learned earlier. |
| 12 | Normal distribution (`normal`) | A special continuous distribution; standardisation uses the linear change of variable results. |
| 13 | Sampling and confidence intervals (`sampling`) | Draws on binomial and normal together; finishes the course and leads into exam revision. |

### Where and why this departs from the textbooks

Cambridge and Jacaranda both run functions, then all of calculus, then all of probability.
Cadence keeps the functions-first start but changes the middle:

1. **Discrete and binomial come between differentiation and integration.** Neither needs
   calculus. Moving them forward (a) gives probability a first exposure in Unit 3 so it is
   not crammed into the last weeks before the exam, (b) puts a gap between differentiation
   and antidifferentiation, so integration starts with retrieval of the derivative toolkit
   (spaced practice) instead of straight repetition, and (c) gives the binomial record
   natural interleaved practice with log equations (finding the least n).
2. **Exponentials and circular functions come before any Units 3 and 4 calculus**, so the
   rebuilt `derivative-toolkit` can teach every standard derivative in one place. This
   matches the textbooks' order but is now a hard dependency in the graph.
3. **Pseudocode is spread out**: bisection in Polynomials, Newton's method in Using
   derivatives, the trapezium rule in Integration. Each later algorithm reuses the loop
   tracing skills of the one before.
4. **Continuous random variables wait for Integration** (hard dependency), and Normal waits
   for linear changes of variable, because standardising is a linear change of variable.

Cross-record interleaving partners (the `related` field) should drive warm-ups and replays,
for example: `composite` with `chain-rule`, `inverse` with `log-graphs`, `average-value`
with `rates-of-change-34`, `discrete-mean-variance` with `linear-change-variable`, and
`binomial-find-n-p` with `exponential-equations`.

Schools that must follow the textbook order (for SAC timing) can: every prerequisite of
Discrete and Binomial is in Units 1 and 2, so those two records can move anywhere.

## Prerequisite graph

Record-level dependencies (an arrow means some skill in the later record has a prerequisite
skill in the earlier record). Units 1 and 2 skills are assumed before everything.

```mermaid
graph LR
  functions --> transformations
  functions --> polynomials
  transformations --> polynomials
  functions --> exponentials
  transformations --> exponentials
  transformations --> circular
  functions --> differentiation
  exponentials --> differentiation
  circular --> differentiation
  functions --> derivatives
  polynomials --> derivatives
  differentiation --> derivatives
  polynomials --> integration
  differentiation --> integration
  discrete --> binomial
  exponentials --> binomial
  functions --> continuous
  discrete --> continuous
  integration --> continuous
  continuous --> normal
  discrete --> sampling
  binomial --> sampling
  normal --> sampling
```

Key skill-level links behind those arrows:

| Record | Depends on (skill: needs) |
| --- | --- |
| Transformations | all tracks: `domain-range` |
| Polynomials | `polynomial-graphs`: `combining`; `polynomial-parameters`: `parameter-systems` |
| Exponentials | `exponential-graphs`: `combining`; `log-graphs`: `inverse` |
| Circular | `sin-cos-graphs`: `combining` |
| Differentiation | `derivative-toolkit`: `index-log-laws`, `exact-values`, `first-principles`; `chain-rule`: `composite` |
| Using derivatives | `derivative-graphs`, `stationary-points`: `polynomial-graphs`; `optimisation`: `domain-range`; `newtons-method`: `bisection`, `tangents-normals` |
| Integration | `antiderivatives`: `derivative-toolkit`, `chain-rule`; `integration-by-recognition`: `product-quotient`; `area`: `polynomial-graphs` |
| Discrete | Units 1 and 2 probability only |
| Binomial | `binomial-probabilities`: `discrete-distributions`, `counting`; `binomial-find-n-p`: `index-log-laws` |
| Continuous | `pdfs`: `definite-integrals`, `discrete-distributions`; `piecewise-densities`: `algebra-of-functions` |
| Normal | `standard-normal`: `pdfs`, `linear-change-variable` |
| Sampling | `sample-proportions`: `binomial-mean-variance`; `sample-proportion-distribution`: `standard-normal`; `confidence-intervals`: `inverse-normal` |

### Units 1 and 2 prerequisite skills

| Skill | Title | Area | Needs | Needed directly by (Units 3 and 4) |
| --- | --- | --- | --- | --- |
| `algebra-basics` | Expanding, factorising and algebraic fractions | algebra | - | `factor-theorem` |
| `linear-equations` | Linear equations, inequalities and literal equations | algebra | `algebra-basics` | `parameter-systems` |
| `coordinate-geometry` | Straight lines, gradient and coordinate geometry | functions | `linear-equations` | `tangents-normals` |
| `simultaneous-linear` | Simultaneous linear equations | algebra | `linear-equations` | `parameter-systems`, `polynomial-rules`, `normal-find-parameters` |
| `quadratics` | Quadratic equations and graphs | algebra | `algebra-basics` | `domain-range`, `polynomial-parameters`, `exponential-equations` |
| `function-notation` | Relations, functions and function notation | functions | `algebra-basics` | `domain-range` |
| `index-laws` | Index laws and rational exponents | algebra | `algebra-basics` | `functional-equations`, `index-log-laws` |
| `polynomial-basics` | Polynomials and cubic graphs | algebra | `quadratics` | `factor-theorem` |
| `power-functions` | Power functions: hyperbola, truncus and square root | functions | `function-notation`, `index-laws` | `domain-range` |
| `exponential-log-intro` | Exponential functions and the logarithm as an index | algebra | `index-laws` | `index-log-laws` |
| `trig-ratios` | Trigonometric ratios, radians and the unit circle | functions | `coordinate-geometry` | `exact-values` |
| `rates-of-change` | Average and instantaneous rates of change | calculus | `coordinate-geometry`, `function-notation` | `rates-of-change-34` |
| `first-principles` | The derivative from first principles | calculus | `rates-of-change`, `algebra-basics` | `derivative-toolkit` |
| `polynomial-derivatives` | Differentiating polynomials | calculus | `first-principles`, `index-laws` | `derivative-toolkit` |
| `antidifferentiation-intro` | Antidifferentiating polynomials | calculus | `polynomial-derivatives` | `antiderivatives` |
| `probability-basics` | Probability rules, Venn diagrams and tables | probability | - | `probability-review` |
| `conditional-independence-12` | Conditional probability, independence and tree diagrams | probability | `probability-basics` | `probability-review`, `binomial-probabilities` |
| `counting` | Combinations and Pascal's triangle | probability | `probability-basics` | `binomial-probabilities` |

## Skills by record

Objectives are written as "Students can ..." (shortened here). Two misconceptions per skill
are shown; the code has 2 to 4. `(verify)` marks a skill flagged `verify: true`.

### 1. Functions toolkit

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Domain, range and function notation (`domain-range`) | state the maximal (implied) domain of polynomial, power, exponential, logarithmic and circular functions and combinations of them.<br>find the range of a function over a restricted domain, using turning points and endpoints.<br>write functions in full f: D -> R notation. | Finds the range of f(x) = x^2 on [-1, 2] as [1, 4] by evaluating only the endpoints.<br>Gives the maximal domain of log_e(2 - x) as (2, inf) (solves the inequality in the wrong direction). (cause: `linear-equations`) | `function-notation`, `power-functions`, `quadratics` |
| Composite functions (`composite`) | form f(g(x)) and state when it exists: the range of g must be a subset of the domain of f.<br>state the domain of f o g (equal to the domain of g) and find its range.<br>restrict the domain of g so a composite is defined. | Applies f first when forming f(g(x)).<br>Checks dom g against ran f (the wrong pair) when deciding whether f o g exists. | `domain-range` |
| Inverse functions (`inverse`) | explain that only a one-to-one function has an inverse function, and restrict a domain to make one.<br>find the rule of f^(-1), with dom f^(-1) = ran f and ran f^(-1) = dom f.<br>sketch f^(-1) by reflecting in y = x and find intersections of f and f^(-1). | Interprets f^(-1)(x) as 1/f(x).<br>Keeps the plus-or-minus when solving for y and does not choose the branch from ran f^(-1). | `domain-range`, `composite` |
| Sums, products and piecewise functions (`algebra-of-functions`) | form f + g, f - g and f g with domain dom f n dom g.<br>sketch a sum of functions by addition of ordinates.<br>define and sketch hybrid (piecewise) functions and find parameters that make them continuous. | Uses the union instead of the intersection of the domains for f + g.<br>Includes a boundary point in both pieces of a hybrid function, or in neither. | `domain-range` |
| Simultaneous equations with a parameter (`parameter-systems`) | find values of a parameter for which a system of two (or three) linear equations has a unique solution, no solution or infinitely many solutions.<br>interpret each case geometrically (intersecting, parallel or coincident lines). | Sets gradients equal and declares "no solution" without checking whether the lines coincide.<br>Gives the unique-solution case as the single excluded value, e.g. "k = 2" instead of "k in R \ {2, -2}". | `simultaneous-linear`, `linear-equations` |
| Functional equations (verify) (`functional-equations`) | verify whether a given function satisfies a functional equation such as f(x + y) = f(x) f(y) or f(xy) = f(x) + f(y).<br>produce a counterexample to show a property fails. | Checks a single numerical case and claims the equation holds for all x and y.<br>Assumes f(x + y) = f(x) + f(y) for every f, e.g. (x + y)^2 = x^2 + y^2. (cause: `index-laws`) | `domain-range`, `index-laws` |

### 2. Transformations

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Translations (`translations`) | apply y = f(x - h) + k as a translation of h units in the positive x direction and k units in the positive y direction.<br>map points and asymptotes under a translation. | Translates y = f(x + 3) three units to the right.<br>Confuses adding inside the function (horizontal) with adding outside (vertical). | `domain-range` |
| Dilations and reflections (`dilations`) | apply a dilation of factor a from the x-axis (y = a f(x)) and of factor b from the y-axis (y = f(x/b)).<br>apply reflections in the x-axis (y = -f(x)) and y-axis (y = f(-x)). | Writes y = f(3x) for a dilation of factor 3 from the y-axis (should be f(x/3)).<br>Confuses "from the x-axis" (vertical stretch) with "parallel to the x-axis" (horizontal stretch). | `domain-range` |
| Combining transformations (`combining`) | apply a sequence of transformations in a given order and write the image rule.<br>use the mapping (x, y) -> (x', y') to find the image of a curve by substitution. | Applies the steps in the wrong order, e.g. translates then dilates when the question dilates first.<br>Writes f(2x - 1) for "dilate by 1/2 from the y-axis then translate 1 right" (should be f(2(x - 1)) = f(2x - 2)). | `translations`, `dilations` |
| Reading a rule backwards (`backwards`) | describe a sequence of transformations that maps y = f(x) onto a given image such as y = a f(b(x - h)) + k.<br>find the sequence that maps an image back to the original. | Reads y = f(3x - 6) as a translation of 6 right (does not factor to f(3(x - 2))).<br>Reverses a sequence but keeps the original order of steps. (cause: `combining`) | `combining` |

### 3. Polynomials

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Division and the factor theorem (`factor-theorem`) | divide a polynomial by a linear factor and state quotient and remainder.<br>use the remainder and factor theorems: P(a) is the remainder on division by (x - a), and P(a) = 0 exactly when (x - a) is a factor.<br>fully factorise cubics and quartics. | Tests P(-2) to check whether (x - 2) is a factor.<br>Stops after one linear factor and leaves a factorisable quadratic quotient. (cause: `quadratics`) | `polynomial-basics`, `algebra-basics` |
| Graphs of cubics and quartics (`polynomial-graphs`) | sketch cubics and quartics from factored or turning-point form, showing intercepts and end behaviour.<br>relate root multiplicity to the graph: crossing, touching (even) or a stationary point of inflection (triple). | Draws the graph crossing the axis at a repeated (squared) factor.<br>Places a turning point exactly midway between two x-intercepts for a cubic. | `factor-theorem`, `combining` |
| Finding rules from graphs (`polynomial-rules`) | determine the rule of a polynomial from intercepts, a turning point or a given point.<br>set up and solve simultaneous equations for unknown coefficients. | Writes y = (x + 1)(x - 2)^2 from the intercepts and forgets to find the leading coefficient a.<br>Uses a single factor where the graph touches the axis. (cause: `polynomial-graphs`) | `polynomial-graphs`, `simultaneous-linear` |
| Polynomial equations with parameters (`polynomial-parameters`) | find parameter values for which a polynomial equation has a given number of solutions.<br>solve literal polynomial equations and state the general solution in terms of a parameter. | Uses discriminant > 0 for "exactly one solution". (cause: `quadratics`)<br>Forgets that the quadratic factor could share a root with the known linear factor, changing the count. | `factor-theorem`, `quadratics`, `parameter-systems` |
| Bisection, in pseudocode (verify) (`bisection`) | carry out the bisection method by hand for a few iterations from a sign change.<br>read, trace and complete pseudocode for bisection, including the stopping condition. | Keeps the half-interval with no sign change.<br>Treats a sign change across an asymptote as evidence of a root. (cause: `power-functions`) | `polynomial-graphs` |

### 4. Exponentials and logarithms

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Index and log laws (`index-log-laws`) | apply log_a(xy) = log_a x + log_a y, log_a(x/y) = log_a x - log_a y and log_a(x^n) = n log_a x.<br>simplify and evaluate expressions involving e and log_e exactly. | Writes log(a + b) = log a + log b.<br>Writes log a / log b = log a - log b. | `index-laws`, `exponential-log-intro` |
| Exponential equations (`exponential-equations`) | solve exponential and log equations exactly, including those that reduce to a quadratic in e^x.<br>reject solutions outside the domain (e.g. e^x = -2 or log of a negative). | Does not recognise e^(2x) - 5e^x + 6 = 0 as a quadratic in e^x. (cause: `quadratics`)<br>Keeps e^x = -1 and writes x = log_e(-1). | `index-log-laws`, `quadratics` |
| Graphs of exponentials (`exponential-graphs`) | sketch y = A e^(k(x - h)) + c showing the asymptote y = c, the y-intercept and any x-intercept exactly.<br>state the range of a transformed exponential. | Draws the asymptote of y = e^x - 3 at y = 0.<br>Gives the y-intercept of y = 2e^x - 3 as (0, 2). | `index-log-laws`, `combining` |
| Graphs of logarithms (`log-graphs`) | sketch y = a log_e(b(x - h)) + k with the vertical asymptote x = h and exact intercepts.<br>find the inverse of an exponential function as a logarithmic function, and vice versa. | Places the asymptote of y = log_e(x + 2) at x = 2.<br>Moves the asymptote of y = log_e(3x) to x = 1/3 (a dilation from the y-axis keeps x = 0). (cause: `dilations`) | `exponential-graphs`, `inverse` |
| Exponential models (`exponential-models`) | model growth and decay with A(t) = A0 e^(kt) (+ c) and find parameters from data.<br>answer questions about doubling time, half-life and long-term behaviour. | Uses a time value in the wrong units (e.g. hours versus minutes) or measured from the wrong starting time.<br>Rounds k early and carries the error into later answers. | `exponential-equations`, `exponential-graphs` |

### 5. Circular functions

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Exact values and the unit circle (`exact-values`) | give exact values of sin, cos and tan at multiples of pi/6 and pi/4.<br>use symmetry, e.g. sin(pi - x) = sin x and cos(-x) = cos x, to evaluate in any quadrant. | Gives cos(2pi/3) = 1/2 (drops the negative in the second quadrant).<br>Swaps sin(pi/6) and cos(pi/6). (cause: `trig-ratios`) | `trig-ratios` |
| Solving trig equations (`trig-equations`) | solve equations such as 2 sin(2x) = sqrt(3) over a given domain, finding every solution.<br>solve equations of the form sin(x) = k cos(x) by dividing to get tan(x). | Does not extend the domain for the argument 2x, so finds only half the solutions.<br>Gives only the principal value from the inverse function. | `exact-values` |
| Graphs of sine and cosine (`sin-cos-graphs`) | sketch y = a sin(n(x - h)) + k and y = a cos(n(x - h)) + k over a given domain, showing endpoints and intercepts.<br>state amplitude \|a\|, period 2pi/n and range [k - \|a\|, k + \|a\|]. | Gives the period of sin(3x) as 6pi (multiplies instead of dividing).<br>Reads sin(2x - pi) as a horizontal translation of pi instead of pi/2. (cause: `backwards`) | `exact-values`, `combining` |
| Graphs of tangent (`tan-graphs`) | sketch y = a tan(n(x - h)) + k with period pi/n and vertical asymptotes.<br>find the equations of asymptotes over a given domain. | Uses period 2pi/n for a tangent graph. (cause: `sin-cos-graphs`)<br>Draws asymptotes where sin x = 0 instead of where cos x = 0. | `sin-cos-graphs` |
| General solutions (verify) (`general-solutions`) | write general solutions: for cos x = a, x = 2k pi +/- arccos(a); for tan x = a, x = k pi + arctan(a); for sin x = a, x = 2k pi + arcsin(a) or x = (2k + 1) pi - arcsin(a), with k an integer.<br>use a general solution to find specific solutions or count solutions. | Omits "k in Z" or writes k in R.<br>Uses 2k pi for tangent, missing half of the solutions. (cause: `tan-graphs`) | `trig-equations` |
| Modelling with circular functions (`circular-models`) | build a sine or cosine model from a context (tides, temperature, Ferris wheel) given maximum, minimum and period.<br>answer interval and time questions from a model, e.g. how long the depth exceeds a value. | Uses the period itself as n in sin(nt). (cause: `sin-cos-graphs`)<br>Gives a time of day when asked for a duration, or the reverse. | `sin-cos-graphs`, `trig-equations` |

### 6. Differentiation

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Derivatives of the standard functions (`derivative-toolkit`) | differentiate x^n for rational n, e^(kx), log_e(kx), sin(kx), cos(kx) and tan(kx), and linear combinations of them.<br>interpret f'(x) as the gradient function and evaluate f'(a) exactly.<br>rewrite roots and reciprocals as powers before differentiating. | Differentiates cos x as sin x (drops the negative).<br>Differentiates log_e(3x) as 3/x instead of 1/x. | `first-principles`, `polynomial-derivatives`, `index-log-laws`, `exact-values` |
| Chain rule (`chain-rule`) | differentiate composite functions using dy/dx = dy/du * du/dx, or (f(g(x)))' = f'(g(x)) g'(x).<br>differentiate (ax + b)^n, e^(g(x)), log_e(g(x)) and sin(g(x)) forms. | Omits the inner derivative: d/dx (2x + 1)^5 = 5(2x + 1)^4.<br>Differentiates the inside as well as multiplying: d/dx sin(x^2) = cos(2x) * 2x. | `derivative-toolkit`, `composite` |
| Product and quotient rules (`product-quotient`) | apply (uv)' = u'v + uv' and (u/v)' = (u'v - uv')/v^2.<br>combine product, quotient and chain rules and simplify the result by factorising. | Writes (uv)' = u'v'.<br>Reverses the numerator of the quotient rule, giving uv' - u'v. | `derivative-toolkit` |
| Tangents and normals (`tangents-normals`) | find the equation of the tangent y - f(a) = f'(a)(x - a) at a point on a curve.<br>find the normal using gradient -1/f'(a), including the vertical normal when f'(a) = 0.<br>find points where the tangent has a given gradient or passes through a given external point. | Uses f'(x) (still containing x) as the gradient in the line equation.<br>Uses 1/f'(a) or -f'(a) as the normal gradient. (cause: `coordinate-geometry`) | `chain-rule`, `coordinate-geometry` |

### 7. Using derivatives

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Graphs of derivative functions (`derivative-graphs`) | sketch the graph of f' from the graph of f, and identify features of f from the graph of f'.<br>identify where a function is not differentiable (corners, cusps, discontinuities, endpoints). | Sketches f' with the same turning points as f (copies the shape).<br>Includes the join point of a hybrid function in the domain of f' where the pieces meet at a corner. (cause: `algebra-of-functions`) | `derivative-toolkit`, `polynomial-graphs` |
| Stationary points (`stationary-points`) | find stationary points by solving f'(x) = 0 and determine their nature with a sign diagram or the second derivative.<br>state intervals where a function is strictly increasing or decreasing.<br>find points of inflection using the second derivative. | Gives only the x-coordinate of a stationary point.<br>Excludes the stationary point from a strictly increasing interval (VCAA accepts the closed interval, e.g. [0, inf) for x^2). | `chain-rule`, `product-quotient`, `polynomial-graphs` |
| Maximum and minimum problems (`optimisation`) | write a quantity as a function of one variable using a constraint, with its practical domain.<br>find absolute maxima and minima on a closed interval, checking endpoints. | Reports a local maximum as the absolute maximum without checking endpoints.<br>Gives the x value that maximises when the question asks for the maximum value (or the reverse). | `stationary-points`, `domain-range` |
| Rates of change (`rates-of-change-34`) | find and interpret instantaneous rates of change in context, with units.<br>distinguish average and instantaneous rates of change over an interval. | Finds the average rate as the mean of two instantaneous rates. (cause: `rates-of-change`)<br>Evaluates the model instead of its derivative when asked how fast it changes. | `chain-rule`, `rates-of-change` |
| Approximations (verify) (`linear-approximation`) | use f(a + h) ~ f(a) + h f'(a) to approximate a value.<br>decide whether the approximation over- or underestimates from the concavity of the graph. | Chooses a so that f(a) is not exactly known, defeating the method.<br>Uses h = +0.1 when approximating f(a - 0.1). | `tangents-normals` |
| Newton's method, in pseudocode (`newtons-method`) | apply x(n+1) = x(n) - f(x(n))/f'(x(n)) to approximate a root.<br>trace and complete pseudocode for Newton's method, including a tolerance-based stopping rule.<br>explain when the method fails or converges to an unexpected root (e.g. f'(x0) = 0 or near a turning point). | Adds f(x)/f'(x) instead of subtracting it.<br>Does not recognise that a starting value at a stationary point gives division by zero. (cause: `tangents-normals`) | `tangents-normals`, `bisection` |

### 8. Discrete random variables

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Probability review (`probability-review`) | apply the addition rule, multiplication rule and law of total probability.<br>use tables, trees and Venn diagrams to find probabilities of compound events. | Keeps probabilities constant across draws made without replacement.<br>Multiplies probabilities of events that are not independent. (cause: `conditional-independence-12`) | `probability-basics`, `conditional-independence-12` |
| Discrete distributions (`discrete-distributions`) | decide whether a table or rule defines a discrete probability distribution (all 0 <= p(x) <= 1 and the sum is 1).<br>find probabilities of events such as Pr(X >= 2) and unknown parameters in a distribution. | Includes or excludes the boundary wrongly: Pr(X > 2) taken as Pr(X >= 2).<br>Accepts a parameter value that makes some p(x) negative. | `probability-review` |
| Mean and variance (`discrete-mean-variance`) | calculate E(X) = sum of x p(x), Var(X) = E(X^2) - [E(X)]^2 and the standard deviation.<br>use E(aX + b) = aE(X) + b and Var(aX + b) = a^2 Var(X). | Computes [E(X)]^2 in place of E(X^2).<br>Writes Var(2X + 3) = 2 Var(X) + 3. | `discrete-distributions` |
| Conditional probability (`conditional-probability-34`) | calculate conditional probabilities involving random variables, e.g. Pr(X = 3 \| X >= 2).<br>reverse a conditional with a tree diagram (Bayes-style reasoning). | Uses Pr(X = 3) times Pr(X >= 2) as the numerator.<br>Confuses Pr(A \| B) with Pr(B \| A). (cause: `conditional-independence-12`) | `probability-review`, `discrete-distributions` |

### 9. Binomial distribution

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Binomial probabilities (`binomial-probabilities`) | recognise a binomial situation (fixed n, independent trials, two outcomes, constant p).<br>calculate Pr(X = x) = nCx p^x (1 - p)^(n - x) by hand and cumulative probabilities with CAS. | Omits nCx, giving the probability of one particular order only. (cause: `counting`)<br>Uses CAS cdf from 0 to 3 for Pr(X < 3). | `discrete-distributions`, `counting`, `conditional-independence-12` |
| Mean and variance of a binomial (`binomial-mean-variance`) | use E(X) = np, Var(X) = np(1 - p) and sd(X) = sqrt(np(1 - p)).<br>find n and p from a given mean and variance. | Uses the standard deviation where the variance is given.<br>Solves Var/E = p rather than 1 - p. | `binomial-probabilities`, `discrete-mean-variance` |
| Finding n and p (`binomial-find-n-p`) | find the least n such that Pr(X >= 1) exceeds a value, solving 1 - (1 - p)^n > c with logs or CAS.<br>find p given a probability statement, using CAS where needed. | Rounds n down (to the nearest integer) when the least n is required.<br>Does not reverse the inequality after dividing by log_e(0.9) < 0. (cause: `linear-equations`) | `binomial-probabilities`, `index-log-laws` |

### 10. Integration

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Antiderivatives (`antiderivatives`) | antidifferentiate x^n (n not -1), (ax + b)^n, 1/(ax + b), e^(kx), sin(kx) and cos(kx).<br>find a particular antiderivative from a given point or condition. | Antidifferentiates sin x as cos x (sign error).<br>Multiplies by k instead of dividing when antidifferentiating e^(kx) or cos(kx). (cause: `chain-rule`) | `antidifferentiation-intro`, `derivative-toolkit`, `chain-rule` |
| Definite integrals (`definite-integrals`) | evaluate definite integrals exactly using the fundamental theorem of calculus.<br>apply properties: linearity, reversing limits changes sign, and splitting the interval. | Calculates F(a) - F(b).<br>Treats the integral of (f(x) + 2) from 1 to 4 as (integral of f) + 2, forgetting to multiply 2 by the interval width. | `antiderivatives` |
| Area under and between curves (`area`) | find the area between a curve and the x-axis, splitting the integral at x-intercepts.<br>find the area between two curves as the integral of (upper - lower) between intersection points. | Integrates straight across an x-intercept so positive and negative areas cancel.<br>Subtracts the upper curve from the lower and reports a negative area. | `definite-integrals`, `polynomial-graphs` |
| Integration by recognition (`integration-by-recognition`) | differentiate a given function and use the result to find an antiderivative of a related function.<br>rearrange the derivative to isolate the required integrand, handling leftover terms and constants. | Forgets to antidifferentiate the leftover term, e.g. from d/dx(x log_e x) = log_e x + 1 concludes integral of log_e x is x log_e x.<br>Does not divide by the constant factor in the derivative result. | `antiderivatives`, `product-quotient`, `chain-rule` |
| Average value (`average-value`) | calculate the average value of a function on [a, b] as (1/(b - a)) times the integral from a to b.<br>distinguish average value of a function from average rate of change. | Computes (f(b) - f(a))/(b - a), the average rate of change, instead of the average value. (cause: `rates-of-change`)<br>Averages f(a) and f(b). | `definite-integrals` |
| The trapezium rule, in pseudocode (`trapezium-rule`) | approximate a definite integral with the trapezium rule: (h/2)[f(x0) + 2f(x1) + ... + 2f(x(n-1)) + f(xn)].<br>also use left- and right-endpoint rectangles and compare the estimates.<br>read, trace and complete pseudocode for the trapezium rule and judge over- or underestimation from concavity. | Doubles the first and last function values as well as the interior ones.<br>Confuses the number of strips with the number of points, so h is wrong. | `definite-integrals` |

### 11. Continuous random variables

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Probability density functions (`pdfs`) | verify a probability density function: f(x) >= 0 and the total integral is 1.<br>calculate Pr(a < X < b) as an integral and find unknown constants. | Reads f(a) as Pr(X = a).<br>Checks only that the area is 1 and not that f(x) >= 0 over the support. | `definite-integrals`, `discrete-distributions` |
| Mean, median and variance (`continuous-mean-median-variance`) | calculate E(X) as the integral of x f(x), and Var(X) = E(X^2) - [E(X)]^2.<br>find the median m by solving the integral of f from the lower bound to m equal to 0.5, and other percentiles similarly. | Finds the median by computing the mean (or taking the midpoint of the support).<br>Integrates x f(x) and squares it as E(X^2). | `pdfs`, `discrete-mean-variance` |
| Linear changes of variable (`linear-change-variable`) | use E(aX + b) = aE(X) + b and Var(aX + b) = a^2 Var(X) for continuous random variables.<br>interpret the effect of a change of units on a distribution. | Adds b to the variance. (cause: `discrete-mean-variance`)<br>Multiplies the standard deviation by a^2. | `continuous-mean-median-variance`, `discrete-mean-variance` |
| Piecewise densities (`piecewise-densities`) | work with densities defined in pieces, splitting integrals at the boundaries.<br>find unknown constants and the median of a piecewise density, deciding which piece the median lies in. | Integrates only one piece across an interval that crosses a boundary. (cause: `algebra-of-functions`)<br>Searches for the median in the wrong piece without checking the cumulative area at the boundary. | `pdfs`, `algebra-of-functions` |

### 12. Normal distribution

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Standard normal probabilities (`standard-normal`) | standardise with Z = (X - mu)/sigma and find normal probabilities with CAS.<br>use symmetry and the 68-95-99.7% rule without technology. | Uses the variance as sigma when the distribution is written N(mu, sigma^2).<br>Writes Pr(Z < -1) = -Pr(Z < 1). | `pdfs`, `linear-change-variable` |
| Inverse normal (`inverse-normal`) | find k such that Pr(X < k) = p (or Pr(X > k) = p) with CAS.<br>find symmetric intervals containing a given proportion. | Enters the right-tail area into a left-tail inverse normal command.<br>Gives the z value when the answer is required in the units of X. | `standard-normal` |
| Finding the mean or standard deviation (`normal-find-parameters`) | find an unknown mu or sigma from a probability statement using (k - mu)/sigma = z.<br>find both parameters from two statements by solving simultaneous equations. | Uses a positive z for a value below the mean.<br>Sets up the two equations correctly but cannot solve them. (cause: `simultaneous-linear`) | `inverse-normal`, `simultaneous-linear` |

### 13. Sampling and confidence intervals

| Skill (`id`) | Objectives | Top misconceptions | Prerequisites |
| --- | --- | --- | --- |
| Sample proportions (`sample-proportions`) | distinguish population proportion p from sample proportion p-hat and explain sampling variability.<br>find the exact distribution of p-hat for small samples from X ~ Bi(n, p), with P-hat = X/n. | Converts Pr(P-hat > 0.3) with n = 10 to Pr(X >= 3) instead of Pr(X > 3). (cause: `binomial-probabilities`)<br>Calls p-hat the population proportion. | `binomial-mean-variance`, `probability-review` |
| Distribution of the sample proportion (`sample-proportion-distribution`) | state E(P-hat) = p and sd(P-hat) = sqrt(p(1 - p)/n).<br>use the approximate normal distribution of P-hat for large n to find probabilities. | Uses the normal approximation when the question asks for the exact (binomial) probability.<br>Uses sqrt(np(1 - p)) (the sd of X) as the sd of P-hat. (cause: `binomial-mean-variance`) | `sample-proportions`, `standard-normal`, `binomial-probabilities` |
| Confidence intervals (`confidence-intervals`) | calculate an approximate confidence interval p-hat +/- z sqrt(p-hat(1 - p-hat)/n), with z about 1.96 for 95%.<br>interpret a confidence interval correctly and find the sample size for a given margin of error. | Says there is a 95% probability that p lies in this particular interval.<br>Uses the unknown p instead of p-hat in the standard error. | `sample-proportion-distribution`, `inverse-normal` |

## Items flagged `verify: true`

These could not be confirmed against the 2023 study design text from this environment.

| Skill | Track | Doubt |
| --- | --- | --- |
| `functional-equations` | Functional equations | Functional equations were explicit key knowledge in the previous (2016) Methods study design; we are not sure they remain in the 2023 Units 3 and 4 key knowledge. |
| `bisection` | Bisection, in pseudocode | The bisection method may sit in Units 1 and 2 of the 2023 design, with Newton's method the Units 3 and 4 algorithm. If so, keep the track as revision and lower its weight. |
| `linear-approximation` | Approximations | Linear approximation f(a + h) ~ f(a) + h f'(a) was in the 2016 design; check it is still listed for Units 3 and 4. |
| `general-solutions` | General solutions | Check that general solutions of circular-function equations are still required in Units 3 and 4. |

Also worth checking, though not flagged: whether the trapezium rule objective should include
left and right endpoint rectangle estimates, and whether second derivatives and points of
inflection (in `stationary-points`) are worded as in the current study design.
