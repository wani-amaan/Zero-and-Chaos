/**
 * ZETA-LAB Core Analytical Engine
 * Zero-hardcoding implementation of Complex Arithmetic, Lanczos Log-Gamma,
 * Borwein Chebyshev-Accelerated Zeta, Euler-Maclaurin Summation,
 * Riemann-Siegel Hardy Z(t) (C0 + C1), Brent Root-Finding, Gram Points,
 * and Lehmer Pair / Tangency Anomaly Detection.
 */

export interface Complex {
  re: number;
  im: number;
}

export interface HuntedZero {
  index: number;          // Sequential index within hunt
  gamma: number;          // Imaginary part t where Z(t) = 0 on Re(s) = 1/2
  zResidual: number;      // |Z(gamma)| verification error
  gramIndex: number;      // Enclosing Gram interval k where g_k <= gamma < g_{k+1}
  unfoldedSpacing: number | null; // Normalized delta_n to next zero
  isLehmerPair: boolean;  // delta_n < 0.15
  detectionMethod: 'brent-sign-change' | 'local-min-subdivision';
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

export interface HuntResult {
  tMin: number;
  tMax: number;
  zeros: HuntedZero[];
  gramPoints: GramPoint[];
  anomalies: GramAnomaly[];
  expectedCountEstimate: number;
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

// ---------------------------------------------------------------------------
// 2. Complex Log-Gamma via Lanczos Approximation (g = 7) + Reflection
// ---------------------------------------------------------------------------

const LANCZOS_G = 7;
// Standard Lanczos series weights for g = 7, n = 9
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

export function cLogGamma(z: Complex): Complex {
  if (z.re < 0.5) {
    // Euler reflection: ln Gamma(z) = ln(pi) - ln(sin(pi*z)) - ln Gamma(1 - z)
    const oneMinusZ = cSub({ re: 1, im: 0 }, z);
    const piZ = { re: Math.PI * z.re, im: Math.PI * z.im };
    const sinPiZ = cSin(piZ);
    return cSub(
      cSub({ re: Math.log(Math.PI), im: 0 }, cLog(sinPiZ)),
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
// 3. Borwein's Chebyshev-Accelerated Weights & Zeta Evaluator
// ---------------------------------------------------------------------------

/**
 * Computes Borwein's weights d_k = n * sum_{i=0}^{k} ((n+i-1)! * 4^i) / ((n-i)! * (2i)!)
 * using an exact multiplicative recurrence to avoid factorial overflow.
 * Default n = 20 keeps d_20 ~ 4.9e14 < 2^53 (exact in IEEE-754 float64)
 * while achieving ~1e-16 truncation error.
 */
export function computeBorweinWeights(n = 20): Float64Array {
  const d = new Float64Array(n + 1);
  let term = 1; // i = 0 term: n * (n-1)! / (n! * 0!) = 1
  d[0] = term;
  for (let i = 1; i <= n; i++) {
    term = (term * 4 * (n + i - 1) * (n - i + 1)) / ((2 * i - 1) * (2 * i));
    d[i] = d[i - 1] + term;
  }
  return d;
}

const DEFAULT_BORWEIN_N = 20;
const DEFAULT_BORWEIN_WEIGHTS = computeBorweinWeights(DEFAULT_BORWEIN_N);

/**
 * Evaluates zeta(s) via Borwein's Algorithm 2 (fast & accurate for Re(s) >= 0 and |Im(s)| <= 35),
 * using Riemann's functional equation for Re(s) < 0 and Euler-Maclaurin for higher |Im(s)|.
 */
export function zeta(s: Complex): Complex {
  if (Math.abs(s.re - 1) < 1e-12 && Math.abs(s.im) < 1e-12) {
    return { re: Infinity, im: 0 };
  }

  // Functional equation reflection for Re(s) < 0:
  // zeta(s) = 2^s * pi^(s-1) * sin(pi*s/2) * Gamma(1-s) * zeta(1-s)
  if (s.re < 0) {
    const oneMinusS = cSub({ re: 1, im: 0 }, s);
    const zReflected = zeta(oneMinusS);
    const twoPowS = cPowRealBase(2, s);
    const piPowSm1 = cPowRealBase(Math.PI, { re: s.re - 1, im: s.im });
    const sinHalfPiS = cSin({ re: (Math.PI * s.re) / 2, im: (Math.PI * s.im) / 2 });
    const gamma1mS = cExp(cLogGamma(oneMinusS));
    return cMul(cMul(cMul(twoPowS, piPowSm1), cMul(sinHalfPiS, gamma1mS)), zReflected);
  }

  // Borwein suffers alternating-sum cancellation at large |Im(s)|; switch smoothly to Euler-Maclaurin
  if (Math.abs(s.im) > 35) {
    return zetaEulerMaclaurin(s);
  }

  return zetaBorwein(s, DEFAULT_BORWEIN_WEIGHTS);
}

export function zetaBorwein(s: Complex, weights: Float64Array = DEFAULT_BORWEIN_WEIGHTS): Complex {
  const n = weights.length - 1;
  const dn = weights[n];

  let sumRe = 0;
  let sumIm = 0;

  for (let k = 0; k < n; k++) {
    const coeff = (k % 2 === 0 ? 1 : -1) * (weights[k] - dn);
    // (k + 1)^(-s)
    const invPow = cPowRealBase(k + 1, { re: -s.re, im: -s.im });
    sumRe += coeff * invPow.re;
    sumIm += coeff * invPow.im;
  }

  // -1 / (dn * (1 - 2^(1-s)))
  const twoPow1mS = cPowRealBase(2, { re: 1 - s.re, im: -s.im });
  const denom = cMul({ re: -dn, im: 0 }, { re: 1 - twoPow1mS.re, im: -twoPow1mS.im });

  return cDiv({ re: sumRe, im: sumIm }, denom);
}

// ---------------------------------------------------------------------------
// 4. Euler-Maclaurin Summation (General Complex Plane at High |Im(s)|)
// ---------------------------------------------------------------------------

/**
 * Dynamically computes even Bernoulli numbers B_{2k} via the Akiyama-Tanigawa algorithm.
 */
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

export function zetaEulerMaclaurin(s: Complex): Complex {
  const absT = Math.abs(s.im);
  const N = Math.max(20, Math.min(2000, Math.ceil(absT * 0.5) + 12));

  // Main Dirichlet partial sum up to N - 1
  let sumRe = 0;
  let sumIm = 0;
  for (let n = 1; n < N; n++) {
    const term = cPowRealBase(n, { re: -s.re, im: -s.im });
    sumRe += term.re;
    sumIm += term.im;
  }

  const NpowNegS = cPowRealBase(N, { re: -s.re, im: -s.im });
  // Integral term: N^(1 - s) / (s - 1)
  const Npow1mS = cMul({ re: N, im: 0 }, NpowNegS);
  const integralTerm = cDiv(Npow1mS, { re: s.re - 1, im: s.im });

  // Half boundary term: 0.5 * N^(-s)
  const halfTerm = { re: 0.5 * NpowNegS.re, im: 0.5 * NpowNegS.im };

  // Asymptotic Bernoulli correction series
  let corrRe = 0;
  let corrIm = 0;
  // Running Pochhammer factor: s*(s+1)*...*(s+2k-2) / (N^(2k-1) * (2k)!)
  let factor = cDiv(s, { re: N, im: 0 });
  const invN2 = 1 / (N * N);

  for (let k = 1; k <= EVEN_BERNOULLI.length; k++) {
    const b2k = EVEN_BERNOULLI[k - 1];
    const weight = b2k / (2 * k * (2 * k - 1 === 0 ? 1 : 1));
    // Wait: exact term is (B_{2k}/(2k)!) * s(s+1)...(s+2k-2) * N^{-(s+2k-1)}
    if (k === 1) {
      factor = cDiv(s, { re: 2 * N, im: 0 });
    } else {
      const m1 = { re: s.re + (2 * k - 3), im: s.im };
      const m2 = { re: s.re + (2 * k - 2), im: s.im };
      const num = cMul(m1, m2);
      const denomScalar = (2 * k - 1) * (2 * k);
      factor = cMul(factor, { re: (num.re * invN2) / denomScalar, im: (num.im * invN2) / denomScalar });
    }
    void weight;
    const term = cMul({ re: b2k * factor.re, im: b2k * factor.im }, NpowNegS);
    corrRe += term.re;
    corrIm += term.im;
  }

  return {
    re: sumRe + integralTerm.re + halfTerm.re + corrRe,
    im: sumIm + integralTerm.im + halfTerm.im + corrIm,
  };
}

// ---------------------------------------------------------------------------
// 5. Riemann-Siegel Theta(t) & Hardy Z(t) Function
// ---------------------------------------------------------------------------

/**
 * Riemann-Siegel phase angle:
 * theta(t) = Im(ln Gamma(1/4 + i*t/2)) - (t/2)*ln(pi)
 * Uses exact Lanczos for |t| <= 200 and Stirling asymptotic series for |t| > 200.
 */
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

/**
 * Evaluates Psi(p) = cos(2*pi*(p^2 - p - 1/16)) / cos(2*pi*p)
 * with exact Taylor expansion around the removable singularities p = 1/4, 3/4.
 */
function psi0(p: number): number {
  const u = p - 0.5;
  const r = Math.abs(u) - 0.25;
  if (Math.abs(r) < 1e-4) {
    const pi2 = Math.PI * Math.PI;
    return 0.5 + r + (pi2 / 4) * r * r + (pi2 / 6) * r * r * r;
  }
  return Math.cos(2 * Math.PI * (p * p - p - 1 / 16)) / Math.cos(2 * Math.PI * p);
}

/**
 * Central finite-difference derivative of Psi(p) for C1(p) = -(1 / (96*pi^2)) * Psi'''(p).
 * Using a small step h = 5e-4 away from singularities (or smooth near singularity since Psi is entire).
 */
function psiThirdDerivative(p: number): number {
  const h = 1e-3;
  // 5-point central stencil for 3rd derivative:
  // f'''(x) ~ (-f(x-2h) + 2f(x-h) - 2f(x+h) + f(x+2h)) / (2 h^3)
  const fM2 = psi0(p - 2 * h);
  const fM1 = psi0(p - h);
  const fP1 = psi0(p + h);
  const fP2 = psi0(p + 2 * h);
  return (-fM2 + 2 * fM1 - 2 * fP1 + fP2) / (2 * h * h * h);
}

/**
 * Real-valued Hardy Z-function: Z(t) = e^(i*theta(t)) * zeta(1/2 + i*t).
 * Uses Borwein evaluation for |t| < 25 and Riemann-Siegel (C0 + C1) for |t| >= 25.
 */
export function hardyZ(t: number): number {
  const absT = Math.abs(t);
  if (absT < 25) {
    const zVal = zetaBorwein({ re: 0.5, im: t }, DEFAULT_BORWEIN_WEIGHTS);
    const th = riemannSiegelTheta(t);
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

  const sign = N % 2 === 1 ? 1 : -1; // (-1)^(N-1)
  const scale0 = Math.pow(absT / (2 * Math.PI), -0.25);
  const c0 = psi0(p);
  const c1 = -(1 / (96 * Math.PI * Math.PI)) * psiThirdDerivative(p);
  const scale1 = Math.pow(absT / (2 * Math.PI), -0.75);

  return mainSum + sign * (scale0 * c0 + scale1 * c1);
}

// ---------------------------------------------------------------------------
// 6. Brent's Root-Finder, Gram Points & Automated Zero Hunter
// ---------------------------------------------------------------------------

export function brentRoot(
  fn: (x: number) => number,
  aIn: number,
  bIn: number,
  tol = 1e-12,
  maxIter = 100
): number {
  let a = aIn;
  let b = bIn;
  let fa = fn(a);
  let fb = fn(b);

  if (Math.abs(fa) < 1e-15) return a;
  if (Math.abs(fb) < 1e-15) return b;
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
      return b;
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

  return b;
}

/**
 * Solves theta(g_k) = k * pi numerically via damped Newton-Raphson.
 */
export function findGramPoint(k: number): GramPoint {
  const target = k * Math.PI;
  // Asymptotic initial guess via Lambert W approximation: t ~ 2*pi*exp(1 + W((k + 1/8)/e))
  let t = Math.max(9.66, 2 * Math.PI * Math.max(1.5, k + 1.5));
  // Coarse Newton steps using asymptotic derivative theta'(t) ~ 0.5 * ln(t / (2*pi))
  for (let i = 0; i < 40; i++) {
    const th = riemannSiegelTheta(t);
    const err = th - target;
    if (Math.abs(err) < 1e-13) {
      return { k, t, thetaError: err };
    }
    const deriv = Math.max(0.15, 0.5 * Math.log(Math.max(2 * Math.PI * 1.1, t) / (2 * Math.PI)));
    const step = err / deriv;
    t = Math.max(7.0, t - Math.max(-20, Math.min(20, step)));
  }
  return { k, t, thetaError: riemannSiegelTheta(t) - target };
}

/**
 * Dynamically hunts all non-trivial zeros in [tMin, tMax] using adaptive sampling,
 * Brent root refinement, and local-minimum subdivision to guard against tight Lehmer pairs.
 */
export function huntZeros(tMinInput: number, tMaxInput: number): HuntResult {
  const tMin = Math.max(10, Math.min(tMinInput, tMaxInput));
  const tMax = Math.max(tMin + 1, tMaxInput);

  const rawRoots: Array<{ gamma: number; method: HuntedZero['detectionMethod'] }> = [];

  let t = tMin;
  let zPrev = hardyZ(t);
  let tPrevPrev = t;
  let zPrevPrev = zPrev;
  let stepIndex = 0;

  while (t < tMax) {
    // At least ~6 samples per mean zero spacing 2*pi / ln(t/(2*pi))
    const localDensity = Math.max(1, Math.log(Math.max(20, t) / (2 * Math.PI)) / (2 * Math.PI));
    const dt = Math.min(0.25, 0.16 / localDensity);
    const tNext = Math.min(tMax, t + dt);
    const zNext = hardyZ(tNext);

    if (zPrev === 0) {
      rawRoots.push({ gamma: t, method: 'brent-sign-change' });
    } else if (zPrev * zNext < 0) {
      const root = brentRoot(hardyZ, t, tNext, 1e-12);
      rawRoots.push({ gamma: root, method: 'brent-sign-change' });
    } else if (
      stepIndex >= 2 &&
      Math.abs(zPrev) < Math.abs(zPrevPrev) &&
      Math.abs(zPrev) < Math.abs(zNext) &&
      Math.abs(zPrev) < 0.35
    ) {
      // Safeguard against double sign changes / near-tangencies inside a single grid step
      const subSteps = 20;
      const subDt = (tNext - tPrevPrev) / subSteps;
      let st = tPrevPrev;
      let szPrev = hardyZ(st);
      for (let j = 1; j <= subSteps; j++) {
        const stNext = tPrevPrev + j * subDt;
        const szNext = hardyZ(stNext);
        if (szPrev * szNext < 0) {
          const root = brentRoot(hardyZ, st, stNext, 1e-12);
          rawRoots.push({ gamma: root, method: 'local-min-subdivision' });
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

  // Deduplicate roots closer than 1e-7
  rawRoots.sort((a, b) => a.gamma - b.gamma);
  const uniqueRoots: typeof rawRoots = [];
  for (const r of rawRoots) {
    if (uniqueRoots.length === 0 || Math.abs(r.gamma - uniqueRoots[uniqueRoots.length - 1].gamma) > 1e-7) {
      uniqueRoots.push(r);
    }
  }

  // Compute enclosing Gram points covering [tMin, tMax]
  const startK = Math.max(-1, Math.floor(riemannSiegelTheta(tMin) / Math.PI) - 1);
  const endK = Math.ceil(riemannSiegelTheta(tMax) / Math.PI) + 1;
  const gramPoints: GramPoint[] = [];
  for (let k = startK; k <= endK; k++) {
    gramPoints.push(findGramPoint(k));
  }

  // Map zeros to Gram intervals, compute unfolded spacings & detect anomalies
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
      isLehmerPair = unfoldedSpacing < 0.15;
    }

    return {
      index: idx + 1,
      gamma: r.gamma,
      zResidual: Math.abs(hardyZ(r.gamma)),
      gramIndex: gramIdx,
      unfoldedSpacing,
      isLehmerPair,
      detectionMethod: r.method,
    };
  });

  const anomalies: GramAnomaly[] = [];
  for (let g = 0; g < gramPoints.length - 1; g++) {
    const gStart = gramPoints[g].t;
    const gEnd = gramPoints[g + 1].t;
    if (gEnd < tMin || gStart > tMax) continue;
    // Only evaluate Gram law strictly inside [tMin, tMax]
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
    (riemannSiegelTheta(tMax) - riemannSiegelTheta(tMin)) / Math.PI;

  return {
    tMin,
    tMax,
    zeros,
    gramPoints,
    anomalies,
    expectedCountEstimate,
  };
}