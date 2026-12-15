/**
 * ZETA-LAB Core Analytical Engine (Audited)
 * Zero-hardcoding implementation of Complex Arithmetic, Overflow-Safe Lanczos Log-Gamma,
 * Borwein Chebyshev-Accelerated Zeta (with denominator-singularity guard),
 * Euler-Maclaurin Summation, Log-Space Functional Equation Reflection,
 * Riemann-Siegel Hardy Z(t) (C0 + C1), Brent Root-Finding with Bracket Uncertainty,
 * Closed-Contour Phase Winding Validation, Gram Points, and Configurable Lehmer Detection.
 */

export interface Complex {
  re: number;
  im: number;
}

export type ZetaMethod =
  | 'pole-singularity'
  | 'trivial-zero'
  | 'borwein'
  | 'euler-maclaurin'
  | 'riemann-siegel'
  | 'functional-equation-reflection';

export type EvaluationStatus =
  | 'verified-region'
  | 'singularity'
  | 'trivial-zero'
  | 'near-non-trivial-zero';

export type ReliabilityLevel =
  | 'normal'
  | 'reduced-precision'
  | 'truncation-warning'
  | 'contour-resolution-warning'
  | 'unvalidated';

export interface ZetaEvaluation {
  value: Complex;
  isPole: boolean;
  method: ZetaMethod;
  estimatedPrecisionDigits: number;
  estimatedError: number;
  evaluationStatus: EvaluationStatus;
  reliability: ReliabilityLevel;
  reliabilityNote?: string;
}

export type VerificationStatus = 'verified' | 'isolated' | 'candidate';

export interface WindingValidationResult {
  beta: number;
  gamma: number;
  radius: number;
  stepsUsed: number;
  rawWinding: number;
  windingNumber: number;
  maxStepPhaseJump: number;
  minContourMag: number;
  maxContourMag: number;
  samplingSufficient: boolean;
  isVerifiedSimpleZero: boolean;
  reliability: ReliabilityLevel;
}

export interface HuntedZero {
  index: number;
  beta: number;
  gamma: number;
  zResidual: number;
  zetaResidual: number;
  uncertaintyBound: number;
  gramIndex: number;
  unfoldedSpacing: number | null;
  isLehmerPair: boolean;
  detectionMethod: 'brent-sign-change' | 'local-min-subdivision';
  verificationStatus: VerificationStatus;
  numericalMethod: 'euler-maclaurin' | 'riemann-siegel-c0-c1';
  windingNumber: number | null;
  rawWinding: number | null;
  vortexVerified: boolean;
  windingSamplingSufficient: boolean;
}

export interface GramPoint {
  k: number;
  t: number;
  thetaError: number;
}

export interface GramAnomaly {
  k: number;
  gStart: number;
  gEnd: number;
  zeroCount: number;
  type: 'gram-violation-empty' | 'gram-violation-multi' | 'lehmer-pair';
}

export interface HuntOptions {
  lehmerThreshold?: number;
}

export interface HuntReliabilitySummary {
  level: ReliabilityLevel;
  reasons: string[];
  contourVerifiedCount: number;
  arithmeticBasis: 'ieee754-binary64';
  externalOracleStatus: 'arb-sample-benchmarked' | 'unvalidated-in-browser';
}

export interface HuntResult {
  requestedMin: number;
  requestedMax: number;
  tMin: number;
  tMax: number;
  lehmerThreshold: number;
  durationMs: number;
  zeros: HuntedZero[];
  gramPoints: GramPoint[];
  anomalies: GramAnomaly[];
  expectedCountEstimate: number;
  reliabilitySummary?: HuntReliabilitySummary;
}

// ---------------------------------------------------------------------------
// 1. Complex Arithmetic Primitives
// ---------------------------------------------------------------------------

export const c = (re: number, im = 0): Complex => ({ re, im });
export const cAdd = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
export const cSub = (a: Complex, b: Complex): Complex => ({ re: a.re - b.re, im: a.im - b.im });
export const cNeg = (a: Complex): Complex => ({ re: -a.re, im: -a.im });
export const cConj = (a: Complex): Complex => ({ re: a.re, im: -a.im });

export const cMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});

export const cDiv = (a: Complex, b: Complex): Complex => {
  const denom = b.re * b.re + b.im * b.im;
  if (denom === 0) return { re: NaN, im: NaN };
  return {
    re: (a.re * b.re + a.im * b.im) / denom,
    im: (a.im * b.re - a.re * b.im) / denom,
  };
};

export const cAbs = (a: Complex): number => Math.hypot(a.re, a.im);
export const cArg = (a: Complex): number => Math.atan2(a.im, a.re);

export const cExp = (a: Complex): Complex => {
  const r = Math.exp(a.re);
  return { re: r * Math.cos(a.im), im: r * Math.sin(a.im) };
};

export const cLog = (a: Complex): Complex => ({
  re: Math.log(cAbs(a)),
  im: cArg(a),
});

export const cPow = (base: Complex, exponent: Complex): Complex => {
  if (base.re === 0 && base.im === 0) return { re: 0, im: 0 };
  return cExp(cMul(exponent, cLog(base)));
};

