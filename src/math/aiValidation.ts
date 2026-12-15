import { hardyZ, huntZeros, type HuntedZero } from './zetaCore';
import {
  createSeededRng,
  generateGueMatrix,
  generatePoissonSpacings,
  jacobiHermitian,
  riemannVonMangoldtMeanCount,
  unfoldGueEigenvalues,
  unfoldRiemannZeros,
} from './quantumChaos';

export interface MlpEpochLoss {
  epoch: number;
  trainRmse: number;
  smoothRmse: number;
}

export interface MlpPredictionSample {
  seqIndex: number;
  trueGamma: number;
  smoothGamma: number;
  predGamma: number;
  verifiedGamma: number | null;
  predError: number;
  smoothError: number;
  predZetaMag: number;
  verifiedZetaMag: number | null;
  passedVerification: boolean;
}

export interface ZeroMlpResult {
  epochs: number;
  computeMs: number;
  trainCount: number;
  testCount: number;
  lossHistory: MlpEpochLoss[];
  samples: MlpPredictionSample[];
  testRmseMlp: number;
  testRmseSmooth: number;
  verifiedCount: number;
}

export interface SpacingAnomalyItem {
  pairIndex: number;
  gammaLeft: number;
  gammaRight: number;
  unfoldedGap: number;
  midZetaMag: number;
  anomalyScore: number;
  kind: 'compressed-pair' | 'wide-void' | 'normal';
  isFlagged: boolean;
}

export interface IsolationForestResult {
  treeCount: number;
  computeMs: number;
  items: SpacingAnomalyItem[];
  flaggedCount: number;
  threshold: number;
}

export interface ChaosFeaturePoint {
  id: string;
  source: 'riemann' | 'gue' | 'poisson';
  smallGapFrac: number;
  spacingStd: number;
  meanRatio: number;
  lag1Corr: number;
  clusterId: 0 | 1;
}

export interface ChaosKMeansResult {
  computeMs: number;
  points: ChaosFeaturePoint[];
  gueClusterId: 0 | 1;
  clusterPurity: number;
  riemannMeanRatio: number;
  gueMeanRatio: number;
  poissonMeanRatio: number;
  riemannAssignedGuePct: number;
}

/**
 * On the critical line s = 1/2 + it, |zeta(1/2 + it)| === |Z(t)| identically.
 * Using hardyZ() delegates |t| < 400 to Borwein/Euler-Maclaurin and |t| >= 400
 * to Riemann-Siegel C0 + C1, avoiding high-t Euler-Maclaurin divergence.
 */
const criticalZetaMag = (t: number): number => Math.abs(hardyZ(t));

export function invertSmoothZeroHeight(targetCount: number): number {
  let t = Math.max(10, 2 * Math.PI * Math.max(2, targetCount));
  for (let iter = 0; iter < 12; iter++) {
    const f = riemannVonMangoldtMeanCount(t) - targetCount;
    const df = Math.max(0.05, Math.log(t / (2 * Math.PI)) / (2 * Math.PI));
    const step = f / df;
    t = Math.max(8, t - step);
    if (Math.abs(step) < 1e-8) break;
  }
  return t;
}

export interface CausalZeroRow {
  x: number[];
  y: number;
  seqIdx: number;
  trueGamma: number;
  smoothGamma: number;
  prevDelta: number;
  spacingResidual: number;
}

export function buildCausalZeroRows(zeros: HuntedZero[]): {
  smoothHeights: number[];
  deltas: number[];
  rows: CausalZeroRow[];
} {
  const baseCount = Math.round(riemannVonMangoldtMeanCount(zeros[0].gamma) * 2) / 2;
  const smoothHeights = zeros.map((_, i) => invertSmoothZeroHeight(baseCount + i));
  const deltas = zeros.map((z, i) => z.gamma - smoothHeights[i]);
  const ln3 = Math.log(3);
  const ln5 = Math.log(5);

  // Strictly causal features: only preceding zeros/residuals + deterministic smoothHeights[i]
  const rows: CausalZeroRow[] = [];
  for (let i = 2; i < zeros.length; i++) {
    const tPrev = zeros[i - 1].gamma;
    const lnSmooth = Math.log(smoothHeights[i]);
    rows.push({
      x: [
        deltas[i - 1],
        deltas[i - 2],
        Math.sin(tPrev * Math.LN2),
        Math.cos(tPrev * Math.LN2),
        Math.sin(tPrev * ln3),
        Math.cos(tPrev * ln3),
        Math.sin(tPrev * ln5),
        Math.cos(tPrev * ln5),
        Math.sin(lnSmooth * 2),
        Math.cos(lnSmooth * 2),
      ],
      y: deltas[i],
      seqIdx: i,
      trueGamma: zeros[i].gamma,
      smoothGamma: smoothHeights[i],
      prevDelta: deltas[i - 1],
      spacingResidual: deltas[i] - deltas[i - 1],
    });
  }
  return { smoothHeights, deltas, rows };
}

