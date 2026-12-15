import type { HuntedZero } from './zetaCore';

export interface JacobiResult {
  eigenvalues: number[];
  eigenvectorsRe?: Float64Array;
  eigenvectorsIm?: Float64Array;
  sweeps: number;
  maxOffDiag: number;
}

export interface HistogramBin {
  center: number;
  density: number;
  wignerTheory: number;
  poissonTheory: number;
}

export interface PairCorrelationBin {
  u: number;
  r2Observed: number;
  r2Theory: number;
}

export interface GueEnsembleStats {
  matrixSize: number;
  sampleCount: number;
  computeMs: number;
  allEigenvalues: number[];
  unfoldedSpacings: number[];
  unfoldedSequences: number[][];
  sampleMatrixEigenvalues: number[];
  meanSpacing: number;
}

export function createSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGaussianSampler(rng: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const val = spare;
      spare = null;
      return val;
    }
    let u1 = rng();
    while (u1 <= 1e-12) u1 = rng();
    const u2 = rng();
    const mag = Math.sqrt(-2 * Math.log(u1));
    spare = mag * Math.sin(2 * Math.PI * u2);
    return mag * Math.cos(2 * Math.PI * u2);
  };
}

export function generateGueMatrix(
  n: number,
  rng: () => number = Math.random
): { re: Float64Array; im: Float64Array } {
  const re = new Float64Array(n * n);
  const im = new Float64Array(n * n);
  const gauss = makeGaussianSampler(rng);
  const diagScale = 1 / Math.sqrt(n);
  const offScale = 1 / Math.sqrt(2 * n);

  for (let i = 0; i < n; i++) {
    re[i * n + i] = gauss() * diagScale;
    im[i * n + i] = 0;
    for (let j = i + 1; j < n; j++) {
      const xr = gauss() * offScale;
      const xi = gauss() * offScale;
      re[i * n + j] = xr;
      im[i * n + j] = xi;
      re[j * n + i] = xr;
      im[j * n + i] = -xi;
    }
  }
  return { re, im };
}

export function jacobiHermitian(
  srcRe: Float64Array,
  srcIm: Float64Array,
  n: number,
  computeVectors = false
): JacobiResult {
  const re = new Float64Array(srcRe);
  const im = new Float64Array(srcIm);

  let vecRe: Float64Array | undefined;
  let vecIm: Float64Array | undefined;
  if (computeVectors) {
    vecRe = new Float64Array(n * n);
    vecIm = new Float64Array(n * n);
    for (let i = 0; i < n; i++) vecRe[i * n + i] = 1;
  }

  const maxSweeps = 40;
  let sweeps = 0;
  let maxOffDiag = 0;
  const eps = 1e-13;

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    sweeps = sweep + 1;
    maxOffDiag = 0;

    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const pq = p * n + q;
        const hRe = re[pq];
        const hIm = im[pq];
        const r = Math.hypot(hRe, hIm);
        if (r > maxOffDiag) maxOffDiag = r;
        if (r <= eps) continue;

        const a = re[p * n + p];
        const b = re[q * n + q];
        const tau = (b - a) / (2 * r);
        const t =
          tau >= 0
            ? 1 / (tau + Math.sqrt(1 + tau * tau))
            : -1 / (-tau + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;

        // u = exp(-i*phi) = (hRe - i*hIm) / r so U = [[c, s], [-s*u, c*u]] on (p, q)
        const uRe = hRe / r;
        const uIm = -hIm / r;

        re[p * n + p] = a - t * r;
        im[p * n + p] = 0;
        re[q * n + q] = b + t * r;
        im[q * n + q] = 0;
        re[pq] = 0;
        im[pq] = 0;
        re[q * n + p] = 0;
        im[q * n + p] = 0;

        for (let k = 0; k < n; k++) {
          if (k === p || k === q) continue;
          const kp = k * n + p;
          const kq = k * n + q;
          const hkpRe = re[kp];
          const hkpIm = im[kp];
          const hkqRe = re[kq];
          const hkqIm = im[kq];

          const uhkqRe = uRe * hkqRe - uIm * hkqIm;
          const uhkqIm = uRe * hkqIm + uIm * hkqRe;

          const newKpRe = c * hkpRe - s * uhkqRe;
          const newKpIm = c * hkpIm - s * uhkqIm;
          const newKqRe = s * hkpRe + c * uhkqRe;
          const newKqIm = s * hkpIm + c * uhkqIm;

          re[kp] = newKpRe;
          im[kp] = newKpIm;
          re[p * n + k] = newKpRe;
          im[p * n + k] = -newKpIm;

          re[kq] = newKqRe;
          im[kq] = newKqIm;
          re[q * n + k] = newKqRe;
          im[q * n + k] = -newKqIm;
        }

        if (computeVectors && vecRe && vecIm) {
          for (let k = 0; k < n; k++) {
            const kp = k * n + p;
            const kq = k * n + q;
            const vkpRe = vecRe[kp];
            const vkpIm = vecIm[kp];
            const vkqRe = vecRe[kq];
            const vkqIm = vecIm[kq];

            const uvkqRe = uRe * vkqRe - uIm * vkqIm;
            const uvkqIm = uRe * vkqIm + uIm * vkqRe;

            vecRe[kp] = c * vkpRe - s * uvkqRe;
            vecIm[kp] = c * vkpIm - s * uvkqIm;
            vecRe[kq] = s * vkpRe + c * uvkqRe;
            vecIm[kq] = s * vkpIm + c * uvkqIm;
          }
        }
      }
    }

    if (maxOffDiag <= eps) break;
  }

  const order = Array.from({ length: n }, (_, i) => i).sort(
    (i, j) => re[i * n + i] - re[j * n + j]
  );
  const eigenvalues = order.map((i) => re[i * n + i]);

  if (computeVectors && vecRe && vecIm) {
    const sortedRe = new Float64Array(n * n);
    const sortedIm = new Float64Array(n * n);
    for (let col = 0; col < n; col++) {
      const srcCol = order[col];
      for (let row = 0; row < n; row++) {
        sortedRe[row * n + col] = vecRe[row * n + srcCol];
        sortedIm[row * n + col] = vecIm[row * n + srcCol];
      }
    }
    return { eigenvalues, eigenvectorsRe: sortedRe, eigenvectorsIm: sortedIm, sweeps, maxOffDiag };
  }

  return { eigenvalues, sweeps, maxOffDiag };
}

