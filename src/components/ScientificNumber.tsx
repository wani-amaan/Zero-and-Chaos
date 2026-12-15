export function ScientificNumber({
  value,
  decimals = 1,
}: {
  value: number | null | undefined;
  decimals?: number;
}) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return <span>—</span>;
  }
  if (!Number.isFinite(value)) {
    return <span>∞</span>;
  }
  if (value === 0) {
    return <span>0</span>;
  }

  const abs = Math.abs(value);
  if (abs >= 0.01 && abs < 10000) {
    return <span>{value.toFixed(Math.min(4, decimals + 2))}</span>;
  }

  const exp = Math.floor(Math.log10(abs));
  const mantissa = value / Math.pow(10, exp);
  const expSign = exp < 0 ? '−' : '';

  return (
    <span className="inline-flex items-baseline whitespace-nowrap">
      <span>{mantissa.toFixed(decimals)}</span>
      <span className="mx-0.5 text-slate-400">×</span>
      <span>10</span>
      <sup className="text-[0.75em] leading-none ml-0.5">
        {expSign}
        {Math.abs(exp)}
      </sup>
    </span>
  );
}