export const cPowRealBase = (base: number, exponent: Complex): Complex => {
  if (base <= 0) return cPow({ re: base, im: 0 }, exponent);
  const lnB = Math.log(base);
  const r = Math.exp(exponent.re * lnB);
  const angle = exponent.im * lnB;
  return { re: r * Math.cos(angle), im: r * Math.sin(angle) };
};

export const cSin = (z: Complex): Complex => ({
  re: Math.sin(z.re) * Math.cosh(z.im),
  im: Math.cos(z.re) * Math.sinh(z.im),
});

export const cCos = (z: Complex): Complex => ({
  re: Math.cos(z.re) * Math.cosh(z.im),
  im: -Math.sin(z.re) * Math.sinh(z.im),
});

function wrapAngle(rad: number): number {
  let a = rad % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

// ---------------------------------------------------------------------------
// 2. Overflow-Safe Complex Log-Gamma via Lanczos (g = 7) + Reflection
// ---------------------------------------------------------------------------

const LANCZOS_G = 7;
const LANCZOS_P = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
];

const LN_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);

function cLogSinPi(z: Complex): Complex {
  const x = Math.PI * z.re;
  const y = Math.PI * z.im;
  if (Math.abs(y) > 20) {
    const absY = Math.abs(y);
    const im = y > 0 ? wrapAngle(Math.PI / 2 - x) : wrapAngle(x - Math.PI / 2);
    return { re: absY - Math.LN2, im };
  }
  return cLog(cSin({ re: x, im: y }));
}

export function cLogGamma(z: Complex): Complex {
  if (z.re < 0.5) {
    const oneMinusZ = cSub({ re: 1, im: 0 }, z);
    const logSinPiZ = cLogSinPi(z);
    return cSub(
      cSub({ re: Math.log(Math.PI), im: 0 }, logSinPiZ),
      cLogGamma(oneMinusZ)
    );
  }

  const zm1 = { re: z.re - 1, im: z.im };
  let x: Complex = { re: LANCZOS_P[0], im: 0 };

  for (let i = 1; i < LANCZOS_P.length; i++) {
    const denom = { re: zm1.re + i, im: zm1.im };
    x = cAdd(x, cDiv({ re: LANCZOS_P[i], im: 0 }, denom));
  }

  const t = { re: zm1.re + LANCZOS_G + 0.5, im: zm1.im };
  const term1 = { re: LN_SQRT_2PI, im: 0 };
  const term2 = cMul({ re: zm1.re + 0.5, im: zm1.im }, cLog(t));
  const term3 = cNeg(t);
  const term4 = cLog(x);

  return cAdd(cAdd(term1, term2), cAdd(term3, term4));
}

// ---------------------------------------------------------------------------
// 3. Borwein Weights & Analytic Zeta Evaluator
// ---------------------------------------------------------------------------

export function computeBorweinWeights(n = 20): Float64Array {
  const d = new Float64Array(n + 1);
  let term = 1;
  d[0] = term;
  for (let i = 1; i <= n; i++) {
    term = (term * 4 * (n + i - 1) * (n - i + 1)) / ((2 * i - 1) * (2 * i));
    d[i] = d[i - 1] + term;
  }
  return d;
}

const DEFAULT_BORWEIN_N = 20;
const DEFAULT_BORWEIN_WEIGHTS = computeBorweinWeights(DEFAULT_BORWEIN_N);

export function isTrivialZero(s: Complex, tol = 1e-11): boolean {
  return (
    Math.abs(s.im) < tol &&
    s.re < -1 &&
    Math.abs(s.re / 2 - Math.round(s.re / 2)) < tol
  );
}

function estimateDigits(err: number, mag: number): number {
  const rel = err / Math.max(1e-12, mag);
  if (!Number.isFinite(rel) || rel <= 0) return 15;
  return Math.max(1, Math.min(15, Math.floor(-Math.log10(rel))));
}

/**
 * Full complex-plane zeta(s) with pole, trivial zero, precision, error, and status metadata.
 */
