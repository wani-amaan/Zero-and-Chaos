import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Box,
  Cpu,
  Crown,
  Link2,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  buildPrimeTables,
  computeAutoZeroLimit,
  computeExplicitPeakWave,
  computeExplicitWave,
} from '../math/explicitFormula';
import { riemannVonMangoldtMeanCount } from '../math/quantumChaos';
import type { HuntedZero, HuntReliabilitySummary } from '../math/zetaCore';
import { MAX_HUNT_HEIGHT, useZetaStore } from '../store/useZetaStore';
import { drawAxisLabels, drawHorizontalGrid, prepareCanvas2D } from '../utils/canvas2d';
import { getAdaptiveDpr } from '../utils/devicePerf';
import type { WorkerRequest, WorkerResponse } from '../workers/mathWorker';
import { PrimeEmergence3D } from './PrimeEmergence3D';
import { RiemannPlaque } from './RiemannPlaque';

type SourceMode = 'standalone' | 'linked';
type PlotKind = 'peaks' | 'staircase';
type DimMode = '2d' | '3d';

function isPrimePowerDetail(n: number): string | null {
  if (n < 4) return null;
  for (let p = 2; p * p <= n; p++) {
    if (n % p === 0) {
      let val = n;
      let exp = 0;
      while (val % p === 0) {
        val /= p;
        exp++;
      }
      if (val === 1 && exp >= 2) {
        return `${n}=${p}^${exp}`;
      }
      return null;
    }
  }
  return null;
}

function computeMeanSpacingRatio(zeros: HuntedZero[]): number | null {
  if (zeros.length < 5) return null;
  const unfolded: number[] = [];
  for (const z of zeros) {
    unfolded.push(riemannVonMangoldtMeanCount(z.gamma));
  }
  let sumR = 0;
  let count = 0;
  for (let i = 1; i < unfolded.length - 1; i++) {
    const sPrev = unfolded[i] - unfolded[i - 1];
    const sNext = unfolded[i + 1] - unfolded[i];
    const hi = Math.max(sPrev, sNext);
    const lo = Math.min(sPrev, sNext);
    if (hi > 1e-9) {
      sumR += lo / hi;
      count++;
    }
  }
  return count > 0 ? sumR / count : null;
}

