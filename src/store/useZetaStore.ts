import { create } from 'zustand';
import type { HuntResult } from '../math/zetaCore';
import type { WorkerRequest, WorkerResponse } from '../workers/mathWorker';

export type LabTab = 'observatory' | 'prime-wave' | 'quantum-chaos' | 'ai-lab' | 'prime-duality';
export type ViewMode = '3d' | '2d';

export const MAX_HUNT_SPAN = 10000;
export const MAX_HUNT_HEIGHT = 100000;

export interface HardyCurvePoint {
  t: number;
  z: number;
  theta: number;
}

export interface ViewportState {
  sigmaMin: number;
  sigmaMax: number;
  tMin: number;
  tMax: number;
}

interface ZetaStoreState {
  activeTab: LabTab;
  setActiveTab: (tab: LabTab) => void;

  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;

  tMin: number;
  tMax: number;
  lehmerThreshold: number;
  setHuntRange: (tMin: number, tMax: number) => void;
  setLehmerThreshold: (threshold: number) => void;

  viewport: ViewportState;
  setViewport: (vp: ViewportState) => void;
  focusOnZero: (gamma: number) => void;

  isComputing: boolean;
  activeSearchToken: number;
  error: string | null;
  statusMessage: string | null;
  huntResult: HuntResult | null;
  hardyCurve: HardyCurvePoint[];
  borweinWeightsGpu: number[];
  selectedZeroIndex: number | null;
  setSelectedZeroIndex: (idx: number | null) => void;

  breakRhEnabled: boolean;
  brokenSigma: number;
  setBreakRhEnabled: (enabled: boolean) => void;
  setBrokenSigma: (sigma: number) => void;

  initWorkerAndRun: () => void;
  runHunt: (tMin?: number, tMax?: number, threshold?: number) => void;
  cancelHunt: () => void;
}

let workerInstance: Worker | null = null;
let activeAbort: AbortController | null = null;
const pendingRequests = new Map<string, (res: WorkerResponse) => void>();

function terminateWorker() {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  pendingRequests.clear();
}

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('../workers/mathWorker.ts', import.meta.url), {
      type: 'module',
    });
    workerInstance.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const cb = pendingRequests.get(event.data.id);
      if (cb) {
        pendingRequests.delete(event.data.id);
        cb(event.data);
      }
    };
  }
  return workerInstance;
}

function postWorkerRequest(req: Omit<WorkerRequest, 'id'>): Promise<WorkerResponse> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const worker = getWorker();
  return new Promise((resolve) => {
    pendingRequests.set(id, resolve);
    worker.postMessage({ ...req, id } as WorkerRequest);
  });
}

export function makeBalancedViewport(centerT: number): ViewportState {
  const halfT = 7.5;
  const tMin = Math.max(-2, centerT - halfT);
  return {
    sigmaMin: -1.25,
    sigmaMax: 2.25,
    tMin,
    tMax: tMin + halfT * 2,
  };
}

function getWaveformWindow(huntMin: number, huntMax: number, centerT: number): [number, number] {
  if (huntMax - huntMin <= 400) return [huntMin, huntMax];
  const half = 35;
  let wMin = Math.max(huntMin, centerT - half);
  const wMax = Math.min(huntMax, wMin + half * 2);
  wMin = Math.max(huntMin, wMax - half * 2);
  return [wMin, wMax];
}

async function runChunkedWorkerHunt(
  tMin: number,
  tMax: number,
  lehmerThreshold: number,
  token: number,
  isCurrent: () => boolean,
  onProgress: (msg: string) => void
): Promise<HuntResult | null> {
  const startedAt = performance.now();
  const chunkSize = 250;
  const totalChunks = Math.ceil((tMax - tMin) / chunkSize);
  const allZeros: HuntResult['zeros'] = [];
  const allGramPoints: HuntResult['gramPoints'] = [];
  const seenGramK = new Set<number>();
  const allAnomalies: HuntResult['anomalies'] = [];
  let expectedSum = 0;

  for (let i = 0; i < totalChunks; i++) {
    if (!isCurrent()) return null;
    const cMin = tMin + i * chunkSize;
    const cMax = Math.min(tMax, cMin + chunkSize);
    onProgress(`Computing slice ${i + 1}/${totalChunks} [${cMin.toFixed(0)}, ${cMax.toFixed(0)}] (local worker)...`);

    const res = await postWorkerRequest({
      type: 'HUNT_ZEROS',
      payload: { tMin: cMin, tMax: cMax, lehmerThreshold },
    });
    if (!isCurrent() || token < 0) return null;
    if (res.type === 'ERROR') throw new Error(res.payload.message);
    if (res.type === 'HUNT_ZEROS_RESULT') {
      for (const z of res.payload.zeros) {
        if (allZeros.length === 0 || Math.abs(z.gamma - allZeros[allZeros.length - 1].gamma) > 1e-7) {
          allZeros.push({ ...z, index: allZeros.length + 1 });
        }
      }
      for (const gp of res.payload.gramPoints) {
        if (!seenGramK.has(gp.k)) {
          seenGramK.add(gp.k);
          allGramPoints.push(gp);
        }
      }
      for (const a of res.payload.anomalies) {
        allAnomalies.push(a);
      }
      expectedSum += res.payload.expectedCountEstimate;
    }
  }

  return {
    requestedMin: tMin,
    requestedMax: tMax,
    tMin,
    tMax,
    lehmerThreshold,
    durationMs: performance.now() - startedAt,
    zeros: allZeros,
    gramPoints: allGramPoints,
    anomalies: allAnomalies,
    expectedCountEstimate: expectedSum,
    reliabilitySummary: {
      level: tMax > 5e5 ? 'reduced-precision' : 'normal',
      reasons: ['Chunked worker hunt completed across slices; strip completeness requires Turing/Arb check.'],
      contourVerifiedCount: allZeros.filter((z) => z.vortexVerified).length,
      arithmeticBasis: 'ieee754-binary64',
      externalOracleStatus: tMin >= 10 && tMax <= 50150 ? 'arb-sample-benchmarked' : 'unvalidated-in-browser',
    },
  };
}

