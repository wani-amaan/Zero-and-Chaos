import fs from 'node:fs';
import path from 'node:path';
import { huntZeros } from '../src/math/zetaCore';
import {
  buildCausalZeroRows,
  trainAndValidateZeroMlp,
  type CausalZeroRow,
} from '../src/math/aiValidation';
import { createSeededRng } from '../src/math/quantumChaos';

function solveLinearSystem(AIn: number[][], bIn: number[]): number[] {
  const n = bIn.length;
  const A = AIn.map((row) => row.slice());
  const b = bIn.slice();

  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxAbs = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > maxAbs) {
        maxAbs = Math.abs(A[r][col]);
        pivot = r;
      }
    }
    if (pivot !== col) {
      [A[col], A[pivot]] = [A[pivot], A[col]];
      [b[col], b[pivot]] = [b[pivot], b[col]];
    }
    const diag = A[col][col];
    if (Math.abs(diag) < 1e-14) continue;
    for (let r = col + 1; r < n; r++) {
      const factor = A[r][col] / diag;
      for (let c = col; c < n; c++) A[r][c] -= factor * A[col][c];
      b[r] -= factor * b[col];
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r];
    for (let c = r + 1; c < n; c++) sum -= A[r][c] * x[c];
    x[r] = Math.abs(A[r][r]) > 1e-14 ? sum / A[r][r] : 0;
  }
  return x;
}

function fitLinearRidge(X: number[][], y: number[], lambda: number): (row: number[]) => number {
  const d = X[0].length + 1; // +1 unpenalized intercept
  const XtX = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  const Xty = new Array<number>(d).fill(0);

  for (let i = 0; i < X.length; i++) {
    const phi = [1, ...X[i]];
    for (let a = 0; a < d; a++) {
      Xty[a] += phi[a] * y[i];
      for (let b = 0; b < d; b++) {
        XtX[a][b] += phi[a] * phi[b];
      }
    }
  }
  for (let a = 1; a < d; a++) XtX[a][a] += lambda;
  const w = solveLinearSystem(XtX, Xty);
  return (row: number[]) => {
    let pred = w[0];
    for (let k = 0; k < row.length; k++) pred += w[k + 1] * row[k];
    return pred;
  };
}

/**
 * Replays exact MLP weights to generate predictions for ALL testRows (not just 24 strided samples),
 * matching trainAndValidateZeroMlp's architecture and training loop.
 */
