/**
 * Turing's Method (Gram-block & S(t) integral bound) completeness verifier.
 * Uses Trudgian (2011) bound for t2 > t1 >= 168*pi:
 *   |integral_{t1}^{t2} S(t) dt| <= 2.067 + 0.059 * ln(t2).
 *
 * Epistemic note: Executed in IEEE-754 binary64 arithmetic, this provides a
 * numerical Turing consistency check; formal certification requires pairing
 * the same Gram-block & bracket logic with Arb ball arithmetic.
 */

import {
  findGramPoint,
  hardyZ,
  huntZeros,
  riemannSiegelTheta,
  type GramPoint,
  type HuntedZero,
} from './zetaCore';

export const TRUDGIAN_MIN_T = 168 * Math.PI; // ~527.7875658

export function trudgianIntegralBound(t2: number): number {
  return 2.067 + 0.059 * Math.log(Math.max(TRUDGIAN_MIN_T, t2));
}

export interface TuringBoundSide {
  bufferStart: number;
  bufferEnd: number;
  gramCount: number;
  zerosInBuffer: number;
  trudgianLimit: number;
  computedMargin: number;
  ruledOutShift2: boolean;
}

export interface TuringVerificationResult {
  requestedMin: number;
  requestedMax: number;
  countingConvention: string;
  criticalLineZeroCountInWindow: number;
  gramStartIndex: number;
  gramStartT: number;
  gramStartGood: boolean;
  gramEndIndex: number;
  gramEndT: number;
  gramEndGood: boolean;
  zerosInGramInterval: number;
  expectedZerosFromGoodGrams: number;
  leftUpperCheck: TuringBoundSide;
  leftLowerCheck: TuringBoundSide;
  rightUpperCheck: TuringBoundSide;
  rightLowerCheck: TuringBoundSide;
  sAtStartZeroed: boolean;
  sAtEndZeroed: boolean;
  turingConsistent: boolean;
  arithmeticBasis: 'ieee754-binary64-numerical';
  notes: string;
}

function isGoodGramPoint(gp: GramPoint): boolean {
  const zVal = hardyZ(gp.t);
  const sign = gp.k % 2 === 0 ? 1 : -1;
  return sign * zVal > 0;
}

function integrateThetaOverPi(a: number, b: number, subSteps = 256): number {
  const h = (b - a) / subSteps;
  let sum = 0.5 * (riemannSiegelTheta(a) + riemannSiegelTheta(b));
  for (let i = 1; i < subSteps; i++) {
    sum += riemannSiegelTheta(a + i * h);
  }
  return (sum * h) / Math.PI;
}

function checkUpperShiftFromLeft(
  gStart: GramPoint,
  gRight: GramPoint,
  zerosBetween: HuntedZero[]
): TuringBoundSide {
  const len = gRight.t - gStart.t;
  const zeroMoment = zerosBetween.reduce((acc, z) => acc + (gRight.t - (z.gamma + z.uncertaintyBound)), 0);
  const thetaInt = integrateThetaOverPi(gStart.t, gRight.t);
  const lowerBoundOnInt = (gStart.k + 2) * len + zeroMoment - thetaInt;
  const limit = trudgianIntegralBound(gRight.t);
  return {
    bufferStart: gStart.t,
    bufferEnd: gRight.t,
    gramCount: gRight.k - gStart.k,
    zerosInBuffer: zerosBetween.length,
    trudgianLimit: limit,
    computedMargin: lowerBoundOnInt - limit,
    ruledOutShift2: gStart.t >= TRUDGIAN_MIN_T && lowerBoundOnInt > limit,
  };
}

function checkLowerShiftFromRight(
  gLeft: GramPoint,
  gEnd: GramPoint,
  zerosBetween: HuntedZero[]
): TuringBoundSide {
  const len = gEnd.t - gLeft.t;
  const zeroMoment = zerosBetween.reduce((acc, z) => acc + ((z.gamma - z.uncertaintyBound) - gLeft.t), 0);
  const thetaInt = integrateThetaOverPi(gLeft.t, gEnd.t);
  const upperBoundOnInt = (gEnd.k - 2) * len - zeroMoment - thetaInt;
  const limit = trudgianIntegralBound(gEnd.t);
  return {
    bufferStart: gLeft.t,
    bufferEnd: gEnd.t,
    gramCount: gEnd.k - gLeft.k,
    zerosInBuffer: zerosBetween.length,
    trudgianLimit: limit,
    computedMargin: -limit - upperBoundOnInt,
    ruledOutShift2: gLeft.t >= TRUDGIAN_MIN_T && upperBoundOnInt < -limit,
  };
}

