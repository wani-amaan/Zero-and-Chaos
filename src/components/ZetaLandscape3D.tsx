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
  computeBorweinWeights,
  zeta,
  zetaDetailed,
  type ZetaEvaluation,
} from '../math/zetaCore';
import {
  buildAdaptiveSurfaceMesh,
  evalSurfaceHeightJS,
  FRAGMENT_3D,
  HEIGHT_CAP_RAW,
  VERTEX_3D,
  type HeightScaleMode,
} from '../math/zetaShader';
import { generate3DLandscapeExplanation } from '../math/explanationEngine';
import { useZetaStore } from '../store/useZetaStore';
import { getAdaptiveDpr, isTouchOrCompactDevice } from '../utils/devicePerf';
import { ScientificNumber } from './ScientificNumber';
import { ScientificExplanationSection } from './ScientificExplanationSection';

interface Box2D {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface HoverSamplePt {
  sigma: number;
  t: number;
  wx: number;
  wy: number;
  wz: number;
  hVal: number;
}

function overlapsAny(box: Box2D, placed: Box2D[], pad = 4): boolean {
  return placed.some(
    (p) =>
      box.left - pad < p.right &&
      box.right + pad > p.left &&
      box.top - pad < p.bottom &&
      box.bottom + pad > p.top
  );
}

function buildOrbitMvp(aspect: number, yawDeg: number, pitchDeg: number, dist: number): Float32Array {
  const fov = (40 * Math.PI) / 180;
  const near = 0.1;
  const far = 50;
  const f = 1 / Math.tan(fov / 2);
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;

  const target = [0, 0.28, 0];
  const camX = target[0] + dist * Math.cos(pitch) * Math.sin(yaw);
  const camY = target[1] + dist * Math.sin(pitch);
  const camZ = target[2] + dist * Math.cos(pitch) * Math.cos(yaw);

  const zx = camX - target[0];
  const zy = camY - target[1];
  const zz = camZ - target[2];
  const zLen = Math.hypot(zx, zy, zz);
  const fz = [zx / zLen, zy / zLen, zz / zLen];

  const xx = fz[2];
  const xz = -fz[0];
  const xLen = Math.hypot(xx, xz) || 1;
  const fx = [xx / xLen, 0, xz / xLen];

  const fy = [
    fz[1] * fx[2] - fz[2] * fx[1],
    fz[2] * fx[0] - fz[0] * fx[2],
    fz[0] * fx[1] - fz[1] * fx[0],
  ];

  const view = [
    fx[0], fy[0], fz[0], 0,
    fx[1], fy[1], fz[1], 0,
    fx[2], fy[2], fz[2], 0,
    -(fx[0] * camX + fx[1] * camY + fx[2] * camZ),
    -(fy[0] * camX + fy[1] * camY + fy[2] * camZ),
    -(fz[0] * camX + fz[1] * camY + fz[2] * camZ),
    1,
  ];

  const nf = 1 / (near - far);
  const proj = [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ];

  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        proj[0 * 4 + r] * view[c * 4 + 0] +
        proj[1 * 4 + r] * view[c * 4 + 1] +
        proj[2 * 4 + r] * view[c * 4 + 2] +
        proj[3 * 4 + r] * view[c * 4 + 3];
    }
  }
  return out;
}

function projectPoint3D(
  wx: number,
  wy: number,
  wz: number,
  mvp: Float32Array,
  width: number,
  height: number
): { x: number; y: number; visible: boolean } {
  const cx = mvp[0] * wx + mvp[4] * wy + mvp[8] * wz + mvp[12];
  const cy = mvp[1] * wx + mvp[5] * wy + mvp[9] * wz + mvp[13];
  const cw = mvp[3] * wx + mvp[7] * wy + mvp[11] * wz + mvp[15];
  if (cw <= 0.05) return { x: 0, y: 0, visible: false };
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (1 - (ndcY * 0.5 + 0.5)) * height,
    visible: ndcX >= -1.08 && ndcX <= 1.08 && ndcY >= -1.08 && ndcY <= 1.08,
  };
}