export const useZetaStore = create<ZetaStoreState>((set, get) => ({
  activeTab: 'observatory',
  setActiveTab: (activeTab) => set({ activeTab }),

  viewMode: '3d',
  setViewMode: (viewMode) => set({ viewMode }),

  tMin: 10,
  tMax: 55,
  lehmerThreshold: 0.15,
  setHuntRange: (tMin, tMax) => set({ tMin, tMax }),
  setLehmerThreshold: (lehmerThreshold) => set({ lehmerThreshold }),

  viewport: makeBalancedViewport(14.134725),
  setViewport: (viewport) => set({ viewport }),

  focusOnZero: (gamma) => {
    const state = get();
    set({ viewport: makeBalancedViewport(gamma) });
    if (state.huntResult && state.huntResult.tMax - state.huntResult.tMin > 400) {
      const [wMin, wMax] = getWaveformWindow(state.huntResult.tMin, state.huntResult.tMax, gamma);
      const token = state.activeSearchToken;
      postWorkerRequest({
        type: 'EVAL_HARDY_Z_CURVE',
        payload: { tMin: wMin, tMax: wMax, samples: 1400 },
      }).then((res) => {
        if (get().activeSearchToken === token && res.type === 'HARDY_Z_CURVE_RESULT') {
          set({ hardyCurve: res.payload.points });
        }
      });
    }
  },

  isComputing: false,
  activeSearchToken: 0,
  error: null,
  statusMessage: null,
  huntResult: null,
  hardyCurve: [],
  borweinWeightsGpu: [],
  selectedZeroIndex: null,
  setSelectedZeroIndex: (selectedZeroIndex) => set({ selectedZeroIndex }),

  breakRhEnabled: false,
  brokenSigma: 0.82,
  setBreakRhEnabled: (breakRhEnabled) => set({ breakRhEnabled }),
  setBrokenSigma: (brokenSigma) => set({ brokenSigma }),

  initWorkerAndRun: () => {
    const state = get();
    if (state.borweinWeightsGpu.length === 0) {
      postWorkerRequest({ type: 'GET_BORWEIN_WEIGHTS', payload: { n: 8 } }).then((res) => {
        if (res.type === 'BORWEIN_WEIGHTS_RESULT') {
          set({ borweinWeightsGpu: res.payload.weights });
        }
      });
    }
    if (!state.huntResult && !state.isComputing) {
      get().runHunt(state.tMin, state.tMax, state.lehmerThreshold);
    }
  },

  cancelHunt: () => {
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    terminateWorker();
    set((s) => ({
      isComputing: false,
      activeSearchToken: s.activeSearchToken + 1,
      statusMessage: 'Computation cancelled by user.',
    }));
  },

  runHunt: (customMin, customMax, customThreshold) => {
    const state = get();
    const rawMin = customMin ?? state.tMin;
    const rawMax = customMax ?? state.tMax;
    const threshold = Math.max(0.01, Math.min(0.95, customThreshold ?? state.lehmerThreshold));

    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
      set({ error: 'Both Start t and End t must be finite numbers.' });
      return;
    }
    if (rawMin < 0) {
      set({ error: 'Start t must be >= 0 (use negative t in the 2D/3D domain pan if exploring conjugate symmetry).' });
      return;
    }
    if (rawMax <= rawMin + 1) {
      set({ error: 'End t must be at least 1 unit greater than Start t.' });
      return;
    }
    if (rawMax - rawMin > MAX_HUNT_SPAN) {
      set({ error: `Interval span is limited to ${MAX_HUNT_SPAN.toLocaleString()} units per hunt.` });
      return;
    }
    if (rawMax > MAX_HUNT_HEIGHT) {
      set({ error: `Maximum supported height t is ${MAX_HUNT_HEIGHT.toLocaleString()}.` });
      return;
    }

    if (activeAbort) activeAbort.abort();
    activeAbort = new AbortController();
    const signal = activeAbort.signal;

    const nextToken = state.activeSearchToken + 1;
    const span = rawMax - rawMin;

    set({
      tMin: rawMin,
      tMax: rawMax,
      lehmerThreshold: threshold,
      isComputing: true,
      activeSearchToken: nextToken,
      error: null,
      statusMessage: span > 400 ? 'Running large-range hunt on compute backend…' : null,
    });

    const isCurrent = () => get().activeSearchToken === nextToken;

    const execute = async () => {
      let huntData: HuntResult | null = null;

      if (span <= 400) {
        const samples = Math.max(500, Math.min(2800, Math.round(span * 30)));
        const [huntRes, curveRes] = await Promise.all([
          postWorkerRequest({
            type: 'HUNT_ZEROS',
            payload: { tMin: rawMin, tMax: rawMax, lehmerThreshold: threshold },
          }),
          postWorkerRequest({
            type: 'EVAL_HARDY_Z_CURVE',
            payload: { tMin: rawMin, tMax: rawMax, samples },
          }),
        ]);
        if (!isCurrent()) return;
        if (huntRes.type === 'ERROR') throw new Error(huntRes.payload.message);
        if (curveRes.type === 'ERROR') throw new Error(curveRes.payload.message);
        if (huntRes.type === 'HUNT_ZEROS_RESULT' && curveRes.type === 'HARDY_Z_CURVE_RESULT') {
          const firstZero = huntRes.payload.zeros[0]?.gamma;
          set({
            isComputing: false,
            statusMessage: null,
            huntResult: huntRes.payload,
            hardyCurve: curveRes.payload.points,
            selectedZeroIndex: huntRes.payload.zeros.length > 0 ? 0 : null,
            viewport:
              get().viewMode === '2d' && span <= 120
                ? { sigmaMin: -0.5, sigmaMax: 1.5, tMin: rawMin, tMax: rawMax }
                : makeBalancedViewport(firstZero ?? rawMin + span * 0.5),
          });
        }
        return;
      }

      try {
        const resp = await fetch('/api/hunt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tMin: rawMin, tMax: rawMax, lehmerThreshold: threshold }),
          signal,
        });
        if (!resp.ok) {
          let errMsg = `Backend returned ${resp.status}`;
          try {
            const payload = (await resp.json()) as { error?: string };
            if (payload.error) errMsg = payload.error;
          } catch {
            // fallback below if static server
          }
          if (resp.status >= 400 && resp.status < 500 && resp.status !== 404 && resp.status !== 405) {
            throw new Error(errMsg);
          }
          throw new Error('__FALLBACK__');
        }
        huntData = (await resp.json()) as HuntResult;
      } catch (err) {
        if (!isCurrent() || (err instanceof DOMException && err.name === 'AbortError')) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg !== '__FALLBACK__' && !msg.includes('Failed to fetch') && !msg.includes('NetworkError')) {
          throw err;
        }
        huntData = await runChunkedWorkerHunt(rawMin, rawMax, threshold, nextToken, isCurrent, (m) => {
          if (isCurrent()) set({ statusMessage: m });
        });
      }

      if (!isCurrent() || !huntData) return;
      const firstZero = huntData.zeros[0]?.gamma ?? rawMin + 15;
      const [wMin, wMax] = getWaveformWindow(rawMin, rawMax, firstZero);
      const curveRes = await postWorkerRequest({
        type: 'EVAL_HARDY_Z_CURVE',
        payload: { tMin: wMin, tMax: wMax, samples: 1400 },
      });
      if (!isCurrent()) return;

      set({
        isComputing: false,
        statusMessage: `Hunted ${huntData.zeros.length.toLocaleString()} zeros across ${span.toLocaleString()} units in ${huntData.durationMs.toFixed(0)} ms.`,
        huntResult: huntData,
        hardyCurve: curveRes.type === 'HARDY_Z_CURVE_RESULT' ? curveRes.payload.points : [],
        selectedZeroIndex: huntData.zeros.length > 0 ? 0 : null,
        viewport: makeBalancedViewport(firstZero),
      });
    };

    execute().catch((err) => {
      if (!isCurrent()) return;
      set({
        isComputing: false,
        statusMessage: null,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  },
}));