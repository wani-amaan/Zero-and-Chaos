import assert from 'node:assert/strict';
import { huntZeros } from '../src/math/zetaCore';
import {
  runChaosKMeans,
  runIsolationForest,
  trainAndValidateZeroMlp,
} from '../src/math/aiValidation';

console.log('=== ZETA-LAB Checkpoint 5 Verification ===\n');

const hunt = huntZeros(1000, 2200);
assert.ok(hunt.zeros.length >= 900, `Expected >= 900 zeros in [1000,2200], got ${hunt.zeros.length}`);

// 1. Adam MLP convergence + mathematical verification against Hardy Z(t) / Brent
const mlp = trainAndValidateZeroMlp(hunt.zeros, 100, 2025);
const firstLoss = mlp.lossHistory[0].trainRmse;
const finalLoss = mlp.lossHistory[mlp.lossHistory.length - 1].trainRmse;
assert.ok(
  finalLoss < firstLoss * 0.85 && finalLoss < mlp.lossHistory[0].smoothRmse,
  `Expected MLP loss to converge below smooth baseline (${firstLoss} -> ${finalLoss}, smooth=${mlp.lossHistory[0].smoothRmse})`
);
assert.ok(mlp.samples.length >= 16, 'Expected at least 16 held-out verification samples');
assert.equal(
  mlp.verifiedCount,
  mlp.samples.length,
  `Expected all ML predictions to verify to |zeta| < 5e-5 (got ${mlp.verifiedCount}/${mlp.samples.length})`
);
console.log(
  `PASS 1: Adam MLP converged (epoch0 ${firstLoss.toFixed(3)} -> ${finalLoss.toFixed(
    3
  )}, smooth ${mlp.lossHistory[0].smoothRmse.toFixed(3)}), ${mlp.verifiedCount}/${mlp.samples.length} verified |zeta| < 5e-5.`
);

// 2. Isolation Forest spacing anomaly detection
const iso = runIsolationForest(hunt.zeros, 64, 777);
assert.equal(iso.items.length, hunt.zeros.length - 1, 'Every consecutive spacing must be scored');
assert.ok(iso.flaggedCount > 0 && iso.flaggedCount < iso.items.length * 0.3, `Unexpected anomaly fraction: ${iso.flaggedCount}`);
const minGapItem = iso.items.reduce((a, b) => (b.unfoldedGap < a.unfoldedGap ? b : a));
assert.ok(
  minGapItem.anomalyScore > 0.58,
  `Tightest zero gap (${minGapItem.unfoldedGap.toFixed(3)}) should receive elevated anomaly score, got ${minGapItem.anomalyScore}`
);
console.log(
  `PASS 2: Isolation Forest scored ${iso.items.length} spacings, flagged ${iso.flaggedCount} outliers (tightest gap s=${minGapItem.unfoldedGap.toFixed(
    3
  )}, score=${minGapItem.anomalyScore.toFixed(3)}).`
);

// 3. Unsupervised K-Means clustering across GUE, Poisson, and Riemann zero windows
const km = runChaosKMeans(hunt.zeros, 515);
assert.ok(km.clusterPurity >= 0.9, `Expected GUE vs Poisson unsupervised purity >= 0.90, got ${km.clusterPurity}`);
assert.ok(
  km.riemannAssignedGuePct >= 85,
  `Expected >= 85% of Riemann zero windows to cluster with GUE, got ${km.riemannAssignedGuePct}%`
);
assert.ok(
  km.riemannMeanRatio > 0.52 && km.poissonMeanRatio < 0.45,
  `Expected spacing ratio <r~> separation (zeta=${km.riemannMeanRatio}, poisson=${km.poissonMeanRatio})`
);
console.log(
  `PASS 3: K-Means unsupervised purity ${(km.clusterPurity * 100).toFixed(
    1
  )}%, ${km.riemannAssignedGuePct.toFixed(0)}% of Zeta windows clustered with GUE (<r~>: zeta=${km.riemannMeanRatio.toFixed(
    3
  )}, GUE=${km.gueMeanRatio.toFixed(3)}, Pois=${km.poissonMeanRatio.toFixed(3)}).`
);

// 4. High-altitude t ~ 50,000 stability check (ensures Hardy Z / Riemann-Siegel avoids Borwein/EM overflow)
const highHunt = huntZeros(50000, 50150);
assert.ok(highHunt.zeros.length >= 120, `Expected >= 120 zeros in [50000, 50150], got ${highHunt.zeros.length}`);
const highMlp = trainAndValidateZeroMlp(highHunt.zeros, 100, 2025);
assert.equal(
  highMlp.verifiedCount,
  highMlp.samples.length,
  `Expected 100% high-t verification at t~50,000, got ${highMlp.verifiedCount}/${highMlp.samples.length}`
);
const highIso = runIsolationForest(highHunt.zeros, 64, 777);
const maxMidMag = Math.max(...highIso.items.map((it) => it.midZetaMag));
assert.ok(Number.isFinite(maxMidMag) && maxMidMag < 100, `Unexpected high-t midZetaMag overflow: ${maxMidMag}`);
console.log(
  `PASS 4: High-altitude [50000, 50150] (${highHunt.zeros.length} zeros): ${highMlp.verifiedCount}/${highMlp.samples.length} verified |zeta| < 5e-5, max mid |Z|=${maxMidMag.toFixed(2)}.`
);

console.log('\nALL CHECKPOINT 5 VERIFICATION CHECKS PASSED.');