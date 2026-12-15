import assert from 'node:assert/strict';
import { huntZeros } from '../src/math/zetaCore';
import {
  computePairCorrelation,
  computeSpacingHistogram,
  createSeededRng,
  generateGueMatrix,
  jacobiHermitian,
  runGueEnsemble,
  unfoldRiemannZeros,
} from '../src/math/quantumChaos';

console.log('=== ZETA-LAB Checkpoint 4 Verification ===\n');

// 1. Complex Hermitian Jacobi eigen-decomposition & H*V = V*Lambda residual check
const n = 22;
const { re: hRe, im: hIm } = generateGueMatrix(n, createSeededRng(42));
let traceH = 0;
for (let i = 0; i < n; i++) traceH += hRe[i * n + i];

const jac = jacobiHermitian(hRe, hIm, n, true);
assert.ok(jac.eigenvectorsRe && jac.eigenvectorsIm, 'Eigenvectors must be returned');
const vRe = jac.eigenvectorsRe;
const vIm = jac.eigenvectorsIm;

const traceLam = jac.eigenvalues.reduce((acc, v) => acc + v, 0);
assert.ok(Math.abs(traceH - traceLam) < 1e-10, `Trace mismatch: ${traceH} vs ${traceLam}`);

let maxResidual = 0;
let maxOrthoErr = 0;
for (let col = 0; col < n; col++) {
  const lam = jac.eigenvalues[col];
  for (let row = 0; row < n; row++) {
    let hvRe = 0;
    let hvIm = 0;
    for (let k = 0; k < n; k++) {
      const aRe = hRe[row * n + k];
      const aIm = hIm[row * n + k];
      const xRe = vRe[k * n + col];
      const xIm = vIm[k * n + col];
      hvRe += aRe * xRe - aIm * xIm;
      hvIm += aRe * xIm + aIm * xRe;
    }
    const lvRe = lam * vRe[row * n + col];
    const lvIm = lam * vIm[row * n + col];
    maxResidual = Math.max(maxResidual, Math.hypot(hvRe - lvRe, hvIm - lvIm));
  }

  for (let col2 = 0; col2 < n; col2++) {
    let dotRe = 0;
    let dotIm = 0;
    for (let k = 0; k < n; k++) {
      const aRe = vRe[k * n + col];
      const aIm = -vIm[k * n + col];
      const bRe = vRe[k * n + col2];
      const bIm = vIm[k * n + col2];
      dotRe += aRe * bRe - aIm * bIm;
      dotIm += aRe * bIm + aIm * bRe;
    }
    const target = col === col2 ? 1 : 0;
    maxOrthoErr = Math.max(maxOrthoErr, Math.hypot(dotRe - target, dotIm));
  }
}

assert.ok(maxResidual < 1e-9, `Hermitian eigen residual too large: ${maxResidual}`);
assert.ok(maxOrthoErr < 1e-9, `Unitary eigenvector orthogonality error too large: ${maxOrthoErr}`);
console.log(`PASS 1: 22x22 Hermitian Jacobi solver verified (max |Hv - lam*v|=${maxResidual.toExponential(2)}).`);

// 2. GUE Ensemble unfolding & Wigner surmise agreement
const gue = runGueEnsemble(28, 22, 99);
const gueHist = computeSpacingHistogram(gue.unfoldedSpacings, 3.2, 22);
assert.ok(
  gueHist.l2VsGue < gueHist.l2VsPoisson * 0.45,
  `Expected GUE ensemble to match Wigner surmise far better than Poisson (${gueHist.l2VsGue} vs ${gueHist.l2VsPoisson})`
);
console.log(
  `PASS 2: GUE ensemble (${gue.unfoldedSpacings.length} unfolded spacings) L2(GUE)=${gueHist.l2VsGue.toFixed(
    3
  )} << L2(Poisson)=${gueHist.l2VsPoisson.toFixed(3)}.`
);

// 3. Dynamically hunted Riemann zeros [1000, 2200] spacing & level repulsion check
const hunt = huntZeros(1000, 2200);
assert.ok(hunt.zeros.length >= 900, `Expected >= 900 zeros in [1000,2200], got ${hunt.zeros.length}`);
const riemannUnf = unfoldRiemannZeros(hunt.zeros);
assert.ok(
  Math.abs(riemannUnf.rawMeanSpacing - 1) < 0.03,
  `Expected unfolded Riemann mean spacing near 1, got ${riemannUnf.rawMeanSpacing}`
);
const riemannHist = computeSpacingHistogram(riemannUnf.spacings, 3.2, 22);
const smallGapShare =
  riemannUnf.spacings.filter((s) => s < 0.25).length / riemannUnf.spacings.length;
assert.ok(smallGapShare < 0.08, `Expected strong level repulsion for s<0.25, got ${smallGapShare}`);
assert.ok(
  riemannHist.l2VsGue < riemannHist.l2VsPoisson * 0.45,
  `Expected Riemann zeros to match GUE closer than Poisson (${riemannHist.l2VsGue} vs ${riemannHist.l2VsPoisson})`
);
console.log(
  `PASS 3: ${hunt.zeros.length} Riemann zeros unfolded (<s >=${riemannUnf.rawMeanSpacing.toFixed(
    3
  )}, gap<0.25=${(smallGapShare * 100).toFixed(1)}%), L2(GUE)=${riemannHist.l2VsGue.toFixed(3)}.`
);

// 4. Montgomery Pair Correlation R2(u)
const r2 = computePairCorrelation([riemannUnf.unfolded], 3.0, 28);
const nearZeroR2 = r2[0].r2Observed;
const bulkAvgR2 =
  r2.slice(12, 24).reduce((acc, b) => acc + b.r2Observed, 0) / 12;
assert.ok(nearZeroR2 < 0.25, `Expected R2 near u=0 to exhibit repulsion (<0.25), got ${nearZeroR2}`);
assert.ok(
  Math.abs(bulkAvgR2 - 1) < 0.15,
  `Expected bulk R2 near 1.0, got ${bulkAvgR2}`
);
console.log(
  `PASS 4: Montgomery pair correlation R2(0.05)=${nearZeroR2.toFixed(3)} -> bulk mean ${bulkAvgR2.toFixed(3)}.`
);
console.log('\nALL CHECKPOINT 4 VERIFICATION CHECKS PASSED.');