export function verifyTuringCompleteness(
  tMin: number,
  tMax: number,
  bufferGramBlocks = 14
): TuringVerificationResult {
  if (tMin < TRUDGIAN_MIN_T + 25) {
    throw new Error(`Turing's method buffer requires tMin >= ${(TRUDGIAN_MIN_T + 25).toFixed(1)}`);
  }

  const kApproxMin = Math.floor(riemannSiegelTheta(tMin) / Math.PI) - 1;
  const kApproxMax = Math.ceil(riemannSiegelTheta(tMax) / Math.PI) + 1;

  let gStart = findGramPoint(kApproxMin);
  while (gStart.t >= tMin || !isGoodGramPoint(gStart)) {
    gStart = findGramPoint(gStart.k - 1);
  }

  let gEnd = findGramPoint(kApproxMax);
  while (gEnd.t <= tMax || !isGoodGramPoint(gEnd)) {
    gEnd = findGramPoint(gEnd.k + 1);
  }

  const gOuterLeft = findGramPoint(gStart.k - bufferGramBlocks);
  const gOuterRight = findGramPoint(gEnd.k + bufferGramBlocks);

  const fullHunt = huntZeros(gOuterLeft.t - 0.5, gOuterRight.t + 0.5);
  const inWindow = fullHunt.zeros.filter((z) => z.gamma >= tMin && z.gamma <= tMax);
  const inMainGrams = fullHunt.zeros.filter((z) => z.gamma > gStart.t && z.gamma < gEnd.t);

  // Rule out S(gStart) >= +2 using [gStart, gStart + buffer]
  const gStartPlus = findGramPoint(gStart.k + bufferGramBlocks);
  const leftUpperCheck = checkUpperShiftFromLeft(
    gStart,
    gStartPlus,
    fullHunt.zeros.filter((z) => z.gamma > gStart.t && z.gamma < gStartPlus.t)
  );
  // Rule out S(gStart) <= -2 using [gOuterLeft, gStart]
  const leftLowerCheck = checkLowerShiftFromRight(
    gOuterLeft,
    gStart,
    fullHunt.zeros.filter((z) => z.gamma > gOuterLeft.t && z.gamma < gStart.t)
  );

  // Rule out S(gEnd) >= +2 using [gEnd, gOuterRight]
  const rightUpperCheck = checkUpperShiftFromLeft(
    gEnd,
    gOuterRight,
    fullHunt.zeros.filter((z) => z.gamma > gEnd.t && z.gamma < gOuterRight.t)
  );
  // Rule out S(gEnd) <= -2 using [gEnd - buffer, gEnd]
  const gEndMinus = findGramPoint(gEnd.k - bufferGramBlocks);
  const rightLowerCheck = checkLowerShiftFromRight(
    gEndMinus,
    gEnd,
    fullHunt.zeros.filter((z) => z.gamma > gEndMinus.t && z.gamma < gEnd.t)
  );

  const sAtStartZeroed = leftUpperCheck.ruledOutShift2 && leftLowerCheck.ruledOutShift2;
  const sAtEndZeroed = rightUpperCheck.ruledOutShift2 && rightLowerCheck.ruledOutShift2;
  const expectedZerosFromGoodGrams = gEnd.k - gStart.k;
  const turingConsistent =
    sAtStartZeroed &&
    sAtEndZeroed &&
    inMainGrams.length === expectedZerosFromGoodGrams;

  return {
    requestedMin: tMin,
    requestedMax: tMax,
    countingConvention: 'closed interval tMin <= gamma <= tMax on Re(s) = 1/2',
    criticalLineZeroCountInWindow: inWindow.length,
    gramStartIndex: gStart.k,
    gramStartT: gStart.t,
    gramStartGood: isGoodGramPoint(gStart),
    gramEndIndex: gEnd.k,
    gramEndT: gEnd.t,
    gramEndGood: isGoodGramPoint(gEnd),
    zerosInGramInterval: inMainGrams.length,
    expectedZerosFromGoodGrams,
    leftUpperCheck,
    leftLowerCheck,
    rightUpperCheck,
    rightLowerCheck,
    sAtStartZeroed,
    sAtEndZeroed,
    turingConsistent,
    arithmeticBasis: 'ieee754-binary64-numerical',
    notes: turingConsistent
      ? `S(g_${gStart.k})=0 and S(g_${gEnd.k})=0 numerically consistent via Trudgian bound; ${inMainGrams.length}/${expectedZerosFromGoodGrams} strip zeros accounted for on Re(s)=1/2.`
      : 'Turing consistency check did not confirm zero deficit <= 0.',
  };
}