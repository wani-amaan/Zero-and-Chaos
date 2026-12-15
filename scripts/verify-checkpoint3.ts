import assert from 'node:assert/strict';
import { huntZeros } from '../src/math/zetaCore';
import {
  buildPrimeTables,
  computeExplicitWave,
  computePrimeResonanceSpectrum,
  evalTruePsi,
  sievePrimes,
} from '../src/math/explicitFormula';

console.log('=== ZETA-LAB Checkpoint 3 Verification ===\n');

const primes1000 = sievePrimes(1000);
assert.equal(primes1000.filter((p) => p <= 100).length, 25, 'pi(100) must equal 25');
assert.equal(primes1000.length, 168, 'pi(1000) must equal 168');
console.log('PASS 1: Dynamic Sieve of Eratosthenes verified (pi(100)=25, pi(1000)=168).');

const tables = buildPrimeTables(1200);
const psi4 = evalTruePsi(tables, 4.5);
const expectedPsi4 = 2 * Math.log(2) + Math.log(3);
assert.ok(Math.abs(psi4 - expectedPsi4) < 1e-12, 'psi(4.5) must equal 2*ln(2) + ln(3)');
console.log('PASS 2: Exact Chebyshev psi(x) prime-power jumps verified.');

const hunt = huntZeros(10, 220);
assert.ok(hunt.zeros.length >= 80, `Expected >= 80 zeros in [10,220], got ${hunt.zeros.length}`);

const waveFew = computeExplicitWave(tables, hunt.zeros, {
  xMax: 80,
  zeroCount: 5,
  breakRhEnabled: false,
  brokenZeroIndex: 0,
  brokenSigma: 0.5,
});
const waveMany = computeExplicitWave(tables, hunt.zeros, {
  xMax: 80,
  zeroCount: hunt.zeros.length,
  breakRhEnabled: true,
  brokenZeroIndex: 0,
  brokenSigma: 0.88,
});

assert.ok(
  waveMany.rmsErrorRH < waveFew.rmsErrorRH,
  `Expected RMS error to decrease as K increases (${waveMany.rmsErrorRH} vs ${waveFew.rmsErrorRH})`
);
assert.ok(
  waveMany.rmsErrorBroken > waveMany.rmsErrorRH * 2.5,
  `Expected Break-RH sigma=0.88 to amplify error (${waveMany.rmsErrorBroken} vs ${waveMany.rmsErrorRH})`
);
console.log(
  `PASS 3: Explicit formula convergence (RMS ${waveFew.rmsErrorRH.toFixed(2)} -> ${waveMany.rmsErrorRH.toFixed(
    2
  )}) & Break-RH instability (${waveMany.rmsErrorBroken.toFixed(2)}) verified.`
);

const spec = computePrimeResonanceSpectrum(tables, 12, 24, 480, 1000);
const peak1 = spec
  .filter((p) => p.omega >= 13 && p.omega <= 15.5)
  .reduce((a, b) => (b.power > a.power ? b : a));
const peak2 = spec
  .filter((p) => p.omega >= 19.5 && p.omega <= 22.5)
  .reduce((a, b) => (b.power > a.power ? b : a));

assert.ok(Math.abs(peak1.omega - hunt.zeros[0].gamma) < 0.3, `Expected first prime-spectrum peak near ${hunt.zeros[0].gamma}, got ${peak1.omega}`);
assert.ok(Math.abs(peak2.omega - hunt.zeros[1].gamma) < 0.3, `Expected second prime-spectrum peak near ${hunt.zeros[1].gamma}, got ${peak2.omega}`);
console.log(`PASS 4: Prime-only Fourier peaks emerged at w=${peak1.omega.toFixed(2)} and w=${peak2.omega.toFixed(2)}.`);
console.log('\nALL CHECKPOINT 3 VERIFICATION CHECKS PASSED.');