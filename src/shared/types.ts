// Cell kinds. Plain numbers so mountains serialize as JSON arrays.
export const SNOW = 0;
export const STASH = 1;
export const TREE = 2;
export const ROCK = 3;
export const CLIFF = 4;
export type CellKind = 0 | 1 | 2 | 3 | 4;

export type Condition = 'bluebird' | 'storm' | 'big';

export type Mountain = {
  dayId: string;
  attempt: number;
  w: number;
  h: number;
  /** kind[r * w + c] */
  kind: CellKind[];
  /** depth[r * w + c]: 1–2 snow, STASH_DEPTH (8) stash, 0 blocked/cliff */
  depth: number[];
  /** raw 0..1 depth noise per cell, used for terrain shading only */
  shade: number[];
  condition: Condition;
  name: string;
  snowfallCm: number;
  report: string;
};

/** Freshness tier: 0 fresh, 1 soft, 2 chopped, 3 tracked out */
export type Tier = 0 | 1 | 2 | 3;

export type CellScore = {
  row: number;
  col: number;
  tier: Tier;
  /** points ×100, integer */
  units: number;
  chain: number;
  jump: boolean;
  freshCut: boolean;
};

export type LineScore = {
  /** total ×100 */
  units: number;
  score: number;
  cells: CellScore[];
  carves: number;
  jumps: number;
  stashes: number;
  freshCuts: number;
  /** % of ridden (non-cliff) cells that were fresh */
  freshPct: number;
};
