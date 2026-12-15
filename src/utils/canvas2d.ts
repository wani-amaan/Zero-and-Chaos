export function prepareCanvas2D(
  canvas: HTMLCanvasElement,
  dpr: number,
  bg = '#FFFFFF',
  minWidth = 300,
  minHeight = 240
): { ctx: CanvasRenderingContext2D; width: number; height: number } | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const rect = canvas.getBoundingClientRect();
  const width = Math.max(minWidth, Math.floor(rect.width * dpr));
  const height = Math.max(minHeight, Math.floor(rect.height * dpr));

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  return { ctx, width, height };
}

export function drawHorizontalGrid(
  ctx: CanvasRenderingContext2D,
  padLeft: number,
  padTop: number,
  plotW: number,
  plotH: number,
  dpr: number,
  steps = 4
): void {
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1 * dpr;
  for (let i = 1; i <= steps; i++) {
    const gy = padTop + (plotH * i) / steps;
    ctx.beginPath();
    ctx.moveTo(padLeft, gy);
    ctx.lineTo(padLeft + plotW, gy);
    ctx.stroke();
  }
}

export function drawAxisLabels(
  ctx: CanvasRenderingContext2D,
  padLeft: number,
  plotW: number,
  height: number,
  dpr: number,
  yTitle: string,
  xTitle: string
): void {
  ctx.fillStyle = '#475569';
  ctx.font = `600 ${10 * dpr}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(yTitle, padLeft, 14 * dpr);
  const tw = ctx.measureText(xTitle).width;
  ctx.fillText(xTitle, padLeft + plotW - tw, height - 6 * dpr);
}
