export type HeightScaleMode = 'raw-capped' | 'log' | 'asinh';
export const HEIGHT_CAP_RAW = 8.0;

export const GLSL_ZETA_LIB = `
const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;
const float HALF_LN_2PI = 0.91893853320;
const float LN_PI = 1.14472988585;

vec2 cmul(vec2 a, vec2 b) {
  return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

vec2 cdiv(vec2 a, vec2 b) {
  float d = dot(b, b);
  return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / max(d, 1e-30);
}

vec2 clog(vec2 z) {
  return vec2(log(max(length(z), 1e-30)), atan(z.y, z.x));
}

vec2 cexp(vec2 z) {
  float r = exp(clamp(z.x, -40.0, 40.0));
  return vec2(r * cos(z.y), r * sin(z.y));
}

vec2 csin(vec2 z) {
  float ey = clamp(z.y, -24.0, 24.0);
  return vec2(sin(z.x) * cosh(ey), cos(z.x) * sinh(ey));
}

vec2 cpowRealBase(float base, vec2 s) {
  float lnB = log(base);
  float r = exp(clamp(s.x * lnB, -40.0, 40.0));
  float ang = s.y * lnB;
  return vec2(r * cos(ang), r * sin(ang));
}

vec2 cLogGammaStirlingPos(vec2 z) {
  vec2 w = z;
  vec2 shiftLog = vec2(0.0);
  for (int i = 0; i < 6; i++) {
    if (w.x >= 5.0) break;
    shiftLog += clog(w);
    w.x += 1.0;
  }
  vec2 lz = clog(w);
  vec2 invW = cdiv(vec2(1.0, 0.0), w);
  vec2 invW3 = cmul(invW, cmul(invW, invW));
  vec2 st = cmul(vec2(w.x - 0.5, w.y), lz) - w + vec2(HALF_LN_2PI, 0.0)
          + (1.0 / 12.0) * invW - (1.0 / 360.0) * invW3;
  return st - shiftLog;
}

vec2 clogSinGPU(vec2 z) {
  if (abs(z.y) <= 12.0) {
    return clog(csin(z));
  }
  float absY = abs(z.y);
  float ang = z.y > 0.0 ? atan(cos(z.x), sin(z.x)) : atan(-cos(z.x), sin(z.x));
  return vec2(absY - 0.69314718056, ang);
}

vec2 cLogGammaGPU(vec2 z) {
  if (z.x < 0.5) {
    vec2 oneMinusZ = vec2(1.0 - z.x, -z.y);
    return vec2(LN_PI, 0.0) - clogSinGPU(vec2(PI * z.x, PI * z.y)) - cLogGammaStirlingPos(oneMinusZ);
  }
  return cLogGammaStirlingPos(z);
}

vec2 zetaBorweinGPU(vec2 s, float weights[9]) {
  float dn = weights[8];
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 8; k++) {
    float signK = (k % 2 == 0) ? 1.0 : -1.0;
    float coeff = signK * (weights[k] - dn);
    sum += coeff * cpowRealBase(float(k + 1), -s);
  }
  vec2 twoPow1mS = cpowRealBase(2.0, vec2(1.0 - s.x, -s.y));
  vec2 denom = -dn * vec2(1.0 - twoPow1mS.x, -twoPow1mS.y);
  return cdiv(sum, denom);
}

vec2 zetaEulerMaclaurinGPU(vec2 s) {
  float absT = abs(s.y);
  int N = int(clamp(ceil(absT * 0.65) + 14.0, 18.0, 68.0));
  vec2 sum = vec2(0.0);
  for (int n = 1; n < 68; n++) {
    if (n >= N) break;
    sum += cpowRealBase(float(n), -s);
  }
  float fn = float(N);
  vec2 NpowNegS = cpowRealBase(fn, -s);
  vec2 Npow1mS = fn * NpowNegS;
  vec2 integralTerm = cdiv(Npow1mS, vec2(s.x - 1.0, s.y));
  vec2 halfTerm = 0.5 * NpowNegS;
  vec2 corr1 = cmul((s / (12.0 * fn)), NpowNegS);
  vec2 s1 = vec2(s.x + 1.0, s.y);
  vec2 s2 = vec2(s.x + 2.0, s.y);
  vec2 poch3 = cmul(s, cmul(s1, s2));
  vec2 corr2 = cmul(-poch3 / (720.0 * fn * fn * fn), NpowNegS);
  return sum + integralTerm + halfTerm + corr1 + corr2;
}

vec2 zetaApproxFuncEqGPU(vec2 s) {
  float absT = abs(s.y);
  int M = int(clamp(floor(sqrt(absT / TWO_PI)), 1.0, 50.0));
  vec2 oneMinusS = vec2(1.0 - s.x, -s.y);
  vec2 sum1 = vec2(0.0);
  vec2 sum2 = vec2(0.0);
  for (int n = 1; n <= 50; n++) {
    if (n > M) break;
    sum1 += cpowRealBase(float(n), -s);
    sum2 += cpowRealBase(float(n), -oneMinusS);
  }
  vec2 logChi = vec2((s.x - 0.5) * LN_PI, s.y * LN_PI)
    + cLogGammaGPU(0.5 * oneMinusS)
    - cLogGammaGPU(0.5 * s);
  vec2 chi = cexp(logChi);
  return sum1 + cmul(chi, sum2);
}

vec2 evalZetaHalfPlaneGPU(vec2 s, float weights[9]) {
  if (s.y <= 14.0) {
    vec2 twoPow1mS = cpowRealBase(2.0, vec2(1.0 - s.x, -s.y));
    float dNorm = length(vec2(1.0 - twoPow1mS.x, -twoPow1mS.y));
    if (dNorm < 1e-3) {
      return zetaEulerMaclaurinGPU(s);
    }
    return zetaBorweinGPU(s, weights);
  }
  if (s.y <= 75.0) {
    return zetaEulerMaclaurinGPU(s);
  }
  return zetaApproxFuncEqGPU(s);
}

vec2 evalZetaGPU(vec2 sIn, float weights[9]) {
  bool negIm = sIn.y < 0.0;
  vec2 s = vec2(sIn.x, abs(sIn.y));
  vec2 z;

  if (s.x < 0.0) {
    vec2 oneMinusS = vec2(1.0 - s.x, -s.y);
    vec2 zRef = evalZetaHalfPlaneGPU(vec2(oneMinusS.x, abs(oneMinusS.y)), weights);
    if (oneMinusS.y < 0.0) zRef.y = -zRef.y;

    vec2 logChi = vec2(s.x * log(2.0) + (s.x - 1.0) * LN_PI, s.y * (log(2.0) + LN_PI))
                + cLogGammaGPU(oneMinusS)
                + clogSinGPU(vec2(0.5 * PI * s.x, 0.5 * PI * s.y));
    z = cmul(cexp(logChi), zRef);
  } else {
    z = evalZetaHalfPlaneGPU(s, weights);
  }

  return negIm ? vec2(z.x, -z.y) : z;
}
`;

