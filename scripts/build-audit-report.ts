import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  huntZeros,
  validateZeroWinding,
  zetaDetailed,
} from '../src/math/zetaCore';
import { verifyTuringCompleteness } from '../src/math/turingVerify';

function parseCsv(text: string): Array<Record<string, string>> {
  const lines = text.trim().split(/\r?\n/);
  const headers = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const vals = line.split(',');
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = vals[i] ?? '';
    });
    return row;
  });
}

const arbRows = parseCsv(fs.readFileSync(path.join('audit', 'arb-benchmark.csv'), 'utf8'));
const zerosSummary = JSON.parse(fs.readFileSync(path.join('audit', 'zeros-214-completeness.json'), 'utf8'));
const aiSummary = JSON.parse(fs.readFileSync(path.join('audit', 'ai-repro-package.json'), 'utf8'));
const gueSummary = JSON.parse(fs.readFileSync(path.join('audit', 'gue-convergence.json'), 'utf8'));

// Verify runtime reliability flags trigger appropriately across regimes
const probeNominal = zetaDetailed({ re: 0.5, im: 50000 });
const probeOffLineTrunc = zetaDetailed({ re: 0.75, im: 2000 });
const probeHighT = zetaDetailed({ re: 0.5, im: 1000000 });
const probeUnderSampledContour = validateZeroWinding(0.5, 14.1347251417, 0.015, 1);
const probeHunt = huntZeros(50000, 50150);
const turing50k = verifyTuringCompleteness(50000, 50150, 14);

assert.equal(probeNominal.reliability, 'normal');
assert.equal(probeOffLineTrunc.reliability, 'truncation-warning');
assert.equal(probeHighT.reliability, 'reduced-precision');
assert.equal(probeUnderSampledContour.reliability, 'contour-resolution-warning');
assert.equal(turing50k.turingConsistent, true);

const arbBoundPasses = arbRows.filter((r) => r.heuristic_bound_holds === 'True').length;
assert.equal(arbBoundPasses, arbRows.length, `Expected all ${arbRows.length} Arb rows to satisfy heuristic bound`);

const criticalLineArbRows = arbRows.filter((r) => r.re === '0.5');
const maxCritLineErr = Math.max(...criticalLineArbRows.map((r) => Number(r.abs_error_zeta)));

