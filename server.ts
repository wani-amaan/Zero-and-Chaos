import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hardyZ, huntZeros, riemannSiegelTheta } from './src/math/zetaCore';

const MAX_HUNT_SPAN = 10000;
const MAX_HUNT_HEIGHT = 100000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const computeRateBuckets = new Map<string, number[]>();

function checkComputeRateLimit(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const prev = (computeRateBuckets.get(ip) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (prev.length >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSec = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - prev[0])) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      error: `Compute rate limit exceeded (${RATE_LIMIT_MAX_REQUESTS} req/min). Retry in ${retryAfterSec}s.`,
    });
    return;
  }
  prev.push(now);
  computeRateBuckets.set(ip, prev);
  if (computeRateBuckets.size > 2000) {
    for (const [k, list] of computeRateBuckets.entries()) {
      if (list.every((ts) => now - ts >= RATE_LIMIT_WINDOW_MS)) computeRateBuckets.delete(k);
    }
  }
  next();
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = fs.existsSync(path.resolve(__dirname, 'dist'))
  ? path.resolve(__dirname, 'dist')
  : path.resolve(__dirname, '../dist');

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      maxSpan: MAX_HUNT_SPAN,
      maxHeight: MAX_HUNT_HEIGHT,
      runtime: 'node',
      rateLimitPerMinute: RATE_LIMIT_MAX_REQUESTS,
    });
  });

  app.post('/api/hunt', checkComputeRateLimit, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const tMin = Number(body.tMin);
    const tMax = Number(body.tMax);
    const rawThreshold = body.lehmerThreshold === undefined ? 0.15 : Number(body.lehmerThreshold);

    if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || !Number.isFinite(rawThreshold)) {
      res.status(400).json({ error: 'tMin, tMax, and lehmerThreshold must be finite numbers.' });
      return;
    }
    if (tMin < 0) {
      res.status(400).json({ error: 'Start t must be >= 0.' });
      return;
    }
    if (tMax <= tMin + 1) {
      res.status(400).json({ error: 'End t must be at least 1 unit greater than Start t.' });
      return;
    }
    if (tMax - tMin > MAX_HUNT_SPAN) {
      res.status(400).json({ error: `Interval span cannot exceed ${MAX_HUNT_SPAN} units.` });
      return;
    }
    if (tMax > MAX_HUNT_HEIGHT) {
      res.status(400).json({ error: `Maximum supported height t is ${MAX_HUNT_HEIGHT}.` });
      return;
    }

    const lehmerThreshold = Math.max(0.01, Math.min(0.95, rawThreshold));
    const result = huntZeros(tMin, tMax, { lehmerThreshold });
    res.json(result);
  });

  app.post('/api/hardy-curve', checkComputeRateLimit, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const tMin = Number(body.tMin);
    const tMax = Number(body.tMax);
    const samples = Math.max(10, Math.min(4000, Number(body.samples ?? 1200)));

    if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || tMax <= tMin) {
      res.status(400).json({ error: 'Invalid curve bounds.' });
      return;
    }

    const points: Array<{ t: number; z: number; theta: number }> = [];
    const dt = (tMax - tMin) / (samples - 1);
    for (let i = 0; i < samples; i++) {
      const t = tMin + i * dt;
      points.push({ t, z: hardyZ(t), theta: riemannSiegelTheta(t) });
    }
    res.json({ points });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Zero & Chaos listening on http://localhost:${port} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error(err);
  process.exit(1);
});