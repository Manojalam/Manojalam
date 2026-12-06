import assert from "node:assert/strict";
import test from "node:test";
import type { Node } from "@xyflow/react";
import type { FrameNodeData } from "../types";
import { buildMatrixFrameNodes, refreshMatrixFramePresentation } from "./matrix-frames";
import { matrixGapFillPath } from "./matrix-presentation";
import { patchNeedsMatrixPresentationRefresh, patchNeedsMatrixReflow } from "../canvas/layout-reflow";
import { surfaceEffectLayerPatch } from "../canvas/surface-effects";

function cell(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  role: "header" | "category" | "cell" = "cell"
): Node {
  return {
    id,
    type: "text",
    position: { x, y },
    style: { width, height },
    data: {
      text: id,
      parentId: id === "root" ? null : "root",
      matrixRootId: "root",
      matrixCell: true,
      matrixCellRole: role,
      layoutVisualStyle: {
        mode: "matrix", rootId: "root", depth: role === "header" ? 0 : 1,
        fillColor: "#ffffff", textColor: "#000000",
        borderColor: role === "header" ? "#123456" : "#567890",
      },
    },
  };
}

function fixture(rootPatch: Record<string, unknown> = {}): Node[] {
  const nodes = [
    cell("root", 100, 50, 210, 30, "header"),
    cell("category", 100, 90, 70, 90, "category"),
    cell("a", 180, 90, 130, 40),
    cell("b", 180, 140, 130, 40),
  ];
  nodes[0].data = { ...nodes[0].data, ...rootPatch };
  return nodes;
}

function data(frame: Node): FrameNodeData {
  return frame.data as unknown as FrameNodeData;
}

function paths(frame: Node): string[] {
  return data(frame).matrixGapFillPath?.match(/M[^Z]+Z/g) ?? [];
}

test("gap borders are opt-in and preserve every authored and frame dimension", () => {
  const nodes = fixture();
  const original = structuredClone(nodes);
  const before = buildMatrixFrameNodes(nodes, "root")[0];
  assert.equal(data(before).matrixGapFillPath, undefined);
  assert.notEqual(data(before).background, "transparent");
  assert.ok(new Set(data(before).matrixGridLines?.map(line => line.color)).size > 1);

  const enabled = structuredClone(nodes);
  enabled[0].data.matrixBorderFillGaps = true;
  enabled[0].data.matrixBorderColor = "#ff0000";
  const after = buildMatrixFrameNodes(enabled, "root")[0];
  assert.deepEqual(nodes, original);
  assert.deepEqual(after.position, before.position);
  assert.deepEqual(after.style, before.style);
  assert.deepEqual(after.position, { x: 96, y: 46 });
  assert.deepEqual(after.style, { width: 218, height: 138 });
  assert.equal(data(after).color, "#ff0000");
  assert.equal(data(after).background, "transparent");
  assert.ok(data(after).matrixGridLines?.every(line => line.color === "#ff0000"));
  assert.equal(paths(after).length, 5, "one outline and one hole for each cell");
  assert.deepEqual(buildMatrixFrameNodes(JSON.parse(JSON.stringify(enabled)), "root"), [after]);
});

test("rounded cell cutouts cover corner gutters and keep transparent interiors clear", () => {
  const nodes = fixture({ matrixBorderFillGaps: true });
  nodes[2].data.fillColor = "transparent";
  nodes[2].data.fillOverride = true;
  const frame = buildMatrixFrameNodes(nodes, "root")[0];
  const [outline, header, category, transparentCell, otherCell] = paths(frame);
  assert.equal(outline, "M0 0H218V138H0Z");
  assert.ok(header.startsWith("M12 4H206A8 8"), "header uses its 8px corner radius");
  assert.ok(category.startsWith("M10 44H68A6 6"), "category uses its 6px radius");
  assert.ok(transparentCell.startsWith("M88 44H210A4 4"));
  assert.ok(otherCell.startsWith("M88 94H210A4 4"));
  assert.equal(data(frame).background, "transparent");
  assert.ok(data(frame).matrixGridLines?.every(line => line.color === data(frame).color),
    "default grid color must not leave mismatched thin lines over the gap fill");
});

