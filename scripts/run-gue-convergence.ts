import fs from 'node:fs';
import path from 'node:path';
import { huntZeros } from '../src/math/zetaCore';
import {
  computePairCorrelation,
  computeSpacingHistogram,
  createSeededRng,
  generateGueMatrix,
  generatePoissonSpacings,
  jacobiHermitian,
  unfoldGueEigenvalues,
  unfoldRiemannZeros,
} from '../src/math/quantumChaos';

function erfApprox(x: number): number {
  const sign = x >= 0 ? 1 : -1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    t *
    (0.254829592 +
      t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return sign * (1 - poly * Math.exp(-ax * ax));
}

function wignerGueCdf(s: number): number {
  if (s <= 0) return 0;
  return erfApprox((2 * s) / Math.sqrt(Math.PI)) - ((4 * s) / Math.PI) * Math.exp((-4 * s * s) / Math.PI);
}

function poissonCdf(s: number): number {
  return s <= 0 ? 0 : 1 - Math.exp(-s);
}

function ksDistance(samples: number[], cdf: (x: number) => number): { d: number; pApprox: number } {
  const sorted = samples.slice().sort((a, b) => a - b);
  const n = sorted.length;
  let d = 0;
  for (let i = 0; i < n; i++) {
    const f = cdf(sorted[i]);
    d = Math.max(d, Math.abs((i + 1) / n - f), Math.abs(f - i / n));
  }
  const en = Math.sqrt(n);
  const lam = (en + 0.12 + 0.11 / en) * d;
  let sum = 0;
  for (let k = 1; k <= 20; k++) {
    sum += (k % 2 === 1 ? 1 : -1) * Math.exp(-2 * k * k * lam * lam);
  }
  const pApprox = Math.max(0, Math.min(1, 2 * sum));
  return { d, pApprox };
}

function spacingStats(spacings: number[]): {
  meanS: number;
  varS: number;
  meanR: number;
  varR: number;
} {
  const n = spacings.length;
  const meanS = spacings.reduce((a, v) => a + v, 0) / Math.max(1, n);
  const varS = spacings.reduce((a, v) => a + (v - meanS) ** 2, 0) / Math.max(1, n);
  const ratios: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = spacings[i];
    const b = spacings[i + 1];
    const mx = Math.max(a, b);
    if (mx > 1e-12) ratios.push(Math.min(a, b) / mx);
  }
  const meanR = ratios.reduce((a, v) => a + v, 0) / Math.max(1, ratios.length);
  const varR = ratios.reduce((a, v) => a + (v - meanR) ** 2, 0) / Math.max(1, ratios.length);
  return { meanS, varS, meanR, varR };
}

function clusterBootstrapStats(
  sequencesOfSpacings: number[][],
  nBoot = 600,
  seed = 4242
): {
  varSCi95: [number, number];
  meanRCi95: [number, number];
  l2GueCi95: [number, number];
} {
  const rng = createSeededRng(seed);
  const m = sequencesOfSpacings.length;
  const vars: number[] = [];
  const rs: number[] = [];
  const l2s: number[] = [];

  for (let b = 0; b < nBoot; b++) {
    const flat: number[] = [];
    for (let k = 0; k < m; k++) {
      const pick = sequencesOfSpacings[Math.floor(rng() * m)];
      for (const s of pick) flat.push(s);
    }
    const st = spacingStats(flat);
    const hist = computeSpacingHistogram(flat, 3.2, 24);
    vars.push(st.varS);
    rs.push(st.meanR);
    l2s.push(hist.l2VsGue);
  }
  const pct = (arr: number[]): [number, number] => {
    arr.sort((a, b) => a - b);
    return [arr[Math.floor(0.025 * arr.length)], arr[Math.floor(0.975 * arr.length)]];
  };
  return {
    varSCi95: pct(vars),
    meanRCi95: pct(rs),
    l2GueCi95: pct(l2s),
  };
}

interface Config {
  matrixSize: number;
  ensembleCount: number;
  seed: number;
}

const CONFIGS: Config[] = [
  { matrixSize: 24, ensembleCount: 25, seed: 101 },
  { matrixSize: 48, ensembleCount: 10, seed: 202 },
  { matrixSize: 48, ensembleCount: 25, seed: 203 },
  { matrixSize: 48, ensembleCount: 45, seed: 204 },
  { matrixSize: 72, ensembleCount: 25, seed: 303 },
  { matrixSize: 96, ensembleCount: 15, seed: 404 },
];

