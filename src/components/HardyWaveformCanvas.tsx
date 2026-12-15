import { useEffect, useRef, useState } from 'react';
import { useZetaStore } from '../store/useZetaStore';

export function HardyWaveformCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { hardyCurve, huntResult, tMin, tMax, selectedZeroIndex, setSelectedZeroIndex } =
    useZetaStore();
  const [hoverPt, setHoverPt] = useState<{
    t: number;
    z: number;
    theta: number;
    x: number;
    y: number;
  } | null>(null);

  const zeroHitsRef = useRef<Array<{ idx: number; x: number; y: number }>>([]);

  const curveMin = hardyCurve.length >= 2 ? hardyCurve[0].t : tMin;
  const curveMax = hardyCurve.length >= 2 ? hardyCurve[hardyCurve.length - 1].t : tMax;
  const isWindowed = curveMin > tMin + 0.5 || curveMax < tMax - 0.5;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(300, Math.floor(rect.width * dpr));
      const height = Math.max(200, Math.floor(rect.height * dpr));

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      zeroHitsRef.current = [];

      if (hardyCurve.length < 2) return;

      const padLeft = 52 * dpr;
      const padRight = 18 * dpr;
      const padTop = 18 * dpr;
      const padBottom = 32 * dpr;
      const plotW = width - padLeft - padRight;
      const plotH = height - padTop - padBottom;

      const span = Math.max(1e-6, curveMax - curveMin);
      const maxAbsZ = Math.max(2, ...hardyCurve.map((p) => Math.abs(p.z)));
      const toX = (t: number) => padLeft + ((t - curveMin) / span) * plotW;
      const toY = (z: number) => padTop + plotH * 0.5 - (z / maxAbsZ) * (plotH * 0.44);
      const zeroY = toY(0);

      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 1 * dpr;
      for (const frac of [-0.5, 0.5]) {
        const gy = toY(frac * maxAbsZ);
        ctx.beginPath();
        ctx.moveTo(padLeft, gy);
        ctx.lineTo(padLeft + plotW, gy);
        ctx.stroke();
      }

      if (huntResult) {
        for (const anom of huntResult.anomalies) {
          if (anom.type === 'lehmer-pair') continue;
          if (anom.gEnd < curveMin || anom.gStart > curveMax) continue;
          const x1 = Math.max(padLeft, toX(anom.gStart));
          const x2 = Math.min(padLeft + plotW, toX(anom.gEnd));
          if (x2 > x1) {
            ctx.fillStyle = 'rgba(225, 29, 72, 0.10)';
            ctx.fillRect(x1, padTop, x2 - x1, plotH);
          }
        }

        ctx.save();
        ctx.setLineDash([3 * dpr, 4 * dpr]);
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.35)';
        ctx.lineWidth = 1 * dpr;
        for (const gp of huntResult.gramPoints) {
          if (gp.t < curveMin || gp.t > curveMax) continue;
          const gx = toX(gp.t);
          ctx.beginPath();
          ctx.moveTo(gx, padTop);
          ctx.lineTo(gx, padTop + plotH);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(padLeft + plotW, zeroY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(toX(hardyCurve[0].t), zeroY);
      for (const pt of hardyCurve) {
        ctx.lineTo(toX(pt.t), toY(pt.z));
      }
      ctx.lineTo(toX(hardyCurve[hardyCurve.length - 1].t), zeroY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
      ctx.fill();

      ctx.beginPath();
      hardyCurve.forEach((pt, i) => {
        const x = toX(pt.t);
        const y = toY(pt.z);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 1.8 * dpr;
      ctx.stroke();

      if (huntResult) {
        huntResult.zeros.forEach((z, idx) => {
          if (z.gamma < curveMin || z.gamma > curveMax) return;
          const zx = toX(z.gamma);
          const isSelected = selectedZeroIndex === idx;
          zeroHitsRef.current.push({ idx, x: zx / dpr, y: zeroY / dpr });

          if (isSelected) {
            ctx.save();
            ctx.strokeStyle = 'rgba(217, 119, 6, 0.6)';
            ctx.lineWidth = 1.5 * dpr;
            ctx.beginPath();
            ctx.moveTo(zx, padTop);
            ctx.lineTo(zx, padTop + plotH);
            ctx.stroke();
            ctx.restore();
          }

          ctx.beginPath();
          ctx.arc(zx, zeroY, (isSelected ? 6 : 4) * dpr, 0, Math.PI * 2);
          ctx.fillStyle = z.isLehmerPair ? '#E11D48' : isSelected ? '#F59E0B' : '#059669';
          ctx.fill();
          ctx.lineWidth = 1.5 * dpr;
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();
        });
      }

      ctx.fillStyle = '#64748B';
      ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillText(`+${maxAbsZ.toFixed(1)}`, 6 * dpr, padTop + 10 * dpr);
      ctx.fillText('0.0', 16 * dpr, zeroY + 3.5 * dpr);
      ctx.fillText(`-${maxAbsZ.toFixed(1)}`, 6 * dpr, padTop + plotH);

      const xTickCount = 6;
      for (let i = 0; i <= xTickCount; i++) {
        const frac = i / xTickCount;
        const tVal = curveMin + frac * span;
        const xPos = toX(tVal);
        ctx.fillText(tVal.toFixed(1), xPos - 14 * dpr, height - 10 * dpr);
      }

      if (hoverPt) {
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
        ctx.lineWidth = 1 * dpr;
        ctx.beginPath();
        ctx.moveTo(hoverPt.x * dpr, padTop);
        ctx.lineTo(hoverPt.x * dpr, padTop + plotH);
        ctx.stroke();
        ctx.restore();
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [hardyCurve, huntResult, curveMin, curveMax, selectedZeroIndex, hoverPt]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (hardyCurve.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const frac = Math.max(0, Math.min(1, (x - 52) / Math.max(1, rect.width - 70)));
    const idx = Math.min(hardyCurve.length - 1, Math.max(0, Math.round(frac * (hardyCurve.length - 1))));
    const pt = hardyCurve[idx];
    setHoverPt({ ...pt, x, y: e.clientY - rect.top });
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let bestIdx: number | null = null;
    let bestDist = 14;
    for (const h of zeroHitsRef.current) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = h.idx;
      }
    }
    if (bestIdx !== null) {
      setSelectedZeroIndex(bestIdx);
    }
  };

  return (
    <section className="rounded-lg border border-stone-200 bg-white overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Hardy Z(t) Critical-Line Waveform
          </h2>
          <p className="text-xs text-slate-500">
            Linear scale of <span className="font-mono text-slate-700">Z(t)</span> over{' '}
            <span className="font-mono text-slate-700">[{curveMin.toFixed(1)}, {curveMax.toFixed(1)}]</span>
            {isWindowed ? ` (windowed inside [${tMin.toFixed(0)}, ${tMax.toFixed(0)}])` : ''}. Click any dot to focus.
          </p>
        </div>
        {hoverPt && (
          <div className="text-xs font-mono text-slate-700 bg-stone-50 px-2.5 py-1 rounded border border-stone-200">
            t={hoverPt.t.toFixed(4)} • Z(t)={hoverPt.z.toFixed(5)} • θ={hoverPt.theta.toFixed(3)}
          </div>
        )}
      </div>

      <div className="relative w-full h-[245px] p-2 bg-white">
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverPt(null)}
          onClick={handleClick}
          className="w-full h-full block cursor-crosshair"
        />
      </div>

      <div className="px-4 py-2 border-t border-stone-100 bg-stone-50/70 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-blue-600" /> Hardy Z(t)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600" /> Verified Zero
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-0 border-l border-dashed border-amber-600" /> Gram Point g_k
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-3 bg-rose-200 border border-rose-300" /> Gram Violation Band
        </span>
      </div>
    </section>
  );
}