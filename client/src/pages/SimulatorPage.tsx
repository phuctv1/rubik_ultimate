import React from 'react';
import { RubiksCube3D } from '../three/RubiksCube3D';
import { SimulatorPanel } from '../simulator/SimulatorPanel';
import { useAppStore } from '../stores/useAppStore';

export const SimulatorPage: React.FC = () => {
  const setActivePage = useAppStore((s) => s.setActivePage);

  return (
    <div className="flex flex-col md:flex-row h-full w-full overflow-hidden">
      <div className="h-[52vh] md:h-full flex-1 relative bg-canvas">
        <RubiksCube3D />
      </div>
      <SimulatorPanel onSolveClick={() => setActivePage('solver')} />
    </div>
  );
};