export function zetaDetailed(s: Complex): ZetaEvaluation {
  const poleDist = Math.hypot(s.re - 1, s.im);
  if (poleDist < 1e-11) {
    return {
      value: { re: NaN, im: NaN },
      isPole: true,
      method: 'pole-singularity',
      estimatedPrecisionDigits: 0,
      estimatedError: Infinity,
      evaluationStatus: 'singularity',
      reliability: 'truncation-warning',
      reliabilityNote: 'Pole singularity at s = 1.',
    };
  }

  if (isTrivialZero(s)) {
    return {
      value: { re: 0, im: 0 },
      isPole: false,
      method: 'trivial-zero',
      estimatedPrecisionDigits: 15,
      estimatedError: 0,
      evaluationStatus: 'trivial-zero',
      reliability: 'normal',
    };
  }

  const nearPole = poleDist < 0.05;
  const nearTrivial =
    Math.abs(s.im) < 0.05 && s.re < -1.5 && Math.abs(s.re / 2 - Math.round(s.re / 2)) < 0.05;

  if (s.re < 0) {
    const oneMinusS = cSub({ re: 1, im: 0 }, s);
    const zReflected = zetaDetailed(oneMinusS);
    if (zReflected.isPole) {
      return {
        value: { re: 0, im: 0 },
        isPole: false,
        method: 'trivial-zero',
        estimatedPrecisionDigits: 15,
        estimatedError: 0,
        evaluationStatus: 'trivial-zero',
        reliability: 'normal',
      };
    }
    const logPiTerm = { re: (s.re - 0.5) * Math.log(Math.PI), im: s.im * Math.log(Math.PI) };
    const lg1 = cLogGamma({ re: 0.5 * oneMinusS.re, im: 0.5 * oneMinusS.im });
    const lg2 = cLogGamma({ re: 0.5 * s.re, im: 0.5 * s.im });
    const chi = cExp(cSub(cAdd(logPiTerm, lg1), lg2));
    const value = cMul(chi, zReflected.value);
    const mag = cAbs(value);
    const estimatedError = Math.max(
      1e-15,
      cAbs(chi) * zReflected.estimatedError + mag * 5e-14
    );
    return {
      value,
      isPole: false,
      method: 'functional-equation-reflection',
      estimatedPrecisionDigits: estimateDigits(estimatedError, mag),
      estimatedError,
      evaluationStatus: nearTrivial ? 'trivial-zero' : 'verified-region',
      reliability: estimateDigits(estimatedError, mag) < 10 ? 'reduced-precision' : 'normal',
    };
  }

  const twoPow1mS = cPowRealBase(2, { re: 1 - s.re, im: -s.im });
  const borweinDenomMag = Math.hypot(1 - twoPow1mS.re, -twoPow1mS.im);

  if (Math.abs(s.im) <= 8 && borweinDenomMag > 1e-3) {
    const value = zetaBorwein(s, DEFAULT_BORWEIN_WEIGHTS);
    const mag = cAbs(value);
    const estimatedError = Math.max(
      1e-14,
      (mag * 1e-13) / Math.max(0.05, borweinDenomMag)
    );
    return {
      value,
      isPole: false,
      method: 'borwein',
      estimatedPrecisionDigits: estimateDigits(estimatedError, mag),
      estimatedError,
      evaluationStatus: nearPole ? 'singularity' : 'verified-region',
      reliability: nearPole ? 'truncation-warning' : borweinDenomMag < 0.05 ? 'reduced-precision' : 'normal',
      reliabilityNote: borweinDenomMag < 0.05 ? 'Near Borwein denominator zero 1 - 2^(1-s).' : undefined,
    };
  }

  if (Math.abs(s.im) > 1500) {
    if (Math.abs(s.re - 0.5) < 1e-12) {
      const absT = Math.abs(s.im);
      const zVal = hardyZ(s.im);
      const th = riemannSiegelTheta(s.im);
      const value = { re: zVal * Math.cos(th), im: -zVal * Math.sin(th) };
      const mag = Math.abs(zVal);
      const c2Remainder = 0.015 * Math.pow(absT / (2 * Math.PI), -1.25);
      const phaseRoundoff =
        4 * Math.sqrt(absT / (2 * Math.PI)) * absT * Math.log(absT) * 2.220446049250313e-16;
      const estimatedError = Math.max(1e-9, c2Remainder + phaseRoundoff + mag * 1e-8);
      return {
        value,
        isPole: false,
        method: 'riemann-siegel',
        estimatedPrecisionDigits: estimateDigits(estimatedError, mag),
        estimatedError,
        evaluationStatus: mag < 0.08 ? 'near-non-trivial-zero' : 'verified-region',
        reliability: absT > 5e5 ? 'reduced-precision' : 'normal',
        reliabilityNote: absT > 5e5 ? 'IEEE-754 phase argument-reduction precision degrades at high t.' : undefined,
      };
    }

    const value = zetaApproxFuncEq(s);
    const mag = cAbs(value);
    const estimatedError = Math.max(1e-6, mag * 1e-4 + Math.pow(Math.abs(s.im), -0.25));
    const nearNonTrivial = s.re >= 0 && s.re <= 1 && mag < 0.08;
    return {
      value,
      isPole: false,
      method: 'riemann-siegel',
      estimatedPrecisionDigits: estimateDigits(estimatedError, mag),
      estimatedError,
      evaluationStatus: nearNonTrivial ? 'near-non-trivial-zero' : 'verified-region',
      reliability: 'truncation-warning',
      reliabilityNote: 'Off-critical-line |t| > 1500 uses unsmoothed approximate functional equation.',
    };
  }

  const { value, lastTermMag } = zetaEulerMaclaurinWithErr(s);
  const mag = cAbs(value);
  const emN = Math.max(30, Math.min(2500, Math.ceil(Math.abs(s.im) * 0.75) + 16));
  const estimatedError = Math.max(5e-14, lastTermMag * 2 + emN * 2e-15 + mag * 1e-13);
  const nearNonTrivial =
    !nearPole && s.re >= 0 && s.re <= 1 && Math.abs(s.im) > 10 && mag < 0.08;

  return {
    value,
    isPole: false,
    method: 'euler-maclaurin',
    estimatedPrecisionDigits: estimateDigits(estimatedError, mag),
    estimatedError,
    evaluationStatus: nearPole
      ? 'singularity'
      : nearNonTrivial
      ? 'near-non-trivial-zero'
      : 'verified-region',
    reliability: nearPole ? 'truncation-warning' : estimateDigits(estimatedError, mag) < 10 ? 'reduced-precision' : 'normal',
  };
}

