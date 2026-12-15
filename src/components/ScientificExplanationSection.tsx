import { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import type { ExplanationResult } from '../math/explanationEngine';

type GuideTab = 'overview' | 'math' | 'live';

export function ScientificExplanationSection({
  title,
  explanation,
}: {
  title: string;
  explanation: ExplanationResult;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState<GuideTab>('overview');

  return (
    <div className="border-t border-stone-200 bg-stone-50/70">
      <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0 text-slate-600">
          <Info className="h-3.5 w-3.5 text-blue-600 shrink-0" />
          <span className="font-medium text-slate-800 truncate">{explanation.summaryLine}</span>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          aria-expanded={isOpen}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white hover:bg-stone-100 border border-stone-200 text-[11px] font-semibold text-slate-700 transition-colors shrink-0"
        >
          <span>{isOpen ? 'Hide Guide' : `Guide: ${title}`}</span>
          {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="px-4 pb-3.5 pt-1 border-t border-stone-200/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-md border border-stone-200 bg-white p-0.5 text-[11px]">
                {(
                  [
                    ['overview', 'What You See'],
                    ['math', 'Math & Scale'],
                    ['live', 'Live Diagnostics'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`px-2.5 py-1 rounded font-medium transition-colors ${
                      tab === id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-stone-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono text-slate-500">{explanation.zeroNote}</span>
            </div>

            {tab === 'overview' && (
              <p className="text-xs leading-relaxed text-slate-700 bg-white rounded-md border border-stone-200 p-3">
                {explanation.whatYouSee}
              </p>
            )}

            {tab === 'math' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {explanation.mathNotes.map((n) => (
                  <div
                    key={n.title}
                    className="rounded-md bg-white border border-stone-200 p-2.5 space-y-1"
                  >
                    <div className="text-xs font-semibold text-slate-900">{n.title}</div>
                    <p className="text-[11px] leading-relaxed text-slate-600">{n.body}</p>
                  </div>
                ))}
              </div>
            )}

            {tab === 'live' && (
              <ul className="rounded-md bg-white border border-stone-200 p-3 space-y-1.5 text-xs text-slate-700 list-disc list-inside">
                {explanation.liveObservations.map((obs, idx) => (
                  <li key={idx}>{obs}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}