function trainFullTestMlpPredictions(rows: CausalZeroRow[], epochs = 100, seed = 2025): number[] {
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
  const grads = new Float64Array(totalParams);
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

  for (let ep = 1; ep <= epochs; ep++) {
    grads.fill(0);
    const nTrain = trainRows.length;
    for (const r of trainRows) {
      const { a1, a2, out } = forward(r.x);
      const dOut = (2 * (out - r.y)) / nTrain;
      const da2 = new Float64Array(h2);
      const w1Off = 0;
      const b1Off = w1.length;
      const w2Off = b1Off + b1.length;
      const b2Off = w2Off + w2.length;
      const w3Off = b2Off + b2.length;
      const b3Off = w3Off + w3.length;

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
        for (let k = 0; k < inDim; k++) grads[w1Off + j * inDim + k] += dz1 * r.x[k];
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
  }

  return testRows.map((r) => forward(r.x).out);
}

function rmse(preds: number[], truths: number[]): number {
  let sq = 0;
  for (let i = 0; i < truths.length; i++) sq += (preds[i] - truths[i]) ** 2;
  return Math.sqrt(sq / Math.max(1, truths.length));
}

function blockBootstrapMseDiffCI(
  errA: number[],
  errB: number[],
  blockLen = 8,
  nBoot = 1000,
  seed = 999
): { meanDiffMse: number; ci95Low: number; ci95High: number; pApproxOneSidedBBetter: number } {
  // Positive diff = A has larger MSE than B (B outperforms A)
  const diffs = errA.map((ea, i) => ea * ea - errB[i] * errB[i]);
  const n = diffs.length;
  const meanDiff = diffs.reduce((a, v) => a + v, 0) / n;
  const rng = createSeededRng(seed);
  const bootMeans: number[] = [];

  for (let b = 0; b < nBoot; b++) {
    let sum = 0;
    let count = 0;
    while (count < n) {
      const start = Math.floor(rng() * n);
      for (let k = 0; k < blockLen && count < n; k++) {
        sum += diffs[(start + k) % n];
        count += 1;
      }
    }
    bootMeans.push(sum / n);
  }
  bootMeans.sort((a, b) => a - b);
  const leZero = bootMeans.filter((v) => v <= 0).length;
  return {
    meanDiffMse: meanDiff,
    ci95Low: bootMeans[Math.floor(0.025 * nBoot)],
    ci95High: bootMeans[Math.floor(0.975 * nBoot)],
    pApproxOneSidedBBetter: leZero / nBoot,
  };
}

const WINDOWS: Array<[number, number]> = [
  [1000, 2200],
  [5000, 6000],
  [15000, 15800],
  [50000, 50400],
];

fs.mkdirSync('audit', { recursive: true });

const windowReports = [];
let primaryCsvRows: string[] = [];

for (let wIdx = 0; wIdx < WINDOWS.length; wIdx++) {
  const [tMin, tMax] = WINDOWS[wIdx];
  const hunt = huntZeros(tMin, tMax);
  const { rows } = buildCausalZeroRows(hunt.zeros);
  const split = Math.max(3, Math.floor(rows.length * 0.8));
  const trainRows = rows.slice(0, split);
  const testRows = rows.slice(split);

  const mlpEngine = trainAndValidateZeroMlp(hunt.zeros, 100, 2025);
  const mlpTestPreds = trainFullTestMlpPredictions(rows, 100, 2025);

  const ridgePredFn = fitLinearRidge(
    trainRows.map((r) => r.x),
    trainRows.map((r) => r.y),
    1e-2
  );
  const ar2PredFn = fitLinearRidge(
    trainRows.map((r) => [r.x[0], r.x[1]]),
    trainRows.map((r) => r.y),
    1e-6
  );

  const yTest = testRows.map((r) => r.y);
  const predGlobalSmooth = testRows.map(() => 0);
  const predPersistence = testRows.map((r) => r.prevDelta);
  const predAr2 = testRows.map((r) => ar2PredFn([r.x[0], r.x[1]]));
  const predRidge = testRows.map((r) => ridgePredFn(r.x));

  const errPersistence = predPersistence.map((p, i) => p - yTest[i]);
  const errAr2 = predAr2.map((p, i) => p - yTest[i]);
  const errRidge = predRidge.map((p, i) => p - yTest[i]);
  const errMlp = mlpTestPreds.map((p, i) => p - yTest[i]);

  const ciMlpVsPersistence = blockBootstrapMseDiffCI(errPersistence, errMlp);
  const ciMlpVsAr2 = blockBootstrapMseDiffCI(errAr2, errMlp);
  const ciMlpVsRidge = blockBootstrapMseDiffCI(errRidge, errMlp);

  if (wIdx === 0) {
    const header = [
      'seqIdx',
      'trueGamma',
      'smoothGamma',
      'y_true_delta',
      'pred_persistence',
      'pred_ar2',
      'pred_ridge',
      'pred_mlp',
      'x0_delta_prev1',
      'x1_delta_prev2',
      'x2_sin_ln2',
      'x3_cos_ln2',
      'x4_sin_ln3',
      'x5_cos_ln3',
      'x6_sin_ln5',
      'x7_cos_ln5',
      'x8_sin_2lnSmooth',
      'x9_cos_2lnSmooth',
    ].join(',');
    primaryCsvRows.push(header);
    testRows.forEach((r, i) => {
      primaryCsvRows.push(
        [
          r.seqIdx,
          r.trueGamma.toFixed(12),
          r.smoothGamma.toFixed(12),
          r.y.toFixed(10),
          predPersistence[i].toFixed(10),
          predAr2[i].toFixed(10),
          predRidge[i].toFixed(10),
          mlpTestPreds[i].toFixed(10),
          ...r.x.map((v) => v.toFixed(10)),
        ].join(',')
      );
    });
  }

  windowReports.push({
    window: [tMin, tMax],
    totalZeros: hunt.zeros.length,
    trainCount: trainRows.length,
    testCount: testRows.length,
    rmse: {
      globalSmooth: rmse(predGlobalSmooth, yTest),
      stepAheadPersistence: rmse(predPersistence, yTest),
      ar2: rmse(predAr2, yTest),
      ridge10d: rmse(predRidge, yTest),
      mlp10d: rmse(mlpTestPreds, yTest),
    },
    mlpEngineVerifiedSamples: `${mlpEngine.verifiedCount}/${mlpEngine.samples.length}`,
    bootstrap95CI_MseDiff: {
      persistenceMinusMlp: ciMlpVsPersistence,
      ar2MinusMlp: ciMlpVsAr2,
      ridgeMinusMlp: ciMlpVsRidge,
    },
  });
}

fs.writeFileSync(path.join('audit', 'ai-test-samples.csv'), primaryCsvRows.join('\n'), 'utf8');
fs.writeFileSync(
  path.join('audit', 'ai-repro-package.json'),
  JSON.stringify(
    {
      seed: 2025,
      epochs: 100,
      architecture: '10 -> 16 (tanh) -> 8 (tanh) -> 1 (linear)',
      ridgeLambda: 1e-2,
      leakageAudit:
        'All 10 features use only zeros[i-1], deltas[i-1], deltas[i-2], and deterministic smoothHeights[i]. Zero dependency on zeros[i].gamma.',
      windows: windowReports,
    },
    null,
    2
  ),
  'utf8'
);

console.log('=== Step 3: Multi-Window AI Reproducibility Benchmark ===\n');
for (const w of windowReports) {
  console.log(
    `Window [${w.window[0]}, ${w.window[1]}] (train=${w.trainCount}, test=${w.testCount}):`
  );
  console.log(
    `  RMSE -> GlobalSmooth=${w.rmse.globalSmooth.toFixed(4)} | StepPersistence=${w.rmse.stepAheadPersistence.toFixed(
      4
    )} | AR(2)=${w.rmse.ar2.toFixed(4)} | Ridge10D=${w.rmse.ridge10d.toFixed(4)} | MLP10D=${w.rmse.mlp10d.toFixed(4)}`
  );
  console.log(
    `  MSE(Ridge)-MSE(MLP) = ${w.bootstrap95CI_MseDiff.ridgeMinusMlp.meanDiffMse.toExponential(
      2
    )}, 95% CI [${w.bootstrap95CI_MseDiff.ridgeMinusMlp.ci95Low.toExponential(
      2
    )}, ${w.bootstrap95CI_MseDiff.ridgeMinusMlp.ci95High.toExponential(
      2
    )}], p_boot=${w.bootstrap95CI_MseDiff.ridgeMinusMlp.pApproxOneSidedBBetter.toFixed(3)}`
  );
}
console.log('\nWrote audit/ai-test-samples.csv & audit/ai-repro-package.json');