test("division and overall-border switches control separate paint regions", () => {
  const divisions = buildMatrixFrameNodes(fixture({
    matrixBorderFillGaps: true, matrixOuterBorderVisible: false,
  }), "root")[0];
  assert.equal(paths(divisions)[0], "M4 4H214V134H4Z", "outer padding is unpainted");
  assert.equal(paths(divisions).length, 5);

  const outerOnly = buildMatrixFrameNodes(fixture({
    matrixBorderFillGaps: true, matrixGridVisible: false,
  }), "root")[0];
  assert.deepEqual(paths(outerOnly), ["M0 0H218V138H0Z", "M4 4H214V134H4Z"]);
  assert.deepEqual(data(outerOnly).matrixGridLines, []);

  const neither = buildMatrixFrameNodes(fixture({
    matrixBorderFillGaps: true, matrixGridVisible: false, matrixOuterBorderVisible: false,
  }), "root")[0];
  assert.equal(data(neither).matrixGapFillPath, undefined);
});

test("empty slots remain holes even when their decorative fill is disabled", () => {
  const nodes = fixture({
    matrixBorderFillGaps: true,
    matrixEmptySlotFill: false,
    matrixEmptySlots: [{ sourceNodeId: "b", x: 80, y: 90, width: 130, height: 40 }],
  }).filter(node => node.id !== "b");
  const frame = buildMatrixFrameNodes(nodes, "root")[0];
  assert.equal(paths(frame).length, 5);
  assert.equal(paths(frame)[4], "M84 94H214V134H84Z", "empty region gets a square cutout");
  assert.deepEqual(data(frame).matrixEmptyCells, []);
  assert.equal(data(frame).background, "transparent");
});

test("custom shared color also applies to ordinary grid and hierarchy strokes", () => {
  const frame = buildMatrixFrameNodes(fixture({
    matrixBorderColor: "#ed8213", matrixHierarchyBorders: true,
  }), "root")[0];
  assert.equal(data(frame).matrixGapFillPath, undefined);
  assert.equal(data(frame).color, "#ed8213");
  assert.ok(data(frame).matrixGridLines?.length);
  assert.ok(data(frame).matrixGridLines?.every(line => line.color === "#ed8213"));
  assert.ok(data(frame).matrixHierarchyLines?.every(line => line.color === "#ed8213"));
});

function foldedFixture(): Node[] {
  const nodes = [
    cell("root", 0, 0, 90, 20, "header"),
    cell("category", 0, 30, 40, 80, "category"),
    cell("a", 50, 30, 40, 35),
    cell("b", 50, 75, 40, 35),
    cell("c", 200, 30, 40, 80),
  ];
  nodes[0].data = {
    ...nodes[0].data,
    matrixBorderFillGaps: true,
    matrixBorderColor: "#ff0000",
    matrixFoldRootMode: "divided",
    matrixFoldSections: [
      { x: 0, y: 30, width: 90, height: 80, repeatedCells: [] },
      {
        x: 150, y: 30, width: 90, height: 80,
        repeatedCells: [
          { sourceNodeId: "category", role: "category", x: 150, y: 30, width: 40, height: 80 },
          { sourceNodeId: "root", role: "header", x: 150, y: 0, width: 90, height: 20 },
        ],
      },
    ],
  };
  return nodes;
}