export function trainAndValidateZeroMlp(
  zeros: HuntedZero[],
  epochs = 100,
  seed = 2025
): ZeroMlpResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (zeros.length < 8) {
    return {
      epochs,
      computeMs: 0.1,
      trainCount: 0,
      testCount: 0,
      lossHistory: [],
      samples: [],
      testRmseMlp: 0,
      testRmseSmooth: 0,
      verifiedCount: 0,
    };
  }

  const { smoothHeights, rows } = buildCausalZeroRows(zeros);

  const split = Math.max(3, Math.floor(rows.length * 0.8));
  const trainRows = rows.slice(0, split);
  const testRows = rows.slice(split);

  const inDim = 10;
  const h1 = 16;
  const h2 = 8;
  const rng = createSeededRng(seed);

  const w1 = new Float64Array(h1 * inDim);
  const b1 = new Float64Array(h1);
  const w2 = new Float64Array(h2 * h1);
  const b2 = new Float64Array(h2);
  const w3 = new Float64Array(h2);
  let b3 = 0;

  for (let i = 0; i < w1.length; i++) w1[i] = (rng() * 2 - 1) * 0.35;
  for (let i = 0; i < w2.length; i++) w2[i] = (rng() * 2 - 1) * 0.35;
  for (let i = 0; i < w3.length; i++) w3[i] = (rng() * 2 - 1) * 0.35;

  const totalParams = w1.length + b1.length + w2.length + b2.length + w3.length + 1;
  const mAdam = new Float64Array(totalParams);
  const vAdam = new Float64Array(totalParams);
  const lr = 0.02;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const weightDecay = trainRows.length < 100 ? 2.5e-3 : 1e-4;

  const forward = (x: number[]) => {
    const a1 = new Float64Array(h1);
    for (let j = 0; j < h1; j++) {
      let sum = b1[j];
      for (let k = 0; k < inDim; k++) sum += w1[j * inDim + k] * x[k];
      a1[j] = Math.tanh(sum);
    }
    const a2 = new Float64Array(h2);
    for (let j = 0; j < h2; j++) {
      let sum = b2[j];
      for (let k = 0; k < h1; k++) sum += w2[j * h1 + k] * a1[k];
      a2[j] = Math.tanh(sum);
    }
    let out = b3;
    for (let j = 0; j < h2; j++) out += w3[j] * a2[j];
    return { a1, a2, out };
  };

  const evalRmse = (subset: typeof rows): { mlp: number; smooth: number } => {
    if (subset.length === 0) return { mlp: 0, smooth: 0 };
    let sqMlp = 0;
    let sqSmooth = 0;
    for (const r of subset) {
      const pred = forward(r.x).out;
      sqMlp += (pred - r.y) * (pred - r.y);
      sqSmooth += r.y * r.y;
    }
    return {
      mlp: Math.sqrt(sqMlp / subset.length),
      smooth: Math.sqrt(sqSmooth / subset.length),
    };
  };

  const initStats = evalRmse(trainRows);
  const lossHistory: MlpEpochLoss[] = [
    { epoch: 0, trainRmse: initStats.mlp, smoothRmse: initStats.smooth },
  ];

  const totalEpochs = Math.max(20, Math.min(250, Math.floor(epochs)));
  const grads = new Float64Array(totalParams);

  for (let ep = 1; ep <= totalEpochs; ep++) {
    grads.fill(0);
    const nTrain = trainRows.length;

    for (const r of trainRows) {
      const { a1, a2, out } = forward(r.x);
      const dOut = (2 * (out - r.y)) / nTrain;

      const da2 = new Float64Array(h2);
      let offset = 0;
      const w1Off = offset;
      offset += w1.length;
      const b1Off = offset;
      offset += b1.length;
      const w2Off = offset;
      offset += w2.length;
      const b2Off = offset;
      offset += b2.length;
      const w3Off = offset;
      offset += w3.length;
      const b3Off = offset;

      grads[b3Off] += dOut;
      for (let j = 0; j < h2; j++) {
        grads[w3Off + j] += dOut * a2[j];
        da2[j] = dOut * w3[j] * (1 - a2[j] * a2[j]);
      }

      const da1 = new Float64Array(h1);
      for (let j = 0; j < h2; j++) {
        grads[b2Off + j] += da2[j];
        for (let k = 0; k < h1; k++) {
          grads[w2Off + j * h1 + k] += da2[j] * a1[k];
          da1[k] += da2[j] * w2[j * h1 + k];
        }
      }

      for (let j = 0; j < h1; j++) {
        const dz1 = da1[j] * (1 - a1[j] * a1[j]);
        grads[b1Off + j] += dz1;
        for (let k = 0; k < inDim; k++) {
          grads[w1Off + j * inDim + k] += dz1 * r.x[k];
        }
      }
    }

    const b1Pow = 1 - Math.pow(beta1, ep);
    const b2Pow = 1 - Math.pow(beta2, ep);
    let idx = 0;
    const stepParam = (cur: number): number => {
      const g = grads[idx] + weightDecay * cur;
      mAdam[idx] = beta1 * mAdam[idx] + (1 - beta1) * g;
      vAdam[idx] = beta2 * vAdam[idx] + (1 - beta2) * g * g;
      const mHat = mAdam[idx] / b1Pow;
      const vHat = vAdam[idx] / b2Pow;
      idx += 1;
      return cur - (lr * mHat) / (Math.sqrt(vHat) + 1e-8);
    };

    for (let i = 0; i < w1.length; i++) w1[i] = stepParam(w1[i]);
    for (let i = 0; i < b1.length; i++) b1[i] = stepParam(b1[i]);
    for (let i = 0; i < w2.length; i++) w2[i] = stepParam(w2[i]);
    for (let i = 0; i < b2.length; i++) b2[i] = stepParam(b2[i]);
    for (let i = 0; i < w3.length; i++) w3[i] = stepParam(w3[i]);
    b3 = stepParam(b3);

    if (ep % 5 === 0 || ep === totalEpochs) {
      const stats = evalRmse(trainRows);
      lossHistory.push({
        epoch: ep,
        trainRmse: stats.mlp,
        smoothRmse: stats.smooth,
      });
    }
  }

  const testMetrics = evalRmse(testRows);

  const stride = Math.max(1, Math.floor(testRows.length / 24));
  const samples: MlpPredictionSample[] = [];
  let verifiedCount = 0;

  for (let idx = 0; idx < testRows.length && samples.length < 24; idx += stride) {
    const r = testRows[idx];
    const i = r.seqIdx;
    const trueGamma = zeros[i].gamma;
    const smoothGamma = smoothHeights[i];
    const predGamma = smoothGamma + forward(r.x).out;
    const predZetaMag = criticalZetaMag(predGamma);

    const localHunt = huntZeros(Math.max(2, predGamma - 1.4), predGamma + 1.4);
    let verifiedGamma: number | null = null;
    let verifiedZetaMag: number | null = null;
    if (localHunt.zeros.length > 0) {
      const closest = localHunt.zeros.reduce((a, b) =>
        Math.abs(b.gamma - predGamma) < Math.abs(a.gamma - predGamma) ? b : a
      );
      verifiedGamma = closest.gamma;
      verifiedZetaMag = criticalZetaMag(verifiedGamma);
    }

    const passedVerification =
      verifiedGamma !== null &&
      verifiedZetaMag !== null &&
      verifiedZetaMag < 5e-5 &&
      Math.abs(verifiedGamma - trueGamma) < 1e-4;
    if (passedVerification) verifiedCount += 1;

    samples.push({
      seqIndex: zeros[i].index,
      trueGamma,
      smoothGamma,
      predGamma,
      verifiedGamma,
      predError: Math.abs(predGamma - trueGamma),
      smoothError: Math.abs(smoothGamma - trueGamma),
      predZetaMag,
      verifiedZetaMag,
      passedVerification,
    });
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    epochs: totalEpochs,
    computeMs: Math.max(0.1, t1 - t0),
    trainCount: trainRows.length,
    testCount: testRows.length,
    lossHistory,
    samples,
    testRmseMlp: testMetrics.mlp,
    testRmseSmooth: testMetrics.smooth,
    verifiedCount,
  };
}

