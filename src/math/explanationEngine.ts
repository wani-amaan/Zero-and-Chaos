import { cAbs, zetaDetailed, type HuntedZero } from './zetaCore';
import type { HeightScaleMode } from './zetaShader';
import type { ViewportState } from '../store/useZetaStore';

const SUPERSCRIPTS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

function formatSciUnicode(val: number): string {
  if (!Number.isFinite(val)) return '∞';
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 0.01 && abs < 10000) return val.toFixed(3);
  const exp = Math.floor(Math.log10(abs));
  const mantissa = val / Math.pow(10, exp);
  const expDigits = String(Math.abs(exp))
    .split('')
    .map((d) => SUPERSCRIPTS[Number(d)] ?? d)
    .join('');
  return `${mantissa.toFixed(1)} × 10${exp < 0 ? '⁻' : ''}${expDigits}`;
}

export interface ExplanationResult {
  summaryLine: string;
  whatYouSee: string;
  mathNotes: Array<{ title: string; body: string }>;
  liveObservations: string[];
  zeroNote: string;
}

export function generateComplexPlaneExplanation(
  vp: ViewportState,
  zeros: HuntedZero[],
  selectedZero: HuntedZero | null
): ExplanationResult {
  const visibleZeros = zeros.filter((z) => z.gamma >= vp.tMin && z.gamma <= vp.tMax);
  const windingOkCount = visibleZeros.filter((z) => z.vortexVerified).length;
  const includesPole = vp.sigmaMin <= 1 && vp.sigmaMax >= 1 && vp.tMin <= 0 && vp.tMax >= 0;
  const trivialZerosVisible = [-2, -4, -6, -8, -10].filter(
    (sRe) => sRe >= vp.sigmaMin && sRe <= vp.sigmaMax && vp.tMin <= 0 && vp.tMax >= 0
  );

  const summaryLine = `${visibleZeros.length} non-trivial zero${visibleZeros.length === 1 ? '' : 's'} framed (${windingOkCount} phase-winding verified)${
    includesPole ? ' • simple pole s=1 in view' : ''
  }${trivialZerosVisible.length > 0 ? ` • ${trivialZerosVisible.length} trivial zero(s)` : ''}`;

  const whatYouSee =
    `Each pixel evaluates ζ(σ + it): cyclic hue encodes phase arg ζ(s) ∈ (−π, π], ` +
    `while brightness encodes log-compressed |ζ(s)| so zeros appear as dark rainbow pinwheels where all hues converge.`;

  const mathNotes = [
    {
      title: 'Zero Pinwheels & Phase Winding',
      body:
        'By the Argument Principle, integrating Δarg ζ(s)/(2π) around an isolated simple zero yields winding +1 (verified per root in the worker); the simple pole at s = 1 winds −1 in reverse hue order.',
    },
    {
      title: 'Regions Across σ = Re(s)',
      body:
        'Right of σ = 1, the Euler product converges smoothly. Inside 0 < σ < 1 lies the Critical Strip around σ = 1/2. Left of σ = 0, analytic continuation reflects values via ζ(s) = χ(s)ζ(1 − s).',
    },
    {
      title: 'Conjugate & Reflection Continuity',
      body:
        'ζ(conj(s)) = conj(ζ(s)) across t = 0, and functional reflection joins seamlessly across σ = 0 using overflow-safe log-Gamma.',
    },
  ];

  const liveObservations: string[] = [];
  if (visibleZeros.length > 0) {
    liveObservations.push(
      `${visibleZeros.length} critical-line zeros framed in t ∈ [${vp.tMin.toFixed(2)}, ${vp.tMax.toFixed(2)}]; ${windingOkCount}/${visibleZeros.length} passed closed-contour winding (+1).`
    );
  } else {
    liveObservations.push(
      `No critical-line zeros inside [${vp.tMin.toFixed(2)}, ${vp.tMax.toFixed(2)}] (remember RH zeros first begin at γ₁ ≈ 14.1347).`
    );
  }
  if (includesPole) {
    liveObservations.push('Simple pole singularity at s = 1 + 0i is visible (white diamond, divergent magnitude).');
  }
  if (trivialZerosVisible.length > 0) {
    liveObservations.push(`Trivial zeros visible on real axis at s = ${trivialZerosVisible.join(', ')}.`);
  }

  let zeroNote = 'Click any zero marker or row to inspect its contour winding and residual.';
  if (selectedZero) {
    const inView = selectedZero.gamma >= vp.tMin && selectedZero.gamma <= vp.tMax;
    const wText =
      selectedZero.windingNumber !== null
        ? `winding ${selectedZero.windingNumber > 0 ? '+' : ''}${selectedZero.windingNumber} (${selectedZero.vortexVerified ? 'verified' : 'candidate'})`
        : 'above complex EM contour threshold';
    zeroNote = `#${selectedZero.index} (γ = ${selectedZero.gamma.toFixed(6)}) — ${wText}; ${inView ? 'currently visible in canvas' : 'outside current canvas frame'}.`;
  }

  return { summaryLine, whatYouSee, mathNotes, liveObservations, zeroNote };
}