test("fold frames cut out repeated categories and headers without filling between sections", () => {
  const nodes = foldedFixture();
  const before = structuredClone(nodes);
  const frames = buildMatrixFrameNodes(nodes, "root");
  assert.deepEqual(nodes, before);
  assert.equal(frames.length, 2, "each Fold has one frame around its header and body");
  const [firstBody, secondBody] = frames;
  assert.deepEqual(firstBody.position, { x: -4, y: -4 });
  assert.deepEqual(secondBody.position, { x: 146, y: -4 });
  assert.deepEqual(firstBody.style, { width: 98, height: 118 });
  assert.deepEqual(secondBody.style, firstBody.style);
  assert.equal(paths(firstBody).length, 5);
  assert.equal(paths(secondBody).length, 4);
  assert.ok(paths(secondBody).some(path => path.startsWith("M10 34H38A6 6")),
    "continued category hole uses its repeated position");
  for (const frame of frames) {
    assert.ok(paths(frame).some(path => path.startsWith("M12 4H86A8 8")), "header is cut out inside the same frame");
  }
  const repeatedHeader = data(secondBody).matrixRepeatedCells?.find(cell => cell.role === "header");
  assert.ok(repeatedHeader);
  assert.equal(repeatedHeader.sourceNodeId, "root");
  assert.deepEqual({ x: secondBody.position.x + repeatedHeader.x, y: secondBody.position.y + repeatedHeader.y }, { x: 150, y: 0 });
  assert.deepEqual(data(firstBody).matrixFoldSectionNodeIds, ["root", "category", "a", "b"]);
  assert.deepEqual(data(secondBody).matrixFoldSectionNodeIds, ["c"]);
  assert.ok(frames.every(frame => data(frame).background === "transparent"));
});

test("a shared Fold header gets its own border without filling between body sections", () => {
  const nodes = foldedFixture();
  nodes[0].data.matrixFoldRootMode = "continuous";
  nodes[0].style = { width: 240, height: 20 };
  const frames = buildMatrixFrameNodes(nodes, "root");
  assert.equal(frames.length, 3);
  const [firstBody, secondBody, header] = frames;
  assert.deepEqual(firstBody.position, { x: -4, y: 26 });
  assert.deepEqual(secondBody.position, { x: 146, y: 26 });
  assert.deepEqual(firstBody.style, { width: 98, height: 88 });
  assert.deepEqual(secondBody.style, firstBody.style);
  assert.equal(header.id, "matrix-shared-root-root");
  assert.deepEqual(header.position, { x: -4, y: -4 });
  assert.deepEqual(header.style, { width: 248, height: 28 });
  assert.equal(data(header).matrixFoldSectionIndex, undefined);
  assert.equal(data(header).matrixFoldSectionNodeIds, undefined);
  assert.equal(data(header).matrixFoldSectionSelectorOffset, undefined);
  assert.deepEqual(data(header).matrixRepeatedCells, []);
  assert.equal(paths(header).length, 2);
  assert.ok(frames.every(frame => data(frame).matrixRepeatedCells?.every(cell => cell.role !== "header")));
  assert.ok(firstBody.position.x + Number(firstBody.style?.width) < secondBody.position.x,
    "no frame covers the vertical space between body sections");
});

test("folded header borders respect the overall and division switches", () => {
  const nodes = foldedFixture();
  nodes[0].data.matrixOuterBorderVisible = false;
  const divisionsOnly = buildMatrixFrameNodes(nodes, "root");
  assert.ok(divisionsOnly.every(frame => paths(frame)[0] === "M4 4H94V114H4Z"));
  nodes[0].data.matrixOuterBorderVisible = true;
  nodes[0].data.matrixGridVisible = false;
  const outerOnly = buildMatrixFrameNodes(nodes, "root");
  assert.ok(outerOnly.every(frame => paths(frame).length === 2));
  assert.ok(outerOnly.every(frame => paths(frame)[0] === "M0 0H98V118H0Z"));
  nodes[0].data.matrixOuterBorderVisible = false;
  assert.ok(buildMatrixFrameNodes(nodes, "root").every(frame => data(frame).matrixGapFillPath === undefined));
});

