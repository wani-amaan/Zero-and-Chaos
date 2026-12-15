import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Box,
  AlertTriangle,
  AudioLines,
  Play,
  Sliders,
  Square,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { ZetaHarmonicSynth } from '../audio/zetaSynth';
import {
  buildPrimeTables,
  computeExplicitWave,
  computePrimeResonanceSpectrum,
} from '../math/explicitFormula';
import { useZetaStore } from '../store/useZetaStore';
import { getAdaptiveDpr } from '../utils/devicePerf';
import { ScientificPlot3D, type SurfacePlot3DData } from './ScientificPlot3D';

type PrimeViewMode = 'staircase' | 'error' | 'spectrum';

export function PrimeWaveLab() {
  const { huntResult, runHunt, isComputing, selectedZeroIndex } = useZetaStore();

  const zeros = huntResult?.zeros ?? [];
  const maxAvailableZeros = Math.max(1, zeros.length);

  const [viewMode, setViewMode] = useState<PrimeViewMode>('staircase');
  const [dimMode, setDimMode] = useState<'2d' | '3d'>('2d');
  const [xMax, setXMax] = useState(80);
  const [zeroCount, setZeroCount] = useState(Math.min(45, maxAvailableZeros));
  const [lanczosSmoothing, setLanczosSmoothing] = useState(false);
  const [breakRhEnabled, setBreakRhEnabled] = useState(false);
  const [brokenSigma, setBrokenSigma] = useState(0.82);

  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [volume, setVolume] = useState(0.18);
  const synthRef = useRef<ZetaHarmonicSynth | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);

  useEffect(() => {
    setZeroCount((prev) => {
      if (zeros.length === 0) return 0;
      if (prev <= 11 && zeros.length > 20) return Math.min(60, zeros.length);
      return Math.min(zeros.length, Math.max(1, prev));
    });
  }, [zeros.length]);

  useEffect(() => {
    const synth = new ZetaHarmonicSynth();
    synthRef.current = synth;
    return () => {
      synth.stop();
    };
  }, []);

  const brokenZeroIndex = useMemo(() => {
    if (zeros.length === 0) return 0;
    if (selectedZeroIndex !== null && selectedZeroIndex < Math.max(1, zeroCount)) {
      return selectedZeroIndex;
    }
    return 0;
  }, [zeros.length, selectedZeroIndex, zeroCount]);

  useEffect(() => {
    if (isAudioPlaying && synthRef.current) {
      synthRef.current.start(zeros, {
        count: zeroCount,
        volume,
        breakRhEnabled,
        brokenZeroIndex,
        brokenSigma,
      });
    }
  }, [isAudioPlaying, zeros, zeroCount, breakRhEnabled, brokenZeroIndex, brokenSigma, volume]);

  const toggleAudio = () => {
    if (!synthRef.current) return;
    if (isAudioPlaying) {
      synthRef.current.stop();
      setIsAudioPlaying(false);
    } else {
      synthRef.current.start(zeros, {
        count: zeroCount,
        volume,
        breakRhEnabled,
        brokenZeroIndex,
        brokenSigma,
      });
      setIsAudioPlaying(true);
    }
  };

  const primeTables = useMemo(() => buildPrimeTables(1200), []);

  const explicitWave = useMemo(
    () =>
      computeExplicitWave(primeTables, zeros, {
        xMin: 2.05,
        xMax,
        samples: 440,
        zeroCount,
        breakRhEnabled,
        brokenZeroIndex,
        brokenSigma,
        lanczosSmoothing,
      }),
    [primeTables, zeros, xMax, zeroCount, breakRhEnabled, brokenZeroIndex, brokenSigma, lanczosSmoothing]
  );

  const spectrumRange = useMemo(() => {
    if (zeros.length === 0) return { min: 10, max: 55 };
    const wMin = Math.max(5, Math.floor(zeros[0].gamma - 4));
    const wMax = Math.min(wMin + 65, Math.ceil((zeros[Math.min(zeros.length - 1, 24)]?.gamma ?? wMin + 45) + 4));
    return { min: wMin, max: Math.max(wMin + 20, wMax) };
  }, [zeros]);

  const spectrumPoints = useMemo(() => {
    if (viewMode !== 'spectrum') return [];
    return computePrimeResonanceSpectrum(primeTables, spectrumRange.min, spectrumRange.max, 360, 1000);
  }, [viewMode, primeTables, spectrumRange]);

  const primeCountUpToXMax = primeTables.pi[Math.min(primeTables.maxN, Math.floor(xMax))] ?? 0;

  const surface3D = useMemo<SurfacePlot3DData | null>(() => {
    if (dimMode !== '3d') return null;

    if (viewMode === 'staircase') {
      const maxK = Math.max(2, zeroCount);
      const ySteps = Math.min(18, Math.max(4, maxK));
      const ys: number[] = [];
      for (let i = 0; i < ySteps; i++) {
        ys.push(Math.max(1, Math.round(1 + (i / (ySteps - 1)) * (maxK - 1))));
      }
      let xs: number[] = [];
      const zs: number[][] = [];
      for (const kVal of ys) {
        const res = computeExplicitWave(primeTables, zeros, {
          xMin: 2.05,
          xMax,
          samples: 80,
          zeroCount: kVal,
          breakRhEnabled: false,
          brokenZeroIndex: 0,
          brokenSigma: 0.5,
          lanczosSmoothing,
        });
        const sampled = res.points.filter((_, idx) => idx % 2 === 0);
        if (xs.length === 0) xs = sampled.map((p) => p.x);
        zs.push(sampled.map((p) => p.psiExplicitRH));
      }
      return {
        kind: 'surface',
        xs,
        ys,
        zs,
        xLabel: 'Horizon x',
        yLabel: 'Zero Harmonics K',
        zLabel: 'Wave ψ_K(x)',
        colorPalette: 'teal',
      };
    }

    if (viewMode === 'error') {
      const sigmas: number[] = [];
      for (let i = 0; i <= 14; i++) sigmas.push(0.5 + (i / 14) * 0.44);
      let xs: number[] = [];
      const zs: number[][] = [];
      for (const sig of sigmas) {
        const res = computeExplicitWave(primeTables, zeros, {
          xMin: 2.05,
          xMax,
          samples: 80,
          zeroCount,
          breakRhEnabled: sig > 0.505,
          brokenZeroIndex,
          brokenSigma: sig,
          lanczosSmoothing,
        });
        const sampled = res.points.filter((_, idx) => idx % 2 === 0);
        if (xs.length === 0) xs = sampled.map((p) => p.x);
        zs.push(sampled.map((p) => (sig > 0.505 ? p.errBroken : p.errRH)));
      }
      return {
        kind: 'surface',
        xs,
        ys: sigmas,
        zs,
        xLabel: 'Horizon x',
        yLabel: 'Off-Line σ₁',
        zLabel: 'Prime Error',
        colorPalette: 'thermal',
      };
    }

    const cutoffs = [80, 140, 220, 340, 480, 640, 820, 1000];
    let xs: number[] = [];
    const zs: number[][] = [];
    for (const cap of cutoffs) {
      const spec = computePrimeResonanceSpectrum(primeTables, spectrumRange.min, spectrumRange.max, 56, cap);
      if (xs.length === 0) xs = spec.map((p) => p.omega);
      zs.push(spec.map((p) => p.power));
    }
    return {
      kind: 'surface',
      xs,
      ys: cutoffs,
      zs,
      xLabel: 'Frequency ω',
      yLabel: 'Prime Cutoff X',
      zLabel: 'Spectrum S(ω)',
      colorPalette: 'viridis',
    };
  }, [dimMode, viewMode, primeTables, zeros, xMax, zeroCount, brokenZeroIndex, lanczosSmoothing, spectrumRange]);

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

      if (viewMode === 'spectrum') {
        if (spectrumPoints.length < 2) return;
        const wMin = spectrumPoints[0].omega;
        const wMax = spectrumPoints[spectrumPoints.length - 1].omega;
        const maxPow = Math.max(4, ...spectrumPoints.map((p) => p.power)) * 1.1;

        const toX = (w: number) => padLeft + ((w - wMin) / Math.max(1e-6, wMax - wMin)) * plotW;
        const toY = (pw: number) => padTop + plotH - (pw / maxPow) * plotH;

        ctx.strokeStyle = '#F1F5F9';
        ctx.lineWidth = 1 * dpr;
        for (let i = 1; i <= 4; i++) {
          const gy = padTop + (plotH * i) / 4;
          ctx.beginPath();
          ctx.moveTo(padLeft, gy);
          ctx.lineTo(padLeft + plotW, gy);
          ctx.stroke();
        }

        ctx.save();
        ctx.setLineDash([4 * dpr, 4 * dpr]);
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.72)';
        ctx.lineWidth = 1.2 * dpr;
        for (const z of zeros) {
          if (z.gamma < wMin || z.gamma > wMax) continue;
          const zx = toX(z.gamma);
          ctx.beginPath();
          ctx.moveTo(zx, padTop);
          ctx.lineTo(zx, padTop + plotH);
          ctx.stroke();
        }
        ctx.restore();

        ctx.beginPath();
        ctx.moveTo(toX(spectrumPoints[0].omega), padTop + plotH);
        for (const p of spectrumPoints) {
          ctx.lineTo(toX(p.omega), toY(p.power));
        }
        ctx.lineTo(toX(spectrumPoints[spectrumPoints.length - 1].omega), padTop + plotH);
        ctx.closePath();
        ctx.fillStyle = 'rgba(13, 148, 136, 0.12)';
        ctx.fill();

        ctx.beginPath();
        spectrumPoints.forEach((p, idx) => {
          const x = toX(p.omega);
          const y = toY(p.power);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = '#0F766E';
        ctx.lineWidth = 1.9 * dpr;
        ctx.stroke();

        ctx.fillStyle = '#64748B';
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(maxPow.toFixed(1), 8 * dpr, padTop + 10 * dpr);
        ctx.fillText('0.0', 14 * dpr, padTop + plotH);
        for (let i = 0; i <= 4; i++) {
          const wVal = wMin + ((wMax - wMin) * i) / 4;
          ctx.fillText(`ω=${wVal.toFixed(0)}`, toX(wVal) - 14 * dpr, height - 20 * dpr);
        }
        drawAxisLabels('Prime Spectrum S(ω)', 'Oscillation Frequency ω');
        return;
      }

      const pts = explicitWave.points;
      if (pts.length < 2) return;
      const minX = pts[0].x;
      const maxX = pts[pts.length - 1].x;

      if (viewMode === 'staircase') {
        let minY = 0;
        let maxY = Math.max(10, xMax * 1.08);
        for (const p of pts) {
          if (p.psiTrue > maxY) maxY = p.psiTrue;
          if (p.psiExplicitRH > maxY) maxY = p.psiExplicitRH;
          if (breakRhEnabled && p.psiExplicitBroken > maxY) maxY = p.psiExplicitBroken;
          if (breakRhEnabled && p.psiExplicitBroken < minY) minY = p.psiExplicitBroken;
        }
        const padRange = (maxY - minY) * 0.08;
        minY -= padRange;
        maxY += padRange;

        const toX = (xv: number) => padLeft + ((xv - minX) / Math.max(1e-6, maxX - minX)) * plotW;
        const toY = (yv: number) => padTop + plotH - ((yv - minY) / Math.max(1e-6, maxY - minY)) * plotH;

        ctx.strokeStyle = '#F1F5F9';
        ctx.lineWidth = 1 * dpr;
        for (let i = 1; i <= 4; i++) {
          const gy = padTop + (plotH * i) / 4;
          ctx.beginPath();
          ctx.moveTo(padLeft, gy);
          ctx.lineTo(padLeft + plotW, gy);
          ctx.stroke();
        }

        ctx.save();
        ctx.setLineDash([4 * dpr, 4 * dpr]);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        ctx.moveTo(toX(minX), toY(minX));
        ctx.lineTo(toX(maxX), toY(maxX));
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        pts.forEach((p, idx) => {
          const px = toX(p.x);
          const py = toY(p.psiTrue);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.0 * dpr;
        ctx.stroke();

        if (breakRhEnabled) {
          ctx.beginPath();
          pts.forEach((p, idx) => {
            const px = toX(p.x);
            const py = toY(p.psiExplicitBroken);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.strokeStyle = '#E11D48';
          ctx.lineWidth = 1.8 * dpr;
          ctx.stroke();
        }

        ctx.beginPath();
        pts.forEach((p, idx) => {
          const px = toX(p.x);
          const py = toY(p.psiExplicitRH);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 1.75 * dpr;
        ctx.stroke();

        ctx.fillStyle = '#64748B';
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(maxY.toFixed(0), 10 * dpr, padTop + 10 * dpr);
        ctx.fillText(minY.toFixed(0), 10 * dpr, padTop + plotH);
        for (let i = 0; i <= 4; i++) {
          const xVal = minX + ((maxX - minX) * i) / 4;
          ctx.fillText(`x=${xVal.toFixed(0)}`, toX(xVal) - 12 * dpr, height - 20 * dpr);
        }
        drawAxisLabels('Chebyshev ψ(x)', 'Prime Horizon x');
        return;
      }

      let maxErrY = 2;
      for (const p of pts) {
        maxErrY = Math.max(maxErrY, p.errRH, p.rhBound);
        if (breakRhEnabled) maxErrY = Math.max(maxErrY, p.errBroken, p.brokenBound);
      }
      maxErrY *= 1.12;

      const toX = (xv: number) => padLeft + ((xv - minX) / Math.max(1e-6, maxX - minX)) * plotW;
      const toY = (yv: number) => padTop + plotH - (yv / maxErrY) * plotH;

      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 1 * dpr;
      for (let i = 1; i <= 4; i++) {
        const gy = padTop + (plotH * i) / 4;
        ctx.beginPath();
        ctx.moveTo(padLeft, gy);
        ctx.lineTo(padLeft + plotW, gy);
        ctx.stroke();
      }

      ctx.save();
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const px = toX(p.x);
        const py = toY(p.rhBound);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();

      if (breakRhEnabled) {
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const px = toX(p.x);
          const py = toY(p.errBroken);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = '#E11D48';
        ctx.lineWidth = 1.9 * dpr;
        ctx.stroke();
      }

      ctx.beginPath();
      pts.forEach((p, idx) => {
        const px = toX(p.x);
        const py = toY(p.errRH);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 1.8 * dpr;
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillText(maxErrY.toFixed(1), 8 * dpr, padTop + 10 * dpr);
      ctx.fillText('0.0', 14 * dpr, padTop + plotH);
      for (let i = 0; i <= 4; i++) {
        const xVal = minX + ((maxX - minX) * i) / 4;
        ctx.fillText(`x=${xVal.toFixed(0)}`, toX(xVal) - 12 * dpr, height - 20 * dpr);
      }
      drawAxisLabels('Absolute Error |ψ − ψₖ|', 'Prime Horizon x');
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [dimMode, viewMode, explicitWave, spectrumPoints, zeros, xMax, breakRhEnabled]);

  const updateHover = (clientX: number, rect: DOMRect) => {
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - 56) / Math.max(1, rect.width - 78)));

    if (viewMode === 'spectrum' && spectrumPoints.length > 0) {
      const idx = Math.min(spectrumPoints.length - 1, Math.round(frac * (spectrumPoints.length - 1)));
      const p = spectrumPoints[idx];
      setHoverInfo(`ω=${p.omega.toFixed(2)} • S(ω)=${p.power.toFixed(2)}`);
      return;
    }

    const pts = explicitWave.points;
    if (pts.length > 0) {
      const idx = Math.min(pts.length - 1, Math.round(frac * (pts.length - 1)));
      const p = pts[idx];
      setHoverInfo(
        `x=${p.x.toFixed(1)} • True=${p.psiTrue.toFixed(2)} • Wave=${p.psiExplicitRH.toFixed(2)}${
          breakRhEnabled ? ` • Broken=${p.psiExplicitBroken.toFixed(2)}` : ''
        }`
      );
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
      <section className="rounded-lg border border-stone-200 bg-white overflow-hidden flex flex-col min-w-0">
        <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {viewMode === 'staircase' ? (
                <>
                  Chebyshev Prime-Wave ψ<sub>K</sub>(x) Reconstruction
                </>
              ) : viewMode === 'error' ? (
                'Explicit Formula Residual & Break-RH Divergence'
              ) : (
                'Prime-Power Fourier Spectrum S(ω) → Zeros'
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {viewMode === 'staircase'
                ? `Reconstructing ψ(x) up to x=${xMax} (${primeCountUpToXMax} primes) from ${zeroCount} dynamically hunted zeros.`
                : viewMode === 'error'
                ? 'Comparing truncation error against von Koch’s RH bound O(√x ln²x) and an off-line zero perturbation.'
                : 'Computed purely from Sieve of Eratosthenes prime powers — spectral peaks emerge at Riemann zero heights.'}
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
                onClick={() => setViewMode('staircase')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                  viewMode === 'staircase' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Activity className="h-3.5 w-3.5 text-blue-600" />
                <span>
                  ψ<sub>K</sub>(x) Wave
                </span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('error')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                  viewMode === 'error' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5 text-rose-600" />
                Error &amp; Break-RH
              </button>
              <button
                type="button"
                onClick={() => setViewMode('spectrum')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                  viewMode === 'spectrum' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Zap className="h-3.5 w-3.5 text-teal-600" />
                Prime → Zeros
              </button>
            </div>
          </div>
        </div>

        {dimMode === '3d' && surface3D ? (
          <ScientificPlot3D data={surface3D} heightClass="h-[320px] sm:h-[410px] xl:h-[460px]" />
        ) : (
          <div className="relative w-full h-[320px] sm:h-[410px] xl:h-[460px] p-2 bg-white">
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
              {viewMode === 'staircase'
                ? `3D Surface: Explicit prime-wave ψ_K(x) evolving across K = 1..${zeroCount} zeros`
                : viewMode === 'error'
                ? '3D Surface: Prime error |ψ − ψ_K| across off-line perturbation σ₁ ∈ [0.50, 0.94]'
                : '3D Surface: Prime Fourier spectrum S(ω) sharpened across cutoff X = 80..1000'}
            </span>
          ) : viewMode === 'spectrum' ? (
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 bg-teal-700" /> Prime Spectrum S(ω)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-0 border-l border-dashed border-amber-600" /> Hunted Zeros{' '}
                <span>
                  γ<sub>k</sub>
                </span>
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              {viewMode === 'staircase' ? (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-0.5 w-4 bg-slate-900" /> True ψ(x) (Sieve)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-0.5 w-4 bg-blue-600" />{' '}
                    <span>
                      Explicit ψ<sub>K</sub>(x) (σ=0.5)
                    </span>
                  </span>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-0.5 w-4 bg-blue-600" />{' '}
                    <span>
                      |ψ − ψ<sub>K</sub>| (RH)
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-0.5 w-4 border-t border-dashed border-amber-600" /> √x ln²x / 8π Bound
                  </span>
                </>
              )}
              {breakRhEnabled && (
                <span className="flex items-center gap-1.5 text-rose-700 font-medium">
                  <span className="inline-block h-0.5 w-4 bg-rose-600" /> Break-RH (σ={brokenSigma.toFixed(2)})
                </span>
              )}
            </div>
          )}
          <span className="font-mono text-slate-500">
            RMS error: {explicitWave.rmsErrorRH.toFixed(2)}
            {breakRhEnabled ? ` → ${explicitWave.rmsErrorBroken.toFixed(2)}` : ''}
          </span>
        </div>
      </section>

      <aside className="rounded-lg border border-stone-200 bg-white flex flex-col min-w-0 overflow-hidden">
        <div className="p-3.5 border-b border-stone-200 bg-stone-50/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-1.5">
              <Sliders className="h-4 w-4 text-blue-600" />
              Wave &amp; RH Controls
            </h3>
            <span className="text-[11px] font-mono text-slate-500">{zeros.length} zeros</span>
          </div>

          {zeros.length < 40 && (
            <button
              type="button"
              disabled={isComputing}
              onClick={() => runHunt(10, 220)}
              className="w-full py-1.5 px-2.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              {isComputing ? 'Hunting Zeros…' : 'Load ~90 Zeros [10–220] for Sharper Steps'}
            </button>
          )}
        </div>

        <div className="p-3.5 space-y-4 text-xs">
          <label className="block space-y-1.5">
            <div className="flex justify-between font-medium text-slate-700">
              <span>
                Max Prime Horizon (x<sub>max</sub>)
              </span>
              <span className="font-mono text-slate-900">{xMax}</span>
            </div>
            <input
              type="range"
              min={25}
              max={300}
              step={5}
              value={xMax}
              onChange={(e) => setXMax(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between font-medium text-slate-700">
              <span>Zero Harmonics (K)</span>
              <span className="font-mono text-slate-900">
                {zeroCount} / {zeros.length}
              </span>
            </div>
            <input
              type="range"
              min={zeros.length > 0 ? 1 : 0}
              max={Math.max(1, Math.min(250, zeros.length))}
              step={1}
              value={zeroCount}
              onChange={(e) => setZeroCount(Number(e.target.value))}
              disabled={zeros.length === 0}
              className="w-full accent-blue-600"
            />
          </label>

          <label className="flex items-center justify-between gap-2 py-1 text-slate-700 cursor-pointer">
            <span>Lanczos Gibbs Smoothing</span>
            <input
              type="checkbox"
              checked={lanczosSmoothing}
              onChange={(e) => setLanczosSmoothing(e.target.checked)}
              className="rounded border-stone-300 accent-blue-600"
            />
          </label>

          <div className="rounded-md border border-rose-200 bg-rose-50/60 p-3 space-y-2.5">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-semibold text-rose-900 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                Counterfactual Break-RH
              </span>
              <input
                type="checkbox"
                checked={breakRhEnabled}
                onChange={(e) => setBreakRhEnabled(e.target.checked)}
                className="rounded border-rose-300 accent-rose-600"
              />
            </label>

            <p className="text-[11px] text-rose-800 leading-relaxed">
              Moves Zero #{zeros[brokenZeroIndex]?.index ?? 1} off Re(s)=0.5 to σ={brokenSigma.toFixed(2)}, amplifying error by{' '}
              <span className="font-mono font-semibold">
                {Math.pow(xMax, brokenSigma - 0.5).toFixed(1)}×
              </span>{' '}
              at x={xMax}.
            </p>

            {breakRhEnabled && (
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-mono text-rose-900">
                  <span>Perturbed σ</span>
                  <span>{brokenSigma.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.52}
                  max={0.95}
                  step={0.01}
                  value={brokenSigma}
                  onChange={(e) => setBrokenSigma(Number(e.target.value))}
                  className="w-full accent-rose-600"
                />
              </label>
            )}
          </div>

          <div className="rounded-md border border-stone-200 bg-stone-50 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                <AudioLines className="h-3.5 w-3.5 text-teal-600" />
                Zero Harmonic Synth
              </span>
              <button
                type="button"
                onClick={toggleAudio}
                disabled={zeros.length === 0}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                  isAudioPlaying
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-40'
                }`}
              >
                {isAudioPlaying ? (
                  <>
                    <Square className="h-3 w-3" /> Stop
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" /> Listen
                  </>
                )}
              </button>
            </div>
            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-slate-600">
                <span>Volume</span>
                <span className="font-mono">{Math.round(volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.02}
                max={0.4}
                step={0.02}
                value={volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  synthRef.current?.setVolume(v);
                }}
                className="w-full accent-teal-600"
              />
            </label>
          </div>

          <div className="rounded-md border border-stone-200 bg-stone-50/70 p-2.5 text-[11px] text-slate-600 leading-relaxed space-y-1">
            <div className="font-semibold text-slate-800">Theorem vs. Simulation</div>
            <p>
              <strong>Theorem (von Koch / Explicit Formula):</strong> Every prime step in ψ(x) is encoded in the zero frequencies γ<sub>k</sub>, and RH holds iff |ψ(x) − x| = O(√x ln²x).
            </p>
            <p>
              <strong>Counterfactual:</strong> Moving σ &gt; 0.5 simulates hypothetical instability; no off-line zero exists in ζ(s) within computed ranges.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}