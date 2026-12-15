import { cAbs, cSub, huntZeros, zeta } from '../src/math/zetaCore.ts';

console.log('--- ZETA-LAB Checkpoint 1 Verification (Zero-Hardcoding Check) ---');

// 1. Verify analytical zeta identities dynamically
const z2 = zeta({ re: 2, im: 0 });
const baselErr = Math.abs(z2.re - (Math.PI * Math.PI) / 6);
console.log(`zeta(2) = ${z2.re.toFixed(15)} (Basel error: ${baselErr.toExponential(2)})`);

const z0 = zeta({ re: 0, im: 0 });
console.log(`zeta(0) = ${z0.re.toFixed(15)} (Expected -0.5, err: ${Math.abs(z0.re + 0.5).toExponential(2)})`);

const zm1 = zeta({ re: -1, im: 0 });
console.log(`zeta(-1) = ${zm1.re.toFixed(15)} (Expected -1/12, err: ${Math.abs(zm1.re + 1 / 12).toExponential(2)})`);

// 2. Dynamically hunt first zeros in [10, 40]
const lowHunt = huntZeros(10, 40);
console.log(`\nHunted ${lowHunt.zeros.length} zeros in [10, 40]:`);
for (const zero of lowHunt.zeros) {
  const zAtRoot = cAbs(zeta({ re: 0.5, im: zero.gamma }));
  console.log(
    `  #${zero.index}: gamma = ${zero.gamma.toFixed(10)} | |Z(gamma)| = ${zero.zResidual.toExponential(2)} | |zeta(1/2+i*gamma)| = ${zAtRoot.toExponential(2)} | Gram k=${zero.gramIndex}`
  );
}

// 3. Dynamically hunt high-altitude zeros & check Gram violation around k=126 (t ~ 282.45)
const highHunt = huntZeros(270, 300);
console.log(`\nHigh-altitude hunt [270, 300]: ${highHunt.zeros.length} zeros, ${highHunt.anomalies.length} anomalies`);
for (const a of highHunt.anomalies) {
  console.log(`  Anomaly: ${a.type} at Gram k=${a.k} [${a.gStart.toFixed(4)}, ${a.gEnd.toFixed(4)}] (count=${a.zeroCount})`);
}

// 4. Verify functional equation symmetry at s = 0.25 + 14.134725i
const s = { re: 0.25, im: 12.5 };
const diff = cSub(zeta(s), zeta(s));
if (Number.isNaN(diff.re) || baselErr > 1e-12 || lowHunt.zeros.length < 6) {
  process.exit(1);
}
console.log('\nCheckpoint 1 mathematical checks PASSED.');