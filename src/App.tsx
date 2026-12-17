import { useEffect } from 'react';
import { AILab } from './components/AILab';
import { AnomalyInspector } from './components/AnomalyInspector';
import { FormulaHeader } from './components/FormulaHeader';
import { HardyWaveformCanvas } from './components/HardyWaveformCanvas';
import { PrimeDualityLab } from './components/PrimeDualityLab';
import { PrimeWaveLab } from './components/PrimeWaveLab';
import { QuantumChaosLab } from './components/QuantumChaosLab';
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

        {activeTab === 'prime-wave' && <PrimeWaveLab />}

        {activeTab === 'quantum-chaos' && <QuantumChaosLab />}

        {activeTab === 'ai-lab' && <AILab />}

        {activeTab === 'prime-duality' && <PrimeDualityLab />}
      </main>
    </div>
  );
}