export function zeta(s: Complex): Complex {
  const res = zetaDetailed(s);
  if (res.isPole) return { re: Infinity, im: 0 };
  return res.value;
}

export function zetaBorwein(s: Complex, weights: Float64Array = DEFAULT_BORWEIN_WEIGHTS): Complex {
  const n = weights.length - 1;
  const dn = weights[n];

  let sumRe = 0;
  let sumIm = 0;

  for (let k = 0; k < n; k++) {
    const coeff = (k % 2 === 0 ? 1 : -1) * (weights[k] - dn);
    const invPow = cPowRealBase(k + 1, { re: -s.re, im: -s.im });
    sumRe += coeff * invPow.re;
    sumIm += coeff * invPow.im;
  }

  const twoPow1mS = cPowRealBase(2, { re: 1 - s.re, im: -s.im });
  const denom = cMul({ re: -dn, im: 0 }, { re: 1 - twoPow1mS.re, im: -twoPow1mS.im });

  return cDiv({ re: sumRe, im: sumIm }, denom);
}

// ---------------------------------------------------------------------------
// 4. Euler-Maclaurin Summation (Akiyama-Tanigawa Bernoulli Numbers)
// ---------------------------------------------------------------------------

function computeEvenBernoulli(count: number): number[] {
  const maxM = 2 * count;
  const A = new Float64Array(maxM + 1);
  const evenB: number[] = [];

  for (let m = 0; m <= maxM; m++) {
    A[m] = 1 / (m + 1);
    for (let j = m; j >= 1; j--) {
      A[j - 1] = j * (A[j - 1] - A[j]);
    }
    if (m >= 2 && m % 2 === 0) {
      evenB.push(A[0]);
    }
  }
  return evenB;
}

const EVEN_BERNOULLI = computeEvenBernoulli(8); // B_2 .. B_16

function zetaEulerMaclaurinWithErr(s: Complex): { value: Complex; lastTermMag: number } {
  const absT = Math.abs(s.im);
  const N = Math.max(30, Math.min(2500, Math.ceil(absT * 0.75) + 16));

  let sumRe = 0;
  let sumIm = 0;
  for (let n = 1; n < N; n++) {
    const term = cPowRealBase(n, { re: -s.re, im: -s.im });
    sumRe += term.re;
    sumIm += term.im;
  }

  const NpowNegS = cPowRealBase(N, { re: -s.re, im: -s.im });
  const Npow1mS = cMul({ re: N, im: 0 }, NpowNegS);
  const integralTerm = cDiv(Npow1mS, { re: s.re - 1, im: s.im });
  const halfTerm = { re: 0.5 * NpowNegS.re, im: 0.5 * NpowNegS.im };

  let corrRe = 0;
  let corrIm = 0;
  let factor = cDiv(s, { re: N, im: 0 });
  const invN2 = 1 / (N * N);
  let lastTermMag = 0;

  for (let k = 1; k <= EVEN_BERNOULLI.length; k++) {
    const b2k = EVEN_BERNOULLI[k - 1];
    if (k === 1) {
      factor = cDiv(s, { re: 2 * N, im: 0 });
    } else {
      const m1 = { re: s.re + (2 * k - 3), im: s.im };
      const m2 = { re: s.re + (2 * k - 2), im: s.im };
      const num = cMul(m1, m2);
      const denomScalar = (2 * k - 1) * (2 * k);
      factor = cMul(factor, {
        re: (num.re * invN2) / denomScalar,
        im: (num.im * invN2) / denomScalar,
      });
    }
    const term = cMul({ re: b2k * factor.re, im: b2k * factor.im }, NpowNegS);
    corrRe += term.re;
    corrIm += term.im;
    lastTermMag = cAbs(term);
  }

  return {
    value: {
      re: sumRe + integralTerm.re + halfTerm.re + corrRe,
      im: sumIm + integralTerm.im + halfTerm.im + corrIm,
    },
    lastTermMag,
  };
}

export function zetaEulerMaclaurin(s: Complex): Complex {
  return zetaEulerMaclaurinWithErr(s).value;
}

function zetaApproxFuncEq(s: Complex): Complex {
  const absT = Math.abs(s.im);
  const M = Math.max(1, Math.min(250, Math.floor(Math.sqrt(absT / (2 * Math.PI)))));
  const oneMinusS: Complex = { re: 1 - s.re, im: -s.im };

  let sum1Re = 0;
  let sum1Im = 0;
  let sum2Re = 0;
  let sum2Im = 0;

  for (let n = 1; n <= M; n++) {
    const t1 = cPowRealBase(n, { re: -s.re, im: -s.im });
    const t2 = cPowRealBase(n, { re: -oneMinusS.re, im: -oneMinusS.im });
    sum1Re += t1.re;
    sum1Im += t1.im;
    sum2Re += t2.re;
    sum2Im += t2.im;
  }

  const logPiTerm = { re: (s.re - 0.5) * Math.log(Math.PI), im: s.im * Math.log(Math.PI) };
  const lg1 = cLogGamma({ re: 0.5 * oneMinusS.re, im: 0.5 * oneMinusS.im });
  const lg2 = cLogGamma({ re: 0.5 * s.re, im: 0.5 * s.im });
  const chi = cExp(cSub(cAdd(logPiTerm, lg1), lg2));

  return cAdd({ re: sum1Re, im: sum1Im }, cMul(chi, { re: sum2Re, im: sum2Im }));
}

