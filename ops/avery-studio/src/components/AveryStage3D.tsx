import React, { useEffect, useRef, useState } from 'react';
import type { ClientHardwareReport } from '../lib/avery-hardware';
import type { AvatarExpression, SpectralBands } from '../lib/avery-lipsync';
import {
  mountAveryStage,
  type AveryStageController,
  type AveryStageState,
  type CameraFraming,
} from '../lib/avery-rig-engine';

interface AveryStage3DProps {
  mode: AvatarExpression;
  framing: CameraFraming;
  audioLevel: number;
  activeWord: string;
  spectral?: SpectralBands;
  hardware: ClientHardwareReport;
  onControllerReady?: (controller: AveryStageController | null) => void;
}

export const AveryStage3D: React.FC<AveryStage3DProps> = ({
  mode,
  framing,
  audioLevel,
  activeWord,
  spectral,
  hardware,
  onControllerReady,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<AveryStageController | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const stageStateRef = useRef<AveryStageState>({
    mode,
    framing,
    audioLevel,
    activeWord,
    spectral,
    pointerX: 0,
    pointerY: 0,
  });

  useEffect(() => {
    stageStateRef.current.mode = mode;
    stageStateRef.current.audioLevel = audioLevel;
    stageStateRef.current.activeWord = activeWord;
    stageStateRef.current.spectral = spectral;
  }, [mode, audioLevel, activeWord, spectral]);

  useEffect(() => {
    if (stageStateRef.current.framing !== framing) {
      stageStateRef.current.framing = framing;
      controllerRef.current?.setCameraPreset(framing);
    }
  }, [framing]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const controller = mountAveryStage(el, stageStateRef, hardware, setContextLost);
    controllerRef.current = controller;
    onControllerReady?.(controller);

    return () => {
      onControllerReady?.(null);
      controller.dispose();
      controllerRef.current = null;
    };
  }, [hardware.tier, hardware.isSoftwareGl]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    stageStateRef.current.pointerX = nx;
    stageStateRef.current.pointerY = ny;
  };

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none bg-[#0B0D11]"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        stageStateRef.current.pointerX = 0;
        stageStateRef.current.pointerY = 0;
      }}
    >
      <div
        ref={containerRef}
        className="w-full h-full"
        role="img"
        aria-label={`Avery 3D Digital Human, currently ${mode}`}
      />
      {contextLost && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0D11]/95 text-center p-6">
          <p className="font-display text-xl text-[#F3F1EC] mb-2">
            WebGL Context Temporarily Suspended
          </p>
          <p className="text-sm text-[#9BA1AC] max-w-md">
            Your browser paused GPU rendering to reclaim memory. Conversation and voice controls remain active.
          </p>
        </div>
      )}
    </div>
  );
};
