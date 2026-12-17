import type { HuntedZero } from './zetaCore';

export interface PrimeTables {
  maxN: number;
  primes: number[];
  pi: Int32Array;
  psi: Float64Array;
}

export interface ExplicitPoint {
  x: number;
  psiTrue: number;
  psiExplicitRH: number;
  psiExplicitBroken: number;
  errRH: number;
  errBroken: number;
  rhBound: number;
  brokenBound: number;
}

export interface SpectrumPoint {
  omega: number;
  power: number;
}

export interface ExplicitWaveResult {
  points: ExplicitPoint[];
  rmsErrorRH: number;
  rmsErrorBroken: number;
  maxErrorRH: number;
  maxErrorBroken: number;
}

export function sievePrimes(maxN: number): number[] {
  const limit = Math.max(2, Math.floor(maxN));
  const isComposite = new Uint8Array(limit + 1);
  const primes: number[] = [];

  for (let p = 2; p * p <= limit; p++) {
    if (isComposite[p] === 0) {
      for (let m = p * p; m <= limit; m += p) {
        isComposite[m] = 1;
      }
    }
  }

  for (let n = 2; n <= limit; n++) {
    if (isComposite[n] === 0) primes.push(n);
  }
  return primes;
}

export function buildPrimeTables(maxN: number): PrimeTables {
  const limit = Math.max(4, Math.floor(maxN));
  const primes = sievePrimes(limit);
  const vonMangoldt = new Float64Array(limit + 1);
  const isPrime = new Uint8Array(limit + 1);

  for (const p of primes) {
    isPrime[p] = 1;
    const lnP = Math.log(p);
    let pk = p;
    while (pk <= limit) {
      vonMangoldt[pk] = lnP;
      if (pk > limit / p) break;
      pk *= p;
    }
  }

  const pi = new Int32Array(limit + 1);
  const psi = new Float64Array(limit + 1);
  let piAcc = 0;
  let psiAcc = 0;

  for (let n = 1; n <= limit; n++) {
    piAcc += isPrime[n];
    psiAcc += vonMangoldt[n];
    pi[n] = piAcc;
    psi[n] = psiAcc;
  }

  return { maxN: limit, primes, pi, psi };
}

export function evalTruePsi(tables: PrimeTables, x: number): number {
  if (x < 2) return 0;
  const n = Math.min(tables.maxN, Math.floor(x));
  if (Math.abs(x - n) < 1e-9 && n >= 2) {
    return 0.5 * (tables.psi[n - 1] + tables.psi[n]);
  }
  return tables.psi[n];
}

export function computeExplicitWave(
  tables: PrimeTables,
  zeros: HuntedZero[],
  options: {
    xMin?: number;
    xMax: number;
    samples?: number;
    zeroCount: number;
    breakRhEnabled: boolean;
    brokenZeroIndex: number;
    brokenSigma: number;
    lanczosSmoothing?: boolean;
  }
): ExplicitWaveResult {
  const xMin = Math.max(1.15, options.xMin ?? 2.05);
  const xMax = Math.min(tables.maxN, Math.max(xMin + 2, options.xMax));
  const samples = Math.max(80, Math.min(1200, options.samples ?? 420));
  const kUsed = Math.max(0, Math.min(zeros.length, Math.floor(options.zeroCount)));
  const activeZeros = zeros.slice(0, kUsed);
  const smooth = Boolean(options.lanczosSmoothing);
  const ln2Pi = Math.log(2 * Math.PI);

  const points: ExplicitPoint[] = [];
  let sumSqRH = 0;
  let sumSqBroken = 0;
  let maxErrorRH = 0;
  let maxErrorBroken = 0;

  const dx = (xMax - xMin) / (samples - 1);

  for (let i = 0; i < samples; i++) {
    const x = xMin + i * dx;
    const lnX = Math.log(x);
    const sqrtX = Math.sqrt(x);
    const baseTail = ln2Pi + 0.5 * Math.log(Math.max(1e-6, 1 - 1 / (x * x)));

    let oscRH = 0;
    let oscBroken = 0;

    for (let k = 0; k < activeZeros.length; k++) {
      const gamma = activeZeros[k].gamma;
      const angle = gamma * lnX;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      let weight = 1;
      if (smooth && kUsed > 2) {
        const u = (Math.PI * (k + 1)) / (kUsed + 1);
        weight = Math.sin(u) / u;
      }

      const denomRH = 0.25 + gamma * gamma;
      const termRH = weight * ((2 * sqrtX) / denomRH) * (0.5 * cosA + gamma * sinA);
      oscRH += termRH;

      if (options.breakRhEnabled && k === options.brokenZeroIndex) {
        const b = Math.max(0.5, Math.min(0.99, options.brokenSigma));
        const xPowB = Math.pow(x, b);
        const denomB = b * b + gamma * gamma;
        const termB = weight * ((2 * xPowB) / denomB) * (b * cosA + gamma * sinA);
        oscBroken += termB;
      } else {
        oscBroken += termRH;
      }
    }

    const psiTrue = evalTruePsi(tables, x);
    const psiExplicitRH = x - oscRH - baseTail;
    const psiExplicitBroken = x - oscBroken - baseTail;
    const errRH = Math.abs(psiTrue - psiExplicitRH);
    const errBroken = Math.abs(psiTrue - psiExplicitBroken);
    const rhBound = (sqrtX * lnX * lnX) / (8 * Math.PI);
    const brokenBound = options.breakRhEnabled
      ? Math.pow(x, Math.max(0.5, options.brokenSigma)) * 0.25
      : rhBound;

    sumSqRH += errRH * errRH;
    sumSqBroken += errBroken * errBroken;
    if (errRH > maxErrorRH) maxErrorRH = errRH;
    if (errBroken > maxErrorBroken) maxErrorBroken = errBroken;

    points.push({
      x,
      psiTrue,
      psiExplicitRH,
      psiExplicitBroken,
      errRH,
      errBroken,
      rhBound,
      brokenBound,
    });
  }

  return {
    points,
    rmsErrorRH: Math.sqrt(sumSqRH / points.length),
    rmsErrorBroken: Math.sqrt(sumSqBroken / points.length),
    maxErrorRH,
    maxErrorBroken,
  };
}