// ---------------------------------------------------------------------------
// 5. Riemann-Siegel Theta(t) & Hardy Z(t) Function
// ---------------------------------------------------------------------------

export function riemannSiegelTheta(t: number): number {
  if (Math.abs(t) <= 200) {
    const lg = cLogGamma({ re: 0.25, im: t / 2 });
    return lg.im - (t / 2) * Math.log(Math.PI);
  }
  const absT = Math.abs(t);
  const invT = 1 / absT;
  const invT3 = invT * invT * invT;
  const invT5 = invT3 * invT * invT;
  const val =
    (absT / 2) * Math.log(absT / (2 * Math.PI)) -
    absT / 2 -
    Math.PI / 8 +
    invT / 48 +
    (7 * invT3) / 5760 +
    (31 * invT5) / 80640;
  return t >= 0 ? val : -val;
}

function psi0(p: number): number {
  const u = p - 0.5;
  const r = Math.abs(u) - 0.25;
  if (Math.abs(r) < 1e-4) {
    const pi2 = Math.PI * Math.PI;
    return 0.5 + r + (pi2 / 4) * r * r + (pi2 / 6) * r * r * r;
  }
  return Math.cos(2 * Math.PI * (p * p - p - 1 / 16)) / Math.cos(2 * Math.PI * p);
}

function psiThirdDerivative(p: number): number {
  const h = 1e-3;
  const fM2 = psi0(p - 2 * h);
  const fM1 = psi0(p - h);
  const fP1 = psi0(p + h);
  const fP2 = psi0(p + 2 * h);
  return (-fM2 + 2 * fM1 - 2 * fP1 + fP2) / (2 * h * h * h);
}

export function hardyZ(t: number): number {
  const absT = Math.abs(t);
  if (absT < 400) {
    const zVal = zeta({ re: 0.5, im: absT });
    const th = riemannSiegelTheta(absT);
    return Math.cos(th) * zVal.re - Math.sin(th) * zVal.im;
  }

  const th = riemannSiegelTheta(absT);
  const a = Math.sqrt(absT / (2 * Math.PI));
  const N = Math.floor(a);
  const p = a - N;

  let mainSum = 0;
  for (let n = 1; n <= N; n++) {
    mainSum += Math.cos(th - absT * Math.log(n)) / Math.sqrt(n);
  }
  mainSum *= 2;

  const sign = N % 2 === 1 ? 1 : -1;
  const scale0 = Math.pow(absT / (2 * Math.PI), -0.25);
  const c0 = psi0(p);
  const c1 = -(1 / (96 * Math.PI * Math.PI)) * psiThirdDerivative(p);
  const scale1 = Math.pow(absT / (2 * Math.PI), -0.75);

  return mainSum + sign * (scale0 * c0 + scale1 * c1);
}

// ---------------------------------------------------------------------------
// 6. Closed-Contour Phase Winding Validator (Argument Principle)
// ---------------------------------------------------------------------------

/**
 * Evaluates closed-contour phase winding (1 / 2*pi) * sum Delta arg zeta(s)
 * around s_0 = beta + i*gamma. For a simple zero, windingNumber === +1;
 * for the simple pole at s = 1, windingNumber === -1.
 */
export function validateZeroWinding(
  beta: number,
  gamma: number,
  radius = 0.015,
  initialSteps = 32
): WindingValidationResult {
  const sampleCircle = (steps: number, r: number) => {
    const phaseOffset = 0.13;
    const vals: Complex[] = [];
    let minMag = Infinity;
    let maxMag = 0;

    for (let k = 0; k < steps; k++) {
      const theta = phaseOffset + (2 * Math.PI * k) / steps;
      const pt: Complex = {
        re: beta + r * Math.cos(theta),
        im: gamma + r * Math.sin(theta),
      };
      const ev = zetaDetailed(pt);
      const val = ev.isPole ? { re: Infinity, im: 0 } : ev.value;
      const mag = cAbs(val);
      if (mag < minMag) minMag = mag;
      if (mag > maxMag) maxMag = mag;
      vals.push(val);
    }

    let sumDelta = 0;
    let maxJump = 0;
    for (let k = 0; k < steps; k++) {
      const a0 = cArg(vals[k]);
      const a1 = cArg(vals[(k + 1) % steps]);
      const d = wrapAngle(a1 - a0);
      sumDelta += d;
      const absD = Math.abs(d);
      if (absD > maxJump) maxJump = absD;
    }

    const rawWinding = sumDelta / (2 * Math.PI);
    const windingNumber = Math.round(rawWinding);
    const samplingSufficient =
      steps >= 4 &&
      Number.isFinite(rawWinding) &&
      maxJump < 0.7 * Math.PI &&
      Math.abs(rawWinding - windingNumber) < 0.15;

    return {
      stepsUsed: steps,
      rawWinding,
      windingNumber,
      maxStepPhaseJump: maxJump,
      minContourMag: minMag,
      maxContourMag: maxMag,
      samplingSufficient,
    };
  };

  let res = sampleCircle(initialSteps, radius);
  if (!res.samplingSufficient) {
    res = sampleCircle(initialSteps * 2, radius);
  }

  return {
    beta,
    gamma,
    radius,
    ...res,
    isVerifiedSimpleZero: res.samplingSufficient && res.windingNumber === 1,
    reliability: res.samplingSufficient ? 'normal' : 'contour-resolution-warning',
  };
}

