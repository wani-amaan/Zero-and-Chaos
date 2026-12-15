import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Box,
  Dices,
  Layers,
  RefreshCw,
  Sliders,
} from 'lucide-react';
import {
  computePairCorrelation,
  computeSpacingHistogram,
  generatePoissonSpacings,
  montgomeryPairCorrelation,
  poissonDensity,
  runGueEnsemble,
  unfoldRiemannZeros,
  wignerSemicircleDensity,
  wignerSurmiseGUE,
} from '../math/quantumChaos';
import { useZetaStore } from '../store/useZetaStore';
import { getAdaptiveDpr } from '../utils/devicePerf';
import { ScientificPlot3D, type SurfacePlot3DData } from './ScientificPlot3D';

type ChaosViewMode = 'spacing' | 'pair-correlation' | 'spectrum';

export function QuantumChaosLab() {
  const { huntResult, runHunt, isComputing } = useZetaStore();
  const zeros = huntResult?.zeros ?? [];

  const [viewMode, setViewMode] = useState<ChaosViewMode>('spacing');
  const [dimMode, setDimMode] = useState<'2d' | '3d'>('2d');
  const [matrixSize, setMatrixSize] = useState(28);
  const [sampleCount, setSampleCount] = useState(14);
  const [gueSeed, setGueSeed] = useState(137);

  const [showRiemann, setShowRiemann] = useState(true);
  const [showGue, setShowGue] = useState(true);
  const [showPoisson, setShowPoisson] = useState(true);
  const [showTheory, setShowTheory] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);

  const hasRichRiemannSample = zeros.length >= 40;
  const histBinsCount = hasRichRiemannSample ? 22 : 10;

  const riemannUnfolded = useMemo(() => unfoldRiemannZeros(zeros), [zeros]);

  const surface3D = useMemo<SurfacePlot3DData | null>(() => {
    if (dimMode !== '3d') return null;
    const sizes = [10, 16, 22, 28, 34, 40];

    if (viewMode === 'spacing') {
      let xs: number[] = [];
      const zs: number[][] = [];
      for (const n of sizes) {
        const ens = runGueEnsemble(n, 8, gueSeed + n);
        const h = computeSpacingHistogram(ens.unfoldedSpacings, 3.2, 20);
        if (xs.length === 0) xs = h.bins.map((b) => b.center);
        zs.push(h.bins.map((b) => b.density));
      }
      return {
        kind: 'surface',
        xs,
        ys: sizes,
        zs,
        xLabel: 'Spacing s',
        yLabel: 'Matrix Size N',
        zLabel: 'Density P(s)',
        colorPalette: 'teal',
        frontHighlightCurve: hasRichRiemannSample
          ? computeSpacingHistogram(riemannUnfolded.spacings, 3.2, 20).bins.map((b) => ({
              x: b.center,
              z: b.density,
            }))
          : undefined,
      };
    }

    if (viewMode === 'pair-correlation') {
      let xs: number[] = [];
      const zs: number[][] = [];
      for (const n of sizes) {
        const ens = runGueEnsemble(n, 8, gueSeed + n);
        const r2 = computePairCorrelation(ens.unfoldedSequences, 3.0, 24);
        if (xs.length === 0) xs = r2.map((b) => b.u);
        zs.push(r2.map((b) => b.r2Observed));
      }
      return {
        kind: 'surface',
        xs,
        ys: sizes,
        zs,
        xLabel: 'Separation u',
        yLabel: 'Matrix Size N',
        zLabel: 'Pair R₂(u)',
        colorPalette: 'viridis',
        frontHighlightCurve: hasRichRiemannSample
          ? computePairCorrelation([riemannUnfolded.unfolded], 3.0, 24).map((b) => ({
              x: b.u,
              z: b.r2Observed,
            }))
          : undefined,
      };
    }

    const binCount = 24;
    const minL = -2.2;
    const maxL = 2.2;
    const dL = (maxL - minL) / binCount;
    const xs = Array.from({ length: binCount }, (_, b) => minL + (b + 0.5) * dL);
    const zs: number[][] = [];
    for (const n of sizes) {
      const ens = runGueEnsemble(n, 10, gueSeed + n);
      const counts = new Float64Array(binCount);
      for (const ev of ens.allEigenvalues) {
        const idx = Math.floor((ev - minL) / dL);
        if (idx >= 0 && idx < binCount) counts[idx] += 1;
      }
      zs.push(
        Array.from({ length: binCount }, (_, b) =>
          ens.allEigenvalues.length > 0 ? counts[b] / (ens.allEigenvalues.length * dL) : 0
        )
      );
    }
    return {
      kind: 'surface',
      xs,
      ys: sizes,
      zs,
      xLabel: 'Eigenvalue λ',
      yLabel: 'Matrix Size N',
      zLabel: 'Density ρ(λ)',
      colorPalette: 'teal',
      frontHighlightCurve: xs.map((lam) => ({ x: lam, z: wignerSemicircleDensity(lam) })),
    };
  }, [dimMode, viewMode, gueSeed, hasRichRiemannSample, riemannUnfolded]);
  const gueStats = useMemo(
    () => runGueEnsemble(matrixSize, sampleCount, gueSeed),
    [matrixSize, sampleCount, gueSeed]
  );
  const poissonBaseline = useMemo(
    () => generatePoissonSpacings(Math.max(400, riemannUnfolded.spacings.length)),
    [riemannUnfolded.spacings.length]
  );

  const riemannHist = useMemo(
    () => computeSpacingHistogram(riemannUnfolded.spacings, 3.2, histBinsCount),
    [riemannUnfolded.spacings, histBinsCount]
  );
  const gueHist = useMemo(
    () => computeSpacingHistogram(gueStats.unfoldedSpacings, 3.2, histBinsCount),
    [gueStats.unfoldedSpacings, histBinsCount]
  );

  const riemannPairCorr = useMemo(
    () =>
      hasRichRiemannSample
        ? computePairCorrelation([riemannUnfolded.unfolded], 3.0, 28)
        : [],
    [hasRichRiemannSample, riemannUnfolded.unfolded]
  );
  const guePairCorr = useMemo(
    () => computePairCorrelation(gueStats.unfoldedSequences, 3.0, 28),
    [gueStats.unfoldedSequences]
  );

  const semicircleBins = useMemo(() => {
    const count = 24;
    const minL = -2.2;
    const maxL = 2.2;
    const dL = (maxL - minL) / count;
    const counts = new Float64Array(count);
    const evs = gueStats.allEigenvalues;
    for (const v of evs) {
      const idx = Math.floor((v - minL) / dL);
      if (idx >= 0 && idx < count) counts[idx] += 1;
    }
    return Array.from({ length: count }, (_, b) => {
      const center = minL + (b + 0.5) * dL;
      const density = evs.length > 0 ? counts[b] / (evs.length * dL) : 0;
      return { center, density, theory: wignerSemicircleDensity(center) };
    });
  }, [gueStats.allEigenvalues]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (dimMode !== '2d') return;
    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = getAdaptiveDpr(false);
      const width = Math.max(300, Math.floor(rect.width * dpr));
      const height = Math.max(240, Math.floor(rect.height * dpr));

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      const padLeft = 54 * dpr;
      const padRight = 22 * dpr;
      const padTop = 26 * dpr;
      const padBottom = 38 * dpr;
      const plotW = width - padLeft - padRight;
      const plotH = height - padTop - padBottom;

      const drawAxisLabels = (yTitle: string, xTitle: string) => {
        ctx.fillStyle = '#475569';
        ctx.font = `600 ${10 * dpr}px "Inter", sans-serif`;
        ctx.fillText(yTitle, padLeft, 14 * dpr);
        const tw = ctx.measureText(xTitle).width;
        ctx.fillText(xTitle, padLeft + plotW - tw, height - 6 * dpr);
      };

      const drawHintPill = (msg: string) => {
        ctx.font = `600 ${10 * dpr}px "Inter", sans-serif`;
        const w = ctx.measureText(msg).width + 18 * dpr;
        const h = 22 * dpr;
        const x = padLeft + plotW - w - 6 * dpr;
        const y = padTop + 4 * dpr;
        ctx.fillStyle = 'rgba(239, 246, 255, 0.96)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#BFDBFE';
        ctx.lineWidth = 1 * dpr;
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = '#1D4ED8';
        ctx.fillText(msg, x + 9 * dpr, y + 14.5 * dpr);
      };

      if (viewMode === 'spacing') {
        const binsR = riemannHist.bins;
        const binsG = gueHist.bins;
        const maxS = 3.2;
        let maxY = 1.15;
        for (const b of binsR) maxY = Math.max(maxY, Math.min(1.85, b.density));
        for (const b of binsG) maxY = Math.max(maxY, b.density);
        maxY *= 1.08;

        const toX = (s: number) => padLeft + (s / maxS) * plotW;
        const toY = (d: number) => padTop + plotH - (Math.min(maxY, d) / maxY) * plotH;

        ctx.strokeStyle = '#F1F5F9';
        ctx.lineWidth = 1 * dpr;
        for (let i = 1; i <= 4; i++) {
          const gy = padTop + (plotH * i) / 4;
          ctx.beginPath();
          ctx.moveTo(padLeft, gy);
          ctx.lineTo(padLeft + plotW, gy);
          ctx.stroke();
        }

        const binW = plotW / binsR.length;
        if (showRiemann && riemannUnfolded.spacings.length > 0) {
          binsR.forEach((b, idx) => {
            const x = padLeft + idx * binW + binW * 0.08;
            const w = binW * 0.44;
            const y = toY(b.density);
            ctx.fillStyle = hasRichRiemannSample
              ? 'rgba(30, 41, 59, 0.72)'
              : 'rgba(30, 41, 59, 0.35)';
            ctx.fillRect(x, y, w, padTop + plotH - y);
          });
        }

        if (showGue && gueStats.unfoldedSpacings.length > 0) {
          binsG.forEach((b, idx) => {
            const x = padLeft + idx * binW + binW * 0.52;
            const w = binW * 0.40;
            const y = toY(b.density);
            ctx.fillStyle = 'rgba(13, 148, 136, 0.65)';
            ctx.fillRect(x, y, w, padTop + plotH - y);
          });
        }

        if (showPoisson) {
          ctx.save();
          ctx.setLineDash([5 * dpr, 4 * dpr]);
          ctx.strokeStyle = '#E11D48';
          ctx.lineWidth = 1.8 * dpr;
          ctx.beginPath();
          for (let i = 0; i <= 160; i++) {
            const s = (i / 160) * maxS;
            const px = toX(s);
            const py = toY(poissonDensity(s));
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }

        if (showTheory) {
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 2.2 * dpr;
          ctx.beginPath();
          for (let i = 0; i <= 160; i++) {
            const s = (i / 160) * maxS;
            const px = toX(s);
            const py = toY(wignerSurmiseGUE(s));
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }

        ctx.fillStyle = '#64748B';
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(maxY.toFixed(2), 8 * dpr, padTop + 10 * dpr);
        ctx.fillText('0.00', 12 * dpr, padTop + plotH);
        for (let i = 0; i <= 4; i++) {
          const sv = (maxS * i) / 4;
          ctx.fillText(`s=${sv.toFixed(1)}`, toX(sv) - 14 * dpr, height - 20 * dpr);
        }
        drawAxisLabels('Probability Density P(s)', 'Normalized Level Spacing s');
        if (!hasRichRiemannSample) {
          drawHintPill(`${zeros.length} zeros loaded — Hunt [10–600] for smooth Riemann bars`);
        }
        return;
      }

      if (viewMode === 'pair-correlation') {
        const uMax = 3.0;
        const maxY = 1.45;
        const toX = (u: number) => padLeft + (u / uMax) * plotW;
        const toY = (r2: number) => padTop + plotH - (r2 / maxY) * plotH;

        ctx.strokeStyle = '#F1F5F9';
        ctx.lineWidth = 1 * dpr;
        for (let i = 1; i <= 4; i++) {
          const gy = padTop + (plotH * i) / 4;
          ctx.beginPath();
          ctx.moveTo(padLeft, gy);
          ctx.lineTo(padLeft + plotW, gy);
          ctx.stroke();
        }

        if (showPoisson) {
          ctx.save();
          ctx.setLineDash([5 * dpr, 4 * dpr]);
          ctx.strokeStyle = '#E11D48';
          ctx.lineWidth = 1.6 * dpr;
          ctx.beginPath();
          ctx.moveTo(toX(0), toY(1));
          ctx.lineTo(toX(uMax), toY(1));
          ctx.stroke();
          ctx.restore();
        }

        if (showTheory) {
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 2.2 * dpr;
          ctx.beginPath();
          for (let i = 0; i <= 180; i++) {
            const u = (i / 180) * uMax;
            const px = toX(u);
            const py = toY(montgomeryPairCorrelation(u));
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }

        if (showGue && guePairCorr.length > 0) {
          ctx.strokeStyle = '#0D9488';
          ctx.lineWidth = 1.9 * dpr;
          ctx.beginPath();
          guePairCorr.forEach((p, idx) => {
            const px = toX(p.u);
            const py = toY(Math.min(maxY, p.r2Observed));
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
        }

        if (showRiemann && hasRichRiemannSample && riemannPairCorr.length > 0) {
          for (const p of riemannPairCorr) {
            const px = toX(p.u);
            const py = toY(Math.min(maxY, p.r2Observed));
            ctx.fillStyle = '#0F172A';
            ctx.beginPath();
            ctx.arc(px, py, 3.6 * dpr, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.fillStyle = '#64748B';
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(maxY.toFixed(1), 12 * dpr, padTop + 10 * dpr);
        ctx.fillText('1.0', 14 * dpr, toY(1) + 4 * dpr);
        ctx.fillText('0.0', 14 * dpr, padTop + plotH);
        for (let i = 0; i <= 6; i++) {
          const uv = (uMax * i) / 6;
          ctx.fillText(`u=${uv.toFixed(1)}`, toX(uv) - 14 * dpr, height - 20 * dpr);
        }
        drawAxisLabels('Pair Correlation R₂(u)', 'Unfolded Separation u');
        if (!hasRichRiemannSample) {
          drawHintPill('Hunt ≥ 40 zeros ([10–600]) to overlay Riemann R₂(u) dots');
        }
        return;
      }

      // Spectrum mode: Top Wigner semicircle + Bottom level-spacing ladder
      const splitY = padTop + plotH * 0.52;
      const topH = plotH * 0.44;
      const minL = -2.2;
      const maxL = 2.2;
      const maxD = 0.44;
      const toX = (lam: number) => padLeft + ((lam - minL) / (maxL - minL)) * plotW;
      const toY = (dens: number) => padTop + topH - (dens / maxD) * topH;

      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 1 * dpr;
      for (const dTick of [0.15, 0.3]) {
        const gy = toY(dTick);
        ctx.beginPath();
        ctx.moveTo(padLeft, gy);
        ctx.lineTo(padLeft + plotW, gy);
        ctx.stroke();
      }

      const barW = plotW / semicircleBins.length;
      semicircleBins.forEach((b, idx) => {
        const x = padLeft + idx * barW + barW * 0.1;
        const y = toY(Math.min(maxD, b.density));
        ctx.fillStyle = 'rgba(13, 148, 136, 0.58)';
        ctx.fillRect(x, y, barW * 0.8, padTop + topH - y);
      });

      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      for (let i = 0; i <= 160; i++) {
        const lam = minL + (i / 160) * (maxL - minL);
        const px = toX(lam);
        const py = toY(wignerSemicircleDensity(lam));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillText('0.40', 8 * dpr, padTop + 10 * dpr);
      ctx.fillText('0.20', 8 * dpr, toY(0.2) + 3 * dpr);
      ctx.fillText('0.00', 8 * dpr, padTop + topH);
      ctx.fillText('λ=-2', toX(-2) - 10 * dpr, padTop + topH + 14 * dpr);
      ctx.fillText('λ=0', toX(0) - 8 * dpr, padTop + topH + 14 * dpr);
      ctx.fillText('λ=+2', toX(2) - 12 * dpr, padTop + topH + 14 * dpr);

      ctx.fillStyle = '#334155';
      ctx.font = `600 ${10 * dpr}px "Inter", sans-serif`;
      ctx.fillText('Wigner Semicircle Density ρ(λ)', padLeft, 14 * dpr);
      ctx.fillText(
        'Unfolded Energy Ladders — notice Poisson clumps while Zeta & GUE repel',
        padLeft,
        splitY + 12 * dpr
      );

      const drawLadder = (yMid: number, label: string, seq: number[], color: string) => {
        ctx.fillStyle = '#334155';
        ctx.font = `600 ${9.5 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(label, 8 * dpr, yMid + 3 * dpr);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1 * dpr;
        ctx.beginPath();
        ctx.moveTo(padLeft, yMid);
        ctx.lineTo(padLeft + plotW, yMid);
        ctx.stroke();

        if (seq.length < 2) return;
        const start = seq[0];
        const win = Math.min(26, seq[seq.length - 1] - start);
        if (win <= 1e-4) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.7 * dpr;
        for (const u of seq) {
          const rel = u - start;
          if (rel > win) break;
          const lx = padLeft + (rel / win) * plotW;
          ctx.beginPath();
          ctx.moveTo(lx, yMid - 9 * dpr);
          ctx.lineTo(lx, yMid + 9 * dpr);
          ctx.stroke();
        }
      };

      const ladderBase = splitY + 34 * dpr;
      const stepY = 31 * dpr;
      drawLadder(ladderBase, 'Zeta', riemannUnfolded.unfolded, '#0F172A');
      drawLadder(ladderBase + stepY, 'GUE', gueStats.unfoldedSequences[0] ?? [], '#0D9488');
      drawLadder(ladderBase + stepY * 2, 'Pois', poissonBaseline.unfolded, '#E11D48');
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [
    viewMode,
    riemannHist,
    gueHist,
    riemannPairCorr,
    guePairCorr,
    semicircleBins,
    riemannUnfolded,
    gueStats,
    poissonBaseline,
    hasRichRiemannSample,
    showRiemann,
    showGue,
    showPoisson,
    showTheory,
    dimMode,
    zeros.length,
  ]);

  const updateHover = (clientX: number, rect: DOMRect) => {
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - 54) / Math.max(1, rect.width - 76)));

    if (viewMode === 'spacing') {
      const idx = Math.min(riemannHist.bins.length - 1, Math.floor(frac * riemannHist.bins.length));
      const rB = riemannHist.bins[idx];
      const gB = gueHist.bins[idx];
      if (rB && gB) {
        setHoverInfo(
          `s≈${rB.center.toFixed(2)} • ζ=${rB.density.toFixed(2)} • GUE=${gB.density.toFixed(2)} • Wigner=${rB.wignerTheory.toFixed(2)}`
        );
      }
      return;
    }

    if (viewMode === 'pair-correlation' && guePairCorr.length > 0) {
      const idx = Math.min(guePairCorr.length - 1, Math.floor(frac * guePairCorr.length));
      const gP = guePairCorr[idx];
      const rP = riemannPairCorr[idx];
      setHoverInfo(
        rP
          ? `u≈${gP.u.toFixed(2)} • ζ R₂=${rP.r2Observed.toFixed(2)} • GUE=${gP.r2Observed.toFixed(2)} • Theory=${gP.r2Theory.toFixed(2)}`
          : `u≈${gP.u.toFixed(2)} • GUE R₂=${gP.r2Observed.toFixed(2)} • Montgomery=${gP.r2Theory.toFixed(2)}`
      );
      return;
    }

    const idx = Math.min(semicircleBins.length - 1, Math.floor(frac * semicircleBins.length));
    const sb = semicircleBins[idx];
    if (sb) {
      setHoverInfo(`λ≈${sb.center.toFixed(2)} • GUE ρ=${sb.density.toFixed(3)} • Semicircle=${sb.theory.toFixed(3)}`);
    }
  };

  const smallGapFrac =
    riemannUnfolded.spacings.length > 0
      ? (riemannUnfolded.spacings.filter((s) => s < 0.25).length / riemannUnfolded.spacings.length) * 100
      : 0;

  const r2NearZeroAvg =
    riemannPairCorr.length >= 3
      ? ((riemannPairCorr[0].r2Observed + riemannPairCorr[1].r2Observed + riemannPairCorr[2].r2Observed) / 3).toFixed(2)
      : null;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
      <section className="rounded-lg border border-stone-200 bg-white overflow-hidden flex flex-col min-w-0">
        <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {viewMode === 'spacing' ? (
                'Level Spacing Distribution P(s): Riemann Zeros vs. GUE'
              ) : viewMode === 'pair-correlation' ? (
                <>
                  Montgomery–Odlyzko Pair Correlation R<sub>2</sub>(u)
                </>
              ) : (
                'Wigner Semicircle & Unfolded Level Repulsion'
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {viewMode === 'spacing'
                ? `Comparing ${riemannUnfolded.spacings.length} unfolded zero spacings against ${gueStats.unfoldedSpacings.length} Hermitian Jacobi spacings.`
                : viewMode === 'pair-correlation'
                ? 'Testing level repulsion R₂(0) → 0 and sine-kernel oscillations against uncorrelated Poisson levels.'
                : `Histogram of ${gueStats.allEigenvalues.length} eigenvalues from ${sampleCount} live ${matrixSize}×${matrixSize} GUE matrices + unfolded ladders.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setDimMode('2d')}
                className={`px-2 py-1 rounded font-semibold transition-colors ${
                  dimMode === '2d' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2D
              </button>
              <button
                type="button"
                onClick={() => setDimMode('3d')}
                className={`flex items-center gap-1 px-2 py-1 rounded font-semibold transition-colors ${
                  dimMode === '3d' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Box className="h-3.5 w-3.5 text-emerald-600" />
                3D
              </button>
            </div>
            <div className="inline-flex flex-wrap rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('spacing')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                viewMode === 'spacing' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 text-blue-600" />
              Spacing P(s)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('pair-correlation')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                viewMode === 'pair-correlation'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Activity className="h-3.5 w-3.5 text-teal-600" />
              <span>
                Pair R<sub>2</sub>(u)
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('spectrum')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                viewMode === 'spectrum' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-amber-600" />
              Spectrum
            </button>
            </div>
          </div>
        </div>

        {dimMode === '3d' && surface3D ? (
          <ScientificPlot3D data={surface3D} heightClass="h-[330px] sm:h-[410px] xl:h-[460px]" />
        ) : (
        <div className="relative w-full h-[330px] sm:h-[410px] xl:h-[460px] p-2 bg-white">
          <canvas
            ref={canvasRef}
            onMouseMove={(e) => updateHover(e.clientX, e.currentTarget.getBoundingClientRect())}
            onTouchMove={(e) => {
              if (e.touches[0]) updateHover(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
            }}
            onMouseLeave={() => setHoverInfo(null)}
            className="w-full h-full block cursor-crosshair"
          />
          {hoverInfo && (
            <div className="pointer-events-none absolute top-3.5 right-4 rounded bg-white/95 border border-stone-200 px-2.5 py-1 text-[11px] font-mono text-slate-800 shadow-xs">
              {hoverInfo}
            </div>
          )}
        </div>
        )}

        <div className="px-4 py-2 border-t border-stone-100 bg-stone-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          {dimMode === '3d' ? (
            <span className="text-slate-600">
              {viewMode === 'spacing'
                ? '3D Surface: GUE P(s) across matrix size N = 10..40 • Dark front curve: live Riemann zeros'
                : viewMode === 'pair-correlation'
                ? '3D Surface: GUE Pair Correlation R₂(u) across N = 10..40 • Dark front curve: live Riemann zeros'
                : '3D Surface: Eigenvalue density ρ(λ) across N = 10..40 • Dark front curve: Wigner Semicircle'}
            </span>
          ) : (
          <div className="flex flex-wrap items-center gap-4">
            {showRiemann && (viewMode !== 'pair-correlation' || hasRichRiemannSample) && (
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-slate-800" /> Riemann Zeros
              </span>
            )}
            {showGue && (
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-teal-600" /> Live GUE Jacobi
              </span>
            )}
            {showTheory && (
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 bg-blue-600" />
                {viewMode === 'spacing'
                  ? 'GUE Wigner Surmise'
                  : viewMode === 'pair-correlation'
                  ? '1 − (sin πu / πu)²'
                  : 'Wigner Semicircle'}
              </span>
            )}
            {showPoisson && viewMode !== 'spectrum' && (
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 border-t border-dashed border-rose-600" /> Poisson
              </span>
            )}
          </div>
          )}
          <span className="font-mono text-slate-500">
            {viewMode === 'spacing'
              ? `L²(ζ,GUE)=${riemannHist.l2VsGue.toFixed(3)} vs L²(ζ,Pois)=${riemannHist.l2VsPoisson.toFixed(3)}`
              : viewMode === 'pair-correlation'
              ? r2NearZeroAvg !== null
                ? `Mean ζ R₂(u<0.3) = ${r2NearZeroAvg} (repulsion)`
                : 'Need ≥40 zeros for ζ R₂(u)'
              : `Mean ⟨s⟩: ζ=${riemannUnfolded.rawMeanSpacing.toFixed(3)} / GUE=${gueStats.meanSpacing.toFixed(3)}`}
          </span>
        </div>
      </section>

      <aside className="rounded-lg border border-stone-200 bg-white flex flex-col min-w-0 overflow-hidden">
        <div className="p-3.5 border-b border-stone-200 bg-stone-50/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-1.5">
              <Sliders className="h-4 w-4 text-blue-600" />
              GUE &amp; Chaos Controls
            </h3>
            <span className="text-[11px] font-mono text-slate-500">{zeros.length} zeros</span>
          </div>

          {zeros.length < 180 && (
            <button
              type="button"
              disabled={isComputing}
              onClick={() => runHunt(10, 600)}
              className="w-full py-1.5 px-2.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              {isComputing ? 'Hunting Zeros…' : 'Hunt [10–600] (~360 zeros) for Tight Stats'}
            </button>
          )}
          <button
            type="button"
            disabled={isComputing}
            onClick={() => runHunt(1000, 2200)}
            className="w-full py-1.5 px-2.5 rounded-md bg-stone-100 hover:bg-stone-200 disabled:opacity-50 text-slate-800 border border-stone-200 text-[11px] font-semibold transition-colors"
          >
            {isComputing ? 'Computing…' : 'High-Altitude Hunt [1000–2200] (~1,020 zeros)'}
          </button>
        </div>

        <div className="p-3.5 space-y-4 text-xs">
          <label className="block space-y-1.5">
            <div className="flex justify-between font-medium text-slate-700">
              <span>Hermitian Matrix Size (N×N)</span>
              <span className="font-mono text-slate-900">
                {matrixSize}×{matrixSize}
              </span>
            </div>
            <input
              type="range"
              min={14}
              max={48}
              step={2}
              value={matrixSize}
              onChange={(e) => setMatrixSize(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between font-medium text-slate-700">
              <span>GUE Ensemble Matrices</span>
              <span className="font-mono text-slate-900">{sampleCount}</span>
            </div>
            <input
              type="range"
              min={1}
              max={24}
              step={1}
              value={sampleCount}
              onChange={(e) => setSampleCount(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
          </label>

          <button
            type="button"
            onClick={() => setGueSeed((s) => s + 17)}
            className="w-full py-1.5 px-3 rounded-md bg-teal-600 hover:bg-teal-700 text-white font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Resample GUE Jacobi Ensemble ({gueStats.computeMs.toFixed(1)} ms)
          </button>

          <div className="space-y-1.5 pt-1 border-t border-stone-100">
            <div className="font-semibold text-slate-700 flex items-center gap-1.5">
              <Dices className="h-3.5 w-3.5 text-slate-500" />
              Curve Overlays
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {[
                ['Riemann Zeros', showRiemann, setShowRiemann],
                ['Live GUE Jacobi', showGue, setShowGue],
                ['GUE Theory', showTheory, setShowTheory],
                ['Poisson', showPoisson, setShowPoisson],
              ].map(([label, val, setter]) => (
                <label
                  key={label as string}
                  className="flex items-center gap-1.5 px-2 py-1 rounded border border-stone-200 bg-stone-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={val as boolean}
                    onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>{label as string}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-md border border-stone-200 bg-stone-50 p-2.5 space-y-1 text-[11px] font-mono">
            <div className="flex justify-between text-slate-700">
              <span>Unfolded ⟨s⟩ (ζ / GUE):</span>
              <span>
                {riemannUnfolded.rawMeanSpacing.toFixed(3)} / {gueStats.meanSpacing.toFixed(3)}
              </span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>Small gaps (s &lt; 0.25):</span>
              <span className="text-teal-700 font-semibold">{smallGapFrac.toFixed(1)}% (Pois: 22.1%)</span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>L² vs Wigner / Poisson:</span>
              <span>
                {riemannHist.l2VsGue.toFixed(3)} / {riemannHist.l2VsPoisson.toFixed(3)}
              </span>
            </div>
          </div>

          <div className="rounded-md border border-stone-200 bg-stone-50/70 p-2.5 text-[11px] text-slate-600 leading-relaxed space-y-1">
            <div className="font-semibold text-slate-800">Theorem vs. Conjecture</div>
            <p>
              <strong>Theorem (Wigner / Dyson):</strong> Hermitian GUE matrix eigenvalues obey the semicircle law and quadratic level repulsion P(s) ~ s².
            </p>
            <p>
              <strong>Conjecture (Montgomery–Odlyzko):</strong> Unfolded Riemann zeros match GUE spacing statistics numerically, though a Hermitian Hilbert–Pólya operator remains unproven.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}