const report = {
  generatedAt: new Date().toISOString(),
  project: 'Zero & Chaos (ZETA-LAB)',
  arithmeticEngine: 'IEEE-754 binary64 (TypeScript / V8)',
  results: [
    {
      claimId: 'P0_ZETA_EVALUATION_ACCURACY',
      algorithm: 'Borwein / Euler-Maclaurin / Reflection / Riemann-Siegel C0+C1',
      precision: 'IEEE-754 binary64 (~15.95 decimal digits)',
      parameters: { rowsTested: arbRows.length, tRange: [0, 1e7], offLineTest: '0.75 + 2000i' },
      referenceImplementation: `python-flint Arb (dps=${arbRows[0]?.arb_dps ?? 120})`,
      measuredErrors: {
        criticalLineMaxAbsError: maxCritLineErr,
        zeta2AbsError: Number(arbRows.find((r) => r.label === 'zeta(2)')?.abs_error_zeta),
        offLine2000iAbsError: Number(
          arbRows.find((r) => r.label.includes('2000i'))?.abs_error_zeta
        ),
        heuristicBoundHoldRate: `${arbBoundPasses}/${arbRows.length}`,
      },
      epistemicStatus: 'certified-arb-benchmarked',
      falsificationCondition:
        'Any evaluation exceeding Arb ball enclosure discrepancy tolerance or heuristic estimatedError < true error.',
    },
    {
      claimId: 'P0_214_ZEROS_50000_50150',
      algorithm: 'Hardy Z(t) + Brent bracket refinement + Trudgian (2011) Turing method',
      precision: 'IEEE-754 binary64 verified against 40-digit Arb ball enclosures',
      parameters: {
        window: zerosSummary.window,
        countingConvention: zerosSummary.countingConvention,
        gramSpan: [
          zerosSummary.turingArbCertification.gramStartT,
          zerosSummary.turingArbCertification.gramEndT,
        ],
      },
      referenceImplementation: 'python-flint Arb 40-dps sign-change brackets + Trudgian (2011) S(t) integral bound',
      measuredErrors: {
        zerosCertified: `${zerosSummary.windowZerosArbBracketCertified}/${zerosSummary.windowZerosFound}`,
        maxGammaAbsError: zerosSummary.maxGammaErrorAbs,
        maxArbZetaMagAtJsZero: zerosSummary.maxArbZetaMagAtJsZero,
        exactStripCountDiff: zerosSummary.endpoints.exactStripCountN50150MinusN50000,
        turingSpanCount: `${zerosSummary.turingArbCertification.arbCertifiedCriticalLineZerosInSpan}/${zerosSummary.turingArbCertification.expectedStripZerosBetweenGoodGrams}`,
        turingBufferMarginsLowerBounds: [
          zerosSummary.turingArbCertification.leftUpperMargin,
          zerosSummary.turingArbCertification.leftLowerMargin,
          zerosSummary.turingArbCertification.rightUpperMargin,
          zerosSummary.turingArbCertification.rightLowerMargin,
        ],
      },
      epistemicStatus: zerosSummary.turingArbCertification.certifiedCompleteInCriticalStripSpan
        ? 'certified-arb-turing-complete'
        : 'empirically-verified',
      falsificationCondition:
        'Any zero failing Arb sign-change bracket or Turing buffer margin <= 0.',
    },
    {
      claimId: 'P1_AI_CAUSAL_BASELINE_BENCHMARK',
      algorithm: '10->16->8->1 Adam MLP vs Global Smooth, Persistence, AR(2), Ridge-10D',
      precision: 'IEEE-754 binary64, 1000-rep moving-block bootstrap',
      parameters: {
        seed: aiSummary.seed,
        epochs: aiSummary.epochs,
        ridgeLambda: aiSummary.ridgeLambda,
        windowsCount: aiSummary.windows.length,
      },
      referenceImplementation: 'Linear Ridge Regression + AR(2) + Deterministic Smooth Inversion',
      measuredErrors: {
        windows: aiSummary.windows.map((w: Record<string, unknown>) => ({
          window: w.window,
          rmse: w.rmse,
          ridgeMinusMlpBootstrap: (w.bootstrap95CI_MseDiff as Record<string, unknown>).ridgeMinusMlp,
        })),
      },
      epistemicStatus: 'statistical-benchmark-no-theorem-claimed',
      falsificationCondition:
        'Any target leakage in feature extraction or MLP failing to outperform Ridge/AR(2) on out-of-sample bootstrap CIs.',
    },
    {
      claimId: 'P1_GUE_CONVERGENCE_AND_FINITE_T',
      algorithm: 'Complex Hermitian Jacobi eigensolver + Semicircle / Riemann-von Mangoldt unfolding',
      precision: 'IEEE-754 binary64, 600-rep cluster bootstrap',
      parameters: {
        configsTested: gueSummary.runs.length,
        referenceValues: gueSummary.referenceValues,
      },
      referenceImplementation: 'Wigner-surmise GUE CDF, Montgomery R2(u), Poisson control',
      measuredErrors: {
        largestGue: gueSummary.runs.find((r: Record<string, unknown>) => r.source === 'GUE_N96_M15'),
        riemannLow: gueSummary.runs.find((r: Record<string, unknown>) => r.source === 'Riemann_[1000,2200]'),
        riemannHigh: gueSummary.runs.find((r: Record<string, unknown>) => r.source === 'Riemann_[50000,50400]'),
        poissonControl: gueSummary.runs.find((r: Record<string, unknown>) => r.source === 'Poisson_Control_1000'),
      },
      epistemicStatus: 'statistical-empirical-observation',
      falsificationCondition:
        'Unfolded GUE matrices failing KS/L2 separation from Poisson control or CI failing to narrow with ensemble growth.',
    },
    {
      claimId: 'P2_RUNTIME_RELIABILITY_AND_LIMITS',
      algorithm: 'Regime reliability classifier + per-IP sliding-window API rate limiter',
      precision: 'Runtime heuristic diagnostics + Express 30 req/min / span<=10k / t<=100k',
      parameters: {
        probedStates: {
          nominal50k: probeNominal.reliability,
          offLine2000i: probeOffLineTrunc.reliability,
          highT1e6: probeHighT.reliability,
          underSampledContour: probeUnderSampledContour.reliability,
          hunt50kSummary: probeHunt.reliabilitySummary?.level,
        },
        apiLimits: { maxSpan: 10000, maxHeight: 100000, rateLimitPerMinute: 30 },
      },
      referenceImplementation: 'Explicit boundary & phase-jump guards',
      measuredErrors: { turingJsMarginConsistency: turing50k.turingConsistent },
      epistemicStatus: 'runtime-diagnostic-verified',
      falsificationCondition:
        'Engine returning degraded-precision or under-sampled contour results labeled as normal.',
    },
  ],
  claimToTestMap: {
    testedInAutomatedCi: [
      'Zero-hardcoding invariants & UI store connectivity (scripts/verify-audit.ts)',
      'Prime Explicit Formula & Break-RH counterfactual checks (scripts/verify-checkpoint3.ts)',
      'GUE Jacobi Hermitian solver & RMT unfolding invariants (scripts/verify-checkpoint4.ts)',
      'MLP causal convergence & [50000,50150] residual guards (scripts/verify-checkpoint5.ts)',
      'Arb 120-dps zeta evaluation error table (ml-research/arb_benchmark.py)',
      'Arb 40-dps 214-zero brackets & Turing strip completeness in [49998.7,50151.2] (ml-research/verify_214_zeros_arb.py)',
      'Multi-window MLP vs Ridge/AR(2) bootstrap benchmarks (scripts/run-ai-repro.ts)',
      'Seeded GUE convergence & finite-height Riemann KS/R2 checks (scripts/run-gue-convergence.ts)',
    ],
    stillOutsideEngineScope: [
      'Arbitrary-height formal Riemann Hypothesis proof beyond finite verified strip blocks',
      'Live browser-side Arb interval arithmetic (browser uses IEEE-754 binary64 with reliability flags)',
    ],
  },
};

fs.writeFileSync(path.join('audit', 'audit-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log('PASS: Verified runtime reliability probes & Turing consistency; wrote audit/audit-report.json');