export type StageId = "composing" | "reviewing" | "handedOff";

export type StageLayoutComponent = {
  id: string;
  slot: "header" | "left" | "canvas" | "right" | "bottom";
  sizeClass: string;
  kind: "static" | "dynamic";
  x: number;
  y: number;
  w: number;
  h: number;
};

export type StageLayoutRow = {
  stage: StageId;
  viewport: 1280 | 1024 | 390 | 360 | 320;
  height: number;
  score: number;
  components: StageLayoutComponent[];
};

export type StageLayoutTable = {
  solver: "gecode";
  solverId: string;
  solverVersion: string;
  minizinc: string;
  rows: StageLayoutRow[];
};

declare const table: StageLayoutTable;
export default table;
