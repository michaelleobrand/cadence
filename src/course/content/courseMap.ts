// The whole Units 3 and 4 course as records and tracks, mapped to both textbooks.
// Transformations is playable in the demo; the other records list their planned tracks.
// Textbooks are referenced by chapter only.

export interface PlannedRecord {
  id: string;
  number: number;
  title: string;
  part: 1 | 2 | 3;
  cambridge: string;
  jacaranda: string;
  tracks: string[];
  playable?: boolean;
}

export const PARTS: Record<1 | 2 | 3, string> = {
  1: 'Functions and graphs',
  2: 'Calculus',
  3: 'Probability and statistics',
};

export const COURSE_TITLE = 'Mathematical Methods Units 3 and 4';
export const TEXTBOOKS = {
  cambridge: 'Cambridge Senior Maths Units 3&4, 2nd ed.',
  jacaranda: 'Jacaranda Maths Quest 12, 3rd ed.',
};

export const RECORDS: PlannedRecord[] = [
  { id: 'functions', number: 1, part: 1, title: 'Functions toolkit', cambridge: 'Ch 1, 2 and 7', jacaranda: '1.2, 1.3, 1.8, 3.2, 3.4 to 3.6', tracks: ['Domain, range and function notation', 'Composite functions', 'Inverse functions', 'Sums, products and piecewise functions', 'Simultaneous equations with a parameter', 'Functional equations'] },
  { id: 'transformations', number: 2, part: 1, title: 'Transformations', cambridge: 'Ch 3', jacaranda: '3.3', tracks: ['Translations', 'Dilations and reflections', 'Combining transformations', 'Reading a rule backwards'], playable: true },
  { id: 'polynomials', number: 3, part: 1, title: 'Polynomials', cambridge: 'Ch 4', jacaranda: '1.4 to 1.7, 1.9', tracks: ['Division and the factor theorem', 'Graphs of cubics and quartics', 'Finding rules from graphs', 'Polynomial equations with parameters', 'Bisection, in pseudocode'] },
  { id: 'exponentials', number: 4, part: 1, title: 'Exponentials and logarithms', cambridge: 'Ch 5', jacaranda: 'Topic 4', tracks: ['Index and log laws', 'Exponential equations', 'Graphs of exponentials', 'Graphs of logarithms', 'Exponential models'] },
  { id: 'circular', number: 5, part: 1, title: 'Circular functions', cambridge: 'Ch 6', jacaranda: 'Topic 2', tracks: ['Exact values and the unit circle', 'Solving trig equations', 'Graphs of sine and cosine', 'Graphs of tangent', 'General solutions', 'Modelling with circular functions'] },
  { id: 'differentiation', number: 6, part: 2, title: 'Differentiation', cambridge: 'Ch 9', jacaranda: 'Topic 5, 6.2 to 6.4', tracks: ['The derivative from first principles', 'Chain rule', 'Product and quotient rules', 'Derivatives of exponential, log and circular functions', 'Tangents and normals', 'Graphs of derivative functions'] },
  { id: 'derivatives', number: 7, part: 2, title: 'Using derivatives', cambridge: 'Ch 10', jacaranda: '6.5 to 6.8', tracks: ['Stationary points', 'Maximum and minimum problems', 'Rates of change', 'Approximations', "Newton's method, in pseudocode"] },
  { id: 'integration', number: 8, part: 2, title: 'Integration', cambridge: 'Ch 11', jacaranda: 'Topics 7 and 8', tracks: ['Antiderivatives', 'Definite integrals', 'Area under and between curves', 'Integration by recognition', 'Average value', 'The trapezium rule, in pseudocode'] },
  { id: 'discrete', number: 9, part: 3, title: 'Discrete random variables', cambridge: 'Ch 13', jacaranda: 'Topic 9', tracks: ['Probability review', 'Discrete distributions', 'Mean and variance', 'Conditional probability'] },
  { id: 'binomial', number: 10, part: 3, title: 'Binomial distribution', cambridge: 'Ch 14', jacaranda: 'Topic 10', tracks: ['Binomial probabilities', 'Mean and variance of a binomial', 'Finding n and p'] },
  { id: 'continuous', number: 11, part: 3, title: 'Continuous random variables', cambridge: 'Ch 15', jacaranda: 'Topic 11', tracks: ['Probability density functions', 'Mean, median and variance', 'Linear changes of variable', 'Piecewise densities'] },
  { id: 'normal', number: 12, part: 3, title: 'Normal distribution', cambridge: 'Ch 16', jacaranda: 'Topic 12', tracks: ['Standard normal probabilities', 'Inverse normal', 'Finding the mean or standard deviation'] },
  { id: 'sampling', number: 13, part: 3, title: 'Sampling and confidence intervals', cambridge: 'Ch 17', jacaranda: 'Topic 13', tracks: ['Sample proportions', 'Distribution of the sample proportion', 'Confidence intervals'] },
];

export const TOTAL_TRACKS = RECORDS.reduce((n, r) => n + r.tracks.length, 0);
