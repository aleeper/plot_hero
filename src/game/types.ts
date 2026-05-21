export type BlobKind = "target" | "blocker";

export type EquationKind = "y" | "x" | "implicit";

export interface Point {
  x: number;
  y: number;
}

export interface BoardBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface Blob {
  id: string;
  kind: BlobKind;
  position: Point;
  radius: number;
}

export interface MathFeatureConfig {
  allowImplicit: boolean;
  allowVertical: boolean;
  allowTrig: boolean;
  allowLog: boolean;
  allowExp: boolean;
  allowAbs: boolean;
  allowRoots: boolean;
}

export interface BlobGenerationConfig {
  targetCount: number;
  blockerCount: number;
  targetRadius: [number, number];
  blockerRadius: [number, number];
  minDistance: number;
  edgePadding: number;
}

export interface SamplingConfig {
  explicitSteps: number;
  verticalSteps: number;
  implicitColumns: number;
  implicitRows: number;
  segmentSubdivisions: number;
}

export interface ModeConfig {
  id: string;
  label: string;
  description: string;
  board: BoardBounds;
  math: MathFeatureConfig;
  generation: BlobGenerationConfig;
  sampling: SamplingConfig;
}

export interface PlotSegment {
  from: Point;
  to: Point;
  revealX: number;
}

export interface ParsedEquation {
  kind: EquationKind;
  normalizedInput: string;
  evaluate: (x: number, y: number) => number;
  solveForY?: (x: number) => number;
  solveForX?: (y: number) => number;
}

export interface ShotOutcome {
  equation: string;
  modeId: string;
  hitTargetIds: string[];
  blockerId?: string;
  targetHits: number;
  shotScore: number;
  totalScore: number;
}

export interface TurnHistoryEntry {
  equation: string;
  targetHits: number;
  shotScore: number;
  totalScoreAfterShot: number;
}

export interface GameSnapshot {
  modeId: string;
  seed: number;
  bounds: BoardBounds;
  blobs: Blob[];
  score: number;
  turns: TurnHistoryEntry[];
  shotCount: number;
}

export interface GameState extends GameSnapshot {
  history: GameSnapshot[];
}
