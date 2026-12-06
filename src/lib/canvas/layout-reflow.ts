import type { ContentResizeReason } from "./node-sizing";
import { nodePlainText } from "./node-text";

const AUTOFIT_REFLOW_FIELDS = new Set([
  "text", "richText", "label", "title", "topic", "devanagari", "iast", "translation",
  "rule", "fontSize", "fontFamily", "fontStyle", "fontWeight", "textAlign",
  "shapeType", "petalCount", "borderWidth", "cornerRadiusPercent", "borderRadius", "borderStyle",
]);

const MATRIX_TEXT_CONTENT_FIELDS = new Set([
  "text", "richText", "label", "title", "topic", "devanagari", "iast", "translation", "rule",
]);

const MATRIX_TYPOGRAPHY_FIELDS = new Set([
  "fontSize", "fontFamily", "fontStyle", "fontWeight", "textAlign", "layoutAutoTypography",
]);

const MATRIX_PRESENTATION_FIELDS = new Set([
  "matrixBorderFillGaps", "matrixBorderColor",
  "surfaceEffects", "surfaceEffect", "surfaceEffectDepth", "surfaceEffectStrength", "surfaceEffectAngle",
]);

const MATRIX_REFLOW_FIELDS = new Set([
  "matrixLevelDimensions", "matrixSizingMode", "matrixLeafWidth", "matrixLeafHeight", "matrixLeafGap",
  ...AUTOFIT_REFLOW_FIELDS,
  "fillColor", "fillOpacity", "color", "layoutAutoFill", "layoutFillScope", "layoutDescendantFillColor",
  "collapsed", "parentId", "childOrder", "layoutFoldCount", "layoutFoldBreakAfter", "layoutWrapAfter", "matrixFoldRootMode", "matrixDensity", "matrixCompositionMode", "matrixOuterBorderVisible", "matrixGridVisible", "matrixOrientation", "matrixChildFlow", "matrixLevelLayouts", "matrixPackCompactGroups", "matrixIncompleteRowMode", "matrixEmptySlotFill", "matrixFillCellLabels",
  "matrixSiblingGap", "matrixWidthOverride", "matrixHeightOverride", "matrixTableWidthOverride", "matrixTableHeightOverride",
]);

const LIST_REFLOW_FIELDS = new Set([
  ...AUTOFIT_REFLOW_FIELDS,
  "collapsed", "parentId", "childOrder", "layoutFoldCount", "layoutFoldBreakAfter", "layoutWrapAfter", "listDensity", "listFoldRootMode",
]);

const ORIENTED_MATRIX_COMPOSITION_FIELDS = new Set([
  "matrixLevelLayouts",
  "matrixLevelDimensions", "matrixSizingMode", "matrixLeafWidth", "matrixLeafHeight", "matrixLeafGap",
  "layoutFoldCount",
  "layoutFoldBreakAfter",
  "layoutWrapAfter",
  "matrixOrientation",
  "matrixChildFlow",
  "matrixPackCompactGroups",
  "matrixSiblingGap",
  "matrixWidthOverride",
  "matrixHeightOverride",
]);

function matrixTextContent(data: Record<string, unknown>): string {
  return nodePlainText(data)
    .split(/\r?\n/u)
    .map((line) => line.replace(/\s+/gu, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Matrix owns its cell rectangles. Typography-only changes are fitted inside
 * those existing rectangles; asking the layout engine to size the rows from
 * the authored font at the same time makes a font edit unexpectedly resize the
 * table. Text edits still reflow whenever their visible content changes.
 */
export function patchNeedsMatrixReflow(
  patch: Record<string, unknown>,
  currentData?: Record<string, unknown>
): boolean {
  const reflowKeys = Object.keys(patch).filter((key) => MATRIX_REFLOW_FIELDS.has(key));
  if (!reflowKeys.length) return false;

  const hasStructuralOrShapeChange = reflowKeys.some((key) =>
    !MATRIX_TEXT_CONTENT_FIELDS.has(key) && !MATRIX_TYPOGRAPHY_FIELDS.has(key)
  );
  if (hasStructuralOrShapeChange) return true;

  const hasTextPatch = reflowKeys.some((key) => MATRIX_TEXT_CONTENT_FIELDS.has(key));
  if (!hasTextPatch) return false;
  if (!currentData) return true;

  return matrixTextContent(currentData) !== matrixTextContent({ ...currentData, ...patch });
}

/** Passive and formatting remeasurements refresh Matrix metrics, not geometry. */
export function matrixMeasurementNeedsReflow(reason: ContentResizeReason): boolean {
  return reason !== "format" && reason !== "layout";
}

/** Refresh cached Fold copies and border paint without recalculating cell rectangles. */
export function patchNeedsMatrixPresentationRefresh(patch: Record<string, unknown>): boolean {
  return Object.keys(patch).some((key) => MATRIX_PRESENTATION_FIELDS.has(key));
}

/**
 * These edits opt a Matrix into mixed branch composition. Remember that choice
 * on the root so returning the individual control to Auto cannot silently
 * switch the whole table back to the legacy depth-column composer.
 */
export function patchUsesOrientedMatrixComposition(
  patch: Record<string, unknown>
): boolean {
  return Object.keys(patch).some((key) => ORIENTED_MATRIX_COMPOSITION_FIELDS.has(key));
}

export function patchNeedsListReflow(patch: Record<string, unknown>): boolean {
  return Object.keys(patch).some((key) => LIST_REFLOW_FIELDS.has(key));
}