interface IsoNode {
  size: number;
  feature?: number;
  split?: number;
  left?: IsoNode;
  right?: IsoNode;
}

function cFactor(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n;
}

function buildIsoTree(
  data: number[][],
  depth: number,
  maxDepth: number,
  rng: () => number
): IsoNode {
  if (depth >= maxDepth || data.length <= 1) {
    return { size: data.length };
  }
  const dim = data[0].length;
  const feature = Math.floor(rng() * dim);
  let minV = Infinity;
  let maxV = -Infinity;
  for (const row of data) {
    if (row[feature] < minV) minV = row[feature];
    if (row[feature] > maxV) maxV = row[feature];
  }
  if (maxV - minV < 1e-12) {
    return { size: data.length };
  }
  const split = minV + rng() * (maxV - minV);
  const leftData: number[][] = [];
  const rightData: number[][] = [];
  for (const row of data) {
    if (row[feature] < split) leftData.push(row);
    else rightData.push(row);
  }
  if (leftData.length === 0 || rightData.length === 0) {
    return { size: data.length };
  }
  return {
    size: data.length,
    feature,
    split,
    left: buildIsoTree(leftData, depth + 1, maxDepth, rng),
    right: buildIsoTree(rightData, depth + 1, maxDepth, rng),
  };
}

