import type { ModeConfig } from "./types";

const sharedBoard = {
  xMin: -10.5,
  xMax: 10.5,
  yMin: -8.5,
  yMax: 8.5,
} as const;

const sharedSampling = {
  explicitSteps: 900,
  verticalSteps: 900,
  implicitColumns: 110,
  implicitRows: 84,
  segmentSubdivisions: 14,
} as const;

const sharedPresentation = {
  plotUnitsPerSecond: 10.5,
  minPlotDurationMs: 2000,
  maxPlotDurationMs: 2500,
  postShotPauseMs: 420,
  explosionFlashMs: 320,
} as const;

export const MODE_CONFIGS: Record<string, ModeConfig> = {
  normal: {
    id: "normal",
    label: "Normal",
    board: sharedBoard,
    math: {
      allowImplicit: true,
      allowVertical: true,
      allowVariableTrig: false,
      allowLog: true,
      allowExp: true,
      allowAbs: true,
      allowRoots: true,
    },
    generation: {
      targetCount: 13,
      blockerCount: 0,
      targetRadius: [0.45, 0.7],
      blockerRadius: [0.45, 0.6],
      minDistance: 1.35,
      edgePadding: 0.8,
    },
    sampling: sharedSampling,
    presentation: sharedPresentation,
  },
  expert: {
    id: "expert",
    label: "Expert",
    board: sharedBoard,
    math: {
      allowImplicit: true,
      allowVertical: true,
      allowVariableTrig: true,
      allowLog: true,
      allowExp: true,
      allowAbs: true,
      allowRoots: true,
    },
    generation: {
      targetCount: 13,
      blockerCount: 8,
      targetRadius: [0.42, 0.66],
      blockerRadius: [0.45, 0.62],
      minDistance: 1.3,
      edgePadding: 0.8,
    },
    sampling: sharedSampling,
    presentation: sharedPresentation,
  },
};

export const DEFAULT_MODE_ID = "normal";

export const GAME_CONFIG = {
  undoStackLimit: 1,
} as const;
