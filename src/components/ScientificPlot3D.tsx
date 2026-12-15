import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { getAdaptiveDpr } from '../utils/devicePerf';

export interface SurfacePlot3DData {
  kind: 'surface';
  xs: number[];
  ys: number[];
  zs: number[][]; // zs[yi][xi]
  xLabel: string;
  yLabel: string;
  zLabel: string;
  colorPalette?: 'viridis' | 'thermal' | 'teal';
  frontHighlightCurve?: Array<{ x: number; z: number }>;
  frontHighlightLabel?: string;
}

export interface ScatterPoint3D {
  x: number;
  y: number;
  z: number;
  color: string;
  stroke?: string;
  shape?: 'circle' | 'square' | 'diamond';
  size?: number;
  label?: string;
}

export interface ScatterPlot3DData {
  kind: 'scatter';
  points: ScatterPoint3D[];
  centroids?: ScatterPoint3D[];
  xLabel: string;
  yLabel: string;
  zLabel: string;
  xRange?: [number, number];
  yRange?: [number, number];
  zRange?: [number, number];
  thresholdPlaneZ?: number;
  thresholdLabel?: string;
  dropLines?: boolean;
}

export type ScientificPlot3DProps = {
  data: SurfacePlot3DData | ScatterPlot3DData;
  heightClass?: string;
};

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface ProjectedSample {
  sx: number;
  sy: number;
  x: number;
  y: number;
  z: number;
  label?: string;
}

function colorRamp(t: number, palette: 'viridis' | 'thermal' | 'teal'): [number, number, number] {
  const u = Math.max(0, Math.min(1, t));
  if (palette === 'thermal') {
    const r = Math.round(30 + 205 * Math.pow(u, 0.75));
    const g = Math.round(64 + 140 * Math.sin(u * Math.PI * 0.85));
    const b = Math.round(175 * (1 - u * 0.85) + 45 * u);
    return [r, g, b];
  }
  if (palette === 'teal') {
    const r = Math.round(240 - 210 * u);
    const g = Math.round(249 - 110 * u);
    const b = Math.round(255 - 125 * u);
    return [r, g, b];
  }
  const r = Math.round(20 + 225 * Math.pow(u, 1.4));
  const g = Math.round(70 + 135 * Math.sin(u * Math.PI * 0.92));
  const b = Math.round(180 * (1 - 0.78 * u));
  return [r, g, b];
}

function formatAxisNum(v: number): string {
  const abs = Math.abs(v);
  if (abs === 0) return '0';
  if (abs >= 1000) return v.toFixed(1);
  if (abs >= 100) return v.toFixed(1);
  if (abs >= 10) return v.toFixed(2);
  if (abs >= 0.01) return v.toFixed(3);
  return v.toExponential(1);
}

function buildViewProj(aspect: number, yawDeg: number, pitchDeg: number, dist: number) {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const camX = dist * Math.cos(pitch) * Math.sin(yaw);
  const camY = dist * Math.sin(pitch);
  const camZ = dist * Math.cos(pitch) * Math.cos(yaw);

  const zLen = Math.hypot(camX, camY, camZ) || 1;
  const fz = [camX / zLen, camY / zLen, camZ / zLen];
  const xx = fz[2];
  const xz = -fz[0];
  const xLen = Math.hypot(xx, xz) || 1;
  const fx = [xx / xLen, 0, xz / xLen];
  const fy = [
    fz[1] * fx[2] - fz[2] * fx[1],
    fz[2] * fx[0] - fz[0] * fx[2],
    fz[0] * fx[1] - fz[1] * fx[0],
  ];

  const f = 1 / Math.tan((38 * Math.PI) / 360);

  return (wx: number, wy: number, wz: number, width: number, height: number) => {
    const dx = wx - camX;
    const dy = wy - camY;
    const dz = wz - camZ;

    const vx = fx[0] * dx + fx[1] * dy + fx[2] * dz;
    const vy = fy[0] * dx + fy[1] * dy + fy[2] * dz;
    const vz = fz[0] * dx + fz[1] * dy + fz[2] * dz;
    const depth = -vz;
    if (depth <= 0.15) return { sx: 0, sy: 0, depth: -1, visible: false };

    const ndcX = (vx * (f / aspect)) / depth;
    const ndcY = (vy * f) / depth;
    return {
      sx: (ndcX * 0.5 + 0.5) * width,
      sy: (1 - (ndcY * 0.5 + 0.5)) * height,
      depth,
      visible: true,
    };
  };
}