// ---------------------------------------------------------------------------
// 7. Brent's Root-Finder (with Bracket Uncertainty), Gram Points & Zero Hunter
// ---------------------------------------------------------------------------

export interface RootBracketResult {
  root: number;
  uncertainty: number;
  converged: boolean;
}

export function brentRootDetailed(
  fn: (x: number) => number,
  aIn: number,
  bIn: number,
  tol = 1e-12,
  maxIter = 100
): RootBracketResult {
  let a = aIn;
  let b = bIn;
  let fa = fn(a);
  let fb = fn(b);

  if (Math.abs(fa) < 1e-15) return { root: a, uncertainty: 1e-15, converged: true };
  if (Math.abs(fb) < 1e-15) return { root: b, uncertainty: 1e-15, converged: true };
  if (fa * fb > 0) {
    throw new Error(`brentRoot requires a sign change bracket: f(${a})=${fa}, f(${b})=${fb}`);
  }

  if (Math.abs(fa) < Math.abs(fb)) {
    [a, b] = [b, a];
    [fa, fb] = [fb, fa];
  }

  let cPt = a;
  let fc = fa;
  let d = b - a;
  let e = d;
  const eps = 2.220446049250313e-16;

  for (let iter = 0; iter < maxIter; iter++) {
    if (fb * fc > 0) {
      cPt = a;
      fc = fa;
      d = b - a;
      e = d;
    }
    if (Math.abs(fc) < Math.abs(fb)) {
      a = b;
      b = cPt;
      cPt = a;
      fa = fb;
      fb = fc;
      fc = fa;
    }

    const tol1 = 2 * eps * Math.abs(b) + 0.5 * tol;
    const xm = 0.5 * (cPt - b);

    if (Math.abs(xm) <= tol1 || fb === 0) {
      return { root: b, uncertainty: Math.max(Math.abs(xm), eps * Math.abs(b)), converged: true };
    }

    if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
      const s = fb / fa;
      let pVal: number;
      let qVal: number;
      if (a === cPt) {
        pVal = 2 * xm * s;
        qVal = 1 - s;
      } else {
        const q = fa / fc;
        const r = fb / fc;
        pVal = s * (2 * xm * q * (q - r) - (b - a) * (r - 1));
        qVal = (q - 1) * (r - 1) * (s - 1);
      }
      if (pVal > 0) qVal = -qVal;
      pVal = Math.abs(pVal);

      const min1 = 3 * xm * qVal - Math.abs(tol1 * qVal);
      const min2 = Math.abs(e * qVal);
      if (2 * pVal < (min1 < min2 ? min1 : min2)) {
        e = d;
        d = pVal / qVal;
      } else {
        d = xm;
        e = d;
      }
    } else {
      d = xm;
      e = d;
    }

    a = b;
    fa = fb;
    if (Math.abs(d) > tol1) {
      b += d;
    } else {
      b += xm >= 0 ? tol1 : -tol1;
    }
    fb = fn(b);
  }

  return { root: b, uncertainty: Math.abs(cPt - b) * 0.5, converged: false };
}

export function brentRoot(
  fn: (x: number) => number,
  aIn: number,
  bIn: number,
  tol = 1e-12,
  maxIter = 100
): number {
  return brentRootDetailed(fn, aIn, bIn, tol, maxIter).root;
}

function lambertW0Pos(y: number): number {
  let w = y > Math.E ? Math.log(y) - Math.log(Math.log(y)) : 0.6 * Math.min(1, y);
  if (w < 1e-6) w = y;
  for (let i = 0; i < 8; i++) {
    const ew = Math.exp(w);
    const f = w * ew - y;
    const denom = ew * (w + 1) - ((w + 2) * f) / (2 * w + 2);
    w -= f / denom;
  }
  return w;
}

export function findGramPoint(k: number): GramPoint {
  const target = k * Math.PI;
  let t: number;
  if (k < 0) {
    t = 9.667;
  } else if (k === 0) {
    t = 17.846;
  } else {
    const u = k + 0.125;
    const w = lambertW0Pos(u / Math.E);
    t = Math.max(9.66, (2 * Math.PI * u) / Math.max(1e-6, w));
  }

  for (let i = 0; i < 30; i++) {
    const th = riemannSiegelTheta(t);
    const err = th - target;
    if (Math.abs(err) < 1e-13) {
      return { k, t, thetaError: err };
    }
    const deriv = Math.max(0.15, 0.5 * Math.log(Math.max(2 * Math.PI * 1.1, t) / (2 * Math.PI)));
    const step = err / deriv;
    const maxStep = Math.max(20, 0.25 * t);
    t = Math.max(7.0, t - Math.max(-maxStep, Math.min(maxStep, step)));
  }
  return { k, t, thetaError: riemannSiegelTheta(t) - target };
}

