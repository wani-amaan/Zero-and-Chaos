import { useEffect, useRef } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Activity, Compass, Sparkles, Waves } from 'lucide-react';
import { useZetaStore, type LabTab } from '../store/useZetaStore';
import { ScientificNumber } from './ScientificNumber';

function KatexInline({ tex }: { tex: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (ref.current) {
      katex.render(tex, ref.current, { throwOnError: false, displayMode: false });
    }
  }, [tex]);
  return <span ref={ref} />;
}

const TABS: Array<{ id: LabTab; label: string; icon: typeof Compass; available: boolean }> = [
  { id: 'observatory', label: 'Critical Strip Observatory', icon: Compass, available: true },
  { id: 'prime-wave', label: 'Prime Wave & Break-RH', icon: Waves, available: false },
  { id: 'quantum-chaos', label: 'Quantum Chaos & GUE', icon: Activity, available: false },
  { id: 'ai-lab', label: 'AI Intelligence Lab', icon: Sparkles, available: false },
];

export function FormulaHeader() {
  const { activeTab, setActiveTab, huntResult, isComputing, tMin, tMax } = useZetaStore();

  const maxResidual =
    huntResult && huntResult.zeros.length > 0
      ? Math.max(...huntResult.zeros.map((z) => z.zResidual))
      : null;

  return (
    <header className="border-b border-stone-200 bg-white/95 backdrop-blur sticky top-0 z-30">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Zero &amp; Chaos
            </h1>
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
              <KatexInline tex="Z(t) = e^{i\theta(t)}\zeta\!\left(\tfrac{1}{2}+it\right)" />
              <span className="text-stone-300 hidden sm:inline">•</span>
              <KatexInline tex="\theta(t)=\operatorname{Im}\ln\Gamma\!\left(\tfrac{1}{4}+\tfrac{it}{2}\right)-\tfrac{t}{2}\ln\pi" />
            </div>
          </div>

          <dl className="flex flex-wrap items-center gap-2 text-xs">
            <div className="px-2.5 py-1 rounded-md bg-stone-50 border border-stone-200">
              <dt className="inline text-slate-500 mr-1.5">Window</dt>
              <dd className="inline font-mono font-semibold text-slate-800">
                [{tMin.toFixed(1)}, {tMax.toFixed(1)}]
              </dd>
            </div>
            <div className="px-2.5 py-1 rounded-md bg-blue-50/80 border border-blue-200">
              <dt className="inline text-blue-700 mr-1.5">Zeros</dt>
              <dd className="inline font-mono font-semibold text-blue-950">
                {isComputing ? 'Computing…' : huntResult ? huntResult.zeros.length : '—'}
              </dd>
            </div>
            <div className="px-2.5 py-1 rounded-md bg-stone-50 border border-stone-200">
              <dt className="inline text-slate-500 mr-1.5">Anomalies</dt>
              <dd
                className={`inline font-mono font-semibold ${
                  huntResult && huntResult.anomalies.length > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {huntResult ? huntResult.anomalies.length : '—'}
              </dd>
            </div>
            <div className="px-2.5 py-1 rounded-md bg-emerald-50/80 border border-emerald-200">
              <dt className="inline text-emerald-800 mr-1.5">Max |Z|</dt>
              <dd className="inline font-mono font-semibold text-emerald-950">
                <ScientificNumber value={maxResidual} decimals={1} />
              </dd>
            </div>
          </dl>
        </div>

        <nav aria-label="Laboratory sections" className="flex flex-wrap items-center gap-1.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : tab.available
                    ? 'bg-white text-slate-700 border-stone-200 hover:bg-stone-100'
                    : 'bg-stone-50 text-slate-500 border-stone-200/80 hover:bg-stone-100 hover:text-slate-700'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}