export function PrimeDualityLab() {
  const {
    huntResult,
    tMin: tab1TMin,
    tMax: tab1TMax,
    setActiveTab,
    runHunt: runTab1Hunt,
    isComputing: tab1Computing,
    breakRhEnabled,
    brokenSigma,
    setBreakRhEnabled,
    setBrokenSigma,
  } = useZetaStore();

  const [sourceMode, setSourceMode] = useState<SourceMode>('standalone');
  const [plotKind, setPlotKind] = useState<PlotKind>('peaks');
  const [dimMode, setDimMode] = useState<DimMode>('2d');

  // Flexible user limits (zero hardcoded walls)
  const [xMaxInput, setXMaxInput] = useState<string>('25');
  const [xMax, setXMax] = useState<number>(25);

  const [autoLimit, setAutoLimit] = useState<boolean>(true);
  const [tMaxInput, setTMaxInput] = useState<string>('160');
  const [standaloneLimitT, setStandaloneLimitT] = useState<number>(160);

  // Dedicated standalone worker state (never overwrites Tab 1)
  const [standaloneZeros, setStandaloneZeros] = useState<HuntedZero[]>([]);
  const [standaloneRunning, setStandaloneRunning] = useState<boolean>(false);
  const [standaloneProgress, setStandaloneProgress] = useState<string | null>(null);
  const [standaloneError, setStandaloneError] = useState<string | null>(null);
  const [standaloneReliability, setStandaloneReliability] = useState<HuntReliabilitySummary | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const runTokenRef = useRef<number>(0);

  // Sweep / visualization knobs
  const [zeroCount, setZeroCount] = useState<number>(0);
  const [isPlayingSweep, setIsPlayingSweep] = useState<boolean>(false);
  const [lanczosSmoothing, setLanczosSmoothing] = useState<boolean>(true);
  const [hoverText, setHoverText] = useState<string | null>(null);

  const canvas2dRef = useRef<HTMLCanvasElement>(null);

  const terminateStandaloneWorker = () => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      runTokenRef.current++;
      terminateStandaloneWorker();
    };
  }, []);

  const runStandaloneSweep = (targetT: number) => {
    const cleanT = Math.max(15, Math.min(MAX_HUNT_HEIGHT, targetT));
    runTokenRef.current++;
    const myToken = runTokenRef.current;

    terminateStandaloneWorker();
    const worker = new Worker(new URL('../workers/mathWorker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    setStandaloneRunning(true);
    setStandaloneError(null);
    setStandaloneProgress(`Hunting 0 → ${cleanT.toFixed(0)}…`);

    const postSlice = (cMin: number, cMax: number): Promise<HuntedZero[]> =>
      new Promise((resolve, reject) => {
        const reqId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const onMsg = (ev: MessageEvent<WorkerResponse>) => {
          if (ev.data.id !== reqId) return;
          worker.removeEventListener('message', onMsg);
          if (ev.data.type === 'ERROR') {
            reject(new Error(ev.data.payload.message));
          } else if (ev.data.type === 'HUNT_ZEROS_RESULT') {
            resolve(ev.data.payload.zeros);
          }
        };
        worker.addEventListener('message', onMsg);
        const req: WorkerRequest = {
          id: reqId,
          type: 'HUNT_ZEROS',
          payload: { tMin: cMin, tMax: cMax, lehmerThreshold: 0.15 },
        };
        worker.postMessage(req);
      });

    (async () => {
      try {
        const chunkSize = 250;
        const totalChunks = Math.max(1, Math.ceil(cleanT / chunkSize));
        const collected: HuntedZero[] = [];

        for (let i = 0; i < totalChunks; i++) {
          if (runTokenRef.current !== myToken) return;
          const cMin = i * chunkSize;
          const cMax = Math.min(cleanT, (i + 1) * chunkSize);
          if (totalChunks > 1) {
            setStandaloneProgress(
              `Standalone slice ${i + 1}/${totalChunks} [${cMin.toFixed(0)}–${cMax.toFixed(0)}]…`
            );
          }
          const sliceZeros = await postSlice(cMin, cMax);
          if (runTokenRef.current !== myToken) return;
          for (const z of sliceZeros) {
            if (
              collected.length === 0 ||
              Math.abs(z.gamma - collected[collected.length - 1].gamma) > 1e-7
            ) {
              collected.push({ ...z, index: collected.length + 1 });
            }
          }
        }

        if (runTokenRef.current !== myToken) return;
        setStandaloneZeros(collected);
        setStandaloneReliability({
          level: cleanT > 5e5 ? 'reduced-precision' : 'normal',
          reasons: [
            `Independent 0 → ${cleanT.toFixed(0)} worker sweep (${collected.length} zeros; Tab 1 untouched).`,
          ],
          contourVerifiedCount: collected.filter((z) => z.vortexVerified).length,
          arithmeticBasis: 'ieee754-binary64',
          externalOracleStatus: cleanT <= 50150 ? 'arb-sample-benchmarked' : 'unvalidated-in-browser',
        });
        setZeroCount(collected.length);
        setStandaloneRunning(false);
        setStandaloneProgress(null);
      } catch (err) {
        if (runTokenRef.current !== myToken) return;
        setStandaloneRunning(false);
        setStandaloneProgress(null);
        setStandaloneError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  // Run initial standalone 0 -> Limit sweep on mount
  useEffect(() => {
    const initialT = computeAutoZeroLimit(25 * 2);
    setStandaloneLimitT(initialT);
    setTMaxInput(String(initialT));
    runStandaloneSweep(initialT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recompute Nyquist auto limit when xMax changes in auto mode
  useEffect(() => {
    if (!autoLimit) return;
    const nextT = Math.min(MAX_HUNT_HEIGHT, computeAutoZeroLimit(xMax * 2));
    setStandaloneLimitT(nextT);
    setTMaxInput(String(nextT));
    if (sourceMode === 'standalone') {
      runStandaloneSweep(nextT);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [xMax, autoLimit]);

  const activeZeros = useMemo(
    () => (sourceMode === 'linked' ? huntResult?.zeros ?? [] : standaloneZeros),
    [sourceMode, huntResult, standaloneZeros]
  );

  const activeReliability =
    sourceMode === 'linked' ? huntResult?.reliabilitySummary ?? null : standaloneReliability;

  const linkedHighWindowWarning =
    sourceMode === 'linked' &&
    activeZeros.length > 0 &&
    (tab1TMin > 16 || activeZeros[0].gamma > 18);

  // Sync zeroCount safely whenever activeZeros changes
  useEffect(() => {
    if (activeZeros.length === 0) {
      setZeroCount(0);
      setIsPlayingSweep(false);
      return;
    }
    setZeroCount((prev) => (prev === 0 || prev > activeZeros.length ? activeZeros.length : prev));
  }, [activeZeros]);

  // Animated K = 0 -> N sweep timer
  useEffect(() => {
    if (!isPlayingSweep || activeZeros.length === 0) return;
    const stepSize = Math.max(1, Math.ceil(activeZeros.length / 70));
    const timer = window.setInterval(() => {
      setZeroCount((prev) => {
        if (prev >= activeZeros.length) {
          setIsPlayingSweep(false);
          return activeZeros.length;
        }
        return Math.min(activeZeros.length, prev + stepSize);
      });
    }, 55);
    return () => window.clearInterval(timer);
  }, [isPlayingSweep, activeZeros.length]);

  const togglePlaySweep = () => {
    if (activeZeros.length === 0) return;
    if (isPlayingSweep) {
      setIsPlayingSweep(false);
      return;
    }
    if (zeroCount >= activeZeros.length) {
      setZeroCount(0);
    }
    setIsPlayingSweep(true);
  };

  const applyCustomXMax = (rawVal: string) => {
    setXMaxInput(rawVal);
    const parsed = Number(rawVal);
    if (Number.isFinite(parsed) && parsed >= 6 && parsed <= 10000) {
      setXMax(Math.round(parsed));
    }
  };

  const applyCustomTMax = () => {
    const parsed = Number(tMaxInput);
    if (!Number.isFinite(parsed) || parsed < 15) {
      setStandaloneError('Zero limit tMax must be at least 15 (first zero is at γ₁ ≈ 14.13).');
      return;
    }
    if (parsed > MAX_HUNT_HEIGHT) {
      setStandaloneError(`Maximum supported tMax is ${MAX_HUNT_HEIGHT.toLocaleString()}.`);
      return;
    }
    setAutoLimit(false);
    setStandaloneLimitT(parsed);
    setSourceMode('standalone');
    runStandaloneSweep(parsed);
  };

  const xMin = 1.25;
  const primeTables = useMemo(() => buildPrimeTables(Math.max(400, xMax + 20)), [xMax]);
  const primesInRange = useMemo(
    () => primeTables.primes.filter((p) => p >= 2 && p <= xMax),
    [primeTables, xMax]
  );

  const peakWave = useMemo(
    () =>
      computeExplicitPeakWave(primeTables, activeZeros, {
        xMin,
        xMax,
        samples: 680,
        zeroCount,
        breakRhEnabled,
        brokenZeroIndex: 0,
        brokenSigma,
        lanczosSmoothing,
      }),
    [primeTables, activeZeros, xMax, zeroCount, breakRhEnabled, brokenSigma, lanczosSmoothing]
  );

  const staircaseWave = useMemo(
    () =>
      computeExplicitWave(primeTables, activeZeros, {
        xMin,
        xMax,
        samples: 560,
        zeroCount,
        breakRhEnabled,
        brokenZeroIndex: 0,
        brokenSigma,
        lanczosSmoothing,
      }),
    [primeTables, activeZeros, xMax, zeroCount, breakRhEnabled, brokenSigma, lanczosSmoothing]
  );

  const meanSpacingRatio = useMemo(() => computeMeanSpacingRatio(activeZeros), [activeZeros]);

  // Build 3D surface data (WebGL2 PrimeEmergence3D)
  const surface3D = useMemo(() => {
    if (dimMode !== '3d') return null;

    const maxK = Math.max(2, zeroCount);
    const kSteps = Math.min(24, Math.max(4, maxK + 1));
    const ks: number[] = [];
    for (let i = 0; i < kSteps; i++) {
      const val = Math.round((i / (kSteps - 1)) * maxK);
      if (ks.length === 0 || val !== ks[ks.length - 1]) ks.push(val);
    }
    if (ks.length < 2) ks.push(maxK);

    const xSamples = 140;
    let xs: number[] = [];
    const zs: number[][] = [];
    let trueTopCurve: number[] = [];
    let brokenTopCurve: number[] | null = null;

    if (plotKind === 'peaks') {
      for (let i = 0; i < ks.length; i++) {
        const res = computeExplicitPeakWave(primeTables, activeZeros, {
          xMin,
          xMax,
          samples: xSamples,
          zeroCount: ks[i],
          breakRhEnabled: false,
          lanczosSmoothing,
        });
        if (xs.length === 0) xs = res.points.map((p) => p.x);
        zs.push(res.points.map((p) => p.riemannPeakRH));
        if (i === ks.length - 1) {
          trueTopCurve = res.points.map((p) => p.primeTruePulse);
          if (breakRhEnabled) {
            const br = computeExplicitPeakWave(primeTables, activeZeros, {
              xMin,
              xMax,
              samples: xSamples,
              zeroCount: ks[i],
              breakRhEnabled: true,
              brokenZeroIndex: 0,
              brokenSigma,
              lanczosSmoothing,
            });
            brokenTopCurve = br.points.map((p) => p.riemannPeakBroken);
          }
        }
      }
    } else {
      for (let i = 0; i < ks.length; i++) {
        const res = computeExplicitWave(primeTables, activeZeros, {
          xMin,
          xMax,
          samples: xSamples,
          zeroCount: ks[i],
          breakRhEnabled: false,
          brokenZeroIndex: 0,
          brokenSigma: 0.5,
          lanczosSmoothing,
        });
        if (xs.length === 0) xs = res.points.map((p) => p.x);
        zs.push(res.points.map((p) => p.psiExplicitRH));
        if (i === ks.length - 1) {
          trueTopCurve = res.points.map((p) => p.psiTrue);
          if (breakRhEnabled) {
            const br = computeExplicitWave(primeTables, activeZeros, {
              xMin,
              xMax,
              samples: xSamples,
              zeroCount: ks[i],
              breakRhEnabled: true,
              brokenZeroIndex: 0,
              brokenSigma,
              lanczosSmoothing,
            });
            brokenTopCurve = br.points.map((p) => p.psiExplicitBroken);
          }
        }
      }
    }

    return { xs, ks, zs, trueTopCurve, brokenTopCurve };
  }, [
    dimMode,
    plotKind,
    primeTables,
    activeZeros,
    xMax,
    zeroCount,
    lanczosSmoothing,
    breakRhEnabled,
    brokenSigma,
  ]);

  // Render crisp 2D comparison canvas
  useEffect(() => {
    const canvas = canvas2dRef.current;
    if (!canvas || dimMode !== '2d') return;

    const draw = () => {
      const dpr = getAdaptiveDpr(false);
      const prep = prepareCanvas2D(canvas, dpr);
      if (!prep) return;
      const { ctx, width, height } = prep;

      const padLeft = 56 * dpr;
      const padRight = 24 * dpr;
      const padTop = 36 * dpr;
      const padBottom = 42 * dpr;
      const plotW = width - padLeft - padRight;
      const plotH = height - padTop - padBottom;

      const toX = (xv: number) => padLeft + ((xv - xMin) / Math.max(1e-6, xMax - xMin)) * plotW;

      if (plotKind === 'peaks') {
        const pts = peakWave.points;
        if (pts.length < 2) return;

        let minY = -2;
        let maxY = Math.max(4, peakWave.maxPeak * 1.12);
        for (const p of pts) {
          if (p.riemannPeakRH < minY) minY = p.riemannPeakRH;
          if (breakRhEnabled && p.riemannPeakBroken < minY) minY = p.riemannPeakBroken;
          if (breakRhEnabled && p.riemannPeakBroken > maxY) maxY = p.riemannPeakBroken;
        }
        minY = Math.max(-maxY * 0.45, minY - 0.6);

        const toY = (yv: number) =>
          padTop + plotH - ((yv - minY) / Math.max(1e-6, maxY - minY)) * plotH;

        drawHorizontalGrid(ctx, padLeft, padTop, plotW, plotH, dpr);

        // Zero & y=1 baseline
        const yZero = toY(0);
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.1 * dpr;
        ctx.beginPath();
        ctx.moveTo(padLeft, yZero);
        ctx.lineTo(padLeft + plotW, yZero);
        ctx.stroke();

        // Prime power minor ticks when zoomed in
        if (xMax <= 42) {
          ctx.save();
          ctx.setLineDash([2 * dpr, 4 * dpr]);
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
          ctx.lineWidth = 1 * dpr;
          ctx.font = `500 ${9 * dpr}px "JetBrains Mono", monospace`;
          ctx.fillStyle = '#64748B';
          for (let n = 4; n <= xMax; n++) {
            const detail = isPrimePowerDetail(n);
            if (!detail) continue;
            const px = toX(n);
            ctx.beginPath();
            ctx.moveTo(px, padTop + 14 * dpr);
            ctx.lineTo(px, padTop + plotH);
            ctx.stroke();
            ctx.fillText(detail, px - 10 * dpr, padTop + plotH - 6 * dpr);
          }
          ctx.restore();
        }

        // True Prime Vertical Markers (2, 3, 5, 7, 11...)
        let lastLabelPx = -1e9;
        const minLabelGap = 24 * dpr;
        ctx.font = `700 ${10 * dpr}px "JetBrains Mono", monospace`;

        for (const p of primesInRange) {
          const px = toX(p);
          ctx.save();
          ctx.setLineDash([3.5 * dpr, 3.5 * dpr]);
          ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
          ctx.lineWidth = 1.15 * dpr;
          ctx.beginPath();
          ctx.moveTo(px, padTop);
          ctx.lineTo(px, padTop + plotH);
          ctx.stroke();
          ctx.restore();

          if (px - lastLabelPx >= minLabelGap) {
            const label = String(p);
            const bw = (label.length * 6.5 + 8) * dpr;
            ctx.fillStyle = '#FEF3C7';
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 1 * dpr;
            ctx.fillRect(px - bw * 0.5, padTop - 22 * dpr, bw, 15 * dpr);
            ctx.strokeRect(px - bw * 0.5, padTop - 22 * dpr, bw, 15 * dpr);

            ctx.fillStyle = '#92400E';
            ctx.fillText(label, px - (label.length * 3.1) * dpr, padTop - 11 * dpr);
            lastLabelPx = px;
          }
        }

        // Line 1: True Prime Impulses (Live Sieve)
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const x = toX(p.x);
          const y = toY(p.primeTruePulse);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 2.0 * dpr;
        ctx.stroke();

        // Subtle fill under true prime impulses
        ctx.beginPath();
        ctx.moveTo(toX(pts[0].x), yZero);
        for (const p of pts) {
          ctx.lineTo(toX(p.x), toY(p.primeTruePulse));
        }
        ctx.lineTo(toX(pts[pts.length - 1].x), yZero);
        ctx.closePath();
        ctx.fillStyle = 'rgba(217, 119, 6, 0.11)';
        ctx.fill();

        // Line 3 (optional): Break-RH diverged curve
        if (breakRhEnabled) {
          ctx.beginPath();
          pts.forEach((p, idx) => {
            const x = toX(p.x);
            const y = toY(p.riemannPeakBroken);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.strokeStyle = '#E11D48';
          ctx.lineWidth = 1.75 * dpr;
          ctx.stroke();
        }

        // Line 2: Riemann Zero Wave psi'(x)
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const x = toX(p.x);
          const y = toY(p.riemannPeakRH);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2.15 * dpr;
        ctx.stroke();

        // Y-axis & X-axis labels
        ctx.fillStyle = '#64748B';
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillText(maxY.toFixed(1), 8 * dpr, padTop + 10 * dpr);
        ctx.fillText('0.0', 14 * dpr, yZero + 3 * dpr);
        for (let i = 0; i <= 5; i++) {
          const xv = xMin + ((xMax - xMin) * i) / 5;
          ctx.fillText(xv.toFixed(0), toX(xv) - 6 * dpr, height - 21 * dpr);
        }
        drawAxisLabels(
          ctx,
          padLeft,
          plotW,
          height,
          dpr,
          "Prime Resonance ψ'(x)",
          'Real Number Line x (Amber Badges = Exact Primes)'
        );
        return;
      }

      // Staircase psi(x) mode
      const pts = staircaseWave.points;
      if (pts.length < 2) return;

      let minY = -1;
      let maxY = Math.max(8, xMax * 1.1);
      for (const p of pts) {
        if (p.psiTrue > maxY) maxY = p.psiTrue;
        if (p.psiExplicitRH > maxY) maxY = p.psiExplicitRH;
        if (p.psiExplicitRH < minY) minY = p.psiExplicitRH;
        if (breakRhEnabled) {
          if (p.psiExplicitBroken > maxY) maxY = p.psiExplicitBroken;
          if (p.psiExplicitBroken < minY) minY = p.psiExplicitBroken;
        }
      }
      const spanY = maxY - minY;
      minY -= spanY * 0.06;
      maxY += spanY * 0.06;

      const toY = (yv: number) =>
        padTop + plotH - ((yv - minY) / Math.max(1e-6, maxY - minY)) * plotH;

      drawHorizontalGrid(ctx, padLeft, padTop, plotW, plotH, dpr);

      // True Prime vertical markers
      let lastLabelPx = -1e9;
      const minLabelGap = 24 * dpr;
      ctx.font = `700 ${10 * dpr}px "JetBrains Mono", monospace`;
      for (const p of primesInRange) {
        const px = toX(p);
        ctx.save();
        ctx.setLineDash([3 * dpr, 3 * dpr]);
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.35)';
        ctx.lineWidth = 1 * dpr;
        ctx.beginPath();
        ctx.moveTo(px, padTop);
        ctx.lineTo(px, padTop + plotH);
        ctx.stroke();
        ctx.restore();

        if (px - lastLabelPx >= minLabelGap) {
          const label = String(p);
          const bw = (label.length * 6.5 + 8) * dpr;
          ctx.fillStyle = '#FEF3C7';
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 1 * dpr;
          ctx.fillRect(px - bw * 0.5, padTop - 22 * dpr, bw, 15 * dpr);
          ctx.strokeRect(px - bw * 0.5, padTop - 22 * dpr, bw, 15 * dpr);
          ctx.fillStyle = '#92400E';
          ctx.fillText(label, px - (label.length * 3.1) * dpr, padTop - 11 * dpr);
          lastLabelPx = px;
        }
      }

      // Smooth y = x reference line
      ctx.save();
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.moveTo(toX(xMin), toY(xMin));
      ctx.lineTo(toX(xMax), toY(xMax));
      ctx.stroke();
      ctx.restore();

      // Line 1: True Prime Staircase psi(x)
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const px = toX(p.x);
        const py = toY(p.psiTrue);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 2.2 * dpr;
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
        ctx.lineWidth = 1.85 * dpr;
        ctx.stroke();
      }

      // Line 2: Riemann Wave Reconstruction
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const px = toX(p.x);
        const py = toY(p.psiExplicitRH);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 2.0 * dpr;
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillText(maxY.toFixed(0), 10 * dpr, padTop + 10 * dpr);
      ctx.fillText(minY.toFixed(0), 10 * dpr, padTop + plotH);
      for (let i = 0; i <= 5; i++) {
        const xv = xMin + ((xMax - xMin) * i) / 5;
        ctx.fillText(xv.toFixed(0), toX(xv) - 6 * dpr, height - 21 * dpr);
      }
      drawAxisLabels(
        ctx,
        padLeft,
        plotW,
        height,
        dpr,
        'Chebyshev Staircase ψ(x)',
        'Real Number Line x (True Primes vs. Riemann Zero Wave)'
      );
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [dimMode, plotKind, peakWave, staircaseWave, primesInRange, xMax, breakRhEnabled]);

  const update2DHover = (clientX: number, rect: DOMRect) => {
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - 56) / Math.max(1, rect.width - 80)));
    const xVal = xMin + frac * (xMax - xMin);
    const nearestInt = Math.round(xVal);
    const isExactPrime = Math.abs(xVal - nearestInt) < 0.35 && primesInRange.includes(nearestInt);
    const ppDetail = Math.abs(xVal - nearestInt) < 0.35 ? isPrimePowerDetail(nearestInt) : null;
    const tag = isExactPrime
      ? `PRIME p=${nearestInt}`
      : ppDetail
      ? `Prime Power (${ppDetail})`
      : `x=${xVal.toFixed(2)}`;

    if (plotKind === 'peaks' && peakWave.points.length > 0) {
      const idx = Math.min(
        peakWave.points.length - 1,
        Math.round(frac * (peakWave.points.length - 1))
      );
      const pt = peakWave.points[idx];
      setHoverText(
        `${tag} • True Pulse=${pt.primeTruePulse.toFixed(2)} • Riemann Wave=${pt.riemannPeakRH.toFixed(2)}`
      );
    } else if (staircaseWave.points.length > 0) {
      const idx = Math.min(
        staircaseWave.points.length - 1,
        Math.round(frac * (staircaseWave.points.length - 1))
      );
      const pt = staircaseWave.points[idx];
      setHoverText(
        `${tag} • True ψ(x)=${pt.psiTrue.toFixed(2)} • Riemann ψ_K(x)=${pt.psiExplicitRH.toFixed(2)}`
      );
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_350px] gap-4 items-start">
      <section className="rounded-lg border border-stone-200 bg-white overflow-hidden flex flex-col min-w-0">
        {/* Main Header Bar */}
        <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2.5 bg-stone-50/75">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-600 shrink-0" />
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Primes vs. Riemann: Explicit Emergence
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Live Sieve primes ({primesInRange.slice(0, 5).join(', ')}
              {primesInRange.length > 5 ? '…' : ''}) vs. waves built strictly from{' '}
              <span className="font-mono font-semibold text-slate-800">{zeroCount}</span> hunted
              ζ(s) zeros — zero prime data fed into the blue wave.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPlotKind('peaks')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                  plotKind === 'peaks'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Activity className="h-3.5 w-3.5 text-amber-600" />
                Prime Peaks ψ′(x)
              </button>
              <button
                type="button"
                onClick={() => setPlotKind('staircase')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                  plotKind === 'staircase'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5 text-blue-600" />
                Staircase ψ(x)
              </button>
            </div>

            <div className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setDimMode('2d')}
                className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                  dimMode === '2d'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2D
              </button>
              <button
                type="button"
                onClick={() => setDimMode('3d')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                  dimMode === '3d'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Box className="h-3.5 w-3.5 text-teal-600" />
                3D WebGL2
              </button>
            </div>
          </div>
        </div>

        {/* High-t synced advisory banner */}
        {linkedHighWindowWarning && (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              Tab 1 is currently parked at high range [{tab1TMin.toFixed(0)}, {tab1TMax.toFixed(0)}] without low zeros (γ₁ ≈ 14.13). Broad prime steps need low zeros from 0 upward.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSourceMode('standalone')}
                className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              >
                Switch to Standalone 0→Limit
              </button>
              <button
                type="button"
                disabled={tab1Computing}
                onClick={() => runTab1Hunt(0, Math.max(160, standaloneLimitT))}
                className="px-2 py-0.5 rounded border border-amber-400 bg-white hover:bg-amber-100 text-amber-900 font-semibold"
              >
                Hunt [0, {Math.max(160, standaloneLimitT)}] in Tab 1
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport: 2D or 3D WebGL2 */}
        {dimMode === '3d' && surface3D ? (
          <PrimeEmergence3D
            xs={surface3D.xs}
            ks={surface3D.ks}
            zs={surface3D.zs}
            truePrimes={primesInRange}
            trueTopCurve={surface3D.trueTopCurve}
            brokenTopCurve={surface3D.brokenTopCurve}
            mode={plotKind}
            heightClass="h-[350px] sm:h-[430px] xl:h-[500px]"
          />
        ) : (
          <div className="relative w-full h-[350px] sm:h-[430px] xl:h-[500px] p-2 bg-white">
            <canvas
              ref={canvas2dRef}
              onMouseMove={(e) => update2DHover(e.clientX, e.currentTarget.getBoundingClientRect())}
              onTouchMove={(e) => {
                if (e.touches[0]) update2DHover(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
              }}
              onMouseLeave={() => setHoverText(null)}
              className="w-full h-full block cursor-crosshair"
            />
            {hoverText && (
              <div className="pointer-events-none absolute top-3.5 right-4 rounded bg-white/95 border border-stone-200 px-2.5 py-1 text-[11px] font-mono text-slate-800 shadow-xs">
                {hoverText}
              </div>
            )}
          </div>
        )}

        {/* Footer Legend & Live Match Metrics */}
        <div className="px-4 py-2.5 border-t border-stone-100 bg-stone-50/75 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5 font-medium text-amber-800">
              <span className="inline-block h-0.5 w-4 bg-amber-600" />
              True Primes (Live Sieve: 2, 3, 5, 7…)
            </span>
            <span className="flex items-center gap-1.5 font-medium text-blue-800">
              <span className="inline-block h-0.5 w-4 bg-blue-600" />
              Riemann Zero Wave (K={zeroCount} zeros)
            </span>
            {breakRhEnabled && (
              <span className="flex items-center gap-1.5 font-medium text-rose-700">
                <span className="inline-block h-0.5 w-4 bg-rose-600" />
                Break-RH Perturbed (σ={brokenSigma.toFixed(2)})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono">
            {plotKind === 'peaks' ? (
              <span className="text-emerald-800 font-semibold">
                Primes locked: {peakWave.matchedPrimeCount}/{peakWave.totalPrimesInRange}
              </span>
            ) : (
              <span>
                RMS gap: {staircaseWave.rmsErrorRH.toFixed(2)}
                {breakRhEnabled ? ` → ${staircaseWave.rmsErrorBroken.toFixed(2)}` : ''}
              </span>
            )}
            <span className="text-slate-500">
              [{sourceMode === 'linked' ? 'Tab 1 Sync' : `Standalone 0→${standaloneLimitT}`}]
            </span>
          </div>
        </div>
      </section>

      {/* Right Sidebar: Portrait Plaque + Controls + Cross-Tab Connections */}
      <aside className="space-y-3 min-w-0">
        <RiemannPlaque />

        <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
          <div className="p-3.5 border-b border-stone-200 bg-stone-50/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Sliders className="h-4 w-4 text-blue-600" />
                Zero Source &amp; Limits
              </h3>
              <span className="text-[11px] font-mono font-semibold text-slate-600">
                {activeZeros.length} zeros
              </span>
            </div>

            {/* Dual-source switch */}
            <div className="grid grid-cols-2 gap-1 rounded-md border border-stone-200 bg-stone-100 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSourceMode('standalone')}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded font-semibold transition-colors ${
                  sourceMode === 'standalone'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Cpu className="h-3.5 w-3.5 text-teal-600" />
                Standalone (0→Limit)
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('linked')}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded font-semibold transition-colors ${
                  sourceMode === 'linked'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Link2 className="h-3.5 w-3.5 text-blue-600" />
                Sync Tab 1 ({huntResult?.zeros.length ?? 0})
              </button>
            </div>

            {standaloneProgress && sourceMode === 'standalone' && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-blue-800 bg-blue-50 border border-blue-200 rounded px-2 py-1">
                <span className="truncate">{standaloneProgress}</span>
                <button
                  type="button"
                  onClick={() => {
                    runTokenRef.current++;
                    terminateStandaloneWorker();
                    setStandaloneRunning(false);
                    setStandaloneProgress(null);
                  }}
                  className="text-rose-700 font-semibold shrink-0 hover:underline"
                >
                  Cancel
                </button>
              </div>
            )}

            {standaloneError && sourceMode === 'standalone' && (
              <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1">
                {standaloneError}
              </div>
            )}
          </div>

          <div className="p-3.5 space-y-3.5 text-xs">
            {/* Prime Horizon xMax (free numeric input + quick presets) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="duality-xmax" className="font-medium text-slate-700">
                  Prime Horizon (x<sub>max</sub>)
                </label>
                <input
                  id="duality-xmax"
                  type="number"
                  min={6}
                  max={10000}
                  value={xMaxInput}
                  onChange={(e) => applyCustomXMax(e.target.value)}
                  className="w-20 px-2 py-0.5 rounded border border-stone-300 font-mono text-right text-slate-900 bg-white"
                />
              </div>
              <div className="flex items-center gap-1">
                {[25, 60, 120, 250].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setXMaxInput(String(preset));
                      setXMax(preset);
                    }}
                    className={`flex-1 py-1 rounded border text-[11px] font-mono font-semibold ${
                      xMax === preset
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-stone-50 text-slate-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Standalone Zero Limit tMax */}
            {sourceMode === 'standalone' && (
              <div className="space-y-1.5 pt-1 border-t border-stone-100">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-slate-700 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoLimit}
                      onChange={(e) => setAutoLimit(e.target.checked)}
                      className="rounded border-stone-300 accent-teal-600"
                    />
                    Auto Nyquist Limit
                  </label>
                  <span className="font-mono text-[11px] text-slate-500">
                    t ∈ [0, {standaloneLimitT}]
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={15}
                    max={MAX_HUNT_HEIGHT}
                    value={tMaxInput}
                    onChange={(e) => {
                      setAutoLimit(false);
                      setTMaxInput(e.target.value);
                    }}
                    className="flex-1 px-2 py-1 rounded border border-stone-300 font-mono text-slate-900 bg-white"
                    aria-label="Custom standalone upper limit tMax"
                  />
                  <button
                    type="button"
                    disabled={standaloneRunning}
                    onClick={applyCustomTMax}
                    className="px-2.5 py-1 rounded bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold"
                  >
                    Hunt 0→t
                  </button>
                </div>
              </div>
            )}

            {/* Animated Zero Sweep K = 0 -> N */}
            <div className="space-y-1.5 pt-1 border-t border-stone-100">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-700">
                  Zeros Used (K)
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {zeroCount} / {activeZeros.length}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(1, activeZeros.length)}
                step={1}
                value={zeroCount}
                onChange={(e) => {
                  setIsPlayingSweep(false);
                  setZeroCount(Number(e.target.value));
                }}
                disabled={activeZeros.length === 0}
                className="w-full accent-blue-600"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeZeros.length === 0}
                  onClick={togglePlaySweep}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-semibold"
                >
                  {isPlayingSweep ? (
                    <>
                      <Pause className="h-3.5 w-3.5" /> Pause Sweep
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" /> Animate 0 → {activeZeros.length} Zeros
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={activeZeros.length === 0}
                  onClick={() => {
                    setIsPlayingSweep(false);
                    setZeroCount(activeZeros.length);
                  }}
                  className="p-1.5 rounded border border-stone-200 hover:bg-stone-100 text-slate-700"
                  title="Use all hunted zeros"
                  aria-label="Use all hunted zeros"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 text-slate-700 cursor-pointer pt-1 border-t border-stone-100">
              <span>Fejér-Lanczos Ringing Filter</span>
              <input
                type="checkbox"
                checked={lanczosSmoothing}
                onChange={(e) => setLanczosSmoothing(e.target.checked)}
                className="rounded border-stone-300 accent-blue-600"
              />
            </label>

            {/* Shared Break-RH toggle synced with Tab 2 */}
            <div className="rounded-md border border-rose-200 bg-rose-50/60 p-2.5 space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="font-semibold text-rose-900 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                  Break-RH Stress Test
                </span>
                <input
                  type="checkbox"
                  checked={breakRhEnabled}
                  onChange={(e) => setBreakRhEnabled(e.target.checked)}
                  className="rounded border-rose-300 accent-rose-600"
                />
              </label>
              {breakRhEnabled && (
                <label className="block space-y-1">
                  <div className="flex justify-between font-mono text-[11px] text-rose-900">
                    <span>Off-line σ₁</span>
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
          </div>
        </div>

        {/* Cross-Tab Integration Loop */}
        <div className="rounded-lg border border-stone-200 bg-white p-3.5 space-y-2.5 text-xs">
          <div className="font-display text-sm font-semibold text-slate-900 flex items-center justify-between">
            <span>Observatory Connections</span>
            {activeReliability && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                {activeReliability.level}
              </span>
            )}
          </div>

          <div className="rounded bg-stone-50 border border-stone-200 p-2 space-y-1 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Quantum Chaos Ratio ⟨r̃⟩</span>
              <span className="font-mono font-semibold text-slate-900">
                {meanSpacingRatio !== null ? meanSpacingRatio.toFixed(3) : '—'}
              </span>
            </div>
            <p className="text-slate-500">
              GUE ≈ 0.600 vs. Poisson ≈ 0.386 — the zeros forming these primes repel like quantum levels.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                if (sourceMode === 'standalone' && standaloneZeros.length > 0) {
                  runTab1Hunt(0, Math.max(15, standaloneLimitT));
                }
                setActiveTab('observatory');
              }}
              className="flex items-center justify-between px-2.5 py-1.5 rounded border border-stone-200 hover:bg-stone-50 text-slate-800 font-medium"
            >
              <span>Inspect these zeros in Tab 1 Observatory</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('quantum-chaos')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded border border-stone-200 hover:bg-stone-50 text-slate-800 font-medium"
            >
              <span>Verify GUE Statistics in Tab 3</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ai-lab')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded border border-stone-200 hover:bg-stone-50 text-slate-800 font-medium"
            >
              <span className="flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-blue-600" />
                See primes 2, 3, 5 drive ML in Tab 4
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}