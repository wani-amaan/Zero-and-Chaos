import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Compass,
  Maximize,
  Maximize2,
  Minimize,
  RotateCcw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  cAbs,
  cArg,
  computeBorweinWeights,
  zetaDetailed,
  type HuntedZero,
  type ZetaEvaluation,
} from '../math/zetaCore';
import { FRAGMENT_2D, VERTEX_2D } from '../math/zetaShader';
import { generateComplexPlaneExplanation } from '../math/explanationEngine';
import { useZetaStore } from '../store/useZetaStore';
import { getAdaptiveDpr } from '../utils/devicePerf';
import { ScientificNumber } from './ScientificNumber';
import { ScientificExplanationSection } from './ScientificExplanationSection';

interface Box2D {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function overlapsAny(box: Box2D, placed: Box2D[], pad = 6): boolean {
  return placed.some(
    (p) =>
      box.left - pad < p.right &&
      box.right + pad > p.left &&
      box.top - pad < p.bottom &&
      box.bottom + pad > p.top
  );
}

export function ZetaDomain2D() {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const glStateRef = useRef<{
    gl: WebGL2RenderingContext;
    prog2D: WebGLProgram;
    uSigmaRange: WebGLUniformLocation | null;
    uTRange: WebGLUniformLocation | null;
    uMagGain: WebGLUniformLocation | null;
    uShowContours: WebGLUniformLocation | null;
    uWeights: WebGLUniformLocation | null;
    quadVao: WebGLVertexArrayObject;
  } | null>(null);

  const {
    viewMode,
    setViewMode,
    viewport,
    setViewport,
    focusOnZero,
    huntResult,
    borweinWeightsGpu,
    tMin,
    tMax,
    selectedZeroIndex,
    setSelectedZeroIndex,
  } = useZetaStore();

  const [magGain, setMagGain] = useState(0.72);
  const [showContours, setShowContours] = useState(false);
  const [showGramLines, setShowGramLines] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const rafTouchRef = useRef<number | null>(null);

  const [hoverInfo, setHoverInfo] = useState<{
    sigma: number;
    t: number;
    clientX: number;
    clientY: number;
    boxW: number;
    boxH: number;
    evalResult: ZetaEvaluation | null;
    nearPole: boolean;
    nearTrivialZero: number | null;
    nearbyZero: HuntedZero | null;
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startVp: typeof viewport;
    rectW: number;
    rectH: number;
  } | null>(null);

  const touchRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    startVp: typeof viewport;
    startPinchDist: number;
    rectW: number;
    rectH: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startVp: viewport,
    startPinchDist: 0,
    rectW: 1,
    rectH: 1,
  });

  const hitTargetsRef = useRef<Array<{ idx: number; x: number; y: number }>>([]);
  const fallbackWeights = useMemo(() => Array.from(computeBorweinWeights(8)), []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(document.fullscreenElement === sectionRef.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      if (rafTouchRef.current !== null) cancelAnimationFrame(rafTouchRef.current);
    };
  }, []);

  useEffect(() => {
    const onWinMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d?.active) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.hypot(dx, dy) > 3) d.moved = true;
      const sv = d.startVp;
      const dSigma = -(dx / Math.max(1, d.rectW)) * (sv.sigmaMax - sv.sigmaMin);
      const dT = (dy / Math.max(1, d.rectH)) * (sv.tMax - sv.tMin);
      setViewport({
        sigmaMin: Math.max(-10, Math.min(4, sv.sigmaMin + dSigma)),
        sigmaMax: Math.max(-8, Math.min(6, sv.sigmaMax + dSigma)),
        tMin: Math.max(-8, Math.min(100000, sv.tMin + dT)),
        tMax: Math.max(-6, Math.min(100050, sv.tMax + dT)),
      });
    };
    const onWinUp = () => {
      if (dragRef.current?.active) {
        dragRef.current.active = false;
        setIsInteracting(false);
      }
    };
    window.addEventListener('mousemove', onWinMove);
    window.addEventListener('mouseup', onWinUp);
    return () => {
      window.removeEventListener('mousemove', onWinMove);
      window.removeEventListener('mouseup', onWinUp);
    };
  }, [setViewport]);

  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error('2D Shader error:', gl.getShaderInfoLog(sh));
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_2D);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_2D);
    const prog2D = gl.createProgram()!;
    gl.attachShader(prog2D, vs);
    gl.attachShader(prog2D, fs);
    gl.linkProgram(prog2D);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    const quadVao = gl.createVertexArray()!;
    gl.bindVertexArray(quadVao);
    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog2D, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    glStateRef.current = {
      gl,
      prog2D,
      uSigmaRange: gl.getUniformLocation(prog2D, 'u_sigmaRange'),
      uTRange: gl.getUniformLocation(prog2D, 'u_tRange'),
      uMagGain: gl.getUniformLocation(prog2D, 'u_magGain'),
      uShowContours: gl.getUniformLocation(prog2D, 'u_showContours'),
      uWeights: gl.getUniformLocation(prog2D, 'u_weights'),
      quadVao,
    };

    return () => {
      gl.deleteProgram(prog2D);
      if (quadBuf) gl.deleteBuffer(quadBuf);
      gl.deleteVertexArray(quadVao);
    };
  }, []);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const overlay = overlayCanvasRef.current;
    const state = glStateRef.current;
    if (!glCanvas || !overlay || !state) return;

    const renderFrame = () => {
      const { gl, prog2D, uSigmaRange, uTRange, uMagGain, uShowContours, uWeights, quadVao } = state;
      const rect = glCanvas.getBoundingClientRect();
      const dpr = getAdaptiveDpr(isInteracting);
      const width = Math.max(300, Math.floor(rect.width * dpr));
      const height = Math.max(240, Math.floor(rect.height * dpr));

      if (glCanvas.width !== width || glCanvas.height !== height) {
        glCanvas.width = width;
        glCanvas.height = height;
        overlay.width = width;
        overlay.height = height;
      }

      gl.viewport(0, 0, width, height);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(prog2D);
      gl.bindVertexArray(quadVao);
      gl.uniform2f(uSigmaRange, viewport.sigmaMin, viewport.sigmaMax);
      gl.uniform2f(uTRange, viewport.tMin, viewport.tMax);
      gl.uniform1f(uMagGain, magGain);
      gl.uniform1i(uShowContours, showContours ? 1 : 0);
      const weights = borweinWeightsGpu.length >= 9 ? borweinWeightsGpu.slice(0, 9) : fallbackWeights;
      gl.uniform1fv(uWeights, weights);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      const ctx = overlay.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      hitTargetsRef.current = [];

      const sigmaSpan = Math.max(1e-5, viewport.sigmaMax - viewport.sigmaMin);
      const tSpan = Math.max(1e-5, viewport.tMax - viewport.tMin);
      const toX = (s: number) => ((s - viewport.sigmaMin) / sigmaSpan) * width;
      const toY = (t: number) => (1 - (t - viewport.tMin) / tSpan) * height;

      const placedBoxes: Box2D[] = [];

      const drawTag = (
        xCenter: number,
        yTop: number,
        text: string,
        bg: string,
        fg: string,
        border: string,
        force = false
      ): boolean => {
        ctx.font = `600 ${9.5 * dpr}px "JetBrains Mono", monospace`;
        const w = ctx.measureText(text).width + 10 * dpr;
        const h = 15 * dpr;
        const left = Math.max(6 * dpr, Math.min(width - w - 6 * dpr, xCenter - w / 2));
        const box: Box2D = { left, top: yTop, right: left + w, bottom: yTop + h };
        if (!force && overlapsAny(box, placedBoxes, 8 * dpr)) return false;
        placedBoxes.push(box);
        ctx.fillStyle = bg;
        ctx.fillRect(box.left, box.top, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 1 * dpr;
        ctx.strokeRect(box.left, box.top, w, h);
        ctx.fillStyle = fg;
        ctx.fillText(text, box.left + 5 * dpr, box.top + 11 * dpr);
        return true;
      };

      // Clean non-intrusive top line guides for key vertical lines only
      if (viewport.sigmaMin <= 0.5 && viewport.sigmaMax >= 0.5) {
        drawTag(toX(0.5), 8 * dpr, 'Re=1/2', 'rgba(255,247,237,0.92)', '#C2410C', '#FB923C');
      }
      if (viewport.sigmaMin <= 0 && viewport.sigmaMax >= 0) {
        drawTag(toX(0), 8 * dpr, 'Re=0', 'rgba(255,255,255,0.88)', '#334155', '#CBD5E1');
      }
      if (viewport.sigmaMin <= 1 && viewport.sigmaMax >= 1) {
        drawTag(toX(1), 8 * dpr, 'Re=1', 'rgba(255,255,255,0.88)', '#334155', '#CBD5E1');
      }

      if (showGramLines && huntResult && tSpan <= 45) {
        ctx.save();
        ctx.setLineDash([4 * dpr, 4 * dpr]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
        ctx.lineWidth = 1 * dpr;
        for (const gp of huntResult.gramPoints) {
          if (gp.t < viewport.tMin || gp.t > viewport.tMax) continue;
          const gy = toY(gp.t);
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(width, gy);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (viewport.sigmaMin <= 1 && viewport.sigmaMax >= 1 && viewport.tMin <= 0 && viewport.tMax >= 0) {
        const px = toX(1);
        const py = toY(0);
        const r = 6 * dpr;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#BE123C';
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.moveTo(px, py - r);
        ctx.lineTo(px + r, py);
        ctx.lineTo(px, py + r);
        ctx.lineTo(px - r, py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        drawTag(px + 42 * dpr, py - 8 * dpr, 'Pole s=1', 'rgba(255,255,255,0.92)', '#BE123C', '#FDA4AF');
      }

      if (viewport.tMin <= 0 && viewport.tMax >= 0) {
        for (let k = -2; k >= Math.ceil(viewport.sigmaMin); k -= 2) {
          if (k > viewport.sigmaMax) continue;
          const tx = toX(k);
          const ty = toY(0);
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 1.5 * dpr;
          ctx.fillRect(tx - 3.5 * dpr, ty - 3.5 * dpr, 7 * dpr, 7 * dpr);
          ctx.strokeRect(tx - 3.5 * dpr, ty - 3.5 * dpr, 7 * dpr, 7 * dpr);
          drawTag(tx, ty + 8 * dpr, `s=${k}`, 'rgba(255,255,255,0.9)', '#0F172A', '#CBD5E1');
        }
      }

      if (huntResult) {
        const visibleZeros = huntResult.zeros
          .map((z, idx) => ({ z, idx }))
          .filter(
            ({ z }) =>
              z.gamma >= viewport.tMin &&
              z.gamma <= viewport.tMax &&
              z.beta >= viewport.sigmaMin &&
              z.beta <= viewport.sigmaMax
          );

        visibleZeros.forEach(({ z, idx }) => {
          const zx = toX(z.beta);
          const zy = toY(z.gamma);
          hitTargetsRef.current.push({ idx, x: zx / dpr, y: zy / dpr });

          const isSelected = selectedZeroIndex === idx;
          if (isSelected) {
            ctx.beginPath();
            ctx.arc(zx, zy, 10 * dpr, 0, Math.PI * 2);
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 1.8 * dpr;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(zx, zy, (isSelected ? 5 : 3.5) * dpr, 0, Math.PI * 2);
          ctx.fillStyle = z.isLehmerPair
            ? '#E11D48'
            : isSelected
            ? '#F59E0B'
            : z.vortexVerified
            ? '#10B981'
            : '#94A3B8';
          ctx.fill();
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 1.3 * dpr;
          ctx.stroke();

          // Keep zero badges uncluttered: always show selected zero; otherwise only show well-spaced labels when <= 8 visible
          if (isSelected || visibleZeros.length <= 8) {
            const label = isSelected
              ? `#${z.index} ${z.gamma.toFixed(3)} ↺`
              : `#${z.index} ${z.gamma.toFixed(2)}`;
            drawTag(
              zx + 46 * dpr,
              zy - 8 * dpr,
              label,
              isSelected ? 'rgba(254,243,199,0.96)' : 'rgba(255,255,255,0.88)',
              '#0F172A',
              isSelected ? '#D97706' : '#CBD5E1',
              isSelected
            );
          }
        });
      }
    };

    renderFrame();
    const ro = new ResizeObserver(renderFrame);
    ro.observe(glCanvas);
    return () => ro.disconnect();
  }, [
    viewport,
    magGain,
    showContours,
    showGramLines,
    borweinWeightsGpu,
    fallbackWeights,
    huntResult,
    selectedZeroIndex,
    isInteracting,
  ]);

  const zoomCenter = (factor: number) => {
    const sMid = 0.5 * (viewport.sigmaMin + viewport.sigmaMax);
    const tMid = 0.5 * (viewport.tMin + viewport.tMax);
    const sHalf = Math.max(0.2, Math.min(3.5, 0.5 * (viewport.sigmaMax - viewport.sigmaMin) * factor));
    const tHalf = Math.max(0.5, Math.min(45, 0.5 * (viewport.tMax - viewport.tMin) * factor));
    setViewport({
      sigmaMin: sMid - sHalf,
      sigmaMax: sMid + sHalf,
      tMin: Math.max(-8, tMid - tHalf),
      tMax: Math.min(100050, tMid + tHalf),
    });
  };

  const handleTouchStart2D = (e: React.TouchEvent<HTMLCanvasElement>) => {
    setIsInteracting(true);
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchRef.current = {
        mode: 'pan',
        startX: t.clientX,
        startY: t.clientY,
        startVp: viewport,
        startPinchDist: 0,
        rectW: rect.width,
        rectH: rect.height,
      };
    } else if (e.touches.length >= 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchRef.current = {
        mode: 'pinch',
        startX: 0,
        startY: 0,
        startVp: viewport,
        startPinchDist: Math.max(10, d),
        rectW: rect.width,
        rectH: rect.height,
      };
    }
  };

  const handleTouchMove2D = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const tr = touchRef.current;
    const sv = tr.startVp;
    if (tr.mode === 'pan' && e.touches.length === 1) {
      const cx = e.touches[0].clientX;
      const cy = e.touches[0].clientY;
      if (rafTouchRef.current !== null) cancelAnimationFrame(rafTouchRef.current);
      rafTouchRef.current = requestAnimationFrame(() => {
        const dx = cx - tr.startX;
        const dy = cy - tr.startY;
        const dSigma = -(dx / Math.max(1, tr.rectW)) * (sv.sigmaMax - sv.sigmaMin);
        const dT = (dy / Math.max(1, tr.rectH)) * (sv.tMax - sv.tMin);
        setViewport({
          sigmaMin: Math.max(-10, Math.min(4, sv.sigmaMin + dSigma)),
          sigmaMax: Math.max(-8, Math.min(6, sv.sigmaMax + dSigma)),
          tMin: Math.max(-8, Math.min(100000, sv.tMin + dT)),
          tMax: Math.max(-6, Math.min(100050, sv.tMax + dT)),
        });
      });
    } else if (tr.mode === 'pinch' && e.touches.length >= 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (rafTouchRef.current !== null) cancelAnimationFrame(rafTouchRef.current);
      rafTouchRef.current = requestAnimationFrame(() => {
        const factor = Math.max(0.25, Math.min(4.0, tr.startPinchDist / Math.max(10, d)));
        const sMid = 0.5 * (sv.sigmaMin + sv.sigmaMax);
        const tMid = 0.5 * (sv.tMin + sv.tMax);
        const sHalf = Math.max(0.2, Math.min(4.5, 0.5 * (sv.sigmaMax - sv.sigmaMin) * factor));
        const tHalf = Math.max(0.5, Math.min(60, 0.5 * (sv.tMax - sv.tMin) * factor));
        setViewport({
          sigmaMin: sMid - sHalf,
          sigmaMax: sMid + sHalf,
          tMin: Math.max(-8, tMid - tHalf),
          tMax: Math.min(100050, tMid + tHalf),
        });
      });
    }
  };

  const handleTouchEnd2D = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchRef.current = {
        mode: 'pan',
        startX: t.clientX,
        startY: t.clientY,
        startVp: viewport,
        startPinchDist: 0,
        rectW: rect.width,
        rectH: rect.height,
      };
    } else {
      touchRef.current.mode = 'none';
      setIsInteracting(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoomCenter(e.deltaY > 0 ? 1.15 : 0.87);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const boxRect = canvasBoxRef.current?.getBoundingClientRect() ?? rect;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const sigma = viewport.sigmaMin + (x / rect.width) * (viewport.sigmaMax - viewport.sigmaMin);
    const t = viewport.tMin + (1 - y / rect.height) * (viewport.tMax - viewport.tMin);
    const nearPole = Math.hypot(sigma - 1, t) < 0.06;
    let nearTrivialZero: number | null = null;
    if (Math.abs(t) < 0.12 && sigma < -1.5) {
      const nearestEven = Math.round(sigma / 2) * 2;
      if (nearestEven <= -2 && Math.abs(sigma - nearestEven) < 0.12) nearTrivialZero = nearestEven;
    }
    const evalResult = !nearPole
      ? zetaDetailed({ re: sigma, im: t })
      : zetaDetailed({ re: 1, im: 0 });

    const nearbyZero =
      huntResult?.zeros.find(
        (z) => Math.abs(t - z.gamma) < 0.35 && Math.abs(sigma - 0.5) < 0.25
      ) ?? null;

    setHoverInfo({
      sigma,
      t,
      clientX: e.clientX - boxRect.left,
      clientY: e.clientY - boxRect.top,
      boxW: boxRect.width,
      boxH: boxRect.height,
      evalResult,
      nearPole,
      nearTrivialZero,
      nearbyZero,
    });
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.moved) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let bestIdx: number | null = null;
    let bestDist = 14;
    for (const h of hitTargetsRef.current) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = h.idx;
      }
    }
    if (bestIdx !== null) setSelectedZeroIndex(bestIdx);
  };

  const toggleFullscreen = async () => {
    if (!sectionRef.current) return;
    if (!document.fullscreenElement) await sectionRef.current.requestFullscreen();
    else await document.exitFullscreen();
  };

  const selectedZero =
    huntResult && selectedZeroIndex !== null ? huntResult.zeros[selectedZeroIndex] ?? null : null;

  const explanation = useMemo(
    () => generateComplexPlaneExplanation(viewport, huntResult?.zeros ?? [], selectedZero),
    [viewport, huntResult?.zeros, selectedZero]
  );

  const sigmaTicks = useMemo(
    () => Array.from({ length: 5 }, (_, i) => viewport.sigmaMin + (i / 4) * (viewport.sigmaMax - viewport.sigmaMin)),
    [viewport.sigmaMin, viewport.sigmaMax]
  );
  const tTicks = useMemo(
    () => Array.from({ length: 5 }, (_, i) => viewport.tMax - (i / 4) * (viewport.tMax - viewport.tMin)),
    [viewport.tMin, viewport.tMax]
  );

  const tooltipPos = hoverInfo
    ? {
        left:
          hoverInfo.clientX + 315 > hoverInfo.boxW
            ? Math.max(8, hoverInfo.clientX - 310)
            : Math.max(8, hoverInfo.clientX + 14),
        top:
          hoverInfo.clientY + 170 > hoverInfo.boxH
            ? Math.max(8, hoverInfo.clientY - 160)
            : Math.max(8, hoverInfo.clientY + 12),
      }
    : null;

  return (
    <section ref={sectionRef} className="rounded-lg border border-stone-200 bg-white overflow-hidden flex flex-col">
      <div className="px-4 py-2.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900">
            2D Complex Plane Domain Coloring
          </h2>
          <span className="font-mono text-[11px] text-slate-600 bg-stone-100 border border-stone-200 px-2 py-0.5 rounded">
            σ ∈ [{viewport.sigmaMin.toFixed(2)}, {viewport.sigmaMax.toFixed(2)}] × t ∈ [{viewport.tMin.toFixed(2)}, {viewport.tMax.toFixed(2)}]
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                viewMode === '3d' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Box className="h-3.5 w-3.5 text-emerald-600" />
              3D Surface
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                viewMode === '2d' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Compass className="h-3.5 w-3.5 text-blue-600" />
              2D Plane
            </button>
          </div>

          <button
            type="button"
            onClick={() => zoomCenter(0.75)}
            className="p-1.5 rounded-md bg-stone-100 hover:bg-stone-200 text-slate-700 border border-stone-200"
            title="Zoom in"
            aria-label="Zoom in 2D"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => zoomCenter(1.33)}
            className="p-1.5 rounded-md bg-stone-100 hover:bg-stone-200 text-slate-700 border border-stone-200"
            title="Zoom out"
            aria-label="Zoom out 2D"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewport({ sigmaMin: -1.0, sigmaMax: 2.0, tMin, tMax })}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-stone-100 hover:bg-stone-200 text-xs font-medium text-slate-700 border border-stone-200"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Full Hunt
          </button>
          <button
            type="button"
            onClick={() => setViewport({ sigmaMin: -5.5, sigmaMax: 2.5, tMin: -4, tMax: 4 })}
            className="px-2.5 py-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-xs font-medium text-rose-800 border border-rose-200"
          >
            Pole &amp; Trivial
          </button>
          <button
            type="button"
            onClick={() => focusOnZero(selectedZero?.gamma ?? huntResult?.zeros[0]?.gamma ?? 14.135)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-blue-50 hover:bg-blue-100 text-xs font-medium text-blue-700 border border-blue-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => setShowControls((v) => !v)}
            className={`p-1.5 rounded-md border ${
              showControls
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-stone-100 hover:bg-stone-200 text-slate-700 border-stone-200'
            }`}
            title="Display options"
            aria-label="Display options"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-md bg-stone-100 hover:bg-stone-200 text-slate-700 border border-stone-200"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {showControls && (
        <div className="px-4 py-2 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2">
            <span className="font-medium text-slate-600">Brightness Gain</span>
            <input
              type="range"
              min={0.3}
              max={1.8}
              step={0.05}
              value={magGain}
              onChange={(e) => setMagGain(Number(e.target.value))}
              className="w-24 accent-blue-600"
            />
            <span className="font-mono text-slate-700">{magGain.toFixed(2)}</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showContours}
              onChange={(e) => setShowContours(e.target.checked)}
              className="accent-blue-600"
            />
            <span className="text-slate-700">Magnitude Isolines</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showGramLines}
              onChange={(e) => setShowGramLines(e.target.checked)}
              className="accent-blue-600"
            />
            <span className="text-slate-700">Gram Lines</span>
          </label>
          <span className="text-[11px] text-slate-500 ml-auto">Drag to pan • Ctrl+Scroll zoom</span>
        </div>
      )}

      <div className="p-3.5 bg-stone-50/40 space-y-2.5">
        <div className="grid grid-cols-[40px_1fr] sm:grid-cols-[48px_1fr] gap-2">
          <div
            className={`flex flex-col justify-between items-end pr-1 py-1 text-[10px] sm:text-[11px] font-mono text-slate-500 ${
              isFullscreen ? 'h-[68vh]' : 'h-[320px] sm:h-[390px] lg:h-[420px]'
            }`}
          >
            {tTicks.map((val, idx) => (
              <span key={idx}>{val.toFixed(1)}</span>
            ))}
          </div>

          <div
            ref={canvasBoxRef}
            className={`relative w-full ${
              isFullscreen ? 'h-[68vh]' : 'h-[320px] sm:h-[390px] lg:h-[420px]'
            } rounded-lg overflow-hidden border border-stone-300 bg-slate-100 select-none`}
          >
            <canvas ref={glCanvasRef} className="absolute inset-0 w-full h-full block" />
            <canvas
              ref={overlayCanvasRef}
              onWheel={handleWheel}
              onClick={handleClick}
              onMouseDown={(e) => {
                setIsInteracting(true);
                const rect = e.currentTarget.getBoundingClientRect();
                dragRef.current = {
                  active: true,
                  moved: false,
                  startX: e.clientX,
                  startY: e.clientY,
                  startVp: viewport,
                  rectW: rect.width,
                  rectH: rect.height,
                };
              }}
              onMouseLeave={() => setHoverInfo(null)}
              onMouseMove={handleMouseMove}
              onTouchStart={handleTouchStart2D}
              onTouchMove={handleTouchMove2D}
              onTouchEnd={handleTouchEnd2D}
              onTouchCancel={handleTouchEnd2D}
              className="touch-none absolute inset-0 w-full h-full block cursor-crosshair"
            />

            {hoverInfo && tooltipPos && (
              <div
                className="pointer-events-none absolute z-20 px-3 py-2 rounded-md bg-white/95 shadow-md border border-stone-200 text-[11px] font-mono text-slate-800 space-y-0.5 w-[295px]"
                style={{ left: tooltipPos.left, top: tooltipPos.top }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    s = {hoverInfo.sigma.toFixed(4)} {hoverInfo.t >= 0 ? '+' : '−'}{' '}
                    {Math.abs(hoverInfo.t).toFixed(4)}i
                  </span>
                  {hoverInfo.evalResult && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase ${
                        hoverInfo.evalResult.evaluationStatus === 'singularity'
                          ? 'bg-rose-100 text-rose-800'
                          : hoverInfo.evalResult.evaluationStatus === 'trivial-zero'
                          ? 'bg-teal-100 text-teal-800'
                          : hoverInfo.evalResult.evaluationStatus === 'near-non-trivial-zero'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {hoverInfo.evalResult.evaluationStatus}
                    </span>
                  )}
                </div>

                {hoverInfo.nearPole ? (
                  <div className="text-rose-700 font-semibold">
                    Simple Pole Singularity (ζ(s) → ∞ as s → 1)
                  </div>
                ) : hoverInfo.nearTrivialZero !== null ? (
                  <div className="text-teal-700 font-semibold">
                    Trivial Zero at s = {hoverInfo.nearTrivialZero} (ζ = 0)
                  </div>
                ) : hoverInfo.evalResult ? (
                  <>
                    <div className="text-slate-700">
                      ζ(s) = {hoverInfo.evalResult.value.re.toFixed(5)}{' '}
                      {hoverInfo.evalResult.value.im >= 0 ? '+' : '−'}{' '}
                      {Math.abs(hoverInfo.evalResult.value.im).toFixed(5)}i
                    </div>
                    <div className="text-blue-700 font-semibold">
                      |ζ| = <ScientificNumber value={cAbs(hoverInfo.evalResult.value)} decimals={2} /> | arg ={' '}
                      {cArg(hoverInfo.evalResult.value).toFixed(3)} rad
                    </div>
                    <div className="text-[10px] text-slate-500 flex flex-wrap justify-between gap-1 pt-0.5 border-t border-stone-100">
                      <span>{hoverInfo.evalResult.method}</span>
                      <span>
                        ~{hoverInfo.evalResult.estimatedPrecisionDigits}d • err≤
                        <ScientificNumber value={hoverInfo.evalResult.estimatedError} decimals={0} />
                      </span>
                    </div>
                    {hoverInfo.nearbyZero && (
                      <div className="text-[10px] text-emerald-700 font-semibold">
                        Near #{hoverInfo.nearbyZero.index}: winding{' '}
                        {hoverInfo.nearbyZero.windingNumber !== null
                          ? `+${hoverInfo.nearbyZero.windingNumber} (${hoverInfo.nearbyZero.vortexVerified ? 'verified' : 'candidate'})`
                          : 'N/A'}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-slate-500">GPU Riemann–Siegel region (|t| &gt; 600)</div>
                )}
              </div>
            )}
          </div>

          <div className="text-[10px] font-mono text-slate-400 text-right pr-1">t</div>
          <div className="flex justify-between items-center px-1 text-[11px] font-mono text-slate-500">
            {sigmaTicks.map((val, idx) => (
              <span key={idx}>σ = {val.toFixed(2)}</span>
            ))}
          </div>
        </div>

        <div className="rounded-md bg-white border border-stone-200 px-3 py-2 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800">Phase arg ζ:</span>
            <span className="font-mono">−π</span>
            <div
              className="h-2.5 w-28 rounded-xs border border-stone-300"
              style={{
                background:
                  'linear-gradient(to right, hsl(0,78%,50%), hsl(60,78%,50%), hsl(120,78%,50%), hsl(180,78%,50%), hsl(240,78%,50%), hsl(300,78%,50%), hsl(360,78%,50%))',
              }}
            />
            <span className="font-mono">+π</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800">Magnitude |ζ|:</span>
            <span className="font-mono">0</span>
            <div
              className="h-2.5 w-24 rounded-xs border border-stone-300"
              style={{
                background: 'linear-gradient(to right, #0f172a, #2563eb, #93c5fd, #ffffff)',
              }}
            />
            <span className="font-mono">∞</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500 border border-slate-900" />
              Winding +1 zero
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rotate-45 bg-white border-2 border-rose-700" />
              Pole s=1
            </span>
          </div>
        </div>
      </div>

      <ScientificExplanationSection title="2D Complex Plane" explanation={explanation} />
    </section>
  );
}