import { createContext, useCallback, useContext, useRef } from 'react';
import { PD_ALERT, PD_WARN } from './perioMath';

export type Severity = 'warn' | 'alert' | null;

/** Colour band for a probing depth: ≤3 normal, 4–5 warning, ≥6 alert. */
export const pdSeverity = (pd: number | undefined | null): Severity => {
  if (!pd) return null;
  if (pd >= PD_ALERT) return 'alert';
  if (pd >= PD_WARN) return 'warn';
  return null;
};

/* ---------- geometry ----------
 * Shared by the data rows and the graph, so every number sits exactly above or below the
 * point it draws. Derived from the width the chart is given: the chart fills it, growing
 * cells, rows, text, graph and tooth drawings together. Below the minimum it stops
 * shrinking (cells must stay easy to type into) and the chart scrolls instead.
 */
export const MIN_CELL_W = 22;
export const MAX_CELL_W = 38;
export const LABEL_W = 104;

const BASE_MIDLINE = 14;
// The graph grows more gently than the columns, so four graph strips never push the lower
// jaw far below the fold on a wide screen.
const MAX_GRAPH_GROWTH = 1.45;

/** Largest site width for which `count` teeth per arch fit in `availableWidth`. */
export function fitCellWidth(availableWidth: number, count: number): number {
  if (!availableWidth || !count) return MIN_CELL_W;
  const perCell = (availableWidth - LABEL_W) / (3 * count + BASE_MIDLINE / MIN_CELL_W);
  return Math.max(MIN_CELL_W, Math.min(MAX_CELL_W, Math.floor(perCell)));
}

export type Arch = 'upper' | 'lower';

export function makeGeometry(cellWidth = MIN_CELL_W) {
  const k = cellWidth / MIN_CELL_W;
  const graphK = Math.min(k, MAX_GRAPH_GROWTH);
  const CELL_W = cellWidth;
  const TOOTH_W = CELL_W * 3;
  const MIDLINE_GAP = Math.round(BASE_MIDLINE * k);
  // Tooth outlines are 40 units wide and use about 3 units per millimetre, so one scale
  // drives both the drawing and the mm grid.
  const SHAPE_SCALE = 1.2 * graphK;
  const MM = 3 * SHAPE_SCALE;
  const GRAPH_H = Math.round(124 * graphK);
  const CROWN_SPACE = Math.round(46 * graphK);
  // Upper teeth are drawn roots-up, so "apical" is up the screen for the upper arch.
  const apicalDir = (arch: Arch) => (arch === 'upper' ? -1 : 1);
  const cejY = (arch: Arch) => (arch === 'upper' ? GRAPH_H - CROWN_SPACE : CROWN_SPACE);

  return {
    CELL_W,
    TOOTH_W,
    MIDLINE_GAP,
    LABEL_W,
    ROW_H: Math.round(24 * Math.min(k, 1.3)),
    FONT: Math.round(12 * Math.min(k, 1.3)),
    SHAPE_SCALE,
    MM,
    GRAPH_H,
    archWidth: (count: number) => count * TOOTH_W + MIDLINE_GAP,
    /** Left edge of the i-th tooth column in an arch of `count` teeth. */
    toothX: (index: number, count: number) => index * TOOTH_W + (index >= count / 2 ? MIDLINE_GAP : 0),
    cejY,
    mmToY: (arch: Arch, mm: number) => cejY(arch) + apicalDir(arch) * mm * MM,
  };
}
export type Geometry = ReturnType<typeof makeGeometry>;

export const PerioGeometryContext = createContext<Geometry>(makeGeometry());
export const usePerioGeometry = () => useContext(PerioGeometryContext);

/* ---------- keyboard navigation ----------
 * Editable rows in on-screen order, top to bottom. Upper arch: buccal above the graphs,
 * palatal below; lower arch: lingual above, buccal below. PD rows sit nearest the teeth.
 */
export const EDIT_ROWS = [
  'upper-buccal-gm',
  'upper-buccal-pd',
  'upper-lingual-pd',
  'upper-lingual-gm',
  'lower-lingual-gm',
  'lower-lingual-pd',
  'lower-buccal-pd',
  'lower-buccal-gm',
];

// After a PD is typed the cursor runs left → right along the row, then on to the next PD
// row: the usual full-mouth probing sequence.
const PD_ROWS = EDIT_ROWS.filter((row) => row.endsWith('-pd'));

export type Direction = 'left' | 'right' | 'up' | 'down';
export type PerioNav = {
  register: (rowId: string, col: number) => (el: HTMLInputElement | null) => void;
  move: (rowId: string, col: number, direction: Direction) => void;
  advance: (rowId: string, col: number) => void;
};

export function usePerioNav(columnCount: number): PerioNav {
  const cells = useRef(new Map<string, HTMLInputElement>());

  const register = useCallback(
    (rowId: string, col: number) => (el: HTMLInputElement | null) => {
      const key = `${rowId}:${col}`;
      if (el) cells.current.set(key, el);
      else cells.current.delete(key);
    },
    [],
  );

  const focusCell = useCallback((rowId: string, col: number) => {
    const el = cells.current.get(`${rowId}:${col}`);
    if (el && !el.disabled) {
      el.focus();
      return true;
    }
    return false;
  }, []);

  // Step along a row, skipping disabled cells (teeth that cannot be probed).
  const stepInRow = useCallback(
    (rowId: string, col: number, delta: number) => {
      for (let c = col + delta; c >= 0 && c < columnCount; c += delta) {
        if (focusCell(rowId, c)) return true;
      }
      return false;
    },
    [columnCount, focusCell],
  );

  const move = useCallback(
    (rowId: string, col: number, direction: Direction) => {
      if (direction === 'left') stepInRow(rowId, col, -1);
      else if (direction === 'right') stepInRow(rowId, col, 1);
      else {
        const delta = direction === 'up' ? -1 : 1;
        for (let r = EDIT_ROWS.indexOf(rowId) + delta; r >= 0 && r < EDIT_ROWS.length; r += delta) {
          if (focusCell(EDIT_ROWS[r] ?? '', col)) return;
        }
      }
    },
    [stepInRow, focusCell],
  );

  const advance = useCallback(
    (rowId: string, col: number) => {
      if (stepInRow(rowId, col, 1)) return;
      const nextRows = PD_ROWS.slice(PD_ROWS.indexOf(rowId) + 1);
      nextRows.some((row) => focusCell(row, 0) || stepInRow(row, -1, 1));
    },
    [stepInRow, focusCell],
  );

  return { register, move, advance };
}
