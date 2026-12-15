import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Search, XCircle } from 'lucide-react';
import { MAX_HUNT_HEIGHT, useZetaStore } from '../store/useZetaStore';
import { ScientificNumber } from './ScientificNumber';

const PRESETS = [
  { label: 'First [10–55]', min: 10, max: 55 },
  { label: 'Gram [270–310]', min: 270, max: 310 },
  { label: 'Wide [10–2500]', min: 10, max: 2500 },
  { label: '50k [50k–50035]', min: 50000, max: 50035 },
];

const PAGE_SIZE = 100;

export function AnomalyInspector() {
  const {
    tMin,
    tMax,
    lehmerThreshold,
    setHuntRange,
    setLehmerThreshold,
    runHunt,
    cancelHunt,
    isComputing,
    huntResult,
    error,
    statusMessage,
    selectedZeroIndex,
    setSelectedZeroIndex,
    focusOnZero,
  } = useZetaStore();

  const [sideTab, setSideTab] = useState<'zeros' | 'anomalies'>('zeros');
  const [page, setPage] = useState(0);

  const zeros = huntResult?.zeros ?? [];
  const totalPages = Math.max(1, Math.ceil(zeros.length / PAGE_SIZE));

  useEffect(() => {
    setPage(0);
  }, [huntResult]);

  useEffect(() => {
    if (selectedZeroIndex !== null) {
      const targetPage = Math.floor(selectedZeroIndex / PAGE_SIZE);
      if (targetPage !== page && targetPage < totalPages) {
        setPage(targetPage);
      }
    }
  }, [selectedZeroIndex, page, totalPages]);

  const pageStart = page * PAGE_SIZE;
  const visibleZeros = zeros.slice(pageStart, pageStart + PAGE_SIZE);

  const selectedZero =
    huntResult && selectedZeroIndex !== null ? huntResult.zeros[selectedZeroIndex] ?? null : null;

  return (
    <aside className="rounded-lg border border-stone-200 bg-white flex flex-col xl:sticky xl:top-20 xl:h-[calc(100vh-6rem)] min-w-0 overflow-hidden">
      <div className="p-3.5 border-b border-stone-200 space-y-2.5 bg-stone-50/70">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900 truncate">
            Zero Hunter
          </h2>
          <span className="text-[10px] font-mono text-slate-400">
            span≤10k • t≤100k
          </span>
        </div>

        <div className="grid grid-cols-[1fr_1fr_84px] gap-2 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-600 font-medium">Start t</span>
            <input
              type="number"
              value={tMin}
              min={0}
              max={MAX_HUNT_HEIGHT - 2}
              onChange={(e) => setHuntRange(Number(e.target.value), tMax)}
              className="w-full px-2 py-1.5 rounded-md bg-white border border-stone-300 font-mono text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-600 font-medium">End t</span>
            <input
              type="number"
              value={tMax}
              min={2}
              max={MAX_HUNT_HEIGHT}
              onChange={(e) => setHuntRange(tMin, Number(e.target.value))}
              className="w-full px-2 py-1.5 rounded-md bg-white border border-stone-300 font-mono text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-600 font-medium font-mono">
              δ<sub>n</sub> &lt;
            </span>
            <input
              type="number"
              step={0.02}
              min={0.01}
              max={0.95}
              value={lehmerThreshold}
              onChange={(e) => setLehmerThreshold(Number(e.target.value))}
              className="w-full px-2 py-1.5 rounded-md bg-white border border-stone-300 font-mono text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </label>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => runHunt(tMin, tMax, lehmerThreshold)}
            disabled={isComputing}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          >
            <Search className="h-3.5 w-3.5" />
            {isComputing ? 'Computing…' : 'Hunt Zeros'}
          </button>
          {isComputing && (
            <button
              type="button"
              onClick={cancelHunt}
              className="flex items-center gap-1 px-2.5 py-2 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold"
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => runHunt(p.min, p.max, lehmerThreshold)}
              className="text-[11px] font-medium px-2 py-1 rounded bg-white hover:bg-stone-100 text-slate-700 border border-stone-200 truncate text-center transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>

        {error && (
          <div role="alert" className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md p-2">
            {error}
          </div>
        )}
        {statusMessage && !error && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2">
            {statusMessage}
          </div>
        )}
        {huntResult?.reliabilitySummary && (
          <div
            title={huntResult.reliabilitySummary.reasons.join(' ')}
            className={`text-[11px] rounded-md px-2 py-1 border flex items-center justify-between gap-2 ${
              huntResult.reliabilitySummary.level === 'normal'
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            <span className="font-mono font-semibold uppercase tracking-tight">
              {huntResult.reliabilitySummary.level}
            </span>
            <span className="text-[10px] font-mono opacity-80 truncate">
              {huntResult.reliabilitySummary.arithmeticBasis}
            </span>
          </div>
        )}
      </div>

      {selectedZero && (
        <div className="px-3.5 py-2.5 border-b border-stone-200 bg-blue-50/40 space-y-1 text-xs">
          <div className="flex items-center justify-between gap-1">
            <span className="font-semibold text-slate-900">Zero #{selectedZero.index}</span>
            <div className="flex items-center gap-1">
              {selectedZero.vortexVerified && (
                <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 font-mono text-[10px] font-semibold">
                  ↺ +{selectedZero.windingNumber}
                </span>
              )}
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 font-mono text-[10px] font-semibold uppercase">
                {selectedZero.verificationStatus}
              </span>
            </div>
          </div>
          <div className="font-mono text-[11px] text-slate-800 truncate">
            ρ = {selectedZero.beta.toFixed(1)} + {selectedZero.gamma.toFixed(9)}i
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
            <span>
              |Z|=<ScientificNumber value={selectedZero.zResidual} decimals={1} />
            </span>
            <span>
              |ζ|=<ScientificNumber value={selectedZero.zetaResidual} decimals={1} />
            </span>
            <span>{selectedZero.numericalMethod === 'euler-maclaurin' ? 'Euler–Maclaurin' : 'Riemann–Siegel'}</span>
          </div>
        </div>
      )}

      <div className="px-3.5 pt-2.5 pb-2 border-b border-stone-200 flex items-center justify-between gap-2 bg-stone-50/40">
        <div className="grid grid-cols-2 flex-1 rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setSideTab('zeros')}
            className={`py-1 rounded font-semibold transition-colors ${
              sideTab === 'zeros' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Zeros ({zeros.length.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => setSideTab('anomalies')}
            className={`py-1 rounded font-semibold transition-colors flex items-center justify-center gap-1.5 ${
              sideTab === 'anomalies' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Anomalies ({huntResult ? huntResult.anomalies.length : 0})</span>
            {huntResult && huntResult.anomalies.length > 0 && (
              <span className="h-2 w-2 rounded-full bg-rose-500" />
            )}
          </button>
        </div>
        {huntResult && (
          <span className="text-[10px] font-mono text-slate-400 shrink-0">
            {huntResult.durationMs.toFixed(0)}ms
          </span>
        )}
      </div>

      {sideTab === 'zeros' && totalPages > 1 && (
        <div className="px-3.5 py-1.5 border-b border-stone-200 bg-white flex items-center justify-between text-[11px] font-mono text-slate-600">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="flex items-center gap-0.5 px-2 py-0.5 rounded border border-stone-200 hover:bg-stone-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-3 w-3" /> Prev
          </button>
          <span>
            {pageStart + 1}–{Math.min(zeros.length, pageStart + PAGE_SIZE)} / {zeros.length.toLocaleString()}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            className="flex items-center gap-0.5 px-2 py-0.5 rounded border border-stone-200 hover:bg-stone-50 disabled:opacity-40"
          >
            Next <ChevronRight className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto p-3" aria-label="Sidebar results">
        {sideTab === 'zeros' ? (
          huntResult && zeros.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              No critical-line zeros inside [{huntResult.tMin}, {huntResult.tMax}].
            </div>
          ) : (
            <div className="space-y-1.5">
              {visibleZeros.map((z, localIdx) => {
                const idx = pageStart + localIdx;
                const active = selectedZeroIndex === idx;
                return (
                  <button
                    key={z.index}
                    type="button"
                    onClick={() => {
                      setSelectedZeroIndex(idx);
                      focusOnZero(z.gamma);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs border transition-colors flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-blue-50 border-blue-400 text-blue-950'
                        : 'bg-white border-stone-200 text-slate-700 hover:border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    <div className="font-mono truncate">
                      <span className="text-slate-400 mr-1.5">#{z.index}</span>
                      <span className="font-semibold">{z.gamma.toFixed(8)}</span>
                      {z.vortexVerified && <span className="ml-1 text-teal-700">↺</span>}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 shrink-0">
                      g<sub>{z.gramIndex}</sub>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : huntResult && huntResult.anomalies.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md p-3">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>No Gram violations or close pairs below δ &lt; {huntResult.lehmerThreshold}.</span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {huntResult?.anomalies.slice(0, 200).map((a, i) => (
              <button
                key={`${a.type}-${a.k}-${i}`}
                type="button"
                onClick={() => focusOnZero(0.5 * (a.gStart + a.gEnd))}
                className="w-full text-left flex items-start gap-2 p-2.5 rounded-md bg-rose-50 hover:bg-rose-100/70 border border-rose-200 text-xs transition-colors"
              >
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-rose-900 font-semibold">
                    {a.type === 'gram-violation-empty'
                      ? `Empty Gram Interval k=${a.k}`
                      : a.type === 'gram-violation-multi'
                      ? `Multi-Zero Gram k=${a.k} (${a.zeroCount} zeros)`
                      : `Close Pair Heuristic near k=${a.k}`}
                  </div>
                  <div className="text-[11px] font-mono text-rose-700">
                    t ∈ [{a.gStart.toFixed(3)}, {a.gEnd.toFixed(3)}]
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}