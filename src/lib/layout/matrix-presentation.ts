export type MatrixCellRole = "header" | "category" | "cell";

export const MATRIX_GRID_STROKE_WIDTH = 1;
export const MAX_MATRIX_GRID_STROKE_WIDTH = 6;
export const MATRIX_GRID_RADIUS = 4;

export function matrixGridStrokeWidth(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return MATRIX_GRID_STROKE_WIDTH;
  }
  return Math.max(0.5, Math.min(MAX_MATRIX_GRID_STROKE_WIDTH, value));
}

/**
 * Matrix keeps authored node shapes visually independent from its flat table
 * grid. Table-sized corners stay legible even after a large Matrix is fitted
 * into the viewport; pill-sized corners make adjacent compact rows look as if
 * they overlap.
 */
export function matrixCellBorderRadius(role: MatrixCellRole | string | undefined): number {
  if (role === "header") return 8;
  if (role === "category") return 6;
  return 4;
}

/** Expand a division to the midpoint of the standard gap between Matrix cells. */
export function matrixCellDivisionPadding(density: unknown): number {
  if (density === "presentation") return 6;
  if (density === "compact") return 3;
  return 4;
}

export interface MatrixGapFillRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
}

function gapRectPath(rect: MatrixGapFillRect): string {
  const { x, y, width, height } = rect;
  const right = x + width;
  const bottom = y + height;
  const radius = Math.max(0, Math.min(rect.radius ?? 0, width / 2, height / 2));
  if (!radius) return `M${x} ${y}H${right}V${bottom}H${x}Z`;
  return `M${x + radius} ${y}H${right - radius}A${radius} ${radius} 0 0 1 ${right} ${y + radius}`
    + `V${bottom - radius}A${radius} ${radius} 0 0 1 ${right - radius} ${bottom}`
    + `H${x + radius}A${radius} ${radius} 0 0 1 ${x} ${bottom - radius}`
    + `V${y + radius}A${radius} ${radius} 0 0 1 ${x + radius} ${y}Z`;
}

/** Paint only existing gutters, with rounded cell interiors cut out using even-odd fill. */
export function matrixGapFillPath(
  size: { width: number; height: number },
  cells: readonly MatrixGapFillRect[],
  gridVisible: boolean,
  outerBorderVisible: boolean
): string | undefined {
  if ((!gridVisible && !outerBorderVisible)
    || !Number.isFinite(size.width) || !Number.isFinite(size.height)
    || size.width <= 0 || size.height <= 0) return undefined;
  const validCells = cells.filter((cell) =>
    [cell.x, cell.y, cell.width, cell.height].every(Number.isFinite)
    && cell.width > 0 && cell.height > 0
  );
  if (!validCells.length) return undefined;
  const left = Math.min(...validCells.map((cell) => cell.x));
  const top = Math.min(...validCells.map((cell) => cell.y));
  const right = Math.max(...validCells.map((cell) => cell.x + cell.width));
  const bottom = Math.max(...validCells.map((cell) => cell.y + cell.height));
  const contentBounds = { x: left, y: top, width: right - left, height: bottom - top };
  const outline = outerBorderVisible
    ? { x: 0, y: 0, width: size.width, height: size.height }
    : contentBounds;
  const holes = gridVisible ? validCells : [contentBounds];
  return [gapRectPath(outline), ...holes.map(gapRectPath)].join(" ");
}
