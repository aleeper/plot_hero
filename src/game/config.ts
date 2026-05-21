import type { ModeConfig } from "./types";

const sharedBoard = {
  xMin: -10,
  xMax: 10,
  yMin: -7.5,
  yMax: 7.5,
} as const;

const sharedSampling = {
  explicitSteps: 900,
  verticalSteps: 900,
  implicitColumns: 110,
  implicitRows: 84,
  segmentSubdivisions: 14,
} as const;

export const MODE_CONFIGS: Record<string, ModeConfig> = {
  novice: {
    id: "novice",
    label: "Novice",
    description: "Classic 13 globs with algebraic, logarithmic, and conic equations.",
    board: sharedBoard,
    math: {
      allowImplicit: true,
      allowVertical: true,
      allowTrig: false,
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
  },
  expert: {
    id: "expert",
    label: "Expert",
    description: "Classic 13 globs plus five blue absorbers and trig support.",
    board: sharedBoard,
    math: {
      allowImplicit: true,
      allowVertical: true,
      allowTrig: true,
      allowLog: true,
      allowExp: true,
      allowAbs: true,
      allowRoots: true,
    },
    generation: {
      targetCount: 13,
      blockerCount: 5,
      targetRadius: [0.42, 0.66],
      blockerRadius: [0.45, 0.62],
      minDistance: 1.3,
      edgePadding: 0.8,
    },
    sampling: sharedSampling,
  },
};

export const DEFAULT_MODE_ID = "novice";
