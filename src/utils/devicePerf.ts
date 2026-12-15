export function isTouchOrCompactDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const narrow = window.innerWidth < 768;
  const lowCores = typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 8) <= 4;
  return coarse || narrow || lowCores;
}

export function getAdaptiveDpr(isInteracting = false): number {
  if (typeof window === 'undefined') return 1;
  const raw = window.devicePixelRatio || 1;
  const compact = isTouchOrCompactDevice();
  const baseCap = compact ? 1.25 : 2.0;
  const dpr = Math.min(raw, baseCap);
  return isInteracting ? Math.max(0.85, dpr * (compact ? 0.72 : 0.85)) : dpr;
}