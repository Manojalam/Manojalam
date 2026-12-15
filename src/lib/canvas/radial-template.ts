import type { RadialChartData, RadialChartRing, RadialChartSegment } from "../types";
import { renderCardSections } from "./card-templates";
import { readFieldTemplates } from "./field-templates";

export function chartRingSegments(ring: RadialChartRing): RadialChartSegment[] {
  const count = Math.max(0, Math.min(360, Math.round(ring.segmentCount ?? 1)));
  const segments = ring.segments ?? [];
  return Array.from({ length: count }, (_, index) => segments[index] ?? { id: `segment-${index + 1}` });
}

export function segmentAllocationCount(segment: RadialChartSegment): number {
  const count = segment.childCount === 0 ? segment.mergedChildCount ?? 1 : segment.childCount ?? 1;
  return Math.max(1, Math.round(count));
}

export function normalizeRelationshipRingCounts(rings: RadialChartRing[]): RadialChartRing[] {
  const normalized = rings.map((ring) => ({ ...ring }));
  for (let ringIndex = 0; ringIndex < normalized.length - 1; ringIndex += 1) {
    const parents = chartRingSegments(normalized[ringIndex]);
    if (!parents.some((segment) => segment.childCount != null)) continue;
    const childCount = parents.reduce(
      (sum, segment) => sum + segmentAllocationCount(segment),
      0
    );
    const nextRing = normalized[ringIndex + 1];
    normalized[ringIndex + 1] = { ...nextRing, segmentCount: childCount };
  }
  return normalized;
}

export function mergedChildIndices(rings: RadialChartRing[]): Set<number>[] {
  const hidden = rings.map(() => new Set<number>());
  rings.slice(0, -1).forEach((ring, ringIndex) => {
    let childIndex = 0;
    chartRingSegments(ring).forEach((segment) => {
      const logicalCount = segmentAllocationCount(segment);
      if (segment.childCount === 0) {
        for (let offset = 0; offset < logicalCount; offset += 1) hidden[ringIndex + 1].add(childIndex + offset);
      }
      childIndex += logicalCount;
    });
  });
  return hidden;
}

export function chartRings(chart: RadialChartData) {
  return normalizeRelationshipRingCounts(chart.rings?.length ? chart.rings : [{ id: "ring-1", segmentCount: 6 }]);
}

export function segmentField(ring: RadialChartRing, segment: RadialChartSegment) {
  return "sector:" + JSON.stringify([ring.id, segment.id]);
}

/** Use the same segment identities and merge rules as the visible chart. */
export function radialTemplateFields(chart: RadialChartData): Map<string, string> {
  const fields = new Map<string, string>();
  if ((chart.centerRadius ?? 14) > 0) fields.set("chartCenter", "Center");
  const rings = chartRings(chart);
  const hidden = mergedChildIndices(rings);
  rings.forEach((ring, r) => chartRingSegments(ring).forEach((segment, i) => {
    if (!hidden[r].has(i)) fields.set(segmentField(ring, segment), `Ring ${r + 1} · Segment ${i + 1}`);
  }));
  return fields;
}

/** Fit template sentences alongside hand-written labels without mutating their source. */
export function chartWithTemplateLabels(chart: RadialChartData, data: Record<string, unknown>): RadialChartData {
  if (!data.fieldTemplates) return chart;
  const fields = readFieldTemplates(data);
  const label = (key: string, text?: string) => {
    const card = fields[key];
    return card ? [renderCardSections(card.template, card.sections).text, text].filter(Boolean).join("\n") : text;
  };
  return { ...chart, centerText: label("chartCenter", chart.centerText),
    rings: chartRings(chart).map(ring => ({ ...ring,
      segments: chartRingSegments(ring).map(segment => ({ ...segment, text: label(segmentField(ring, segment), segment.text) })),
    })),
  };
}
