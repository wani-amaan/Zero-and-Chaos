import {
  computeBorweinWeights,
  hardyZ,
  huntZeros,
  riemannSiegelTheta,
  type HuntResult,
} from '../math/zetaCore';

export type WorkerRequest =
  | {
      id: string;
      type: 'HUNT_ZEROS';
      payload: { tMin: number; tMax: number; lehmerThreshold?: number };
    }
  | {
      id: string;
      type: 'EVAL_HARDY_Z_CURVE';
      payload: { tMin: number; tMax: number; samples: number };
    }
  | { id: string; type: 'GET_BORWEIN_WEIGHTS'; payload: { n?: number } };

export type WorkerResponse =
  | { id: string; type: 'HUNT_ZEROS_RESULT'; payload: HuntResult }
  | {
      id: string;
      type: 'HARDY_Z_CURVE_RESULT';
      payload: { points: Array<{ t: number; z: number; theta: number }> };
    }
  | { id: string; type: 'BORWEIN_WEIGHTS_RESULT'; payload: { weights: number[] } }
  | { id: string; type: 'ERROR'; payload: { message: string } };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, type, payload } = event.data;

  try {
    if (type === 'HUNT_ZEROS') {
      const result = huntZeros(payload.tMin, payload.tMax, {
        lehmerThreshold: payload.lehmerThreshold,
      });
      const response: WorkerResponse = { id, type: 'HUNT_ZEROS_RESULT', payload: result };
      self.postMessage(response);
      return;
    }

    if (type === 'EVAL_HARDY_Z_CURVE') {
      const { tMin, tMax, samples } = payload;
      const count = Math.max(10, Math.min(8000, samples));
      const points: Array<{ t: number; z: number; theta: number }> = [];
      const dt = (tMax - tMin) / (count - 1);
      for (let i = 0; i < count; i++) {
        const t = tMin + i * dt;
        points.push({
          t,
          z: hardyZ(t),
          theta: riemannSiegelTheta(t),
        });
      }
      const response: WorkerResponse = {
        id,
        type: 'HARDY_Z_CURVE_RESULT',
        payload: { points },
      };
      self.postMessage(response);
      return;
    }

    if (type === 'GET_BORWEIN_WEIGHTS') {
      const weights = Array.from(computeBorweinWeights(payload.n ?? 20));
      const response: WorkerResponse = {
        id,
        type: 'BORWEIN_WEIGHTS_RESULT',
        payload: { weights },
      };
      self.postMessage(response);
    }
  } catch (err) {
    const response: WorkerResponse = {
      id,
      type: 'ERROR',
      payload: { message: err instanceof Error ? err.message : String(err) },
    };
    self.postMessage(response);
  }
};