test("shared Fold header and body border bands do not overlap at narrow or zero gaps", () => {
  for (const gap of [0, 6]) {
    const nodes = foldedFixture();
    nodes[0].data.matrixFoldRootMode = "continuous";
    nodes[0].style = { width: 240, height: 20 };
    nodes[0].data.matrixBorderColor = "rgba(100, 100, 100, 0.5)";
    const shift = gap - 10;
    for (const node of nodes.slice(1)) node.position.y += shift;
    const sections = nodes[0].data.matrixFoldSections as Array<{
      y: number; repeatedCells: Array<{ y: number; role: string }>;
    }>;
    for (const section of sections) {
      section.y += shift;
      for (const cell of section.repeatedCells) if (cell.role !== "header") cell.y += shift;
    }
    const before = structuredClone(nodes);
    const frames = buildMatrixFrameNodes(nodes, "root");
    assert.deepEqual(nodes, before);
    const header = frames.find(frame => frame.id === "matrix-shared-root-root")!;
    const bodyFrames = frames.filter(frame => typeof frame.data.matrixFoldSectionIndex === "number");
    const headerBottom = header.position.y + Number(header.style?.height);
    assert.equal(headerBottom, 20 + gap / 2);
    assert.ok(bodyFrames.every(frame => frame.position.y === headerBottom), "translucent bands meet without double paint");
    assert.ok(bodyFrames.every(frame => frame.position.y >= 20), "body frame cannot tint the header interior");
    assert.ok(bodyFrames.every(frame => frame.position.y <= 20 + gap), "body cells keep their full cutouts");
  }
});

test("shared gap borders suppress and restore folded manual borders and child group outlines", () => {
  const nodes: Node[] = foldedFixture().map(node => ({
    ...node,
    data: { ...node.data, layoutAutoBorder: false, borderWidth: 4, borderColor: "#000000" },
  }));
  nodes[0].data = { ...nodes[0].data, matrixHierarchyBorders: true };
  nodes[1].data = { ...nodes[1].data, matrixChildrenGroupBorder: true, matrixChildrenBorderWidth: 8 };
  const before = structuredClone(nodes);
  const sharedFrames = buildMatrixFrameNodes(nodes, "root");
  assert.ok(sharedFrames.every(frame => data(frame).matrixGapFillPath));
  assert.ok(sharedFrames.every(frame => data(frame).matrixHierarchyLines?.length === 0));
  const sharedCopies = sharedFrames.flatMap(frame => data(frame).matrixRepeatedCells ?? []);
  assert.equal(sharedCopies.length, 2, "both a continued category and header are rendered");
  assert.ok(sharedCopies.every(cell => cell.borderWidth === 0), "copies cannot add black borders over the shared fill");
  assert.deepEqual(nodes, before, "manual cell and group settings remain authored for later use");

  const disabled = structuredClone(nodes);
  disabled[0].data.matrixBorderFillGaps = false;
  const separateFrames = buildMatrixFrameNodes(disabled, "root");
  assert.ok(separateFrames.every(frame => data(frame).matrixGapFillPath === undefined));
  assert.ok(separateFrames.some(frame => (data(frame).matrixHierarchyLines?.length ?? 0) > 0));
  const restoredCopies = separateFrames.flatMap(frame => data(frame).matrixRepeatedCells ?? []);
  assert.ok(restoredCopies.every(cell => cell.borderWidth === 4 && cell.borderColor === "#000000"));
  assert.deepEqual(separateFrames.map(frame => [frame.id, frame.position, frame.style]),
    sharedFrames.map(frame => [frame.id, frame.position, frame.style]));
});

test("gap paths reject empty and invalid rectangles", () => {
  assert.equal(matrixGapFillPath({ width: 100, height: 100 }, [], true, true), undefined);
  assert.equal(matrixGapFillPath({ width: NaN, height: 100 }, [
    { x: 5, y: 5, width: 90, height: 90 },
  ], true, true), undefined);
  assert.equal(matrixGapFillPath({ width: 100, height: 100 }, [
    { x: Infinity, y: 5, width: 90, height: 90 },
    { x: 5, y: 5, width: 0, height: 90 },
  ], true, true), undefined);
});

