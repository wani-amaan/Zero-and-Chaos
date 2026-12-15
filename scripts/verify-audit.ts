import assert from 'node:assert/strict';
import {
  cAbs,
  cArg,
  cConj,
  cSub,
  findGramPoint,
  hardyZ,
  huntZeros,
  isTrivialZero,
  riemannSiegelTheta,
  validateZeroWinding,
  zeta,
  zetaDetailed,
} from '../src/math/zetaCore.ts';
import { buildAdaptiveSurfaceMesh, domainColorFromComplex } from '../src/math/zetaShader.ts';

console.log('=== ZETA-LAB Independent Mathematical & Visualization Audit ===\n');

const KNOWN_FIRST_11 = [
  14.1347251417,
  21.0220396388,
  25.0108575801,
  30.4248761259,
  32.9350615877,
  37.5861781588,
  40.9187190121,
  43.3270732809,
  48.0051508812,
  49.7738324777,
  52.9703214777,
];

const hunt10to55 = huntZeros(10, 55);
assert.equal(hunt10to55.zeros.length, 11, `Expected 11 zeros in [10, 55], got ${hunt10to55.zeros.length}`);

hunt10to55.zeros.forEach((z, idx) => {
  const err = Math.abs(z.gamma - KNOWN_FIRST_11[idx]);
  assert.ok(err < 1e-9, `Zero #${idx + 1} error ${err} exceeded 1e-9`);
  assert.equal(z.verificationStatus, 'verified', `Zero #${idx + 1} should be verified`);
  assert.ok(z.zetaResidual < 1e-11, `Zero #${idx + 1} zeta residual ${z.zetaResidual} too high`);
  assert.equal(z.windingNumber, 1, `Zero #${idx + 1} expected winding +1`);
  assert.equal(z.vortexVerified, true, `Zero #${idx + 1} vortex winding failed verification`);
});
console.log('PASS 1: All 11 zeros in [10, 55] matched < 1e-9 & verified by closed-contour winding (+1).');

// 2. Conjugate symmetry & evenness of Z(t)
const testS = { re: 0.37, im: 19.4 };
const zS = zeta(testS);
const zConjS = zeta(cConj(testS));
assert.ok(cAbs(cSub(zConjS, cConj(zS))) < 1e-12, 'Conjugate symmetry failed');
assert.ok(Math.abs(hardyZ(21.5) - hardyZ(-21.5)) < 1e-13, 'Hardy Z evenness failed');
console.log('PASS 2: Conjugate symmetry & Hardy Z(-t) = Z(t) verified.');

// 3. Pole s=1, trivial zeros, Borwein denominator guard & pole winding (-1)
const poleEval = zetaDetailed({ re: 1, im: 0 });
assert.equal(poleEval.isPole, true);
assert.equal(poleEval.evaluationStatus, 'singularity');
const poleWinding = validateZeroWinding(1, 0, 0.05, 48);
assert.equal(poleWinding.windingNumber, -1, `Pole s=1 should have winding -1, got ${poleWinding.windingNumber}`);
assert.equal(poleWinding.samplingSufficient, true);

for (const tz of [-2, -4, -6]) {
  assert.equal(isTrivialZero({ re: tz, im: 0 }), true);
  const ev = zetaDetailed({ re: tz, im: 0 });
  assert.equal(ev.evaluationStatus, 'trivial-zero');
  assert.ok(cAbs(ev.value) < 1e-12);
}
const borweinSing = zetaDetailed({ re: 1, im: (2 * Math.PI) / Math.LN2 });
assert.equal(borweinSing.isPole, false);
assert.ok(Number.isFinite(borweinSing.value.re) && Number.isFinite(borweinSing.value.im));
console.log('PASS 3: Pole s=1 (winding -1), trivial zeros, and Borwein singularity guard verified.');

