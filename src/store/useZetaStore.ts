import { create } from 'zustand';
import type { HuntResult } from '../math/zetaCore';
import type { WorkerRequest, WorkerResponse } from '../workers/mathWorker';

export type LabTab = 'observatory' | 'prime-wave' | 'quantum-chaos' | 'ai-lab';
export type ViewMode = '3d' | '2d';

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

  initWorkerAndRun: () => void;
  runHunt: (tMin?: number, tMax?: number, threshold?: number) => void;
  cancelHunt: () => void;
}

let workerInstance: Worker | null = null;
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
    set({ viewport: makeBalancedViewport(gamma) });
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
    if (rawMax - rawMin > 500) {
      set({ error: 'Interval span is limited to 500 units per hunt to maintain sub-millisecond numerical resolution.' });
      return;
    }
    if (rawMax > 10500) {
      set({ error: 'Maximum supported height t is 10,500.' });
      return;
    }

    const nextToken = state.activeSearchToken + 1;
    set({
      tMin: rawMin,
      tMax: rawMax,
      lehmerThreshold: threshold,
      isComputing: true,
      activeSearchToken: nextToken,
      error: null,
      statusMessage: null,
    });

    const span = rawMax - rawMin;
    const samples = Math.max(500, Math.min(2800, Math.round(span * 30)));

    Promise.all([
      postWorkerRequest({
        type: 'HUNT_ZEROS',
        payload: { tMin: rawMin, tMax: rawMax, lehmerThreshold: threshold },
      }),
      postWorkerRequest({
        type: 'EVAL_HARDY_Z_CURVE',
        payload: { tMin: rawMin, tMax: rawMax, samples },
      }),
    ]).then(([huntRes, curveRes]) => {
      if (get().activeSearchToken !== nextToken) return;

      if (huntRes.type === 'ERROR') {
        set({ isComputing: false, error: huntRes.payload.message });
        return;
      }
      if (curveRes.type === 'ERROR') {
        set({ isComputing: false, error: curveRes.payload.message });
        return;
      }
      if (huntRes.type === 'HUNT_ZEROS_RESULT' && curveRes.type === 'HARDY_Z_CURVE_RESULT') {
        const firstZero = huntRes.payload.zeros[0]?.gamma;
        set({
          isComputing: false,
          huntResult: huntRes.payload,
          hardyCurve: curveRes.payload.points,
          selectedZeroIndex: huntRes.payload.zeros.length > 0 ? 0 : null,
          viewport:
            get().viewMode === '2d'
              ? { sigmaMin: -0.5, sigmaMax: 1.5, tMin: rawMin, tMax: rawMax }
              : makeBalancedViewport(firstZero ?? rawMin + span * 0.5),
        });
      }
    });
  },
}));