export function computePrimeResonanceSpectrum(
  tables: PrimeTables,
  omegaMin: number,
  omegaMax: number,
  samples = 360,
  primeCap = 1200
): SpectrumPoint[] {
  const cap = Math.min(tables.maxN, Math.max(20, Math.floor(primeCap)));
  const primeLogs: Array<{ lnN: number; amp: number }> = [];

  for (const p of tables.primes) {
    if (p > cap) break;
    const lnP = Math.log(p);
    let pk = p;
    while (pk <= cap) {
      primeLogs.push({
        lnN: Math.log(pk),
        amp: lnP / Math.sqrt(pk),
      });
      if (pk > cap / p) break;
      pk *= p;
    }
  }

  const count = Math.max(40, Math.min(900, samples));
  const dw = (omegaMax - omegaMin) / (count - 1);
  const out: SpectrumPoint[] = [];

  for (let i = 0; i < count; i++) {
    const omega = omegaMin + i * dw;
    let re = 0;
    let im = 0;
    for (let j = 0; j < primeLogs.length; j++) {
      const { lnN, amp } = primeLogs[j];
      const ang = omega * lnN;
      re += amp * Math.cos(ang);
      im -= amp * Math.sin(ang);
    }
    out.push({
      omega,
      power: Math.hypot(re, im),
    });
  }

  return out;
}
export interface ExplicitPeakPoint {
  x: number;
  primeTruePulse: number;
  riemannPeakRH: number;
  riemannPeakBroken: number;
}

export interface ExplicitPeakResult {
  points: ExplicitPeakPoint[];
  maxPeak: number;
  matchedPrimeCount: number;
  totalPrimesInRange: number;
}

/**
 * Derives the Nyquist zero-height target T needed to resolve unit integer gaps
 * at horizon xMax: delta(ln x) ~ 1/xMax => gamma_max ~ pi * xMax.
 */
export function computeAutoZeroLimit(xMax: number): number {
  const safeX = Math.max(10, Number.isFinite(xMax) ? xMax : 25);
  return Math.max(65, Math.ceil(Math.PI * safeX));
}

/**
 * Evaluates the formal derivative psi'(x) = 1 - sum_rho x^(rho - 1) + 1/(x(x^2 - 1))
 * alongside exact prime-power impulse pulses from the Sieve of Eratosthenes.
 */