export function ZetaLandscape3D() {
  const sectionRef = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const glStateRef = useRef<{
    gl: WebGL2RenderingContext;
    prog3D: WebGLProgram;
    uSigmaRange: WebGLUniformLocation | null;
    uTRange: WebGLUniformLocation | null;
    uHeightMode: WebGLUniformLocation | null;
    uMvp: WebGLUniformLocation | null;
    uWeights: WebGLUniformLocation | null;
    meshVao: WebGLVertexArrayObject;
    meshVbo: WebGLBuffer;
    meshEbo: WebGLBuffer;
    meshIndexCount: number;
  } | null>(null);

  const mvpRef = useRef<Float32Array | null>(null);
  const rafTouchRef = useRef<number | null>(null);
  const hoverGridCacheRef = useRef<{ key: string; pts: HoverSamplePt[] } | null>(null);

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

  const [scaleMode, setScaleMode] = useState<HeightScaleMode>('log');
  const [showControls, setShowControls] = useState(false);
  const [orbit, setOrbit] = useState({ yaw: -38, pitch: 28, dist: 4.2 });
  const [isDragging, setIsDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [hoverPt, setHoverPt] = useState<{
    sigma: number;
    t: number;
    hVal: number;
    evalResult: ZetaEvaluation | null;
    clientX: number;
    clientY: number;
    boxW: number;
    boxH: number;
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    shift: boolean;
    startX: number;
    startY: number;
    startOrbit: typeof orbit;
    startVp: typeof viewport;
    rectW: number;
    rectH: number;
  } | null>(null);

  const touchRef = useRef<{
    mode: 'none' | 'orbit' | 'pinch';
    startX: number;
    startY: number;
    startOrbit: typeof orbit;
    startPinchDist: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startOrbit: { yaw: -38, pitch: 28, dist: 4.2 },
    startPinchDist: 0,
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

      if (d.shift) {
        const sv = d.startVp;
        const dSigma = -(dx / Math.max(1, d.rectW)) * (sv.sigmaMax - sv.sigmaMin);
        const dT = (dy / Math.max(1, d.rectH)) * (sv.tMax - sv.tMin);
        setViewport({
          sigmaMin: Math.max(-12, Math.min(6, sv.sigmaMin + dSigma)),
          sigmaMax: Math.max(-10, Math.min(8, sv.sigmaMax + dSigma)),
          tMin: Math.max(-10, Math.min(100000, sv.tMin + dT)),
          tMax: Math.max(-8, Math.min(100050, sv.tMax + dT)),
        });
      } else {
        setOrbit({
          ...d.startOrbit,
          yaw: d.startOrbit.yaw - dx * 0.45,
          pitch: Math.max(-85, Math.min(89, d.startOrbit.pitch + dy * 0.35)),
        });
      }
    };

    const onWinUp = () => {
      if (dragRef.current?.active) {
        dragRef.current.active = false;
        setIsDragging(false);
      }
    };

    window.addEventListener('mousemove', onWinMove);
    window.addEventListener('mouseup', onWinUp);
    return () => {
      window.removeEventListener('mousemove', onWinMove);
      window.removeEventListener('mouseup', onWinUp);
    };
  }, [setViewport]);

  const adaptiveMesh = useMemo(() => {
    const zeroGammas = (huntResult?.zeros ?? []).map((z) => z.gamma);
    const compact = isTouchOrCompactDevice();
    return buildAdaptiveSurfaceMesh(
      viewport.sigmaMin,
      viewport.sigmaMax,
      viewport.tMin,
      viewport.tMax,
      zeroGammas,
      compact ? 68 : 104,
      compact ? 78 : 120
    );
  }, [viewport, huntResult?.zeros]);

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
        console.error('3D Shader error:', gl.getShaderInfoLog(sh));
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_3D);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_3D);
    const prog3D = gl.createProgram()!;
    gl.attachShader(prog3D, vs);
    gl.attachShader(prog3D, fs);
    gl.linkProgram(prog3D);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    const meshVao = gl.createVertexArray()!;
    gl.bindVertexArray(meshVao);
    const meshVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, meshVbo);
    const loc = gl.getAttribLocation(prog3D, 'a_uv');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const meshEbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshEbo);

    glStateRef.current = {
      gl,
      prog3D,
      uSigmaRange: gl.getUniformLocation(prog3D, 'u_sigmaRange'),
      uTRange: gl.getUniformLocation(prog3D, 'u_tRange'),
      uHeightMode: gl.getUniformLocation(prog3D, 'u_heightMode'),
      uMvp: gl.getUniformLocation(prog3D, 'u_mvp'),
      uWeights: gl.getUniformLocation(prog3D, 'u_weights'),
      meshVao,
      meshVbo,
      meshEbo,
      meshIndexCount: 0,
    };

    return () => {
      gl.deleteProgram(prog3D);
      gl.deleteBuffer(meshVbo);
      gl.deleteBuffer(meshEbo);
      gl.deleteVertexArray(meshVao);
    };
  }, []);

  useEffect(() => {
    const state = glStateRef.current;
    if (!state) return;
    const { gl, meshVao, meshVbo, meshEbo } = state;
    gl.bindVertexArray(meshVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, meshVbo);
    gl.bufferData(gl.ARRAY_BUFFER, adaptiveMesh.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshEbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, adaptiveMesh.indices, gl.STATIC_DRAW);
    state.meshIndexCount = adaptiveMesh.indices.length;
  }, [adaptiveMesh]);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const overlay = overlayCanvasRef.current;
    const state = glStateRef.current;
    if (!glCanvas || !overlay || !state) return;

    const renderFrame = () => {
      const { gl, prog3D, uSigmaRange, uTRange, uHeightMode, uMvp, uWeights, meshVao, meshIndexCount } = state;
      if (meshIndexCount === 0) return;
      const rect = glCanvas.getBoundingClientRect();
      const dpr = getAdaptiveDpr(isDragging);
      const width = Math.max(300, Math.floor(rect.width * dpr));
      const height = Math.max(240, Math.floor(rect.height * dpr));

      if (glCanvas.width !== width || glCanvas.height !== height) {
        glCanvas.width = width;
        glCanvas.height = height;
        overlay.width = width;
        overlay.height = height;
      }

      gl.viewport(0, 0, width, height);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0.976, 0.973, 0.961, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const mvp = buildOrbitMvp(width / height, orbit.yaw, orbit.pitch, orbit.dist);
      mvpRef.current = mvp;

      const modeInt = scaleMode === 'raw-capped' ? 0 : scaleMode === 'asinh' ? 2 : 1;
      gl.useProgram(prog3D);
      gl.bindVertexArray(meshVao);
      gl.uniform2f(uSigmaRange, viewport.sigmaMin, viewport.sigmaMax);
      gl.uniform2f(uTRange, viewport.tMin, viewport.tMax);
      gl.uniform1i(uHeightMode, modeInt);
      gl.uniformMatrix4fv(uMvp, false, mvp);
      const weights = borweinWeightsGpu.length >= 9 ? borweinWeightsGpu.slice(0, 9) : fallbackWeights;
      gl.uniform1fv(uWeights, weights);
      gl.drawElements(gl.TRIANGLES, meshIndexCount, gl.UNSIGNED_INT, 0);

      const ctx = overlay.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      hitTargetsRef.current = [];

      const placedLabels: Box2D[] = [];
      const drawSafeText = (x: number, y: number, text: string, color = '#334155') => {
        ctx.font = `600 ${9.5 * dpr}px "JetBrains Mono", monospace`;
        const w = ctx.measureText(text).width;
        const h = 11 * dpr;
        const box: Box2D = { left: x - w / 2, top: y - h, right: x + w / 2, bottom: y + 2 * dpr };
        if (overlapsAny(box, placedLabels, 6 * dpr)) return;
        placedLabels.push(box);
        ctx.fillStyle = color;
        ctx.fillText(text, box.left, y);
      };

      const corners = [
        projectPoint3D(-1.1, 0, -1.2, mvp, width, height),
        projectPoint3D(1.1, 0, -1.2, mvp, width, height),
        projectPoint3D(1.1, 0, 1.2, mvp, width, height),
        projectPoint3D(-1.1, 0, 1.2, mvp, width, height),
      ];
      if (corners.every((c) => c.visible)) {
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.42)';
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        ctx.moveTo(corners[0].x, corners[0].y);
        corners.slice(1).forEach((c) => ctx.lineTo(c.x, c.y));
        ctx.closePath();
        ctx.stroke();
      }

      const yawRad = (orbit.yaw * Math.PI) / 180;
      const cosY = Math.cos(yawRad);
      const sinY = Math.sin(yawRad);
      const sigmaLabelZ = cosY >= 0 ? 1.36 : -1.36;
      const tLabelX = sinY <= 0 ? 1.30 : -1.30;
      const poleX = sinY <= 0 ? -1.1 : 1.1;
      const poleZ = cosY >= 0 ? -1.2 : 1.2;

      const zBot = projectPoint3D(poleX, 0, poleZ, mvp, width, height);
      const zTop = projectPoint3D(poleX, 1.15, poleZ, mvp, width, height);
      if (zBot.visible && zTop.visible) {
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.5)';
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        ctx.moveTo(zBot.x, zBot.y);
        ctx.lineTo(zTop.x, zTop.y);
        ctx.stroke();

        const titlePt = projectPoint3D(poleX, 1.26, poleZ, mvp, width, height);
        const scaleTag =
          scaleMode === 'raw-capped' ? '|ζ(s)|' : scaleMode === 'log' ? 'ln(1+|ζ|)' : 'asinh|ζ|';
        if (titlePt.visible) drawSafeText(titlePt.x, titlePt.y, scaleTag, '#0F172A');

        const midLabel =
          scaleMode === 'raw-capped'
            ? (HEIGHT_CAP_RAW / 2).toFixed(1)
            : evalSurfaceHeightJS(5, scaleMode).toFixed(2);
        const topLabel = scaleMode === 'raw-capped' ? `${HEIGHT_CAP_RAW.toFixed(1)}` : '1.00';
        const pMid = projectPoint3D(poleX * 1.07, 0.575, poleZ, mvp, width, height);
        const pMax = projectPoint3D(poleX * 1.07, 1.15, poleZ, mvp, width, height);
        if (pMid.visible) drawSafeText(pMid.x, pMid.y, midLabel, '#475569');
        if (pMax.visible) drawSafeText(pMax.x, pMax.y, topLabel, '#475569');
      }

      for (const uFrac of [0.16, 0.5, 0.84]) {
        const sVal = viewport.sigmaMin + uFrac * (viewport.sigmaMax - viewport.sigmaMin);
        const pt = projectPoint3D((uFrac - 0.5) * 2.2, 0, sigmaLabelZ, mvp, width, height);
        if (pt.visible) drawSafeText(pt.x, pt.y + 8 * dpr, `σ=${sVal.toFixed(1)}`);
      }
      for (const vFrac of [0.16, 0.5, 0.84]) {
        const tVal = viewport.tMin + vFrac * (viewport.tMax - viewport.tMin);
        const pt = projectPoint3D(tLabelX, 0, (vFrac - 0.5) * 2.4, mvp, width, height);
        if (pt.visible) drawSafeText(pt.x, pt.y + 4 * dpr, `t=${tVal.toFixed(1)}`);
      }

      if (viewport.tMin <= 0 && viewport.tMax >= 0) {
        for (let k = -2; k >= Math.ceil(viewport.sigmaMin); k -= 2) {
          if (k > viewport.sigmaMax) continue;
          const uFrac = (k - viewport.sigmaMin) / (viewport.sigmaMax - viewport.sigmaMin);
          const vFrac = (0 - viewport.tMin) / (viewport.tMax - viewport.tMin);
          const pt = projectPoint3D((uFrac - 0.5) * 2.2, 0.02, (vFrac - 0.5) * 2.4, mvp, width, height);
          if (!pt.visible) continue;
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 1.4 * dpr;
          ctx.fillRect(pt.x - 4 * dpr, pt.y - 4 * dpr, 8 * dpr, 8 * dpr);
          ctx.strokeRect(pt.x - 4 * dpr, pt.y - 4 * dpr, 8 * dpr, 8 * dpr);
        }
      }

      if (huntResult) {
        huntResult.zeros.forEach((z, idx) => {
          if (z.gamma < viewport.tMin || z.gamma > viewport.tMax) return;
          if (z.beta < viewport.sigmaMin || z.beta > viewport.sigmaMax) return;
          const uFrac = (z.beta - viewport.sigmaMin) / (viewport.sigmaMax - viewport.sigmaMin);
          const vFrac = (z.gamma - viewport.tMin) / (viewport.tMax - viewport.tMin);
          const wx = (uFrac - 0.5) * 2.2;
          const wz = (vFrac - 0.5) * 2.4;
          const basePt = projectPoint3D(wx, 0, wz, mvp, width, height);
          const topPt = projectPoint3D(wx, 0.25, wz, mvp, width, height);
          if (!basePt.visible || !topPt.visible) return;

          hitTargetsRef.current.push({ idx, x: basePt.x / dpr, y: basePt.y / dpr });
          const isSelected = selectedZeroIndex === idx;

          ctx.strokeStyle = isSelected ? '#D97706' : '#0F172A';
          ctx.lineWidth = (isSelected ? 2 : 1.3) * dpr;
          ctx.beginPath();
          ctx.moveTo(basePt.x, basePt.y);
          ctx.lineTo(topPt.x, topPt.y);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(basePt.x, basePt.y, (isSelected ? 5.5 : 4) * dpr, 0, Math.PI * 2);
          ctx.fillStyle = z.isLehmerPair
            ? '#E11D48'
            : isSelected
            ? '#F59E0B'
            : z.vortexVerified
            ? '#059669'
            : '#94A3B8';
          ctx.fill();
          ctx.stroke();

          if (isSelected || huntResult.zeros.length <= 12) {
            const label = isSelected ? `#${z.index} γ=${z.gamma.toFixed(4)}` : `#${z.index}`;
            ctx.font = `600 ${9 * dpr}px "JetBrains Mono", monospace`;
            const bw = ctx.measureText(label).width + 10 * dpr;
            const bh = 15 * dpr;
            const lBox: Box2D = {
              left: topPt.x - bw / 2,
              top: topPt.y - bh - 2 * dpr,
              right: topPt.x + bw / 2,
              bottom: topPt.y - 2 * dpr,
            };
            if (isSelected || !overlapsAny(lBox, placedLabels, 6 * dpr)) {
              placedLabels.push(lBox);
              ctx.fillStyle = isSelected ? 'rgba(254, 243, 199, 0.96)' : 'rgba(255, 255, 255, 0.92)';
              ctx.fillRect(lBox.left, lBox.top, bw, bh);
              ctx.strokeStyle = isSelected ? '#D97706' : '#CBD5E1';
              ctx.lineWidth = 1 * dpr;
              ctx.strokeRect(lBox.left, lBox.top, bw, bh);
              ctx.fillStyle = '#0F172A';
              ctx.fillText(label, lBox.left + 5 * dpr, lBox.bottom - 4 * dpr);
            }
          }
        });
      }
    };

    renderFrame();
    const ro = new ResizeObserver(renderFrame);
    ro.observe(glCanvas);
    return () => ro.disconnect();
  }, [
    adaptiveMesh,
    viewport,
    orbit,
    scaleMode,
    borweinWeightsGpu,
    fallbackWeights,
    huntResult,
    selectedZeroIndex,
    isDragging,
  ]);

  const getLazyHoverGrid = (): HoverSamplePt[] => {
    const key = `${viewport.sigmaMin}|${viewport.sigmaMax}|${viewport.tMin}|${viewport.tMax}|${scaleMode}`;
    if (hoverGridCacheRef.current?.key === key) {
      return hoverGridCacheRef.current.pts;
    }
    const pts: HoverSamplePt[] = [];
    const N = 12;
    for (let r = 0; r <= N; r++) {
      const v = r / N;
      const t = viewport.tMin + v * (viewport.tMax - viewport.tMin);
      for (let c = 0; c <= N; c++) {
        const u = c / N;
        const sigma = viewport.sigmaMin + u * (viewport.sigmaMax - viewport.sigmaMin);
        const val = zeta({ re: sigma, im: t });
        const mag = Number.isFinite(val.re) && Number.isFinite(val.im) ? cAbs(val) : 1.0;
        const hNorm = evalSurfaceHeightJS(mag, scaleMode);
        pts.push({
          sigma,
          t,
          wx: (u - 0.5) * 2.2,
          wy: hNorm * 1.15,
          wz: (v - 0.5) * 2.4,
          hVal: mag,
        });
      }
    }
    hoverGridCacheRef.current = { key, pts };
    return pts;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const boxRect = boxRef.current?.getBoundingClientRect() ?? rect;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const mvp = mvpRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!mvp) return;

    const gridPts = getLazyHoverGrid();
    let bestPt: HoverSamplePt | null = null;
    let bestDist = 30 * dpr;
    for (const pt of gridPts) {
      const p = projectPoint3D(pt.wx, pt.wy, pt.wz, mvp, rect.width * dpr, rect.height * dpr);
      if (!p.visible) continue;
      const d = Math.hypot(x * dpr - p.x, y * dpr - p.y);
      if (d < bestDist) {
        bestDist = d;
        bestPt = pt;
      }
    }

    if (!bestPt) {
      setHoverPt(null);
      return;
    }

    const evalResult = zetaDetailed({ re: bestPt.sigma, im: bestPt.t });
    setHoverPt({
      sigma: bestPt.sigma,
      t: bestPt.t,
      hVal: bestPt.hVal,
      evalResult,
      clientX: e.clientX - boxRect.left,
      clientY: e.clientY - boxRect.top,
      boxW: boxRect.width,
      boxH: boxRect.height,
    });
  };

  const handleTouchStart3D = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchRef.current = {
        mode: 'orbit',
        startX: t.clientX,
        startY: t.clientY,
        startOrbit: orbit,
        startPinchDist: 0,
      };
      setIsDragging(true);
    } else if (e.touches.length >= 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchRef.current = {
        mode: 'pinch',
        startX: 0,
        startY: 0,
        startOrbit: orbit,
        startPinchDist: Math.max(10, d),
      };
      setIsDragging(true);
    }
  };

  const handleTouchMove3D = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const tr = touchRef.current;
    if (tr.mode === 'orbit' && e.touches.length === 1) {
      const cx = e.touches[0].clientX;
      const cy = e.touches[0].clientY;
      if (rafTouchRef.current !== null) cancelAnimationFrame(rafTouchRef.current);
      rafTouchRef.current = requestAnimationFrame(() => {
        const dx = cx - tr.startX;
        const dy = cy - tr.startY;
        setOrbit({
          ...tr.startOrbit,
          yaw: tr.startOrbit.yaw - dx * 0.45,
          pitch: Math.max(-85, Math.min(89, tr.startOrbit.pitch + dy * 0.35)),
        });
      });
    } else if (tr.mode === 'pinch' && e.touches.length >= 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (rafTouchRef.current !== null) cancelAnimationFrame(rafTouchRef.current);
      rafTouchRef.current = requestAnimationFrame(() => {
        const scale = tr.startPinchDist / Math.max(10, d);
        setOrbit({
          ...tr.startOrbit,
          dist: Math.max(2.1, Math.min(7.8, tr.startOrbit.dist * scale)),
        });
      });
    }
  };

  const handleTouchEnd3D = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchRef.current = {
        mode: 'orbit',
        startX: t.clientX,
        startY: t.clientY,
        startOrbit: orbit,
        startPinchDist: 0,
      };
    } else {
      touchRef.current.mode = 'none';
      setIsDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setOrbit((o) => ({
      ...o,
      dist: Math.max(2.1, Math.min(7.8, o.dist * (e.deltaY > 0 ? 1.08 : 0.92))),
    }));
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.moved) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let bestIdx: number | null = null;
    let bestDist = 16;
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
    () =>
      generate3DLandscapeExplanation(
        viewport,
        scaleMode,
        huntResult?.zeros ?? [],
        selectedZero,
        adaptiveMesh.refinedFeatureCount
      ),
    [viewport, scaleMode, huntResult?.zeros, selectedZero, adaptiveMesh.refinedFeatureCount]
  );

  const yawNorm = ((Math.round(orbit.yaw) % 360) + 360) % 360;

  return (
    <section ref={sectionRef} className="rounded-lg border border-stone-200 bg-white overflow-hidden flex flex-col">
      <div className="px-4 py-2.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900">
            3D Zeta Magnitude Landscape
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

          <div className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-[11px]">
            {(
              [
                ['raw-capped', 'Raw |ζ|'],
                ['log', 'Log'],
                ['asinh', 'Asinh'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setScaleMode(m)}
                className={`px-2 py-1 rounded font-medium transition-colors ${
                  scaleMode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOrbit((o) => ({ ...o, dist: Math.max(2.1, o.dist * 0.85) }))}
            className="p-1.5 rounded-md bg-stone-100 hover:bg-stone-200 text-slate-700 border border-stone-200"
            title="Zoom in 3D"
            aria-label="Zoom in 3D"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setOrbit((o) => ({ ...o, dist: Math.min(7.8, o.dist * 1.18) }))}
            className="p-1.5 rounded-md bg-stone-100 hover:bg-stone-200 text-slate-700 border border-stone-200"
            title="Zoom out 3D"
            aria-label="Zoom out 3D"
          >
            <ZoomOut className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setOrbit({ yaw: -38, pitch: 28, dist: 4.2 });
              focusOnZero(selectedZero?.gamma ?? huntResult?.zeros[0]?.gamma ?? 14.135);
            }}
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
            title="Domain presets & mesh settings"
            aria-label="Domain presets"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-md bg-stone-100 hover:bg-stone-200 text-slate-700 border border-stone-200"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen 3D' : 'Fullscreen 3D'}
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {showControls && (
        <div className="px-4 py-2 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-600">Domains:</span>
          <button
            type="button"
            onClick={() => setViewport({ sigmaMin: -1.0, sigmaMax: 2.0, tMin, tMax })}
            className="flex items-center gap-1 px-2 py-1 rounded bg-white border border-stone-200 hover:bg-stone-100 text-[11px] font-medium"
          >
            <Maximize2 className="h-3 w-3" />
            Full Hunt [{tMin}, {tMax}]
          </button>
          <button
            type="button"
            onClick={() => setViewport({ sigmaMin: -5.5, sigmaMax: 2.5, tMin: -4, tMax: 4 })}
            className="px-2 py-1 rounded bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-800 text-[11px] font-medium"
          >
            Pole s=1 &amp; Trivial Zeros
          </button>
          <span className="text-[11px] font-mono text-slate-500 ml-auto">
            {adaptiveMesh.cols}×{adaptiveMesh.rows} adaptive mesh ({adaptiveMesh.refinedFeatureCount} refinements)
          </span>
        </div>
      )}

      <div className="p-3.5 bg-stone-50/40 space-y-2.5">
        <div
          ref={boxRef}
          className={`relative w-full ${
            isFullscreen ? 'h-[72vh]' : 'h-[320px] sm:h-[390px] lg:h-[420px]'
          } rounded-lg overflow-hidden border border-stone-300 bg-[#F9F8F5] select-none`}
        >
          <canvas ref={glCanvasRef} className="absolute inset-0 w-full h-full block" />
          <canvas
            ref={overlayCanvasRef}
            onWheel={handleWheel}
            onClick={handleClick}
            onMouseDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              dragRef.current = {
                active: true,
                moved: false,
                shift: e.shiftKey,
                startX: e.clientX,
                startY: e.clientY,
                startOrbit: orbit,
                startVp: viewport,
                rectW: rect.width,
                rectH: rect.height,
              };
              setIsDragging(true);
            }}
            onMouseLeave={() => setHoverPt(null)}
            onMouseMove={handleMouseMove}
            onTouchStart={handleTouchStart3D}
            onTouchMove={handleTouchMove3D}
            onTouchEnd={handleTouchEnd3D}
            onTouchCancel={handleTouchEnd3D}
            className={`touch-none absolute inset-0 w-full h-full block ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          />

          <div className="hidden sm:block pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded bg-white/90 border border-stone-200 text-[11px] text-slate-600">
            Drag 360° orbit • <span className="font-mono">Shift+Drag</span> slide •{' '}
            <span className="font-mono">Ctrl+Scroll</span> zoom
          </div>

          <div className="absolute top-3 right-3 flex items-center gap-1 rounded bg-white/90 border border-stone-200 p-0.5 text-[10px] font-mono">
            {[
              { label: 'Iso', yaw: -38, pitch: 28 },
              { label: 'Rear', yaw: 142, pitch: 28 },
              { label: 'Side', yaw: -90, pitch: 6 },
              { label: 'Top', yaw: 0, pitch: 84 },
              { label: 'Under', yaw: -38, pitch: -28 },
            ].map((v) => (
              <button
                key={v.label}
                type="button"
                onClick={() => setOrbit((o) => ({ ...o, yaw: v.yaw, pitch: v.pitch }))}
                className="px-1.5 py-0.5 rounded hover:bg-stone-100 text-slate-700 font-semibold"
              >
                {v.label}
              </button>
            ))}
            <span className="px-1.5 text-slate-400 border-l border-stone-200">{yawNorm}°</span>
          </div>

          {hoverPt && !isDragging && (
            <div
              className="pointer-events-none absolute z-20 px-3 py-2 rounded-md bg-white/95 shadow-md border border-stone-200 text-[11px] font-mono text-slate-800 space-y-0.5 w-[275px]"
              style={{
                left:
                  hoverPt.clientX + 290 > hoverPt.boxW
                    ? Math.max(8, hoverPt.clientX - 285)
                    : Math.max(8, hoverPt.clientX + 14),
                top:
                  hoverPt.clientY + 135 > hoverPt.boxH
                    ? Math.max(8, hoverPt.clientY - 125)
                    : Math.max(8, hoverPt.clientY + 12),
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  s = {hoverPt.sigma.toFixed(3)} {hoverPt.t >= 0 ? '+' : '−'} {Math.abs(hoverPt.t).toFixed(3)}i
                </span>
                {hoverPt.evalResult && (
                  <span className="px-1.5 py-0.5 rounded bg-stone-100 text-slate-700 text-[9px] font-semibold uppercase">
                    {hoverPt.evalResult.evaluationStatus}
                  </span>
                )}
              </div>
              {hoverPt.evalResult ? (
                <>
                  <div className="text-blue-700 font-semibold">
                    |ζ(s)| = <ScientificNumber value={cAbs(hoverPt.evalResult.value)} decimals={2} />
                  </div>
                  <div className="text-[10px] text-slate-500 flex justify-between">
                    <span>{hoverPt.evalResult.method}</span>
                    <span>
                      ~{hoverPt.evalResult.estimatedPrecisionDigits}d • err≤
                      <ScientificNumber value={hoverPt.evalResult.estimatedError} decimals={0} />
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-blue-700 font-semibold">
                  |ζ(s)| ≈ <ScientificNumber value={hoverPt.hVal} decimals={2} />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-md bg-white border border-stone-200 px-3 py-2 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600 border border-slate-900" />
              Emerald Zero Valley (H = 0)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 bg-orange-500" />
              Critical Line σ = 1/2
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-rose-600" />
              Pole s = 1
            </span>
          </div>
          <span className="font-mono text-slate-500">Click any zero pin to inspect</span>
        </div>
      </div>

      <ScientificExplanationSection title="3D Surface" explanation={explanation} />
    </section>
  );
}