function pathLength(row: number[], node: IsoNode, depth = 0): number {
  if (node.feature === undefined || node.split === undefined || !node.left || !node.right) {
    return depth + cFactor(node.size);
  }
  if (row[node.feature] < node.split) {
    return pathLength(row, node.left, depth + 1);
  }
  return pathLength(row, node.right, depth + 1);
}

export function runIsolationForest(
  zeros: HuntedZero[],
  treeCount = 64,
  seed = 777
): IsolationForestResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (zeros.length < 4) {
    return { treeCount, computeMs: 0.1, items: [], flaggedCount: 0, threshold: 0.6 };
  }

  const unf = unfoldRiemannZeros(zeros);
  const gaps = unf.spacings;
  const rawFeatures: number[][] = [];
  const midZetaMags: number[] = [];

  for (let i = 0; i < gaps.length; i++) {
    const gCur = gaps[i];
    const gPrev = gaps[Math.max(0, i - 1)];
    const gNext = gaps[Math.min(gaps.length - 1, i + 1)];
    const neighborMin = Math.min(gPrev, gNext);
    const contrast = Math.log((neighborMin + 0.08) / (gCur + 0.08));
    const midT = 0.5 * (zeros[i].gamma + zeros[i + 1].gamma);
    const midMag = criticalZetaMag(midT);
    midZetaMags.push(midMag);
    rawFeatures.push([gCur, contrast, midMag]);
  }

  const treesTotal = Math.max(16, Math.min(128, Math.floor(treeCount)));
  const subSize = Math.max(4, Math.min(256, rawFeatures.length));
  const maxDepth = Math.max(2, Math.ceil(Math.log2(subSize)));
  const normC = Math.max(1e-6, cFactor(subSize));
  const rng = createSeededRng(seed);

  const trees: IsoNode[] = [];
  for (let t = 0; t < treesTotal; t++) {
    const sample: number[][] = [];
    for (let k = 0; k < subSize; k++) {
      sample.push(rawFeatures[Math.floor(rng() * rawFeatures.length)]);
    }
    trees.push(buildIsoTree(sample, 0, maxDepth, rng));
  }

  const threshold = 0.6;
  let flaggedCount = 0;
  const items: SpacingAnomalyItem[] = gaps.map((gap, i) => {
    let totalPath = 0;
    for (let t = 0; t < trees.length; t++) {
      totalPath += pathLength(rawFeatures[i], trees[t], 0);
    }
    const avgPath = totalPath / trees.length;
    const score = Math.pow(2, -avgPath / normC);
    const isFlagged = score >= threshold;
    if (isFlagged) flaggedCount += 1;
    const kind: SpacingAnomalyItem['kind'] = isFlagged
      ? gap < 0.75
        ? 'compressed-pair'
        : 'wide-void'
      : 'normal';

    return {
      pairIndex: i,
      gammaLeft: zeros[i].gamma,
      gammaRight: zeros[i + 1].gamma,
      unfoldedGap: gap,
      midZetaMag: midZetaMags[i],
      anomalyScore: score,
      kind,
      isFlagged,
    };
  });

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    treeCount: treesTotal,
    computeMs: Math.max(0.1, t1 - t0),
    items,
    flaggedCount,
    threshold,
  };
}