export const VERTEX_2D = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

export const FRAGMENT_2D = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform vec2 u_sigmaRange;
uniform vec2 u_tRange;
uniform float u_weights[9];
uniform float u_magGain;
uniform int u_showContours;
${GLSL_ZETA_LIB}

vec3 hsl2rgb(float h, float s, float l) {
  vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return l + s * (rgb - 0.5) * (1.0 - abs(2.0 * l - 1.0));
}

void main() {
  float sigma = mix(u_sigmaRange.x, u_sigmaRange.y, v_uv.x);
  float t = mix(u_tRange.x, u_tRange.y, v_uv.y);

  float poleDist = length(vec2(sigma - 1.0, t));
  if (poleDist < 0.015) {
    fragColor = vec4(1.0, 1.0, 1.0, 1.0);
    return;
  }

  vec2 z = evalZetaGPU(vec2(sigma, t), u_weights);
  float mag = length(z);
  float phase = atan(z.y, z.x);
  float hue = fract((phase / TWO_PI) + 0.5);

  float logMag = log(1.0 + mag);
  float lightness = clamp(0.10 + 0.80 * (2.0 / PI) * atan(logMag * u_magGain), 0.06, 0.94);

  float contour = 1.0;
  if (u_showContours == 1) {
    float l2 = log2(max(mag, 1e-6));
    float ringDist = abs(fract(l2) - 0.5);
    float fade = 1.0 / (1.0 + 0.06 * logMag * logMag);
    contour = mix(1.0, 0.90 + 0.10 * smoothstep(0.0, 0.14, ringDist), fade);
  }

  vec3 col = hsl2rgb(hue, 0.78, lightness) * contour;

  float pxSigma = max(u_sigmaRange.y - u_sigmaRange.x, 1e-5);
  float bound0 = exp(-abs(sigma - 0.0) / pxSigma * 420.0);
  float bound1 = exp(-abs(sigma - 1.0) / pxSigma * 420.0);
  col = mix(col, vec3(0.15, 0.23, 0.35), max(bound0, bound1) * 0.42);

  float critLine = exp(-abs(sigma - 0.5) / pxSigma * 460.0);
  col = mix(col, vec3(0.95, 0.45, 0.12), critLine * 0.82);

  fragColor = vec4(col, 1.0);
}
`;

export const VERTEX_3D = `#version 300 es
in vec2 a_uv;
uniform vec2 u_sigmaRange;
uniform vec2 u_tRange;
uniform float u_weights[9];
uniform int u_heightMode;
uniform mat4 u_mvp;