export function generate3DLandscapeExplanation(
  vp: ViewportState,
  scaleMode: HeightScaleMode,
  zeros: HuntedZero[],
  selectedZero: HuntedZero | null,
  refinedFeatureCount: number
): ExplanationResult {
  const visibleZeros = zeros.filter((z) => z.gamma >= vp.tMin && z.gamma <= vp.tMax);

  // Sample domain magnitude extremes for factual live range reporting
  let minSample = Infinity;
  let maxSample = 0;
  for (let i = 0; i <= 10; i++) {
    for (let j = 0; j <= 10; j++) {
      const sig = vp.sigmaMin + (i / 10) * (vp.sigmaMax - vp.sigmaMin);
      const t = vp.tMin + (j / 10) * (vp.tMax - vp.tMin);
      const ev = zetaDetailed({ re: sig, im: t });
      if (!ev.isPole) {
        const m = cAbs(ev.value);
        if (m < minSample) minSample = m;
        if (m > maxSample) maxSample = m;
      }
    }
  }

  const scaleLabel =
    scaleMode === 'raw-capped'
      ? 'H = min(|ζ(s)|, 8)'
      : scaleMode === 'log'
      ? 'H = ln(1 + |ζ(s)|)'
      : 'H = asinh(|ζ(s)|)';

  const summaryLine = `${scaleLabel} • ${visibleZeros.length} zero funnel${visibleZeros.length === 1 ? '' : 's'} • adaptive mesh (${refinedFeatureCount} local refinements)`;

  const whatYouSee =
    `Plots surface height |ζ(σ + it)| above the complex plane. Every zero produces a funnel touching height 0, ` +
    `while adaptive vertex spacing concentrates resolution near σ = 1/2, the pole s = 1, and visible zeros.`;

  const mathNotes = [
    {
      title: 'Zero Valleys vs Pole Column',
      body:
        'Since |ζ(s)| ≥ 0 everywhere, roots appear as emerald pits at H = 0. The simple pole s = 1 rises smoothly to a capped crimson singularity column.',
    },
    {
      title: 'Monotone Height Transforms',
      body:
        'Raw capped preserves linear slope up to 8; Log and Asinh compress rapid growth in σ < 0 so small valleys inside the critical strip remain readable.',
    },
    {
      title: 'Adaptive Mesh Refinement',
      body:
        'Vertex columns and rows warp smoothly around σ = 1/2, s = 1, and hunted zeros without breaking triangle manifold continuity.',
    },
  ];

  const liveObservations = [
    `Sampled |ζ(s)| across current 3D frame ranges from ${minSample.toFixed(3)} to ${maxSample.toFixed(2)}.`,
    `Critical line σ = 1/2 is traced by the orange reference ribbon (${visibleZeros.length} hunted zero pin${visibleZeros.length === 1 ? '' : 's'} framed).`,
  ];

  const zeroNote = selectedZero
    ? `Selected #${selectedZero.index} (γ = ${selectedZero.gamma.toFixed(6)}) — |ζ| check ${formatSciUnicode(selectedZero.zetaResidual)}.`
    : 'Click any 3D zero pin or hover the surface to read exact complex values.';

  return { summaryLine, whatYouSee, mathNotes, liveObservations, zeroNote };
}