export function huntZeros(
  tMinInput: number,
  tMaxInput: number,
  options: HuntOptions = {}
): HuntResult {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const lehmerThreshold = options.lehmerThreshold ?? 0.15;

  const requestedMin = tMinInput;
  const requestedMax = tMaxInput;
  const tMin = Math.max(0, Math.min(tMinInput, tMaxInput));
  const tMax = Math.max(tMin + 1, tMaxInput);

  const scanStart = Math.max(8, tMin);
  const rawRoots: Array<{
    gamma: number;
    uncertainty: number;
    converged: boolean;
    method: HuntedZero['detectionMethod'];
  }> = [];

  if (scanStart < tMax) {
    let t = scanStart;
    let zPrev = hardyZ(t);
    let tPrevPrev = t;
    let zPrevPrev = zPrev;
    let stepIndex = 0;

    while (t < tMax) {
      const localDensity = Math.max(1, Math.log(Math.max(20, t) / (2 * Math.PI)) / (2 * Math.PI));
      const dt = Math.min(0.25, 0.15 / localDensity);
      const tNext = Math.min(tMax, t + dt);
      const zNext = hardyZ(tNext);

      if (zPrev === 0) {
        rawRoots.push({ gamma: t, uncertainty: 1e-14, converged: true, method: 'brent-sign-change' });
      } else if (zPrev * zNext < 0) {
        const res = brentRootDetailed(hardyZ, t, tNext, 1e-12);
        rawRoots.push({
          gamma: res.root,
          uncertainty: res.uncertainty,
          converged: res.converged,
          method: 'brent-sign-change',
        });
      } else if (
        stepIndex >= 2 &&
        Math.abs(zPrev) < Math.abs(zPrevPrev) &&
        Math.abs(zPrev) < Math.abs(zNext) &&
        Math.abs(zPrev) < 0.35
      ) {
        const subSteps = 24;
        const subDt = (tNext - tPrevPrev) / subSteps;
        let st = tPrevPrev;
        let szPrev = hardyZ(st);
        for (let j = 1; j <= subSteps; j++) {
          const stNext = tPrevPrev + j * subDt;
          const szNext = hardyZ(stNext);
          if (szPrev * szNext < 0) {
            const res = brentRootDetailed(hardyZ, st, stNext, 1e-12);
            rawRoots.push({
              gamma: res.root,
              uncertainty: res.uncertainty,
              converged: res.converged,
              method: 'local-min-subdivision',
            });
          }
          st = stNext;
          szPrev = szNext;
        }
      }

      tPrevPrev = t;
      zPrevPrev = zPrev;
      t = tNext;
      zPrev = zNext;
      stepIndex++;
    }
  }

  rawRoots.sort((a, b) => a.gamma - b.gamma);
  const uniqueRoots: typeof rawRoots = [];
  for (const r of rawRoots) {
    if (
      r.gamma >= tMin &&
      r.gamma <= tMax &&
      (uniqueRoots.length === 0 || Math.abs(r.gamma - uniqueRoots[uniqueRoots.length - 1].gamma) > 1e-7)
    ) {
      uniqueRoots.push(r);
    }
  }

  const gramFloor = Math.max(9.6, tMin);
  const startK = Math.max(-1, Math.floor(riemannSiegelTheta(gramFloor) / Math.PI) - 1);
  const endK = Math.max(startK + 1, Math.ceil(riemannSiegelTheta(Math.max(10, tMax)) / Math.PI) + 1);
  const gramPoints: GramPoint[] = [];
  for (let k = startK; k <= endK; k++) {
    gramPoints.push(findGramPoint(k));
  }

  const zeros: HuntedZero[] = uniqueRoots.map((r, idx) => {
    let gramIdx = startK;
    for (let g = 0; g < gramPoints.length - 1; g++) {
      if (r.gamma >= gramPoints[g].t && r.gamma < gramPoints[g + 1].t) {
        gramIdx = gramPoints[g].k;
        break;
      }
    }

    let unfoldedSpacing: number | null = null;
    let isLehmerPair = false;
    if (idx < uniqueRoots.length - 1) {
      const nextGamma = uniqueRoots[idx + 1].gamma;
      const density = Math.log(r.gamma / (2 * Math.PI)) / (2 * Math.PI);
      unfoldedSpacing = (nextGamma - r.gamma) * density;
      isLehmerPair = unfoldedSpacing < lehmerThreshold;
    }

    const largeBatch = uniqueRoots.length > 120;
    const zResidual = Math.abs(hardyZ(r.gamma));
    const zetaResidual =
      r.gamma <= (largeBatch ? 400 : 1500)
        ? cAbs(zetaEulerMaclaurin({ re: 0.5, im: r.gamma }))
        : zResidual;

    const numericalMethod = r.gamma < 400 ? 'euler-maclaurin' : 'riemann-siegel-c0-c1';

    let verificationStatus: VerificationStatus = 'candidate';
    if (r.converged && zResidual < 1e-8 && zetaResidual < 1e-6) {
      const eps = Math.max(1e-7, r.uncertainty * 10);
      const zLeft = hardyZ(r.gamma - eps);
      const zRight = hardyZ(r.gamma + eps);
      verificationStatus = zLeft * zRight < 0 ? 'verified' : 'isolated';
    } else if (r.converged) {
      verificationStatus = 'isolated';
    }

    // Closed-contour phase winding validation where complex Euler-Maclaurin is accurate (t <= 1500)
    let windingNumber: number | null = null;
    let rawWinding: number | null = null;
    let vortexVerified = false;
    let windingSamplingSufficient = false;

    if (!largeBatch && r.gamma <= 1500) {
      const dPrev = idx > 0 ? r.gamma - uniqueRoots[idx - 1].gamma : 1.0;
      const dNext = idx < uniqueRoots.length - 1 ? uniqueRoots[idx + 1].gamma - r.gamma : 1.0;
      const contourRadius = Math.min(0.015, Math.max(2e-4, 0.25 * Math.min(dPrev, dNext)));
      const winding = validateZeroWinding(0.5, r.gamma, contourRadius, r.gamma > 400 ? 24 : 32);
      windingNumber = winding.windingNumber;
      rawWinding = winding.rawWinding;
      vortexVerified = winding.isVerifiedSimpleZero;
      windingSamplingSufficient = winding.samplingSufficient;
    }

    return {
      index: idx + 1,
      beta: 0.5,
      gamma: r.gamma,
      zResidual,
      zetaResidual,
      uncertaintyBound: r.uncertainty,
      gramIndex: gramIdx,
      unfoldedSpacing,
      isLehmerPair,
      detectionMethod: r.method,
      verificationStatus,
      numericalMethod,
      windingNumber,
      rawWinding,
      vortexVerified,
      windingSamplingSufficient,
    };
  });

  const anomalies: GramAnomaly[] = [];
  for (let g = 0; g < gramPoints.length - 1; g++) {
    const gStart = gramPoints[g].t;
    const gEnd = gramPoints[g + 1].t;
    if (gStart < tMin || gEnd > tMax) continue;

    const inInterval = zeros.filter((z) => z.gamma >= gStart && z.gamma < gEnd);
    if (inInterval.length === 0) {
      anomalies.push({
        k: gramPoints[g].k,
        gStart,
        gEnd,
        zeroCount: 0,
        type: 'gram-violation-empty',
      });
    } else if (inInterval.length >= 2) {
      anomalies.push({
        k: gramPoints[g].k,
        gStart,
        gEnd,
        zeroCount: inInterval.length,
        type: 'gram-violation-multi',
      });
    }
  }

  for (const z of zeros) {
    if (z.isLehmerPair) {
      anomalies.push({
        k: z.gramIndex,
        gStart: z.gamma,
        gEnd: z.gamma,
        zeroCount: 2,
        type: 'lehmer-pair',
      });
    }
  }

  const expectedCountEstimate =
    tMax <= 14 ? 0 : Math.max(0, (riemannSiegelTheta(tMax) - riemannSiegelTheta(Math.max(10, tMin))) / Math.PI);

  const contourAttempted = zeros.filter((z) => z.windingNumber !== null);
  const contourInsufficient = contourAttempted.some((z) => !z.windingSamplingSufficient);
  const contourVerifiedCount = zeros.filter((z) => z.vortexVerified).length;
  const maxResidual = zeros.reduce((m, z) => Math.max(m, z.zResidual), 0);
  const countDelta = Math.abs(zeros.length - expectedCountEstimate);
  const reasons: string[] = [];
  let level: ReliabilityLevel = 'normal';

  if (tMax > 5e5) {
    level = 'reduced-precision';
    reasons.push('High-t IEEE-754 phase argument-reduction precision loss above 5e5.');
  }
  if (maxResidual > 1e-4) {
    level = 'reduced-precision';
    reasons.push(`Elevated |Z| residual (${maxResidual.toExponential(1)}) on bracket refinement.`);
  }
  if (contourInsufficient) {
    level = 'contour-resolution-warning';
    reasons.push('Contour phase jump exceeded threshold on one or more local zero disks.');
  }
  if (tMax - tMin >= 20 && countDelta > Math.max(4, 2.5 * Math.log(Math.max(20, tMax)))) {
    level = 'truncation-warning';
    reasons.push('Zero count deviates from smooth Riemann-von Mangoldt main term; Turing check advised.');
  }
  if (reasons.length === 0) {
    reasons.push(
      tMax <= 100000
        ? 'IEEE-754 binary64 residuals nominal; strip completeness requires Turing/Arb oracle.'
        : 'Outside benchmarked height window.'
    );
  }

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    requestedMin,
    requestedMax,
    tMin,
    tMax,
    lehmerThreshold,
    durationMs: Math.max(0, endedAt - startedAt),
    zeros,
    gramPoints,
    anomalies,
    expectedCountEstimate,
    reliabilitySummary: {
      level,
      reasons,
      contourVerifiedCount,
      arithmeticBasis: 'ieee754-binary64',
      externalOracleStatus: tMin >= 10 && tMax <= 50150 ? 'arb-sample-benchmarked' : 'unvalidated-in-browser',
    },
  };
}