export function ScientificPlot3D({
  data,
  heightClass = 'h-[330px] sm:h-[410px] xl:h-[460px]',
}: ScientificPlot3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const projectedSamplesRef = useRef<ProjectedSample[]>([]);
  const [orbit, setOrbit] = useState({ yaw: -38, pitch: 26, dist: 4.35 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoverText, setHoverText] = useState<string | null>(null);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startOrbit: typeof orbit;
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
    startOrbit: { yaw: -38, pitch: 26, dist: 4.35 },
    startPinchDist: 0,
  });

  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    setHoverText(null);
  }, [data]);

  useEffect(() => {
    const onWinMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d?.active) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      setOrbit({
        ...d.startOrbit,
        yaw: d.startOrbit.yaw - dx * 0.45,
        pitch: Math.max(-75, Math.min(88, d.startOrbit.pitch + dy * 0.35)),
      });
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
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const bounds = useMemo(() => {
    if (data.kind === 'surface') {
      const xMin = data.xs[0] ?? 0;
      const xMax = data.xs[data.xs.length - 1] ?? 1;
      const yMin = data.ys[0] ?? 0;
      const yMax = data.ys[data.ys.length - 1] ?? 1;
      let zMin = Infinity;
      let zMax = -Infinity;
      for (const row of data.zs) {
        for (const v of row) {
          if (Number.isFinite(v)) {
            if (v < zMin) zMin = v;
            if (v > zMax) zMax = v;
          }
        }
      }
      if (data.frontHighlightCurve) {
        for (const p of data.frontHighlightCurve) {
          if (Number.isFinite(p.z)) {
            if (p.z < zMin) zMin = p.z;
            if (p.z > zMax) zMax = p.z;
          }
        }
      }
      if (!Number.isFinite(zMin) || !Number.isFinite(zMax) || Math.abs(zMax - zMin) < 1e-9) {
        zMin = 0;
        zMax = 1;
      }
      return { xMin, xMax, yMin, yMax, zMin, zMax };
    }

    const pts = data.points;
    let xMin = data.xRange?.[0] ?? Infinity;
    let xMax = data.xRange?.[1] ?? -Infinity;
    let yMin = data.yRange?.[0] ?? Infinity;
    let yMax = data.yRange?.[1] ?? -Infinity;
    let zMin = data.zRange?.[0] ?? Infinity;
    let zMax = data.zRange?.[1] ?? -Infinity;

    if (!data.xRange || !data.yRange || !data.zRange) {
      for (const p of pts) {
        if (!data.xRange) {
          if (p.x < xMin) xMin = p.x;
          if (p.x > xMax) xMax = p.x;
        }
        if (!data.yRange) {
          if (p.y < yMin) yMin = p.y;
          if (p.y > yMax) yMax = p.y;
        }
        if (!data.zRange) {
          if (p.z < zMin) zMin = p.z;
          if (p.z > zMax) zMax = p.z;
        }
      }
    }
    if (!Number.isFinite(xMin) || Math.abs(xMax - xMin) < 1e-9) {
      xMin = 0;
      xMax = 1;
    }
    if (!Number.isFinite(yMin) || Math.abs(yMax - yMin) < 1e-9) {
      yMin = 0;
      yMax = 1;
    }
    if (!Number.isFinite(zMin) || Math.abs(zMax - zMin) < 1e-9) {
      zMin = 0;
      zMax = 1;
    }
    return { xMin, xMax, yMin, yMax, zMin, zMax };
  }, [data]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = getAdaptiveDpr(isDragging);
      const width = Math.max(300, Math.floor(rect.width * dpr));
      const height = Math.max(240, Math.floor(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#F9F8F5';
      ctx.fillRect(0, 0, width, height);

      const proj = buildViewProj(width / height, orbit.yaw, orbit.pitch, orbit.dist);
      const { xMin, xMax, yMin, yMax, zMin, zMax } = bounds;
      const xSpan = Math.max(1e-9, xMax - xMin);
      const ySpan = Math.max(1e-9, yMax - yMin);
      const zSpan = Math.max(1e-9, zMax - zMin);

      const toWorld = (x: number, y: number, z: number): Vec3 => ({
        x: ((x - xMin) / xSpan) * 2 - 1,
        y: ((z - zMin) / zSpan) * 1.15 - 0.45,
        z: ((y - yMin) / ySpan) * 2 - 1,
      });

      const floorY = -0.45;
      const topY = 0.7;
      const samples: ProjectedSample[] = [];

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1 * dpr;
      for (let i = 0; i <= 4; i++) {
        const u = -1 + (i / 4) * 2;
        const a = proj(u, floorY, -1, width, height);
        const b = proj(u, floorY, 1, width, height);
        if (a.visible && b.visible) {
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.stroke();
        }
        const c = proj(-1, floorY, u, width, height);
        const d = proj(1, floorY, u, width, height);
        if (c.visible && d.visible) {
          ctx.beginPath();
          ctx.moveTo(c.sx, c.sy);
          ctx.lineTo(d.sx, d.sy);
          ctx.stroke();
        }
      }

      if (data.kind === 'surface') {
        const ny = data.ys.length;
        const nx = data.xs.length;
        const palette = data.colorPalette ?? 'viridis';
        const quads: Array<{
          depth: number;
          pts: Array<{ sx: number; sy: number }>;
          fill: string;
        }> = [];

        for (let yi = 0; yi < ny; yi++) {
          for (let xi = 0; xi < nx; xi++) {
            const xv = data.xs[xi];
            const yv = data.ys[yi];
            const zv = data.zs[yi][xi];
            const w = toWorld(xv, yv, zv);
            const p = proj(w.x, w.y, w.z, width, height);
            if (p.visible) {
              samples.push({ sx: p.sx / dpr, sy: p.sy / dpr, x: xv, y: yv, z: zv });
            }
          }
        }

        for (let yi = 0; yi < ny - 1; yi++) {
          for (let xi = 0; xi < nx - 1; xi++) {
            const w00 = toWorld(data.xs[xi], data.ys[yi], data.zs[yi][xi]);
            const w10 = toWorld(data.xs[xi + 1], data.ys[yi], data.zs[yi][xi + 1]);
            const w11 = toWorld(data.xs[xi + 1], data.ys[yi + 1], data.zs[yi + 1][xi + 1]);
            const w01 = toWorld(data.xs[xi], data.ys[yi + 1], data.zs[yi + 1][xi]);

            const p00 = proj(w00.x, w00.y, w00.z, width, height);
            const p10 = proj(w10.x, w10.y, w10.z, width, height);
            const p11 = proj(w11.x, w11.y, w11.z, width, height);
            const p01 = proj(w01.x, w01.y, w01.z, width, height);
            if (!p00.visible || !p10.visible || !p11.visible || !p01.visible) continue;

            const depth = 0.25 * (p00.depth + p10.depth + p11.depth + p01.depth);
            const avgZ =
              0.25 *
              (data.zs[yi][xi] +
                data.zs[yi][xi + 1] +
                data.zs[yi + 1][xi + 1] +
                data.zs[yi + 1][xi]);
            const normZ = (avgZ - zMin) / zSpan;
            const [r, g, b] = colorRamp(normZ, palette);

            const ux = w10.x - w00.x;
            const uy = w10.y - w00.y;
            const uz = w10.z - w00.z;
            const vx = w01.x - w00.x;
            const vy = w01.y - w00.y;
            const vz = w01.z - w00.z;
            const nrmX = uy * vz - uz * vy;
            const nrmY = uz * vx - ux * vz;
            const nrmZ = ux * vy - uy * vx;
            const nLen = Math.hypot(nrmX, nrmY, nrmZ) || 1;
            const shade = 0.8 + 0.2 * Math.abs((nrmX * 0.4 + nrmY * 0.82 + nrmZ * 0.4) / nLen);

            quads.push({
              depth,
              pts: [p00, p10, p11, p01],
              fill: `rgb(${Math.min(255, Math.round(r * shade))},${Math.min(
                255,
                Math.round(g * shade)
              )},${Math.min(255, Math.round(b * shade))})`,
            });
          }
        }

        quads.sort((a, b) => b.depth - a.depth);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
        ctx.lineWidth = 0.7 * dpr;
        for (const q of quads) {
          ctx.beginPath();
          ctx.moveTo(q.pts[0].sx, q.pts[0].sy);
          ctx.lineTo(q.pts[1].sx, q.pts[1].sy);
          ctx.lineTo(q.pts[2].sx, q.pts[2].sy);
          ctx.lineTo(q.pts[3].sx, q.pts[3].sy);
          ctx.closePath();
          ctx.fillStyle = q.fill;
          ctx.fill();
          ctx.stroke();
        }

        if (data.frontHighlightCurve && data.frontHighlightCurve.length > 1) {
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 2.4 * dpr;
          ctx.beginPath();
          let started = false;
          for (const pt of data.frontHighlightCurve) {
            const w = toWorld(pt.x, yMax, pt.z);
            const p = proj(w.x, w.y, w.z, width, height);
            if (!p.visible) continue;
            if (!started) {
              ctx.moveTo(p.sx, p.sy);
              started = true;
            } else {
              ctx.lineTo(p.sx, p.sy);
            }
          }
          ctx.stroke();
        }
      } else {
        if (data.thresholdPlaneZ !== undefined) {
          const tz = ((data.thresholdPlaneZ - zMin) / zSpan) * 1.15 - 0.45;
          const c0 = proj(-1, tz, -1, width, height);
          const c1 = proj(1, tz, -1, width, height);
          const c2 = proj(1, tz, 1, width, height);
          const c3 = proj(-1, tz, 1, width, height);
          if (c0.visible && c1.visible && c2.visible && c3.visible) {
            ctx.beginPath();
            ctx.moveTo(c0.sx, c0.sy);
            ctx.lineTo(c1.sx, c1.sy);
            ctx.lineTo(c2.sx, c2.sy);
            ctx.lineTo(c3.sx, c3.sy);
            ctx.closePath();
            ctx.fillStyle = 'rgba(217, 119, 6, 0.14)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(217, 119, 6, 0.65)';
            ctx.lineWidth = 1.2 * dpr;
            ctx.stroke();
          }
        }

        const projectedPts: Array<{
          sx: number;
          sy: number;
          fx: number;
          fy: number;
          depth: number;
          pt: ScatterPoint3D;
        }> = [];

        for (const pt of data.points) {
          const w = toWorld(pt.x, pt.y, pt.z);
          const p = proj(w.x, w.y, w.z, width, height);
          const fl = proj(w.x, floorY, w.z, width, height);
          if (!p.visible || !fl.visible) continue;
          projectedPts.push({ sx: p.sx, sy: p.sy, fx: fl.sx, fy: fl.sy, depth: p.depth, pt });
          samples.push({
            sx: p.sx / dpr,
            sy: p.sy / dpr,
            x: pt.x,
            y: pt.y,
            z: pt.z,
            label: pt.label,
          });
        }

        projectedPts.sort((a, b) => b.depth - a.depth);
        for (const item of projectedPts) {
          if (data.dropLines) {
            ctx.strokeStyle = 'rgba(100, 116, 139, 0.24)';
            ctx.lineWidth = 0.9 * dpr;
            ctx.beginPath();
            ctx.moveTo(item.fx, item.fy);
            ctx.lineTo(item.sx, item.sy);
            ctx.stroke();
          }

          const r = (item.pt.size ?? 3.8) * dpr;
          ctx.fillStyle = item.pt.color;
          if (item.pt.shape === 'square') {
            ctx.fillRect(item.sx - r, item.sy - r, r * 2, r * 2);
          } else if (item.pt.shape === 'diamond') {
            ctx.beginPath();
            ctx.moveTo(item.sx, item.sy - r * 1.25);
            ctx.lineTo(item.sx + r * 1.25, item.sy);
            ctx.lineTo(item.sx, item.sy + r * 1.25);
            ctx.lineTo(item.sx - r * 1.25, item.sy);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(item.sx, item.sy, r, 0, Math.PI * 2);
            ctx.fill();
          }
          if (item.pt.stroke) {
            ctx.strokeStyle = item.pt.stroke;
            ctx.lineWidth = 1.4 * dpr;
            ctx.stroke();
          }
        }

        if (data.centroids) {
          for (const c of data.centroids) {
            const w = toWorld(c.x, c.y, c.z);
            const p = proj(w.x, w.y, w.z, width, height);
            if (!p.visible) continue;
            ctx.strokeStyle = c.color;
            ctx.lineWidth = 2 * dpr;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, 11 * dpr, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      projectedSamplesRef.current = samples;

      const yawRad = (orbit.yaw * Math.PI) / 180;
      const cosY = Math.cos(yawRad);
      const sinY = Math.sin(yawRad);
      const xAxisZ = cosY >= 0 ? 1.13 : -1.13;
      const yAxisX = sinY <= 0 ? -1.13 : 1.13;
      const poleX = sinY <= 0 ? -1.0 : 1.0;
      const poleZ = cosY >= 0 ? -1.0 : 1.0;

      const zBot = proj(poleX, floorY, poleZ, width, height);
      const zTop = proj(poleX, topY, poleZ, width, height);
      if (zBot.visible && zTop.visible) {
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.7)';
        ctx.lineWidth = 1.3 * dpr;
        ctx.beginPath();
        ctx.moveTo(zBot.sx, zBot.sy);
        ctx.lineTo(zTop.sx, zTop.sy);
        ctx.stroke();
      }

      const fmtNum = (v: number) =>
        Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);

      ctx.font = `600 ${9.5 * dpr}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#334155';

      for (const frac of [0, 0.5, 1]) {
        const xv = xMin + frac * xSpan;
        const p = proj(-1 + frac * 2, floorY, xAxisZ, width, height);
        if (p.visible) ctx.fillText(fmtNum(xv), p.sx - 12 * dpr, p.sy + 6 * dpr);

        const yv = yMin + frac * ySpan;
        const py = proj(yAxisX, floorY, -1 + frac * 2, width, height);
        if (py.visible) ctx.fillText(fmtNum(yv), py.sx - 14 * dpr, py.sy + 4 * dpr);

        const zv = zMin + frac * zSpan;
        const pz = proj(poleX * 1.09, floorY + frac * (topY - floorY), poleZ, width, height);
        if (pz.visible) ctx.fillText(fmtNum(zv), pz.sx - 14 * dpr, pz.sy + 3 * dpr);
      }

      ctx.font = `700 ${10 * dpr}px "Inter", sans-serif`;
      ctx.fillStyle = '#0F172A';
      const lx = proj(0, floorY, xAxisZ * 1.15, width, height);
      if (lx.visible) ctx.fillText(data.xLabel, lx.sx - 28 * dpr, lx.sy + 14 * dpr);

      const ly = proj(yAxisX * 1.15, floorY, 0, width, height);
      if (ly.visible) ctx.fillText(data.yLabel, ly.sx - 34 * dpr, ly.sy + 10 * dpr);

      const lz = proj(poleX, topY + 0.14, poleZ, width, height);
      if (lz.visible) ctx.fillText(data.zLabel, lz.sx - 24 * dpr, lz.sy);
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [data, bounds, orbit, isDragging]);

  const updateHoverPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || isDragging) return;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;

    let best: ProjectedSample | null = null;
    let bestDist = 24;
    for (const pt of projectedSamplesRef.current) {
      const d = Math.hypot(pt.sx - mx, pt.sy - my);
      if (d < bestDist) {
        bestDist = d;
        best = pt;
      }
    }

    if (!best) {
      setHoverText(null);
      return;
    }

    const prefix = best.label ? `${best.label} • ` : '';
    setHoverText(
      `${prefix}${data.xLabel}: ${formatAxisNum(best.x)} • ${data.yLabel}: ${formatAxisNum(
        best.y
      )} • ${data.zLabel}: ${formatAxisNum(best.z)}`
    );
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setOrbit((o) => ({
      ...o,
      dist: Math.max(2.3, Math.min(7.8, o.dist * (e.deltaY > 0 ? 1.08 : 0.92))),
    }));
  };

  const surfaceStops = useMemo(() => {
    if (data.kind !== 'surface') return null;
    const pal = data.colorPalette ?? 'viridis';
    const colors = [0, 0.33, 0.66, 1].map((t) => {
      const [r, g, b] = colorRamp(t, pal);
      return `rgb(${r},${g},${b})`;
    });
    return { gradient: `linear-gradient(90deg, ${colors.join(', ')})` };
  }, [data]);

  return (
    <div className={`relative w-full ${heightClass} p-2 bg-white select-none`}>
      <div className="relative w-full h-full rounded-lg overflow-hidden border border-stone-200 bg-[#F9F8F5]">
        <canvas
          ref={canvasRef}
          onWheel={handleWheel}
          onMouseMove={(e) => updateHoverPoint(e.clientX, e.clientY)}
          onMouseLeave={() => setHoverText(null)}
          onMouseDown={(e) => {
            setHoverText(null);
            dragRef.current = {
              active: true,
              startX: e.clientX,
              startY: e.clientY,
              startOrbit: orbit,
            };
            setIsDragging(true);
          }}
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              const t = e.touches[0];
              updateHoverPoint(t.clientX, t.clientY);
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
          }}
          onTouchMove={(e) => {
            const tr = touchRef.current;
            if (tr.mode === 'orbit' && e.touches.length === 1) {
              const cx = e.touches[0].clientX;
              const cy = e.touches[0].clientY;
              if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
              rafRef.current = requestAnimationFrame(() => {
                const dx = cx - tr.startX;
                const dy = cy - tr.startY;
                setOrbit({
                  ...tr.startOrbit,
                  yaw: tr.startOrbit.yaw - dx * 0.45,
                  pitch: Math.max(-75, Math.min(88, tr.startOrbit.pitch + dy * 0.35)),
                });
              });
            } else if (tr.mode === 'pinch' && e.touches.length >= 2) {
              const d = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
              );
              if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
              rafRef.current = requestAnimationFrame(() => {
                const scale = tr.startPinchDist / Math.max(10, d);
                setOrbit({
                  ...tr.startOrbit,
                  dist: Math.max(2.3, Math.min(7.8, tr.startOrbit.dist * scale)),
                });
              });
            }
          }}
          onTouchEnd={(e) => {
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
          }}
          onTouchCancel={() => {
            touchRef.current.mode = 'none';
            setIsDragging(false);
          }}
          className={`touch-none w-full h-full block ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        />

        <div className="hidden sm:block pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-white/90 border border-stone-200 text-[10px] text-slate-600">
          Drag 360° orbit • Hover for values • Ctrl+Scroll / Pinch zoom
        </div>

        {hoverText && (
          <div className="pointer-events-none absolute bottom-2.5 right-2.5 max-w-[90%] rounded bg-white/95 border border-stone-200 px-2.5 py-1 text-[10.5px] font-mono text-slate-800 shadow-xs truncate">
            {hoverText}
          </div>
        )}

        {surfaceStops && (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 rounded bg-white/92 border border-stone-200 px-2 py-1 text-[9.5px] font-mono text-slate-700 flex items-center gap-1.5">
            <span>{formatAxisNum(bounds.zMin)}</span>
            <span
              className="inline-block h-2 w-16 rounded-xs border border-stone-300"
              style={{ background: surfaceStops.gradient }}
            />
            <span>{formatAxisNum(bounds.zMax)}</span>
          </div>
        )}

        <div className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded bg-white/92 border border-stone-200 p-0.5 text-[10px] font-mono">
          {[
            { label: 'Iso', yaw: -38, pitch: 26 },
            { label: 'Front', yaw: 0, pitch: 18 },
            { label: 'Side', yaw: -90, pitch: 16 },
            { label: 'Top', yaw: 0, pitch: 84 },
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
          <button
            type="button"
            onClick={() => setOrbit((o) => ({ ...o, dist: Math.max(2.3, o.dist * 0.85) }))}
            className="p-1 rounded hover:bg-stone-100 text-slate-700"
            title="Zoom in 3D"
            aria-label="Zoom in 3D"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setOrbit((o) => ({ ...o, dist: Math.min(7.8, o.dist * 1.18) }))}
            className="p-1 rounded hover:bg-stone-100 text-slate-700"
            title="Zoom out 3D"
            aria-label="Zoom out 3D"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setOrbit({ yaw: -38, pitch: 26, dist: 4.35 })}
            className="p-1 rounded hover:bg-stone-100 text-blue-700"
            title="Reset camera"
            aria-label="Reset 3D camera"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}