out float v_height;
out float v_rawMag;
out float v_sigma;
out float v_t;
out vec3 v_worldPos;

${GLSL_ZETA_LIB}

float mapHeight(float mag, int mode) {
  if (mode == 0) {
    return clamp(mag / 8.0, 0.0, 1.0);
  }
  if (mode == 2) {
    float a = log(mag + sqrt(mag * mag + 1.0));
    return clamp((2.0 / PI) * atan(a * 0.52), 0.0, 1.0);
  }
  return clamp((2.0 / PI) * atan(log(1.0 + mag) * 0.65), 0.0, 1.0);
}

void main() {
  float sigma = mix(u_sigmaRange.x, u_sigmaRange.y, a_uv.x);
  float t = mix(u_tRange.x, u_tRange.y, a_uv.y);

  vec2 zVal = evalZetaGPU(vec2(sigma, t), u_weights);
  float mag = length(zVal);
  float hNorm = mapHeight(mag, u_heightMode);
  float h = hNorm * 1.15;

  float wx = (a_uv.x - 0.5) * 2.2;
  float wz = (a_uv.y - 0.5) * 2.4;

  v_worldPos = vec3(wx, h, wz);
  v_height = hNorm;
  v_rawMag = mag;
  v_sigma = sigma;
  v_t = t;

  gl_Position = u_mvp * vec4(wx, h, wz, 1.0);
}
`;

export const FRAGMENT_3D = `#version 300 es
precision highp float;
in float v_height;
in float v_rawMag;
in float v_sigma;
in float v_t;
in vec3 v_worldPos;
uniform vec2 u_sigmaRange;
out vec4 fragColor;