export function wignerSemicircleDensity(lambda: number): number {
  const inside = 4 - lambda * lambda;
  if (inside <= 0) return 0;
  return Math.sqrt(inside) / (2 * Math.PI);
}

export function wignerSemicircleCdf(lambda: number): number {
  if (lambda <= -2) return 0;
  if (lambda >= 2) return 1;
  const term = 0.5 * lambda * Math.sqrt(Math.max(0, 4 - lambda * lambda)) + 2 * Math.asin(lambda / 2);
  return Math.max(0, Math.min(1, 0.5 + term / (2 * Math.PI)));
}

export function unfoldGueEigenvalues(sortedEigenvalues: number[]): {
  unfolded: number[];
  spacings: number[];
  rawMeanSpacing: number;
} {
  const n = sortedEigenvalues.length;
  if (n < 4) return { unfolded: [], spacings: [], rawMeanSpacing: 1 };

  // Trim 8% extreme Tracy-Widom edge eigenvalues so semicircle unfolding is exact in the bulk
  const trim = Math.max(1, Math.floor(n * 0.08));
  const bulk = sortedEigenvalues.slice(trim, n - trim);
  const unfolded = bulk.map((lam) => n * wignerSemicircleCdf(lam));
  const rawSpacings: number[] = [];
  for (let i = 1; i < unfolded.length; i++) {
    rawSpacings.push(Math.max(0, unfolded[i] - unfolded[i - 1]));
  }
  const rawMeanSpacing =
    rawSpacings.length > 0
      ? rawSpacings.reduce((acc, v) => acc + v, 0) / rawSpacings.length
      : 1;
  const norm = rawMeanSpacing > 1e-9 ? rawMeanSpacing : 1;
  const spacings = rawSpacings.map((s) => s / norm);
  return { unfolded, spacings, rawMeanSpacing };
}

export function riemannVonMangoldtMeanCount(t: number): number {
  if (t <= 0) return 0;
  const u = t / (2 * Math.PI);
  return u * (Math.log(Math.max(1e-9, u)) - 1) + 7 / 8;
}

export function unfoldRiemannZeros(zeros: HuntedZero[]): {
  unfolded: number[];
  spacings: number[];
  rawMeanSpacing: number;
} {
  if (zeros.length < 2) return { unfolded: [], spacings: [], rawMeanSpacing: 1 };
  const unfolded = zeros.map((z) => riemannVonMangoldtMeanCount(z.gamma));
  const rawSpacings: number[] = [];
  for (let i = 1; i < unfolded.length; i++) {
    rawSpacings.push(Math.max(0, unfolded[i] - unfolded[i - 1]));
  }
  const rawMeanSpacing =
    rawSpacings.reduce((acc, v) => acc + v, 0) / Math.max(1, rawSpacings.length);
  const norm = rawMeanSpacing > 1e-9 ? rawMeanSpacing : 1;
  const spacings = rawSpacings.map((s) => s / norm);
  return { unfolded, spacings, rawMeanSpacing };
}

export function generatePoissonSpacings(
  count: number,
  rng: () => number = createSeededRng(7919)
): { unfolded: number[]; spacings: number[] } {
  const spacings: number[] = [];
  const unfolded: number[] = [0];
  for (let i = 0; i < count; i++) {
    const u = Math.min(0.9999999, Math.max(1e-9, rng()));
    const s = -Math.log(1 - u);
    spacings.push(s);
    unfolded.push(unfolded[unfolded.length - 1] + s);
  }
  return { unfolded, spacings };
}