function extractWindowFeatures(
  spacings: number[],
  id: string,
  source: ChaosFeaturePoint['source']
): Omit<ChaosFeaturePoint, 'clusterId'> {
  const n = spacings.length;
  const mean = spacings.reduce((acc, v) => acc + v, 0) / Math.max(1, n);
  let varAcc = 0;
  let smallCount = 0;
  for (const s of spacings) {
    if (s < 0.35) smallCount += 1;
    varAcc += (s - mean) * (s - mean);
  }
  const spacingStd = Math.sqrt(varAcc / Math.max(1, n));
  const smallGapFrac = smallCount / Math.max(1, n);

  let ratioAcc = 0;
  let ratioCount = 0;
  let covAcc = 0;
  let v1 = 0;
  let v2 = 0;
  for (let i = 0; i < n - 1; i++) {
    const a = spacings[i];
    const b = spacings[i + 1];
    const mx = Math.max(a, b);
    if (mx > 1e-9) {
      ratioAcc += Math.min(a, b) / mx;
      ratioCount += 1;
    }
    const da = a - mean;
    const db = b - mean;
    covAcc += da * db;
    v1 += da * da;
    v2 += db * db;
  }

  const meanRatio = ratioCount > 0 ? ratioAcc / ratioCount : 0.5;
  const denom = Math.sqrt(v1 * v2);
  const lag1Corr = denom > 1e-9 ? Math.max(-1, Math.min(1, covAcc / denom)) : 0;

  return {
    id,
    source,
    smallGapFrac,
    spacingStd,
    meanRatio,
    lag1Corr,
  };
}