fs.mkdirSync('audit', { recursive: true });
const gueRows: Array<Record<string, unknown>> = [];

console.log('=== Step 4: Seeded GUE Ensemble Convergence Report ===\n');

for (const cfg of CONFIGS) {
  const t0 = performance.now();
  const rng = createSeededRng(cfg.seed);
  const trimPerSide = Math.max(1, Math.floor(cfg.matrixSize * 0.08));
  const retainedPerMatrix = cfg.matrixSize - 2 * trimPerSide;
  const seqSpacings: number[][] = [];
  const unfoldedSeqs: number[][] = [];
  const allSpacings: number[] = [];

  for (let m = 0; m < cfg.ensembleCount; m++) {
    const { re, im } = generateGueMatrix(cfg.matrixSize, rng);
    const eig = jacobiHermitian(re, im, cfg.matrixSize, false).eigenvalues;
    const unf = unfoldGueEigenvalues(eig);
    seqSpacings.push(unf.spacings);
    unfoldedSeqs.push(unf.unfolded);
    for (const s of unf.spacings) allSpacings.push(s);
  }

  const st = spacingStats(allSpacings);
  const hist = computeSpacingHistogram(allSpacings, 3.2, 24);
  const ksGue = ksDistance(allSpacings, wignerGueCdf);
  const ksPois = ksDistance(allSpacings, poissonCdf);
  const r2Bins = computePairCorrelation(unfoldedSeqs, 3.0, 30);
  const r2Rmse = Math.sqrt(
    r2Bins.reduce((acc, b) => acc + (b.r2Observed - b.r2Theory) ** 2, 0) / r2Bins.length
  );
  const boot = clusterBootstrapStats(seqSpacings);
  const elapsedMs = performance.now() - t0;

  const row = {
    source: `GUE_N${cfg.matrixSize}_M${cfg.ensembleCount}`,
    seed: cfg.seed,
    matrixSize: cfg.matrixSize,
    ensembleCount: cfg.ensembleCount,
    trimPerSide,
    retainedEigenvaluesTotal: retainedPerMatrix * cfg.ensembleCount,
    spacingCount: allSpacings.length,
    meanS: st.meanS,
    varS: st.varS,
    varS_CI95: boot.varSCi95,
    meanR: st.meanR,
    meanR_CI95: boot.meanRCi95,
    l2VsGue: hist.l2VsGue,
    l2Gue_CI95: boot.l2GueCi95,
    l2VsPoisson: hist.l2VsPoisson,
    ksVsGue: ksGue.d,
    ksPValueGue: ksGue.pApprox,
    ksVsPoisson: ksPois.d,
    r2RmseVsMontgomery: r2Rmse,
    computeMs: elapsedMs,
  };
  gueRows.push(row);

  console.log(
    `GUE N=${cfg.matrixSize}, M=${cfg.ensembleCount} (spacings=${allSpacings.length}, retained=${
      retainedPerMatrix * cfg.ensembleCount
    }, ${elapsedMs.toFixed(0)}ms): ` +
      `<r~>=${st.meanR.toFixed(4)} [${boot.meanRCi95[0].toFixed(4)}, ${boot.meanRCi95[1].toFixed(4)}], ` +
      `Var(s)=${st.varS.toFixed(4)}, KS_GUE=${ksGue.d.toFixed(4)} (p=${ksGue.pApprox.toFixed(3)}), ` +
      `R2_RMSE=${r2Rmse.toFixed(4)}`
  );
}

