import fs from 'node:fs';
import {
  cAbs,
  hardyZ,
  riemannSiegelTheta,
  zetaDetailed,
} from '../src/math/zetaCore';

interface InputPoint {
  label: string;
  re: number;
  im: number;
}

const inputPath = process.argv[2];
if (!inputPath) {
  console.error('Usage: tsx scripts/eval-zeta-points.ts <points.json>');
  process.exit(1);
}

const points: InputPoint[] = JSON.parse(fs.readFileSync(inputPath, 'utf8'));

const results = points.map((pt) => {
  const t0 = performance.now();
  const ev = zetaDetailed({ re: pt.re, im: pt.im });
  const evalMs = performance.now() - t0;

  const isCriticalLine = Math.abs(pt.re - 0.5) < 1e-12;
  const t1 = performance.now();
  const zVal = isCriticalLine ? hardyZ(pt.im) : null;
  const hardyMs = isCriticalLine ? performance.now() - t1 : null;

  const thetaVal = isCriticalLine ? riemannSiegelTheta(pt.im) : null;

  return {
    label: pt.label,
    re: pt.re,
    im: pt.im,
    method: ev.method,
    evaluationStatus: ev.evaluationStatus,
    jsZetaRe: ev.value.re,
    jsZetaIm: ev.value.im,
    jsZetaAbs: cAbs(ev.value),
    jsEstimatedError: ev.estimatedError,
    jsEstimatedDigits: ev.estimatedPrecisionDigits,
    jsHardyZ: zVal,
    jsTheta: thetaVal,
    evalMs,
    hardyMs,
  };
});

process.stdout.write(JSON.stringify(results));