void main() {
  float poleDist = length(vec2(v_sigma - 1.0, v_t));
  vec3 zeroPitCol = vec3(0.02, 0.59, 0.41);
  vec3 valleyCol  = vec3(0.15, 0.39, 0.92);
  vec3 slopeCol   = vec3(0.38, 0.65, 0.98);
  vec3 ridgeCol   = vec3(0.98, 0.96, 0.91);

  float tElev = clamp(v_height, 0.0, 1.0);
  vec3 baseCol = mix(zeroPitCol, valleyCol, smoothstep(0.0, 0.22, tElev));
  baseCol = mix(baseCol, slopeCol, smoothstep(0.20, 0.62, tElev));
  baseCol = mix(baseCol, ridgeCol, smoothstep(0.60, 1.0, tElev));

  if (poleDist < 0.14) {
    baseCol = mix(baseCol, vec3(0.88, 0.11, 0.28), smoothstep(0.14, 0.03, poleDist));
  }

  float gridS = abs(fract(v_sigma * 2.0) - 0.5);
  float gridT = abs(fract(v_t * 0.5) - 0.5);
  float gridLine = 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.045, min(gridS, gridT)));
  float contour = 1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.065, abs(fract(v_height * 8.0) - 0.5)));

  // Screen-space geometric normal automatically faces viewer for full 360-degree orbit
  vec3 rawN = cross(dFdx(v_worldPos), dFdy(v_worldPos));
  float nLen = length(rawN);
  vec3 n = nLen > 1e-6 ? rawN / nLen : vec3(0.0, 1.0, 0.0);
  vec3 lightDir1 = normalize(vec3(0.55, 0.85, 0.45));
  vec3 lightDir2 = normalize(vec3(-0.45, -0.65, -0.55));
  float diff = max(dot(n, lightDir1), 0.0) * 0.45 + max(dot(n, lightDir2), 0.0) * 0.20;
  float light = 0.52 + diff;

  vec3 col = baseCol * gridLine * contour * light;

  float critDist = abs(v_sigma - 0.5) / max(u_sigmaRange.y - u_sigmaRange.x, 1e-4);
  float critRibbon = exp(-critDist * 190.0);
  col = mix(col, vec3(0.95, 0.45, 0.12), critRibbon * 0.85);

  fragColor = vec4(col, 1.0);
}
`;

export function evalSurfaceHeightJS(mag: number, mode: HeightScaleMode): number {
  if (!Number.isFinite(mag)) return 1.0;
  if (mode === 'raw-capped') {
    return Math.min(1.0, Math.max(0, mag / HEIGHT_CAP_RAW));
  }
  if (mode === 'asinh') {
    const a = Math.asinh(mag);
    return Math.min(1.0, Math.max(0, (2 / Math.PI) * Math.atan(a * 0.52)));
  }
  return Math.min(1.0, Math.max(0, (2 / Math.PI) * Math.atan(Math.log1p(mag) * 0.65)));
}

export function domainColorFromComplex(
  re: number,
  im: number,
  magGain = 0.72
): { hue: number; lightness: number; arg: number; mag: number } {
  const mag = Math.hypot(re, im);
  const arg = Math.atan2(im, re);
  const hue = (((arg / (2 * Math.PI)) + 0.5) % 1 + 1) % 1;
  const logMag = Math.log1p(mag);
  const lightness = Math.max(0.06, Math.min(0.94, 0.10 + 0.80 * (2 / Math.PI) * Math.atan(logMag * magGain)));
  return { hue, lightness, arg, mag };
}

export function buildAdaptiveSurfaceMesh(
  sigmaMin: number,
  sigmaMax: number,
  tMin: number,
  tMax: number,
  zeroGammas: number[],
  baseCols = 104,
  baseRows = 120
): {
  vertices: Float32Array;
  indices: Uint32Array;
  cols: number;
  rows: number;
  refinedFeatureCount: number;
} {
  const sSpan = Math.max(1e-5, sigmaMax - sigmaMin);
  const tSpan = Math.max(1e-5, tMax - tMin);

  const uSet = new Set<number>();
  for (let c = 0; c <= baseCols; c++) uSet.add(Number((c / baseCols).toFixed(6)));
  let refinedFeatureCount = 0;

  if (sigmaMin <= 0.5 && sigmaMax >= 0.5) {
    const uCrit = (0.5 - sigmaMin) / sSpan;
    uSet.add(Number(uCrit.toFixed(6)));
    refinedFeatureCount++;
    for (const off of [-0.012, -0.005, -0.0015, 0.0015, 0.005, 0.012]) {
      const u = uCrit + off;
      if (u > 0 && u < 1) uSet.add(Number(u.toFixed(6)));
    }
  }
  if (sigmaMin <= 1 && sigmaMax >= 1) {
    const uPole = (1 - sigmaMin) / sSpan;
    for (const off of [-0.01, -0.003, 0, 0.003, 0.01]) {
      const u = uPole + off;
      if (u > 0 && u < 1) uSet.add(Number(u.toFixed(6)));
    }
  }
  const uSamples = Array.from(uSet).sort((a, b) => a - b);

  const vSet = new Set<number>();
  for (let r = 0; r <= baseRows; r++) vSet.add(Number((r / baseRows).toFixed(6)));
  for (const g of zeroGammas) {
    if (g >= tMin && g <= tMax) {
      refinedFeatureCount++;
      const vg = (g - tMin) / tSpan;
      for (const off of [-0.008, -0.003, 0, 0.003, 0.008]) {
        const v = vg + off;
        if (v > 0 && v < 1) vSet.add(Number(v.toFixed(6)));
      }
    }
  }
  if (tMin <= 0 && tMax >= 0) {
    const v0 = (0 - tMin) / tSpan;
    for (const off of [-0.006, 0, 0.006]) {
      const v = v0 + off;
      if (v > 0 && v < 1) vSet.add(Number(v.toFixed(6)));
    }
  }
  const vSamples = Array.from(vSet).sort((a, b) => a - b);

  const cols = uSamples.length - 1;
  const rows = vSamples.length - 1;
  const vertices = new Float32Array((cols + 1) * (rows + 1) * 2);
  let ptr = 0;
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      vertices[ptr++] = uSamples[c];
      vertices[ptr++] = vSamples[r];
    }
  }

  const indices = new Uint32Array(cols * rows * 6);
  let iPtr = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i0 = r * (cols + 1) + c;
      const i1 = i0 + 1;
      const i2 = i0 + (cols + 1);
      const i3 = i2 + 1;
      indices[iPtr++] = i0;
      indices[iPtr++] = i2;
      indices[iPtr++] = i1;
      indices[iPtr++] = i1;
      indices[iPtr++] = i2;
      indices[iPtr++] = i3;
    }
  }

  return { vertices, indices, cols, rows, refinedFeatureCount };
}