test("presentation refresh preserves nested and unrelated frames and all authored positions", () => {
  const authored = fixture({ matrixBorderFillGaps: true, matrixBorderColor: "#ff0000" });
  const nested = cell("nested", 500, 500, 100, 100, "header");
  nested.data.matrixRootId = "nested";
  nested.data.parentId = "a";
  const unrelated = cell("unrelated", 900, 500, 100, 100, "header");
  unrelated.data.matrixRootId = "unrelated";
  const nestedFrame = buildMatrixFrameNodes([nested], "nested")[0];
  const unrelatedFrame = buildMatrixFrameNodes([unrelated], "unrelated")[0];
  const staleRootFrame = buildMatrixFrameNodes(fixture(), "root")[0];
  const hidden = cell("hidden", 1000, 1000, 100, 100);
  hidden.hidden = true;
  const nodes = [...authored, nested, unrelated, hidden, nestedFrame, unrelatedFrame, staleRootFrame];
  const updated = refreshMatrixFramePresentation(nodes, "root");
  for (const node of nodes.filter(node => node !== staleRootFrame)) {
    assert.equal(updated.find(candidate => candidate.id === node.id), node,
      "refresh leaves every other node unchanged");
  }
  const frames = updated.filter(node => node.data.matrixFrameFor === "root");
  assert.equal(frames.length, 1);
  assert.notEqual(frames[0], staleRootFrame);
  assert.equal(data(frames[0]).color, "#ff0000");
  assert.equal(paths(frames[0]).length, 5, "nested and hidden nodes do not enter outer frame geometry");
  assert.deepEqual(frames[0].position, staleRootFrame.position);
  assert.deepEqual(frames[0].style, staleRootFrame.style);
});

test("turning off effects clears repeated header and category paint immediately without moving cells", () => {
  const authored = foldedFixture().map(node => node.id === "root" || node.id === "category"
    ? { ...node, data: { ...node.data, surfaceEffect: "glass", surfaceEffectDepth: 8, surfaceEffectStrength: 70 } }
    : node);
  let nodes = [...authored, ...buildMatrixFrameNodes(authored, "root")];
  const original = structuredClone(nodes);
  const geometry = (items: Node[]) => items.map(node => ({ id: node.id, position: node.position, style: node.style }));
  const repeated = (sourceId: string) => nodes
    .flatMap(node => data(node).matrixRepeatedCells ?? [])
    .filter(cell => cell.sourceNodeId === sourceId);

  for (const sourceId of ["root", "category"]) {
    assert.equal(repeated(sourceId).length, 1);
    assert.ok(repeated(sourceId)[0].boxShadow);
    assert.ok(repeated(sourceId)[0].backdropFilter);
    assert.ok(repeated(sourceId)[0].exportSurfaceEffectShadowLayers);
  }

  for (const sourceId of ["root", "category"]) {
    const source = nodes.find(node => node.id === sourceId)!;
    const patch = surfaceEffectLayerPatch(source.data, "flat", true);
    assert.equal(patchNeedsMatrixPresentationRefresh(patch), true);
    assert.equal(patchNeedsMatrixReflow(patch), false);
    const patched = nodes.map(node => node.id === sourceId
      ? { ...node, data: { ...node.data, ...patch } } : node);
    nodes = patchNeedsMatrixPresentationRefresh(patch)
      ? refreshMatrixFramePresentation(patched, "root") : patched;

    for (const copy of repeated(sourceId)) {
      assert.equal(copy.boxShadow, undefined);
      assert.equal(copy.backdropFilter, undefined);
      assert.equal(copy.backgroundImage, undefined);
      assert.equal(copy.exportSurfaceEffectShadowLayers, undefined);
      assert.equal(copy.exportSurfaceEffectShadow, undefined);
    }
    assert.deepEqual(geometry(nodes), geometry(original));
    if (sourceId === "root") {
      assert.ok(repeated("category")[0].exportSurfaceEffectShadowLayers,
        "changing the header preserves the continued category's effect");
    }
  }
  assert.ok(original.flatMap(node => data(node).matrixRepeatedCells ?? [])
    .every(copy => copy.exportSurfaceEffectShadowLayers), "the previous history snapshot retains its effects");
});
