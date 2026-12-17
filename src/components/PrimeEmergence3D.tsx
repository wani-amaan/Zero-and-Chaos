import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { getAdaptiveDpr } from '../utils/devicePerf';

export interface PrimeEmergence3DProps {
  xs: number[];
  ks: number[];
  zs: number[][]; // zs[ki][xi]
  truePrimes: number[];
  trueTopCurve: number[];
  brokenTopCurve?: number[] | null;
  mode: 'peaks' | 'staircase';
  heightClass?: string;
}

interface OrbitState {
  yaw: number;
  pitch: number;
  dist: number;
}

const VERT_SRC = `#version 300 es
precision highp float;
in vec3 aPos;
in vec3 aNormal;
in float aVal;
uniform mat4 uMvp;
out vec3 vNormal;
out vec3 vWorld;
out float vVal;
void main() {
  vNormal = aNormal;
  vWorld = aPos;
  vVal = aVal;
  gl_Position = uMvp * vec4(aPos, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
in float vVal;
uniform float uMode;
out vec4 outColor;

vec3 peakPalette(float t) {
  float u = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.06, 0.11, 0.22); // deep night valley
  vec3 c1 = vec3(0.08, 0.34, 0.62); // electric cobalt
  vec3 c2 = vec3(0.06, 0.72, 0.68); // luminous cyan-teal
  vec3 c3 = vec3(0.96, 0.68, 0.14); // radiant prime gold
  vec3 c4 = vec3(1.00, 0.92, 0.58); // incandescent crest
  if (u < 0.25) return mix(c0, c1, u / 0.25);
  if (u < 0.52) return mix(c1, c2, (u - 0.25) / 0.27);
  if (u < 0.80) return mix(c2, c3, (u - 0.52) / 0.28);
  return mix(c3, c4, (u - 0.80) / 0.20);
}

vec3 staircasePalette(float t) {
  float u = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.07, 0.13, 0.25);
  vec3 c1 = vec3(0.14, 0.44, 0.82);
  vec3 c2 = vec3(0.10, 0.75, 0.66);
  vec3 c3 = vec3(0.96, 0.74, 0.24);
  if (u < 0.35) return mix(c0, c1, u / 0.35);
  if (u < 0.72) return mix(c1, c2, (u - 0.35) / 0.37);
  return mix(c2, c3, (u - 0.72) / 0.28);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 lightA = normalize(vec3(0.42, 0.88, 0.38));
  vec3 lightB = normalize(vec3(-0.6, 0.35, -0.5));
  float diff = max(abs(dot(n, lightA)), 0.16) * 0.82 + max(abs(dot(n, lightB)), 0.0) * 0.28;

  vec3 viewDir = normalize(vec3(0.25, 0.65, 0.82));
  vec3 halfVec = normalize(lightA + viewDir);
  float spec = pow(max(abs(dot(n, halfVec)), 0.0), 34.0) * 0.32;
  float fresnel = pow(1.0 - max(abs(dot(n, viewDir)), 0.0), 2.5) * 0.22;

  vec3 base = uMode < 0.5 ? peakPalette(vVal) : staircasePalette(vVal);

  // Subtle glowing elevation isolines
  float iso = abs(fract(vVal * 12.0) - 0.5);
  float contour = 1.0 - smoothstep(0.015, 0.055, iso);
  base = mix(base, vec3(0.75, 0.94, 1.0), contour * 0.16);

  // Highlight front-to-back zero accumulation progress
  float depthFade = mix(0.84, 1.08, (vWorld.z + 1.0) * 0.5);
  vec3 lit = base * (0.42 + 0.78 * diff) * depthFade + vec3(spec) + vec3(0.18, 0.62, 0.92) * fresnel;
  outColor = vec4(clamp(lit, 0.0, 1.0), 0.98);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('WebGL2 shader creation failed');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown shader error';
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

function buildCameraMatrices(aspect: number, orbit: OrbitState) {
  const yaw = (orbit.yaw * Math.PI) / 180;
  const pitch = (orbit.pitch * Math.PI) / 180;
  const camX = orbit.dist * Math.cos(pitch) * Math.sin(yaw);
  const camY = orbit.dist * Math.sin(pitch);
  const camZ = orbit.dist * Math.cos(pitch) * Math.cos(yaw);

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
  const near = 0.15;
  const far = 30.0;
  const a = f / Math.max(0.1, aspect);
  const nf = 1 / (near - far);

  const tx = -(fx[0] * camX + fx[1] * camY + fx[2] * camZ);
  const ty = -(fy[0] * camX + fy[1] * camY + fy[2] * camZ);
  const tz = -(fz[0] * camX + fz[1] * camY + fz[2] * camZ);

  const p22 = (far + near) * nf;
  const p23 = 2 * far * near * nf;

  const mvp = new Float32Array([
    a * fx[0], f * fy[0], p22 * fz[0], -fz[0],
    a * fx[1], f * fy[1], p22 * fz[1], -fz[1],
    a * fx[2], f * fy[2], p22 * fz[2], -fz[2],
    a * tx,    f * ty,    p22 * tz + p23, -tz,
  ]);

  const project = (wx: number, wy: number, wz: number, width: number, height: number) => {
    const dx = wx - camX;
    const dy = wy - camY;
    const dz = wz - camZ;
    const vx = fx[0] * dx + fx[1] * dy + fx[2] * dz;
    const vy = fy[0] * dx + fy[1] * dy + fy[2] * dz;
    const vz = fz[0] * dx + fz[1] * dy + fz[2] * dz;
    const depth = -vz;
    if (depth <= near) return { sx: 0, sy: 0, depth: -1, visible: false };
    const ndcX = (vx * a) / depth;
    const ndcY = (vy * f) / depth;
    return {
      sx: (ndcX * 0.5 + 0.5) * width,
      sy: (1 - (ndcY * 0.5 + 0.5)) * height,
      depth,
      visible: true,
    };
  };

  return { mvp, project };
}

export function PrimeEmergence3D({
  xs,
  ks,
  zs,
  truePrimes,
  trueTopCurve,
  brokenTopCurve,
  mode,
  heightClass = 'h-[370px] sm:h-[450px] xl:h-[520px]',
}: PrimeEmergence3DProps) {
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement>(null);

  const [orbit, setOrbit] = useState<OrbitState>({ yaw: -32, pitch: 27, dist: 4.0 });
  const [isDragging, setIsDragging] = useState(false);
  const [webglReady, setWebglReady] = useState(true);
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startOrbit: OrbitState;
  } | null>(null);

  const touchRef = useRef<{
    mode: 'none' | 'orbit' | 'pinch';
    startX: number;
    startY: number;
    startOrbit: OrbitState;
    startPinchDist: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startOrbit: { yaw: -32, pitch: 27, dist: 4.0 },
    startPinchDist: 0,
  });

  const glStateRef = useRef<{
    gl: WebGL2RenderingContext;
    program: WebGLProgram;
    vao: WebGLVertexArrayObject;
    vbo: WebGLBuffer;
    ibo: WebGLBuffer;
    uMvp: WebGLUniformLocation | null;
    uMode: WebGLUniformLocation | null;
    indexCount: number;
  } | null>(null);

  const bounds = useMemo(() => {
    const xMin = xs[0] ?? 1.2;
    const xMax = xs[xs.length - 1] ?? 25;
    const kMin = ks[0] ?? 0;
    const kMax = ks[ks.length - 1] ?? 1;
    let zMin = Infinity;
    let zMax = -Infinity;
    for (const row of zs) {
      for (const v of row) {
        if (Number.isFinite(v)) {
          if (v < zMin) zMin = v;
          if (v > zMax) zMax = v;
        }
      }
    }
    for (const v of trueTopCurve) {
      if (Number.isFinite(v)) {
        if (v < zMin) zMin = v;
        if (v > zMax) zMax = v;
      }
    }
    if (brokenTopCurve) {
      for (const v of brokenTopCurve) {
        if (Number.isFinite(v)) {
          if (v < zMin) zMin = v;
          if (v > zMax) zMax = v;
        }
      }
    }
    if (!Number.isFinite(zMin) || !Number.isFinite(zMax) || Math.abs(zMax - zMin) < 1e-6) {
      zMin = 0;
      zMax = 1;
    }
    return { xMin, xMax, kMin, kMax, zMin, zMax };
  }, [xs, ks, zs, trueTopCurve, brokenTopCurve]);

  const meshGeometry = useMemo(() => {
    const nx = xs.length;
    const ny = ks.length;
    if (nx < 2 || ny < 2) {
      return { vertices: new Float32Array(0), indices: new Uint16Array(0) };
    }

    const { xMin, xMax, kMin, kMax, zMin, zMax } = bounds;
    const xSpan = Math.max(1e-6, xMax - xMin);
    const kSpan = Math.max(1e-6, kMax - kMin);
    const zSpan = Math.max(1e-6, zMax - zMin);

    const floorY = -0.45;
    const heightScale = 1.22;

    const worldPos = (xi: number, yi: number): [number, number, number, number] => {
      const wx = ((xs[xi] - xMin) / xSpan) * 2 - 1;
      const wz = ((ks[yi] - kMin) / kSpan) * 2 - 1;
      const normZ = Math.max(0, Math.min(1, (zs[yi][xi] - zMin) / zSpan));
      const wy = floorY + normZ * heightScale;
      return [wx, wy, wz, normZ];
    };

    const vertices = new Float32Array(nx * ny * 7);
    for (let yi = 0; yi < ny; yi++) {
      for (let xi = 0; xi < nx; xi++) {
        const [wx, wy, wz, normZ] = worldPos(xi, yi);

        const xl = Math.max(0, xi - 1);
        const xr = Math.min(nx - 1, xi + 1);
        const yd = Math.max(0, yi - 1);
        const yu = Math.min(ny - 1, yi + 1);

        const pl = worldPos(xl, yi);
        const pr = worldPos(xr, yi);
        const pd = worldPos(xi, yd);
        const pu = worldPos(xi, yu);

        const ux = pr[0] - pl[0];
        const uy = pr[1] - pl[1];
        const uz = pr[2] - pl[2];
        const vx = pu[0] - pd[0];
        const vy = pu[1] - pd[1];
        const vz = pu[2] - pd[2];

        let nxN = uy * vz - uz * vy;
        let nyN = uz * vx - ux * vz;
        let nzN = ux * vy - uy * vx;
        if (nyN < 0) {
          nxN = -nxN;
          nyN = -nyN;
          nzN = -nzN;
        }
        const len = Math.hypot(nxN, nyN, nzN) || 1;

        const base = (yi * nx + xi) * 7;
        vertices[base] = wx;
        vertices[base + 1] = wy;
        vertices[base + 2] = wz;
        vertices[base + 3] = nxN / len;
        vertices[base + 4] = nyN / len;
        vertices[base + 5] = nzN / len;
        vertices[base + 6] = normZ;
      }
    }

    const indices = new Uint16Array((nx - 1) * (ny - 1) * 6);
    let ptr = 0;
    for (let yi = 0; yi < ny - 1; yi++) {
      for (let xi = 0; xi < nx - 1; xi++) {
        const i00 = yi * nx + xi;
        const i10 = i00 + 1;
        const i01 = i00 + nx;
        const i11 = i01 + 1;
        indices[ptr++] = i00;
        indices[ptr++] = i10;
        indices[ptr++] = i11;
        indices[ptr++] = i00;
        indices[ptr++] = i11;
        indices[ptr++] = i01;
      }
    }

    return { vertices, indices };
  }, [xs, ks, zs, bounds]);

  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) {
      setWebglReady(false);
      return;
    }

    let program: WebGLProgram;
    try {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const prog = gl.createProgram();
      if (!prog) throw new Error('WebGL2 program creation failed');
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'program link error');
      }
      program = prog;
    } catch {
      setWebglReady(false);
      return;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vao || !vbo || !ibo) {
      setWebglReady(false);
      return;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);

    const stride = 7 * 4;
    const locPos = gl.getAttribLocation(program, 'aPos');
    const locNormal = gl.getAttribLocation(program, 'aNormal');
    const locVal = gl.getAttribLocation(program, 'aVal');
    if (locPos >= 0) {
      gl.enableVertexAttribArray(locPos);
      gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, stride, 0);
    }
    if (locNormal >= 0) {
      gl.enableVertexAttribArray(locNormal);
      gl.vertexAttribPointer(locNormal, 3, gl.FLOAT, false, stride, 3 * 4);
    }
    if (locVal >= 0) {
      gl.enableVertexAttribArray(locVal);
      gl.vertexAttribPointer(locVal, 1, gl.FLOAT, false, stride, 6 * 4);
    }
    gl.bindVertexArray(null);

    glStateRef.current = {
      gl,
      program,
      vao,
      vbo,
      ibo,
      uMvp: gl.getUniformLocation(program, 'uMvp'),
      uMode: gl.getUniformLocation(program, 'uMode'),
      indexCount: 0,
    };

    return () => {
      if (glStateRef.current) {
        const s = glStateRef.current;
        s.gl.deleteBuffer(s.vbo);
        s.gl.deleteBuffer(s.ibo);
        s.gl.deleteVertexArray(s.vao);
        s.gl.deleteProgram(s.program);
        glStateRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const s = glStateRef.current;
    if (!s || meshGeometry.indices.length === 0) return;
    const { gl } = s;
    gl.bindVertexArray(s.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, meshGeometry.vertices, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, meshGeometry.indices, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    s.indexCount = meshGeometry.indices.length;
  }, [meshGeometry]);

  useEffect(() => {
    const onWinMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d?.active) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      setOrbit({
        ...d.startOrbit,
        yaw: d.startOrbit.yaw - dx * 0.45,
        pitch: Math.max(-70, Math.min(86, d.startOrbit.pitch + dy * 0.35)),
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
    };
  }, []);

  useEffect(() => {
    const hudCanvas = hudCanvasRef.current;
    const glCanvas = glCanvasRef.current;
    if (!hudCanvas) return;

    const renderFrame = () => {
      const rect = hudCanvas.getBoundingClientRect();
      const dpr = getAdaptiveDpr(isDragging);
      const width = Math.max(300, Math.floor(rect.width * dpr));
      const height = Math.max(240, Math.floor(rect.height * dpr));

      if (hudCanvas.width !== width || hudCanvas.height !== height) {
        hudCanvas.width = width;
        hudCanvas.height = height;
      }

      const { mvp, project } = buildCameraMatrices(width / height, orbit);

      const s = glStateRef.current;
      if (webglReady && glCanvas && s) {
        if (glCanvas.width !== width || glCanvas.height !== height) {
          glCanvas.width = width;
          glCanvas.height = height;
        }
        const { gl } = s;
        gl.viewport(0, 0, width, height);
        gl.clearColor(0.043, 0.071, 0.129, 1.0); // Midnight observatory #0B1221
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        if (s.indexCount > 0) {
          gl.useProgram(s.program);
          gl.bindVertexArray(s.vao);
          if (s.uMvp) gl.uniformMatrix4fv(s.uMvp, false, mvp);
          if (s.uMode) gl.uniform1f(s.uMode, mode === 'peaks' ? 0.0 : 1.0);
          gl.drawElements(gl.TRIANGLES, s.indexCount, gl.UNSIGNED_SHORT, 0);
          gl.bindVertexArray(null);
        }
      }

      const ctx = hudCanvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      if (!webglReady) {
        ctx.fillStyle = '#0B1221';
        ctx.fillRect(0, 0, width, height);
      }

      const { xMin, xMax, kMin, kMax, zMin, zMax } = bounds;
      const xSpan = Math.max(1e-6, xMax - xMin);
      const kSpan = Math.max(1e-6, kMax - kMin);
      const zSpan = Math.max(1e-6, zMax - zMin);
      const floorY = -0.45;
      const topY = 0.77;

      const toWorld = (xv: number, kv: number, zv: number) => ({
        x: ((xv - xMin) / xSpan) * 2 - 1,
        y: floorY + Math.max(0, Math.min(1, (zv - zMin) / zSpan)) * (topY - floorY),
        z: ((kv - kMin) / kSpan) * 2 - 1,
      });

      // Subtle glowing indigo floor grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.20)';
      ctx.lineWidth = 1 * dpr;
      for (let i = 0; i <= 5; i++) {
        const u = -1 + (i / 5) * 2;
        const a = project(u, floorY, -1, width, height);
        const b = project(u, floorY, 1, width, height);
        if (a.visible && b.visible) {
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.stroke();
        }
        const c = project(-1, floorY, u, width, height);
        const d = project(1, floorY, u, width, height);
        if (c.visible && d.visible) {
          ctx.beginPath();
          ctx.moveTo(c.sx, c.sy);
          ctx.lineTo(d.sx, d.sy);
          ctx.stroke();
        }
      }

      // Luminous True Prime laser pillars & crisp badges at 2, 3, 5, 7...
      const labelSpacingMinPx = 28 * dpr;
      let lastLabelX = -1e9;
      ctx.font = `700 ${10 * dpr}px "JetBrains Mono", monospace`;

      for (const p of truePrimes) {
        if (p < xMin || p > xMax) continue;
        const wx = ((p - xMin) / xSpan) * 2 - 1;
        const fFront = project(wx, floorY, -1, width, height);
        const fBack = project(wx, floorY, 1, width, height);
        const fTop = project(wx, topY + 0.08, 1, width, height);

        if (fFront.visible && fBack.visible) {
          ctx.save();
          ctx.setLineDash([3 * dpr, 3 * dpr]);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
          ctx.lineWidth = 1.2 * dpr;
          ctx.beginPath();
          ctx.moveTo(fFront.sx, fFront.sy);
          ctx.lineTo(fBack.sx, fBack.sy);
          ctx.stroke();
          ctx.restore();
        }

        if (fBack.visible && fTop.visible) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
          ctx.lineWidth = 1.5 * dpr;
          ctx.beginPath();
          ctx.moveTo(fBack.sx, fBack.sy);
          ctx.lineTo(fTop.sx, fTop.sy);
          ctx.stroke();

          ctx.fillStyle = '#FCD34D';
          ctx.beginPath();
          ctx.arc(fTop.sx, fTop.sy, 2.8 * dpr, 0, Math.PI * 2);
          ctx.fill();

          if (Math.abs(fFront.sx - lastLabelX) >= labelSpacingMinPx && fFront.visible) {
            const label = String(p);
            const bw = (label.length * 6.5 + 8) * dpr;
            ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
            ctx.fillRect(fFront.sx - bw * 0.5, fFront.sy + 4 * dpr, bw, 14 * dpr);
            ctx.fillStyle = '#0F172A';
            ctx.fillText(label, fFront.sx - (label.length * 3.1) * dpr, fFront.sy + 14.5 * dpr);
            lastLabelX = fFront.sx;
          }
        }
      }

      // Glowing Amber True Prime Line at back wall (K = K_max)
      if (trueTopCurve.length === xs.length && xs.length > 1) {
        ctx.save();
        ctx.strokeStyle = '#FBBF24';
        ctx.shadowColor = 'rgba(251, 191, 36, 0.8)';
        ctx.shadowBlur = 8 * dpr;
        ctx.lineWidth = 2.6 * dpr;
        ctx.beginPath();
        let started = false;
        for (let xi = 0; xi < xs.length; xi++) {
          const w = toWorld(xs[xi], kMax, trueTopCurve[xi]);
          const pt = project(w.x, w.y + 0.01, w.z, width, height);
          if (!pt.visible) continue;
          if (!started) {
            ctx.moveTo(pt.sx, pt.sy);
            started = true;
          } else {
            ctx.lineTo(pt.sx, pt.sy);
          }
        }
        ctx.stroke();
        ctx.restore();
      }

      if (brokenTopCurve && brokenTopCurve.length === xs.length && xs.length > 1) {
        ctx.save();
        ctx.strokeStyle = '#FB7185';
        ctx.shadowColor = 'rgba(251, 113, 133, 0.75)';
        ctx.shadowBlur = 8 * dpr;
        ctx.lineWidth = 2.3 * dpr;
        ctx.beginPath();
        let started = false;
        for (let xi = 0; xi < xs.length; xi++) {
          const w = toWorld(xs[xi], kMax, brokenTopCurve[xi]);
          const pt = project(w.x, w.y + 0.016, w.z, width, height);
          if (!pt.visible) continue;
          if (!started) {
            ctx.moveTo(pt.sx, pt.sy);
            started = true;
          } else {
            ctx.lineTo(pt.sx, pt.sy);
          }
        }
        ctx.stroke();
        ctx.restore();
      }

      // Crisp luminous axis captions
      ctx.font = `700 ${10 * dpr}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#E2E8F0';
      const yawRad = (orbit.yaw * Math.PI) / 180;
      const sinY = Math.sin(yawRad);
      const yAxisX = sinY <= 0 ? -1.16 : 1.16;

      const lblX = project(0, floorY, -1.25, width, height);
      if (lblX.visible) ctx.fillText('Number Line x (Gold Badges = True Primes)', lblX.sx - 98 * dpr, lblX.sy + 20 * dpr);

      const lblY = project(yAxisX, floorY, 0, width, height);
      if (lblY.visible) ctx.fillText(`Zeros Stacked K (${kMin}→${kMax})`, lblY.sx - 48 * dpr, lblY.sy + 10 * dpr);

      const poleX = sinY <= 0 ? -1.04 : 1.04;
      const poleBot = project(poleX, floorY, 1.0, width, height);
      const poleTop = project(poleX, topY, 1.0, width, height);
      if (poleBot.visible && poleTop.visible) {
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        ctx.moveTo(poleBot.sx, poleBot.sy);
        ctx.lineTo(poleTop.sx, poleTop.sy);
        ctx.stroke();
        ctx.fillText(mode === 'peaks' ? 'Prime Ridge Strength' : 'Prime Count Wave ψ(x)', poleTop.sx - 34 * dpr, poleTop.sy - 8 * dpr);
      }
    };

    renderFrame();
    const ro = new ResizeObserver(renderFrame);
    ro.observe(hudCanvas);
    return () => ro.disconnect();
  }, [orbit, isDragging, webglReady, bounds, mode, truePrimes, trueTopCurve, brokenTopCurve, xs]);

  const handleHover = (clientX: number, clientY: number) => {
    const hud = hudCanvasRef.current;
    if (!hud || isDragging || xs.length < 2 || ks.length < 2) return;
    const rect = hud.getBoundingClientRect();
    const dpr = getAdaptiveDpr(false);
    const mx = (clientX - rect.left) * dpr;
    const my = (clientY - rect.top) * dpr;
    const width = hud.width;
    const height = hud.height;

    const { project } = buildCameraMatrices(width / height, orbit);
    const { xMin, xMax, kMin, kMax, zMin, zMax } = bounds;
    const xSpan = Math.max(1e-6, xMax - xMin);
    const kSpan = Math.max(1e-6, kMax - kMin);
    const zSpan = Math.max(1e-6, zMax - zMin);

    let bestDist = 26 * dpr;
    let bestStr: string | null = null;

    const xStep = Math.max(1, Math.floor(xs.length / 45));
    const yStep = Math.max(1, Math.floor(ks.length / 18));

    for (let yi = 0; yi < ks.length; yi += yStep) {
      for (let xi = 0; xi < xs.length; xi += xStep) {
        const wx = ((xs[xi] - xMin) / xSpan) * 2 - 1;
        const wz = ((ks[yi] - kMin) / kSpan) * 2 - 1;
        const wy = -0.45 + Math.max(0, Math.min(1, (zs[yi][xi] - zMin) / zSpan)) * 1.22;
        const p = project(wx, wy, wz, width, height);
        if (!p.visible) continue;
        const d = Math.hypot(p.sx - mx, p.sy - my);
        if (d < bestDist) {
          bestDist = d;
          const nearPrime = truePrimes.find((pr) => Math.abs(pr - xs[xi]) < 0.35);
          bestStr = `x=${xs[xi].toFixed(2)}${nearPrime ? ` • PRIME ${nearPrime}` : ''} • K=${ks[yi]} zeros • Height=${zs[yi][xi].toFixed(2)}`;
        }
      }
    }
    setHoverInfo(bestStr);
  };

  return (
    <div className={`relative w-full ${heightClass} p-2 bg-white select-none`}>
      <div className="relative w-full h-full rounded-lg overflow-hidden border border-slate-800 bg-[#0B1221]">
        <canvas ref={glCanvasRef} className="absolute inset-0 w-full h-full block" />
        <canvas
          ref={hudCanvasRef}
          onWheel={(e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            setOrbit((o) => ({
              ...o,
              dist: Math.max(2.1, Math.min(7.5, o.dist * (e.deltaY > 0 ? 1.08 : 0.92))),
            }));
          }}
          onMouseMove={(e) => handleHover(e.clientX, e.clientY)}
          onMouseLeave={() => setHoverInfo(null)}
          onMouseDown={(e) => {
            setHoverInfo(null);
            dragRef.current = { active: true, startX: e.clientX, startY: e.clientY, startOrbit: orbit };
            setIsDragging(true);
          }}
          onTouchStart={(e) => {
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
          }}
          onTouchMove={(e) => {
            const tr = touchRef.current;
            if (tr.mode === 'orbit' && e.touches.length === 1) {
              const dx = e.touches[0].clientX - tr.startX;
              const dy = e.touches[0].clientY - tr.startY;
              setOrbit({
                ...tr.startOrbit,
                yaw: tr.startOrbit.yaw - dx * 0.45,
                pitch: Math.max(-70, Math.min(86, tr.startOrbit.pitch + dy * 0.35)),
              });
            } else if (tr.mode === 'pinch' && e.touches.length >= 2) {
              const d = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
              );
              const scale = tr.startPinchDist / Math.max(10, d);
              setOrbit({
                ...tr.startOrbit,
                dist: Math.max(2.1, Math.min(7.5, tr.startOrbit.dist * scale)),
              });
            }
          }}
          onTouchEnd={() => {
            touchRef.current.mode = 'none';
            setIsDragging(false);
          }}
          className={`relative z-10 touch-none w-full h-full block ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        />

        <div className="hidden sm:block pointer-events-none absolute top-2.5 left-2.5 z-20 px-2.5 py-1 rounded bg-slate-900/85 border border-slate-700 text-[10.5px] text-slate-200">
          3D WebGL2 • Gold Pillars = Real Primes • Watch ridges grow straight over them
        </div>

        {hoverInfo && (
          <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-20 max-w-[90%] rounded bg-slate-900/95 border border-slate-700 px-2.5 py-1 text-[10.5px] font-mono text-amber-200 shadow-xs truncate">
            {hoverInfo}
          </div>
        )}

        <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1 rounded bg-slate-900/85 border border-slate-700 p-0.5 text-[10px] font-mono">
          {[
            { label: 'Iso', yaw: -32, pitch: 27 },
            { label: 'Front', yaw: 0, pitch: 15 },
            { label: 'Side', yaw: -90, pitch: 18 },
            { label: 'Top', yaw: 0, pitch: 82 },
          ].map((v) => (
            <button
              key={v.label}
              type="button"
              onClick={() => setOrbit((o) => ({ ...o, yaw: v.yaw, pitch: v.pitch }))}
              className="px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-200 font-semibold"
            >
              {v.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOrbit((o) => ({ ...o, dist: Math.max(2.1, o.dist * 0.85) }))}
            className="p-1 rounded hover:bg-slate-800 text-slate-200"
            aria-label="Zoom in 3D"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setOrbit((o) => ({ ...o, dist: Math.min(7.5, o.dist * 1.18) }))}
            className="p-1 rounded hover:bg-slate-800 text-slate-200"
            aria-label="Zoom out 3D"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setOrbit({ yaw: -32, pitch: 27, dist: 4.0 })}
            className="p-1 rounded hover:bg-slate-800 text-amber-300"
            aria-label="Reset 3D camera"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}