export function computeExplicitPeakWave(
  tables: PrimeTables,
  zeros: HuntedZero[],
  options: {
    xMin?: number;
    xMax: number;
    samples?: number;
    zeroCount: number;
    breakRhEnabled?: boolean;
    brokenZeroIndex?: number;
    brokenSigma?: number;
    lanczosSmoothing?: boolean;
  }
): ExplicitPeakResult {
  const xMin = Math.max(1.2, options.xMin ?? 1.2);
  const xMax = Math.min(tables.maxN, Math.max(xMin + 2, options.xMax));
  const samples = Math.max(120, Math.min(1600, options.samples ?? 640));
  const kUsed = Math.max(0, Math.min(zeros.length, Math.floor(options.zeroCount)));
  const activeZeros = zeros.slice(0, kUsed);
  const smooth = options.lanczosSmoothing ?? true;
  const breakRh = Boolean(options.breakRhEnabled);
  const brokenIdx = options.brokenZeroIndex ?? 0;
  const brokenSigma = Math.max(0.5, Math.min(0.99, options.brokenSigma ?? 0.82));

  const primePowers: Array<{ n: number; logP: number; isPrime: boolean }> = [];
  for (const p of tables.primes) {
    if (p > xMax) break;
    const lnP = Math.log(p);
    let pk = p;
    while (pk <= xMax) {
      if (pk >= xMin - 0.5) {
        primePowers.push({ n: pk, logP: lnP, isPrime: pk === p });
      }
      if (pk > xMax / p) break;
      pk *= p;
    }
  }

  const dx = (xMax - xMin) / (samples - 1);
  const sigmaPulse = Math.max(0.11, Math.min(0.32, (xMax - xMin) * 0.0085));
  const invTwoVar = 1 / (2 * sigmaPulse * sigmaPulse);

  const rawRiemannRH = new Float64Array(samples);
  const rawRiemannBroken = new Float64Array(samples);
  const rawTruePulse = new Float64Array(samples);

  let maxRiemann = 1;
  let maxTruePulseRaw = 1e-6;

  for (let i = 0; i < samples; i++) {
    const x = xMin + i * dx;
    const lnX = Math.log(x);
    const invSqrtX = 1 / Math.sqrt(x);
    const tail = 1 / Math.max(1e-3, x * (x * x - 1));

    let sumRH = 0;
    let sumBroken = 0;

    for (let k = 0; k < activeZeros.length; k++) {
      const gamma = activeZeros[k].gamma;
      const cosA = Math.cos(gamma * lnX);
      let weight = 1;
      if (smooth && kUsed > 2) {
        const u = (Math.PI * (k + 1)) / (kUsed + 1);
        weight = Math.sin(u) / u;
      }

      const termRH = weight * (2 * invSqrtX * cosA);
      sumRH += termRH;

      if (breakRh && k === brokenIdx) {
        const termB = weight * (2 * Math.pow(x, brokenSigma - 1) * cosA);
        sumBroken += termB;
      } else {
        sumBroken += termRH;
      }
    }

    const valRH = 1 - sumRH + tail;
    const valBroken = 1 - sumBroken + tail;
    rawRiemannRH[i] = valRH;
    rawRiemannBroken[i] = valBroken;
    if (valRH > maxRiemann) maxRiemann = valRH;

    let pulse = 0;
    for (let j = 0; j < primePowers.length; j++) {
      const d = x - primePowers[j].n;
      if (Math.abs(d) > sigmaPulse * 4) continue;
      pulse += primePowers[j].logP * Math.exp(-d * d * invTwoVar);
    }
    rawTruePulse[i] = pulse;
    if (pulse > maxTruePulseRaw) maxTruePulseRaw = pulse;
  }

  const pulseScale = maxTruePulseRaw > 1e-6 ? Math.max(2, maxRiemann * 0.92) / maxTruePulseRaw : 1;
  const points: ExplicitPeakPoint[] = [];
  let maxPeak = 2;

  for (let i = 0; i < samples; i++) {
    const x = xMin + i * dx;
    const ptTrue = rawTruePulse[i] * pulseScale;
    const ptRH = rawRiemannRH[i];
    const ptBroken = rawRiemannBroken[i];
    if (ptTrue > maxPeak) maxPeak = ptTrue;
    if (ptRH > maxPeak) maxPeak = ptRH;
    if (breakRh && ptBroken > maxPeak) maxPeak = ptBroken;
    points.push({
      x,
      primeTruePulse: ptTrue,
      riemannPeakRH: ptRH,
      riemannPeakBroken: ptBroken,
    });
  }

  const primesInRange = tables.primes.filter((p) => p >= xMin && p <= xMax);
  let matchedPrimeCount = 0;
  for (const p of primesInRange) {
    let localPeak = -Infinity;
    for (let i = 0; i < samples; i++) {
      if (Math.abs(points[i].x - p) <= Math.max(0.28, dx * 2)) {
        if (points[i].riemannPeakRH > localPeak) localPeak = points[i].riemannPeakRH;
      }
    }
    if (localPeak > Math.max(1.8, maxRiemann * 0.22)) {
      matchedPrimeCount++;
    }
  }

  return {
    points,
    maxPeak,
    matchedPrimeCount,
    totalPrimesInRange: primesInRange.length,
  };
}