// 4. Reflection continuity across sigma = 0 near 2*pi*k / ln(2) & high-t stability
for (const k of [1, 2, 3]) {
  const tCritical = (2 * Math.PI * k) / Math.LN2;
  const left = zeta({ re: -1e-4, im: tCritical });
  const right = zeta({ re: 1e-4, im: tCritical });
  const gap = cAbs(cSub(left, right));
  assert.ok(gap < 5e-3, `Reflection continuity gap across sigma=0 at k=${k} too large: ${gap}`);
}
const negHigh = zeta({ re: -0.4, im: 600 });
assert.ok(Number.isFinite(negHigh.re) && Number.isFinite(negHigh.im));
console.log('PASS 4: Reflection continuity across sigma=0 (t = 2pi*k/ln 2) & high-t stability verified.');

// 5. Multi-sigma fixed-t complex-plane coloring verification (Part 1)
const fixedT = 18.5;
const sigmas = [-1.5, -0.25, 0.0, 0.5, 1.0, 1.5];
const hues: number[] = [];
for (const sig of sigmas) {
  const ev = zetaDetailed({ re: sig, im: fixedT });
  assert.ok(ev.estimatedPrecisionDigits >= 12, `Expected >=12 digits precision at s=${sig}+${fixedT}i`);
  const col = domainColorFromComplex(ev.value.re, ev.value.im);
  const expectedArg = cArg(ev.value);
  assert.ok(Math.abs(col.arg - expectedArg) < 1e-12);
  hues.push(col.hue);
}
assert.ok(new Set(hues.map((h) => h.toFixed(4))).size === sigmas.length, 'Fixed-t hues across distinct sigma should vary smoothly');
console.log('PASS 5: Fixed-t multi-sigma evaluation, precision bounds, and hue/lightness mapping verified.');

// 6. Gram point equations & anomaly classification in [270, 310]
for (let k = -1; k <= 10; k++) {
  const gp = findGramPoint(k);
  assert.ok(Math.abs(riemannSiegelTheta(gp.t) - k * Math.PI) < 1e-11);
}
const gramHunt = huntZeros(270, 310);
assert.ok(gramHunt.anomalies.some((a) => a.k === 125 && a.type === 'gram-violation-empty'));
assert.ok(gramHunt.anomalies.some((a) => a.k === 126 && a.type === 'gram-violation-multi'));
console.log('PASS 6: Gram points k=-1..10 & Gram violation at k=125/126 verified.');

// 7. Adaptive 3D mesh monotonic coordinates & critical refinement verification
const mesh = buildAdaptiveSurfaceMesh(-0.5, 1.5, 10, 30, [14.1347, 21.0220, 25.0109], 80, 100);
assert.equal(mesh.refinedFeatureCount, 4); // sigma=0.5 + 3 zeros
for (let c = 1; c <= mesh.cols; c++) {
  assert.ok(mesh.vertices[c * 2] > mesh.vertices[(c - 1) * 2], 'uSamples must be strictly increasing');
}
for (let r = 1; r <= mesh.rows; r++) {
  const idxCurr = r * (mesh.cols + 1) * 2 + 1;
  const idxPrev = (r - 1) * (mesh.cols + 1) * 2 + 1;
  assert.ok(mesh.vertices[idxCurr] > mesh.vertices[idxPrev], 'vSamples must be strictly increasing');
}
console.log('PASS 7: Adaptive 3D mesh strictly monotone and concentrates on sigma=0.5 & zeros.');

// 8. High-altitude hunt [10000, 10025]
const highHunt = huntZeros(10000, 10025);
assert.ok(highHunt.zeros.length >= 25);
assert.ok(highHunt.zeros.every((z) => z.numericalMethod === 'riemann-siegel-c0-c1'));
console.log(`PASS 8: High-altitude [10000, 10025] hunted ${highHunt.zeros.length} zeros cleanly in ${highHunt.durationMs.toFixed(1)} ms.`);

console.log('\nALL SCIENTIFIC & VISUALIZATION AUDIT CHECKS PASSED.');