// Evaluate live Riemann windows + Poisson baseline using chunked blocks for CIs
const evaluateSeries = (label: string, unfolded: number[], spacings: number[], blockLen = 25) => {
  const blocks: number[][] = [];
  for (let i = 0; i + blockLen <= spacings.length; i += blockLen) {
    blocks.push(spacings.slice(i, i + blockLen));
  }
  const st = spacingStats(spacings);
  const hist = computeSpacingHistogram(spacings, 3.2, 24);
  const ksGue = ksDistance(spacings, wignerGueCdf);
  const ksPois = ksDistance(spacings, poissonCdf);
  const r2Bins = computePairCorrelation([unfolded], 3.0, 30);
  const r2Rmse = Math.sqrt(
    r2Bins.reduce((acc, b) => acc + (b.r2Observed - b.r2Theory) ** 2, 0) / r2Bins.length
  );
  const boot = clusterBootstrapStats(blocks.length >= 4 ? blocks : [spacings]);

  const row = {
    source: label,
    seed: null,
    matrixSize: null,
    ensembleCount: blocks.length,
    trimPerSide: 0,
    retainedEigenvaluesTotal: unfolded.length,
    spacingCount: spacings.length,
    meanS: st.meanS,
    varS: st.varS,
    varS_CI95: boot.varSCi95,
    meanR: st.meanR,
    meanR_CI95: boot.meanRCi95,
    l2VsGue: hist.l2VsGue,
    l2Gue_CI95: boot.l2GueCi95,
    l2VsPoisson: hist.l2VsPoisson,
    ksVsGue: ksGue.d,
    ksPValueGue: ksGue.pApprox,
    ksVsPoisson: ksPois.d,
    r2RmseVsMontgomery: r2Rmse,
    computeMs: null,
  };
  gueRows.push(row);

  console.log(
    `${label} (spacings=${spacings.length}): ` +
      `<r~>=${st.meanR.toFixed(4)} [${boot.meanRCi95[0].toFixed(4)}, ${boot.meanRCi95[1].toFixed(4)}], ` +
      `Var(s)=${st.varS.toFixed(4)}, KS_GUE=${ksGue.d.toFixed(4)} (p=${ksGue.pApprox.toFixed(3)}), ` +
      `KS_Pois=${ksPois.d.toFixed(4)}, R2_RMSE=${r2Rmse.toFixed(4)}`
  );
};

const hLow = huntZeros(1000, 2200);
const uLow = unfoldRiemannZeros(hLow.zeros);
evaluateSeries('Riemann_[1000,2200]', uLow.unfolded, uLow.spacings);

const hHigh = huntZeros(50000, 50400);
const uHigh = unfoldRiemannZeros(hHigh.zeros);
evaluateSeries('Riemann_[50000,50400]', uHigh.unfolded, uHigh.spacings);

const pois = generatePoissonSpacings(1000, createSeededRng(7919));
evaluateSeries('Poisson_Control_1000', pois.unfolded, pois.spacings);

const jsonOut = {
  referenceValues: {
    wignerSurmiseGueMeanR: 0.60266,
    largeNGueMeanR: 0.5996,
    goeMeanR: 0.5307,
    poissonMeanR: 0.38629,
    wignerSurmiseGueVarS: 0.1781,
    poissonVarS: 1.0,
  },
  unfoldingNote:
    'GUE eigenvalues trim 8% edge tails per side to stay in Wigner semicircle bulk; r_n is locally insensitive rather than strictly invariant to density variation.',
  runs: gueRows,
};

fs.writeFileSync(path.join('audit', 'gue-convergence.json'), JSON.stringify(jsonOut, null, 2), 'utf8');

const csvHeaders = [
  'source',
  'seed',
  'matrixSize',
  'ensembleCount',
  'retainedEigenvaluesTotal',
  'spacingCount',
  'meanS',
  'varS',
  'meanR',
  'meanR_CI95_low',
  'meanR_CI95_high',
  'l2VsGue',
  'l2VsPoisson',
  'ksVsGue',
  'ksPValueGue',
  'ksVsPoisson',
  'r2RmseVsMontgomery',
];
const csvLines = [csvHeaders.join(',')];
for (const r of gueRows) {
  const ci = r.meanR_CI95 as [number, number];
  csvLines.push(
    [
      r.source,
      r.seed ?? '',
      r.matrixSize ?? '',
      r.ensembleCount,
      r.retainedEigenvaluesTotal,
      r.spacingCount,
      (r.meanS as number).toFixed(6),
      (r.varS as number).toFixed(6),
      (r.meanR as number).toFixed(6),
      ci[0].toFixed(6),
      ci[1].toFixed(6),
      (r.l2VsGue as number).toFixed(6),
      (r.l2VsPoisson as number).toFixed(6),
      (r.ksVsGue as number).toFixed(6),
      (r.ksPValueGue as number).toFixed(6),
      (r.ksVsPoisson as number).toFixed(6),
      (r.r2RmseVsMontgomery as number).toFixed(6),
    ].join(',')
  );
}
fs.writeFileSync(path.join('audit', 'gue-convergence.csv'), csvLines.join('\n'), 'utf8');
console.log('\nWrote audit/gue-convergence.json & audit/gue-convergence.csv');