export function runGueEnsemble(
  matrixSize: number,
  sampleCount: number,
  seed = 137
): GueEnsembleStats {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const n = Math.max(8, Math.min(80, Math.floor(matrixSize)));
  const m = Math.max(1, Math.min(40, Math.floor(sampleCount)));
  const rng = createSeededRng(seed);

  const allEigenvalues: number[] = [];
  const unfoldedSpacings: number[] = [];
  const unfoldedSequences: number[][] = [];
  let sampleMatrixEigenvalues: number[] = [];

  for (let k = 0; k < m; k++) {
    const { re, im } = generateGueMatrix(n, rng);
    const res = jacobiHermitian(re, im, n, false);
    if (k === 0) sampleMatrixEigenvalues = res.eigenvalues;
    for (const ev of res.eigenvalues) allEigenvalues.push(ev);

    const unf = unfoldGueEigenvalues(res.eigenvalues);
    if (unf.unfolded.length > 4) unfoldedSequences.push(unf.unfolded);
    for (const sp of unf.spacings) unfoldedSpacings.push(sp);
  }

  const meanSpacing =
    unfoldedSpacings.length > 0
      ? unfoldedSpacings.reduce((acc, s) => acc + s, 0) / unfoldedSpacings.length
      : 1;
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    matrixSize: n,
    sampleCount: m,
    computeMs: Math.max(0.1, t1 - t0),
    allEigenvalues,
    unfoldedSpacings,
    unfoldedSequences,
    sampleMatrixEigenvalues,
    meanSpacing,
  };
}

export function wignerSurmiseGUE(s: number): number {
  if (s <= 0) return 0;
  return (32 / (Math.PI * Math.PI)) * s * s * Math.exp((-4 * s * s) / Math.PI);
}

export function poissonDensity(s: number): number {
  if (s < 0) return 0;
  return Math.exp(-s);
}

export function montgomeryPairCorrelation(u: number): number {
  if (Math.abs(u) < 1e-6) return 0;
  const x = Math.PI * u;
  const sinc = Math.sin(x) / x;
  return 1 - sinc * sinc;
}

export function computeSpacingHistogram(
  spacings: number[],
  maxS = 3.2,
  binCount = 24
): { bins: HistogramBin[]; l2VsGue: number; l2VsPoisson: number } {
  const counts = new Float64Array(binCount);
  const ds = maxS / binCount;
  const total = spacings.length;

  for (let i = 0; i < total; i++) {
    const idx = Math.floor(spacings[i] / ds);
    if (idx >= 0 && idx < binCount) counts[idx] += 1;
  }

  const bins: HistogramBin[] = [];
  let errGueSq = 0;
  let errPoissonSq = 0;

  for (let b = 0; b < binCount; b++) {
    const center = (b + 0.5) * ds;
    const density = total > 0 ? counts[b] / (total * ds) : 0;
    const wignerTheory = wignerSurmiseGUE(center);
    const poissonTheory = poissonDensity(center);
    errGueSq += (density - wignerTheory) * (density - wignerTheory);
    errPoissonSq += (density - poissonTheory) * (density - poissonTheory);
    bins.push({ center, density, wignerTheory, poissonTheory });
  }

  return {
    bins,
    l2VsGue: Math.sqrt(errGueSq / binCount),
    l2VsPoisson: Math.sqrt(errPoissonSq / binCount),
  };
}

export function computePairCorrelation(
  unfoldedSequences: number[][],
  uMax = 3.0,
  binCount = 30
): PairCorrelationBin[] {
  const du = uMax / binCount;
  const observedCounts = new Float64Array(binCount);
  const expectedWeights = new Float64Array(binCount);

  for (const rawSeq of unfoldedSequences) {
    if (rawSeq.length < 4) continue;
    const n = rawSeq.length;
    const span = rawSeq[n - 1] - rawSeq[0];
    if (span <= 1e-6) continue;
    // Normalize sequence so global empirical density equals 1
    const scale = (n - 1) / span;
    const seq = rawSeq.map((v) => (v - rawSeq[0]) * scale);
    const len = seq[n - 1];

    for (let i = 0; i < n; i++) {
      const vi = seq[i];
      for (let b = 0; b < binCount; b++) {
        const ua = b * du;
        const ub = ua + du;
        const lo = Math.max(0, vi + ua);
        const hi = Math.min(len, vi + ub);
        if (hi > lo) expectedWeights[b] += hi - lo;
      }

      for (let j = i + 1; j < n; j++) {
        const diff = seq[j] - vi;
        if (diff >= uMax) break;
        const b = Math.floor(diff / du);
        if (b >= 0 && b < binCount) observedCounts[b] += 1;
      }
    }
  }

  const bins: PairCorrelationBin[] = [];
  for (let b = 0; b < binCount; b++) {
    const u = (b + 0.5) * du;
    const r2Observed = expectedWeights[b] > 1e-6 ? observedCounts[b] / expectedWeights[b] : 0;
    bins.push({
      u,
      r2Observed,
      r2Theory: montgomeryPairCorrelation(u),
    });
  }
  return bins;
}