import { huntZeros } from '../src/math/zetaCore';
import { verifyTuringCompleteness } from '../src/math/turingVerify';

const tMin = Number(process.argv[2] ?? 50000);
const tMax = Number(process.argv[3] ?? 50150);

const hunt = huntZeros(tMin, tMax);
const turing = verifyTuringCompleteness(tMin, tMax, 14);
const padded = huntZeros(turing.leftLowerCheck.bufferStart - 0.5, turing.rightUpperCheck.bufferEnd + 0.5);

process.stdout.write(
  JSON.stringify({
    tMin,
    tMax,
    windowZeros: hunt.zeros,
    turing,
    paddedZeros: padded.zeros,
  })
);