export function runChaosKMeans(zeros: HuntedZero[], seed = 515): ChaosKMeansResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rng = createSeededRng(seed);

  const rawPoints: Array<Omit<ChaosFeaturePoint, 'clusterId'>> = [];

  for (let i = 0; i < 18; i++) {
    const { re, im } = generateGueMatrix(26, rng);
    const ev = jacobiHermitian(re, im, 26, false).eigenvalues;
    const unf = unfoldGueEigenvalues(ev);
    if (unf.spacings.length >= 8) {
      rawPoints.push(extractWindowFeatures(unf.spacings, `GUE-${i + 1}`, 'gue'));
    }
  }

  for (let i = 0; i < 18; i++) {
    const pois = generatePoissonSpacings(24, rng);
    rawPoints.push(extractWindowFeatures(pois.spacings, `Pois-${i + 1}`, 'poisson'));
  }

  const riem = unfoldRiemannZeros(zeros);
  const winSize = Math.min(28, Math.max(8, Math.floor(riem.spacings.length / 6)));
  if (riem.spacings.length >= 8) {
    if (riem.spacings.length <= winSize + 2) {
      rawPoints.push(extractWindowFeatures(riem.spacings, 'Zeta-1', 'riemann'));
    } else {
      const step = Math.max(6, Math.floor((riem.spacings.length - winSize) / 14));
      let idx = 1;
      for (let start = 0; start + winSize <= riem.spacings.length && idx <= 16; start += step) {
        rawPoints.push(
          extractWindowFeatures(riem.spacings.slice(start, start + winSize), `Zeta-${idx}`, 'riemann')
        );
        idx += 1;
      }
    }
  }

  const vecs = rawPoints.map((p) => [p.smallGapFrac, p.spacingStd, p.meanRatio, p.lag1Corr]);
  const dim = 4;
  const means = new Float64Array(dim);
  const stds = new Float64Array(dim);
  for (const v of vecs) {
    for (let d = 0; d < dim; d++) means[d] += v[d];
  }
  for (let d = 0; d < dim; d++) means[d] /= Math.max(1, vecs.length);
  for (const v of vecs) {
    for (let d = 0; d < dim; d++) stds[d] += (v[d] - means[d]) ** 2;
  }
  for (let d = 0; d < dim; d++) stds[d] = Math.max(1e-6, Math.sqrt(stds[d] / Math.max(1, vecs.length)));

  const zVecs = vecs.map((v) => v.map((val, d) => (val - means[d]) / stds[d]));

  const c0 = zVecs[0].slice();
  let farIdx = 0;
  let farDist = -1;
  for (let i = 1; i < zVecs.length; i++) {
    let dist = 0;
    for (let d = 0; d < dim; d++) dist += (zVecs[i][d] - c0[d]) ** 2;
    if (dist > farDist) {
      farDist = dist;
      farIdx = i;
    }
  }
  let centroids = [c0, zVecs[farIdx].slice()];
  const labels = new Array<0 | 1>(zVecs.length).fill(0);

  for (let iter = 0; iter < 25; iter++) {
    let changed = false;
    for (let i = 0; i < zVecs.length; i++) {
      let d0 = 0;
      let d1 = 0;
      for (let d = 0; d < dim; d++) {
        d0 += (zVecs[i][d] - centroids[0][d]) ** 2;
        d1 += (zVecs[i][d] - centroids[1][d]) ** 2;
      }
      const next: 0 | 1 = d0 <= d1 ? 0 : 1;
      if (labels[i] !== next) {
        labels[i] = next;
        changed = true;
      }
    }

    const nextC = [new Float64Array(dim), new Float64Array(dim)];
    const counts = [0, 0];
    for (let i = 0; i < zVecs.length; i++) {
      const c = labels[i];
      counts[c] += 1;
      for (let d = 0; d < dim; d++) nextC[c][d] += zVecs[i][d];
    }
    centroids = [0, 1].map((c) =>
      counts[c] > 0 ? Array.from(nextC[c], (v) => v / counts[c]) : centroids[c]
    );
    if (!changed) break;
  }

  const points: ChaosFeaturePoint[] = rawPoints.map((p, i) => ({
    ...p,
    clusterId: labels[i],
  }));

  let gueVotes0 = 0;
  let gueVotes1 = 0;
  let poisVotes0 = 0;
  let poisVotes1 = 0;
  for (const p of points) {
    if (p.source === 'gue') {
      if (p.clusterId === 0) gueVotes0 += 1;
      else gueVotes1 += 1;
    } else if (p.source === 'poisson') {
      if (p.clusterId === 0) poisVotes0 += 1;
      else poisVotes1 += 1;
    }
  }

  const gueClusterId: 0 | 1 = gueVotes0 >= gueVotes1 ? 0 : 1;
  const correctSynth =
    (gueClusterId === 0 ? gueVotes0 : gueVotes1) +
    (gueClusterId === 0 ? poisVotes1 : poisVotes0);
  const totalSynth = gueVotes0 + gueVotes1 + poisVotes0 + poisVotes1;
  const clusterPurity = totalSynth > 0 ? correctSynth / totalSynth : 1;

  const avgField = (src: ChaosFeaturePoint['source'], key: 'meanRatio') => {
    const sub = points.filter((p) => p.source === src);
    return sub.length > 0 ? sub.reduce((acc, p) => acc + p[key], 0) / sub.length : 0;
  };

  const riemannPts = points.filter((p) => p.source === 'riemann');
  const riemannAssignedGuePct =
    riemannPts.length > 0
      ? (riemannPts.filter((p) => p.clusterId === gueClusterId).length / riemannPts.length) * 100
      : 0;

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    computeMs: Math.max(0.1, t1 - t0),
    points,
    gueClusterId,
    clusterPurity,
    riemannMeanRatio: avgField('riemann', 'meanRatio'),
    gueMeanRatio: avgField('gue', 'meanRatio'),
    poissonMeanRatio: avgField('poisson', 'meanRatio'),
    riemannAssignedGuePct,
  };
}