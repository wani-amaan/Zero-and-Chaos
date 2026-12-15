import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Brain,
  CheckCircle2,
  RefreshCw,
  ScatterChart,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import {
  runChaosKMeans,
  runIsolationForest,
  trainAndValidateZeroMlp,
} from '../math/aiValidation';
import { useZetaStore } from '../store/useZetaStore';
import { getAdaptiveDpr } from '../utils/devicePerf';
import { ScientificNumber } from './ScientificNumber';
import { ScientificPlot3D, type ScatterPlot3DData } from './ScientificPlot3D';

type AiViewMode = 'mlp' | 'anomalies' | 'kmeans';

export function AILab() {
  const { huntResult, runHunt, isComputing } = useZetaStore();
  const zeros = huntResult?.zeros ?? [];

  const [viewMode, setViewMode] = useState<AiViewMode>('mlp');
  const [dimMode, setDimMode] = useState<'2d' | '3d'>('2d');
  const [epochs, setEpochs] = useState(100);
  const [treeCount, setTreeCount] = useState(64);
  const [seed, setSeed] = useState(2025);
  const [showAllSamples, setShowAllSamples] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);

  const mlpResult = useMemo(
    () => trainAndValidateZeroMlp(zeros, epochs, seed),
    [zeros, epochs, seed]
  );

  const isoResult = useMemo(
    () => runIsolationForest(zeros, treeCount, seed + 17),
    [zeros, treeCount, seed]
  );

  const kmeansResult = useMemo(
    () => runChaosKMeans(zeros, seed + 41),
    [zeros, seed]
  );

  const topAnomalies = useMemo(
    () => [...isoResult.items].sort((a, b) => b.anomalyScore - a.anomalyScore).slice(0, 10),
    [isoResult.items]
  );

  const kmeansSummary = useMemo(() => {
    const groups: Array<{ source: 'riemann' | 'gue' | 'poisson'; name: string; refRatio: string }> = [
      { source: 'riemann', name: 'Riemann Zeros (Live)', refRatio: '—' },
      { source: 'gue', name: 'GUE Random Matrices', refRatio: '0.603' },
      { source: 'poisson', name: 'Poisson Independent', refRatio: '0.386' },
    ];
    return groups.map((g) => {
      const pts = kmeansResult.points.filter((p) => p.source === g.source);
      const count = pts.length;
      const avg = (fn: (p: (typeof pts)[number]) => number) =>
        count > 0 ? pts.reduce((a, p) => a + fn(p), 0) / count : 0;
      const guePct =
        count > 0
          ? (pts.filter((p) => p.clusterId === kmeansResult.gueClusterId).length / count) * 100
          : 0;
      return {
        ...g,
        count,
        meanRatio: avg((p) => p.meanRatio),
        spacingStd: avg((p) => p.spacingStd),
        smallGapPct: avg((p) => p.smallGapFrac) * 100,
        lag1Corr: avg((p) => p.lag1Corr),
        guePct,
      };
    });
  }, [kmeansResult]);

  const scatter3D = useMemo<ScatterPlot3DData | null>(() => {
    if (dimMode !== '3d') return null;

    if (viewMode === 'mlp') {
      return {
        kind: 'scatter',
        points: mlpResult.samples.map((s) => ({
          x: s.trueGamma,
          y: s.smoothError,
          z: s.predError,
          color: s.predError <= s.smoothError ? '#2563EB' : '#D97706',
          stroke: '#0F172A',
          size: 4.5,
          label: `Zero #${s.seqIndex}`,
        })),
        xLabel: 'Zero Height γ',
        yLabel: 'Smooth Error',
        zLabel: 'MLP Error Δγ',
        dropLines: true,
      };
    }

    if (viewMode === 'anomalies') {
      return {
        kind: 'scatter',
        points: isoResult.items.map((it) => ({
          x: it.unfoldedGap,
          y: Math.min(4.0, it.midZetaMag),
          z: it.anomalyScore,
          color: it.isFlagged
            ? it.kind === 'compressed-pair'
              ? '#E11D48'
              : '#D97706'
            : 'rgba(15, 23, 42, 0.45)',
          size: it.isFlagged ? 4.6 : 2.6,
          label: `Pair #${it.pairIndex + 1} (${it.kind})`,
        })),
        xLabel: 'Spacing Gap s',
        yLabel: 'Mid |ζ(½+it)|',
        zLabel: 'Anomaly Score',
        zRange: [0.35, 0.85],
        thresholdPlaneZ: isoResult.threshold,
        dropLines: false,
      };
    }

    const centroids = [0, 1]
      .map((cId) => {
        const grp = kmeansResult.points.filter((p) => p.clusterId === cId);
        if (grp.length === 0) return null;
        return {
          x: grp.reduce((a, p) => a + p.meanRatio, 0) / grp.length,
          y: grp.reduce((a, p) => a + p.spacingStd, 0) / grp.length,
          z: grp.reduce((a, p) => a + p.lag1Corr, 0) / grp.length,
          color: cId === kmeansResult.gueClusterId ? '#0D9488' : '#E11D48',
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);

    return {
      kind: 'scatter',
      points: kmeansResult.points.map((p) => ({
        x: p.meanRatio,
        y: p.spacingStd,
        z: p.lag1Corr,
        color: p.source === 'poisson' ? '#E11D48' : p.source === 'gue' ? '#0D9488' : '#0F172A',
        stroke: p.source === 'riemann' ? '#F59E0B' : undefined,
        shape: p.source === 'poisson' ? 'square' : p.source === 'riemann' ? 'diamond' : 'circle',
        size: p.source === 'riemann' ? 4.8 : 3.8,
        label: p.id,
      })),
      centroids,
      xLabel: 'Ratio ⟨r̃⟩',
      yLabel: 'Std Dev σ',
      zLabel: 'Lag-1 Corr ρ₁',
      dropLines: true,
    };
  }, [dimMode, viewMode, mlpResult.samples, isoResult, kmeansResult]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || dimMode !== '2d') return;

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

      const padLeft = 56 * dpr;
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

      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 1 * dpr;
      for (let i = 1; i <= 4; i++) {
        const gy = padTop + (plotH * i) / 4;
        ctx.beginPath();
        ctx.moveTo(padLeft, gy);
        ctx.lineTo(padLeft + plotW, gy);
        ctx.stroke();
      }

      if (viewMode === 'mlp') {
        const hist = mlpResult.lossHistory;
        if (hist.length < 2) {
          ctx.fillStyle = '#64748B';
          ctx.font = `${12 * dpr}px "Inter", sans-serif`;
          ctx.fillText('Hunt at least 12 zeros to train and validate the MLP.', padLeft, padTop + 30 * dpr);
          return;
        }

        const maxEp = hist[hist.length - 1].epoch;
        let maxLoss = 0.25;
        for (const h of hist) maxLoss = Math.max(maxLoss, h.trainRmse, h.smoothRmse);
        maxLoss *= 1.1;

        const toX = (ep: number) => padLeft + (ep / Math.max(1, maxEp)) * plotW;
        const toY = (v: number) => padTop + plotH - (v / maxLoss) * plotH;

        ctx.save();
        ctx.setLineDash([5 * dpr, 4 * dpr]);
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.6 * dpr;
        ctx.beginPath();
        ctx.moveTo(toX(hist[0].epoch), toY(hist[0].smoothRmse));
        ctx.lineTo(toX(maxEp), toY(hist[hist.length - 1].smoothRmse));
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2.2 * dpr;
        ctx.beginPath();
        hist.forEach((h, idx) => {
          const px = toX(h.epoch);
          const py = toY(h.trainRmse);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();

        ctx.fillStyle = '#64748B';
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(maxLoss.toFixed(2), 10 * dpr, padTop + 10 * dpr);
        ctx.fillText('0.00', 12 * dpr, padTop + plotH);
        for (let i = 0; i <= 4; i++) {
          const epVal = Math.round((maxEp * i) / 4);
          ctx.fillText(`ep=${epVal}`, toX(epVal) - 14 * dpr, height - 20 * dpr);
        }
        drawAxisLabels('Training Error RMSE (Δγ)', 'Adam Optimization Epoch');
        return;
      }

      if (viewMode === 'anomalies') {
        const items = isoResult.items;
        if (items.length === 0) return;

        const minG = items[0].gammaLeft;
        const maxG = Math.max(minG + 1, items[items.length - 1].gammaRight);
        const toX = (g: number) => padLeft + ((g - minG) / (maxG - minG)) * plotW;
        const toY = (s: number) => padTop + plotH - (Math.min(1, s) / 1.0) * plotH;

        ctx.save();
        ctx.setLineDash([5 * dpr, 4 * dpr]);
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 1.4 * dpr;
        ctx.beginPath();
        ctx.moveTo(padLeft, toY(isoResult.threshold));
        ctx.lineTo(padLeft + plotW, toY(isoResult.threshold));
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#B45309';
        ctx.font = `600 ${9.5 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `Outlier Threshold = ${isoResult.threshold.toFixed(2)}`,
          padLeft + 6 * dpr,
          toY(isoResult.threshold) - 5 * dpr
        );

        for (const item of items) {
          const px = toX(0.5 * (item.gammaLeft + item.gammaRight));
          const py = toY(item.anomalyScore);
          ctx.fillStyle = item.isFlagged
            ? item.kind === 'compressed-pair'
              ? '#E11D48'
              : '#D97706'
            : 'rgba(15, 23, 42, 0.35)';
          ctx.beginPath();
          ctx.arc(px, py, (item.isFlagged ? 4.4 : 2.5) * dpr, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = '#64748B';
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText('1.00', 12 * dpr, padTop + 10 * dpr);
        ctx.fillText(isoResult.threshold.toFixed(2), 12 * dpr, toY(isoResult.threshold) + 3 * dpr);
        ctx.fillText('0.00', 12 * dpr, padTop + plotH);
        for (let i = 0; i <= 4; i++) {
          const gVal = minG + ((maxG - minG) * i) / 4;
          ctx.fillText(`t=${gVal.toFixed(0)}`, toX(gVal) - 14 * dpr, height - 20 * dpr);
        }
        drawAxisLabels('Isolation Anomaly Score', 'Critical-Line Height t');
        return;
      }

      const pts = kmeansResult.points;
      const minX = 0.25;
      const maxX = 0.72;
      const minY = 0.22;
      const maxY = 1.25;
      const toX = (r: number) => padLeft + ((r - minX) / (maxX - minX)) * plotW;
      const toY = (std: number) => padTop + plotH - ((std - minY) / (maxY - minY)) * plotH;

      ctx.save();
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.strokeStyle = 'rgba(13, 148, 136, 0.45)';
      ctx.beginPath();
      ctx.moveTo(toX(0.603), padTop);
      ctx.lineTo(toX(0.603), padTop + plotH);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.45)';
      ctx.beginPath();
      ctx.moveTo(toX(0.386), padTop);
      ctx.lineTo(toX(0.386), padTop + plotH);
      ctx.stroke();
      ctx.restore();

      for (const cId of [0, 1] as const) {
        const group = pts.filter((p) => p.clusterId === cId);
        if (group.length === 0) continue;
        const mx = group.reduce((acc, p) => acc + p.meanRatio, 0) / group.length;
        const my = group.reduce((acc, p) => acc + p.spacingStd, 0) / group.length;
        const cx = toX(mx);
        const cy = toY(my);
        const isGueC = cId === kmeansResult.gueClusterId;
        ctx.beginPath();
        ctx.arc(cx, cy, 18 * dpr, 0, Math.PI * 2);
        ctx.strokeStyle = isGueC ? 'rgba(13, 148, 136, 0.45)' : 'rgba(225, 29, 72, 0.45)';
        ctx.lineWidth = 1.6 * dpr;
        ctx.stroke();
      }

      for (const p of pts) {
        const px = toX(Math.max(minX, Math.min(maxX, p.meanRatio)));
        const py = toY(Math.max(minY, Math.min(maxY, p.spacingStd)));

        if (p.source === 'poisson') {
          ctx.fillStyle = 'rgba(225, 29, 72, 0.78)';
          ctx.fillRect(px - 3.5 * dpr, py - 3.5 * dpr, 7 * dpr, 7 * dpr);
        } else if (p.source === 'gue') {
          ctx.fillStyle = 'rgba(13, 148, 136, 0.78)';
          ctx.beginPath();
          ctx.arc(px, py, 4.2 * dpr, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 1.6 * dpr;
          ctx.beginPath();
          ctx.moveTo(px, py - 5.5 * dpr);
          ctx.lineTo(px + 5.5 * dpr, py);
          ctx.lineTo(px, py + 5.5 * dpr);
          ctx.lineTo(px - 5.5 * dpr, py);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.fillStyle = '#64748B';
      ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillText(`σ=${maxY.toFixed(1)}`, 8 * dpr, padTop + 10 * dpr);
      ctx.fillText(`σ=${minY.toFixed(1)}`, 8 * dpr, padTop + plotH);
      for (const rv of [0.3, 0.39, 0.5, 0.6, 0.7]) {
        ctx.fillText(`${rv.toFixed(2)}`, toX(rv) - 12 * dpr, height - 20 * dpr);
      }
      drawAxisLabels(
        'Spacing Std Dev σ',
        'Adjacent Spacing Ratio ⟨r̃⟩  (Poisson ≈ 0.39  |  GUE ≈ 0.60)'
      );
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [dimMode, viewMode, mlpResult, isoResult, kmeansResult]);

  const updateHover = (clientX: number, rect: DOMRect) => {
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - 56) / Math.max(1, rect.width - 78)));

    if (viewMode === 'mlp' && mlpResult.lossHistory.length > 0) {
      const idx = Math.min(
        mlpResult.lossHistory.length - 1,
        Math.round(frac * (mlpResult.lossHistory.length - 1))
      );
      const h = mlpResult.lossHistory[idx];
      setHoverInfo(
        `Epoch ${h.epoch} • Train RMSE: ${h.trainRmse.toFixed(3)} • Smooth baseline: ${h.smoothRmse.toFixed(3)}`
      );
      return;
    }

    if (viewMode === 'anomalies' && isoResult.items.length > 0) {
      const idx = Math.min(isoResult.items.length - 1, Math.round(frac * (isoResult.items.length - 1)));
      const it = isoResult.items[idx];
      setHoverInfo(
        `[${it.gammaLeft.toFixed(2)}, ${it.gammaRight.toFixed(2)}] • Gap s = ${it.unfoldedGap.toFixed(2)} • Score = ${it.anomalyScore.toFixed(2)}`
      );
      return;
    }

    if (viewMode === 'kmeans') {
      setHoverInfo(
        `Mean ⟨r̃⟩ — Zeta: ${kmeansResult.riemannMeanRatio.toFixed(3)} • GUE: ${kmeansResult.gueMeanRatio.toFixed(3)} • Poisson: ${kmeansResult.poissonMeanRatio.toFixed(3)}`
      );
    }
  };

  const visibleMlpSamples = showAllSamples ? mlpResult.samples : mlpResult.samples.slice(0, 8);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_350px] gap-4 items-start">
      <div className="space-y-4 min-w-0">
        <section className="rounded-lg border border-stone-200 bg-white overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {viewMode === 'mlp'
                  ? 'Residual Neural Predictor & Exact Zero Verification'
                  : viewMode === 'anomalies'
                  ? 'Isolation Forest Spectral Spacing Anomalies'
                  : 'Unsupervised K-Means Quantum Chaos Classification'}
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                {viewMode === 'mlp'
                  ? zeros.length < 40
                    ? `Trained on ${mlpResult.trainCount} zeros and tested on ${mlpResult.testCount} held-out zeros — hunt a wider range for richer generalization.`
                    : `Trained on ${mlpResult.trainCount} zeros and tested on ${mlpResult.testCount} held-out zeros; every guess is verified with Hardy Z(t) and Brent root-finding.`
                  : viewMode === 'anomalies'
                  ? `Scored ${isoResult.items.length} consecutive spacings across ${treeCount} random isolation trees, flagging ${isoResult.flaggedCount} statistical outliers.`
                  : `Clustered ${kmeansResult.points.length} spectral windows without labels by spacing ratio ⟨r̃⟩ and standard deviation (${(kmeansResult.clusterPurity * 100).toFixed(0)}% GUE vs. Poisson purity).`}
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
                  onClick={() => setViewMode('mlp')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                    viewMode === 'mlp' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Brain className="h-3.5 w-3.5 text-blue-600" />
                  MLP Predictor
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('anomalies')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                    viewMode === 'anomalies'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                  Anomaly Forest
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('kmeans')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                    viewMode === 'kmeans' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ScatterChart className="h-3.5 w-3.5 text-teal-600" />
                  Chaos K-Means
                </button>
              </div>
            </div>
          </div>

          {dimMode === '3d' && scatter3D ? (
            <ScientificPlot3D data={scatter3D} heightClass="h-[310px] sm:h-[360px]" />
          ) : (
            <div className="relative w-full h-[310px] sm:h-[360px] p-2 bg-white">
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
                {viewMode === 'mlp'
                  ? '3D Points: Zero Height γ × Smooth Error × MLP Error Δγ (blue = beats smooth baseline)'
                  : viewMode === 'anomalies'
                  ? '3D Points: Gap s × Midpoint |ζ(½+it)| × Score (amber plane = outlier threshold)'
                  : '3D Feature Space: Ratio ⟨r̃⟩ × Std Dev σ × Lag-1 Correlation ρ₁'}
              </span>
            ) : viewMode === 'mlp' ? (
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-4 bg-blue-600" /> Adam MLP Train RMSE
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-4 border-t border-dashed border-slate-400" /> Smooth Asymptotic Baseline
                </span>
              </div>
            ) : viewMode === 'anomalies' ? (
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-rose-600" /> Compressed Pair
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-600" /> Wide Void / Threshold (0.60)
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rotate-45 bg-slate-900 border border-amber-500" /> Riemann Zeros
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-teal-600" /> GUE Matrices
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-xs bg-rose-600" /> Poisson
                </span>
              </div>
            )}
            <span className="font-mono tabular-nums text-slate-600">
              {viewMode === 'mlp'
                ? `Held-out RMSE: ${mlpResult.testRmseMlp.toFixed(3)} vs. Smooth ${mlpResult.testRmseSmooth.toFixed(3)}`
                : viewMode === 'anomalies'
                ? `${isoResult.flaggedCount} flagged out of ${isoResult.items.length} spacings`
                : `${kmeansResult.riemannAssignedGuePct.toFixed(0)}% of Zeta windows matched GUE`}
            </span>
          </div>
        </section>

        {viewMode === 'mlp' && mlpResult.samples.length > 0 && (
          <section className="rounded-lg border border-stone-200 bg-white overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-200 bg-stone-50/70 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Held-Out Predictions vs. Exact Hardy Z(t) &amp; Brent Verification
              </h3>
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono tabular-nums text-emerald-700 font-medium">
                  {mlpResult.verifiedCount} of {mlpResult.samples.length} verified (|ζ| &lt; 5 × 10⁻⁵)
                </span>
                {mlpResult.samples.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSamples((v) => !v)}
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    {showAllSamples ? 'Show top 8' : `Show all ${mlpResult.samples.length}`}
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 text-[11px] font-semibold text-slate-600 border-b border-stone-200">
                  <tr>
                    <th className="px-3 py-2">#Zero</th>
                    <th className="px-3 py-2 text-right">
                      ML Guess (γ<sub>pred</sub>)
                    </th>
                    <th className="px-3 py-2 text-right">
                      |ζ(½ + iγ<sub>pred</sub>)|
                    </th>
                    <th className="px-3 py-2 text-right">Verified Zero (γ)</th>
                    <th className="px-3 py-2 text-right">|ζ(½ + iγ)|</th>
                    <th className="px-3 py-2 text-right">Error (|Δγ|)</th>
                    <th className="px-3 py-2 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 font-mono text-[11.5px] tabular-nums">
                  {visibleMlpSamples.map((s) => (
                    <tr key={s.seqIndex} className="hover:bg-stone-50/80">
                      <td className="px-3 py-2 text-slate-700 font-medium">#{s.seqIndex}</td>
                      <td className="px-3 py-2 text-right text-blue-700">{s.predGamma.toFixed(5)}</td>
                      <td className="px-3 py-2 text-right text-amber-700">
                        <ScientificNumber value={s.predZetaMag} decimals={2} />
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900">
                        {s.verifiedGamma !== null ? s.verifiedGamma.toFixed(8) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right text-emerald-700">
                        <ScientificNumber value={s.verifiedZetaMag} decimals={1} />
                      </td>
                      <td className="px-3 py-2 text-right text-slate-600">{s.predError.toFixed(4)}</td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-sans font-semibold ${
                            s.passedVerification
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {s.passedVerification ? 'Verified' : 'Unverified'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {viewMode === 'anomalies' && topAnomalies.length > 0 && (
          <section className="rounded-lg border border-stone-200 bg-white overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-200 bg-stone-50/70 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                Top Spectral Spacing Outliers (Isolation Forest)
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-600">
                Showing top {topAnomalies.length} of {isoResult.items.length} spacings
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 text-[11px] font-semibold text-slate-600 border-b border-stone-200">
                  <tr>
                    <th className="px-3 py-2">Pair</th>
                    <th className="px-3 py-2 text-right">Left Zero γ<sub>i</sub></th>
                    <th className="px-3 py-2 text-right">Right Zero γ<sub>i+1</sub></th>
                    <th className="px-3 py-2 text-right">Unfolded Gap s</th>
                    <th className="px-3 py-2 text-right">Midpoint |ζ|</th>
                    <th className="px-3 py-2 text-right">Score</th>
                    <th className="px-3 py-2 text-center">Class</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 font-mono text-[11.5px] tabular-nums">
                  {topAnomalies.map((it) => (
                    <tr key={it.pairIndex} className="hover:bg-stone-50/80">
                      <td className="px-3 py-2 text-slate-700 font-medium">#{it.pairIndex + 1}</td>
                      <td className="px-3 py-2 text-right text-slate-800">{it.gammaLeft.toFixed(4)}</td>
                      <td className="px-3 py-2 text-right text-slate-800">{it.gammaRight.toFixed(4)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900">
                        {it.unfoldedGap.toFixed(3)}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-700">
                        <ScientificNumber value={it.midZetaMag} decimals={2} />
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900">
                        {it.anomalyScore.toFixed(3)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-sans font-semibold ${
                            it.kind === 'compressed-pair'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : it.kind === 'wide-void'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-stone-100 text-slate-600 border border-stone-200'
                          }`}
                        >
                          {it.kind === 'compressed-pair'
                            ? 'Compressed Pair'
                            : it.kind === 'wide-void'
                            ? 'Wide Void'
                            : 'Normal'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {viewMode === 'kmeans' && kmeansSummary.length > 0 && (
          <section className="rounded-lg border border-stone-200 bg-white overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-200 bg-stone-50/70 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <ScatterChart className="h-4 w-4 text-teal-600" />
                Ensemble Statistical Signature (Unsupervised 4D Features)
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-teal-700 font-medium">
                Synthetic purity: {(kmeansResult.clusterPurity * 100).toFixed(1)}%
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 text-[11px] font-semibold text-slate-600 border-b border-stone-200">
                  <tr>
                    <th className="px-3 py-2">Spectral Ensemble</th>
                    <th className="px-3 py-2 text-right">Windows</th>
                    <th className="px-3 py-2 text-right">Mean ⟨r̃⟩</th>
                    <th className="px-3 py-2 text-right">Theory ⟨r̃⟩</th>
                    <th className="px-3 py-2 text-right">Std Dev σ</th>
                    <th className="px-3 py-2 text-right">Small Gaps</th>
                    <th className="px-3 py-2 text-right">Lag-1 ρ₁</th>
                    <th className="px-3 py-2 text-right">GUE Cluster</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 font-mono text-[11.5px] tabular-nums">
                  {kmeansSummary.map((row) => (
                    <tr key={row.source} className="hover:bg-stone-50/80">
                      <td className="px-3 py-2 font-sans font-semibold text-slate-800">{row.name}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{row.count}</td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900">
                        {row.meanRatio.toFixed(3)}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-500">{row.refRatio}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{row.spacingStd.toFixed(3)}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{row.smallGapPct.toFixed(1)}%</td>
                      <td className="px-3 py-2 text-right text-slate-700">{row.lag1Corr.toFixed(3)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-teal-700">
                        {row.guePct.toFixed(0)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      <aside className="rounded-lg border border-stone-200 bg-white flex flex-col min-w-0 w-full overflow-hidden">
        <div className="p-3.5 border-b border-stone-200 bg-stone-50/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-1.5">
              <Sliders className="h-4 w-4 text-blue-600 shrink-0" />
              <span>AI &amp; Validation Controls</span>
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
              {zeros.length} zeros
            </span>
          </div>

          {zeros.length < 180 && (
            <button
              type="button"
              disabled={isComputing}
              onClick={() => runHunt(10, 600)}
              className="w-full py-1.5 px-2.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              {isComputing ? 'Hunting Zeros…' : 'Hunt [10–600] (~360 zeros) for Training'}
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
              <span>MLP Training Epochs (Adam)</span>
              <span className="font-mono tabular-nums text-slate-900">{epochs}</span>
            </div>
            <input
              type="range"
              min={40}
              max={200}
              step={20}
              value={epochs}
              onChange={(e) => setEpochs(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between font-medium text-slate-700">
              <span>Isolation Forest Trees</span>
              <span className="font-mono tabular-nums text-slate-900">{treeCount}</span>
            </div>
            <input
              type="range"
              min={24}
              max={112}
              step={8}
              value={treeCount}
              onChange={(e) => setTreeCount(Number(e.target.value))}
              className="w-full accent-rose-600"
            />
          </label>

          <button
            type="button"
            onClick={() => setSeed((s) => s + 31)}
            className="w-full py-1.5 px-3 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retrain &amp; Re-Verify ({(mlpResult.computeMs + isoResult.computeMs + kmeansResult.computeMs).toFixed(0)} ms)
          </button>

          <div className="rounded-md border border-stone-200 bg-stone-50 p-3 space-y-2.5 text-[11px]">
            <div className="flex items-center justify-between gap-2 text-slate-700">
              <span className="font-medium">Held-Out Error (RMSE)</span>
              <span className="font-mono tabular-nums font-semibold text-blue-700">
                {mlpResult.testRmseMlp.toFixed(3)}{' '}
                <span className="text-slate-400 font-normal">vs</span>{' '}
                <span className="text-slate-600">{mlpResult.testRmseSmooth.toFixed(3)}</span>
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-slate-700">
              <span className="font-medium">Brent-Verified Zeros</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                {mlpResult.verifiedCount} / {mlpResult.samples.length} passed
              </span>
            </div>

            <div className="pt-2 border-t border-stone-200/80 space-y-1">
              <div className="font-medium text-slate-700">Mean Spacing Ratio ⟨r̃⟩</div>
              <div className="grid grid-cols-3 gap-1.5 text-center font-mono tabular-nums">
                <div className="rounded bg-white border border-stone-200 px-1.5 py-1">
                  <div className="text-[10px] font-sans text-slate-500">Riemann</div>
                  <div className="font-semibold text-slate-900">{kmeansResult.riemannMeanRatio.toFixed(2)}</div>
                </div>
                <div className="rounded bg-white border border-stone-200 px-1.5 py-1">
                  <div className="text-[10px] font-sans text-slate-500">GUE</div>
                  <div className="font-semibold text-teal-700">{kmeansResult.gueMeanRatio.toFixed(2)}</div>
                </div>
                <div className="rounded bg-white border border-stone-200 px-1.5 py-1">
                  <div className="text-[10px] font-sans text-slate-500">Poisson</div>
                  <div className="font-semibold text-rose-700">{kmeansResult.poissonMeanRatio.toFixed(2)}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-md border border-stone-200 bg-stone-50/70 p-3 text-[11px] text-slate-600 leading-relaxed space-y-1.5 break-words">
            <div className="font-semibold text-slate-800">ML Proposal vs. Mathematical Proof</div>
            <p>
              <strong>Empirical ML:</strong> The MLP, Isolation Forest, and K-Means learn spacing patterns directly from live hunted zeros and GUE matrices.
            </p>
            <p>
              <strong>Strict Verification:</strong> A predicted height γ<sub>pred</sub> is never accepted as a zero until Hardy Z(t) bracket sign-change + Brent refinement drives |ζ(½ + iγ)| below 5 × 10⁻⁵.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}