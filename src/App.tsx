import { useEffect } from 'react';
import { AnomalyInspector } from './components/AnomalyInspector';
import { FormulaHeader } from './components/FormulaHeader';
import { HardyWaveformCanvas } from './components/HardyWaveformCanvas';
import { TheoryReferencePanel } from './components/TheoryReferencePanel';
import { ZetaDomain2D } from './components/ZetaDomain2D';
import { ZetaLandscape3D } from './components/ZetaLandscape3D';
import { useZetaStore } from './store/useZetaStore';

export default function App() {
  const { activeTab, viewMode, initWorkerAndRun } = useZetaStore();

  useEffect(() => {
    initWorkerAndRun();
  }, [initWorkerAndRun]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-slate-900 flex flex-col overflow-x-hidden">
      <FormulaHeader />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {activeTab === 'observatory' && (
          <>
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
              <div className="space-y-4 min-w-0">
                {viewMode === '3d' ? <ZetaLandscape3D /> : <ZetaDomain2D />}
                <HardyWaveformCanvas />
              </div>
              <AnomalyInspector />
            </div>

            <TheoryReferencePanel />
          </>
        )}

        {activeTab === 'prime-wave' && (
          <section className="rounded-lg border border-stone-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Prime Wave &amp; Counterfactual RH Perturbation Laboratory
                </h2>
                <p className="text-xs text-slate-500">
                  Single-view mode switcher between Explicit Formula ψ_K(x) reconstruction, Break-RH perturbation, and spectral synthesis.
                </p>
              </div>
              <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-stone-100 border border-stone-200 text-slate-600">
                Checkpoint 3
              </span>
            </div>
            <div className="p-10 text-center text-sm text-slate-500">
              Ready to build in Checkpoint 3: Chebyshev step reconstruction via dynamically hunted zeros, σ_n &gt; 0.5 counterfactual instability explorer, and Web Audio harmonic synthesis.
            </div>
          </section>
        )}

        {activeTab === 'quantum-chaos' && (
          <section className="rounded-lg border border-stone-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Quantum Chaos &amp; GUE Random Matrix Laboratory
                </h2>
                <p className="text-xs text-slate-500">
                  Toggleable views comparing unfolded Riemann zero spacings against live Hermitian GUE Jacobi eigenvalues and Poisson statistics.
                </p>
              </div>
              <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-stone-100 border border-stone-200 text-slate-600">
                Checkpoint 4
              </span>
            </div>
            <div className="p-10 text-center text-sm text-slate-500">
              Ready to build in Checkpoint 4: Complex Hermitian Jacobi eigenvalue solver, Wigner semicircle unfolding, and Montgomery pair-correlation R₂(u).
            </div>
          </section>
        )}

        {activeTab === 'ai-lab' && (
          <section className="rounded-lg border border-stone-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  AI Intelligence &amp; Validation Laboratory
                </h2>
                <p className="text-xs text-slate-500">
                  Unified view switching across MLP zero-height regression, Isolation Forest spacing anomaly detection, and K-Means chaos classification.
                </p>
              </div>
              <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-stone-100 border border-stone-200 text-slate-600">
                Checkpoint 5
              </span>
            </div>
            <div className="p-10 text-center text-sm text-slate-500">
              Ready to build in Checkpoint 5: Browser ONNX/TF.js inference verified strictly against Hardy Z(t) + Brent root-finding residuals.
            </div>
          </section>
        )}
      </main>
    </div>
  );
}