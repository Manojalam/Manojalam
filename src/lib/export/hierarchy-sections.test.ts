import assert from "node:assert/strict";
import test from "node:test";
import type { Edge, Node } from "@xyflow/react";
import { buildMatrixFrameNodes } from "../layout/matrix-frames";

import {
  compactHierarchyPlacement,
  resolveHierarchySectionExportPlan,
} from "./hierarchy-sections";

function fixture(): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [
    {
      id: "root",
      type: "shape",
      position: { x: 0, y: 0 },
      style: { width: 600, height: 48 },
      data: {
        text: "Matrix title",
        layoutMode: "matrix",
        matrixCell: true,
        childOrder: ["branch-a", "branch-b"],
        layoutVisualStyle: {
          rootId: "root",
          mode: "matrix",
          scheme: "ocean",
          depth: 0,
          branchIndex: -1,
          fillColor: "#0c4a6e",
          borderColor: "#082f49",
          textColor: "#ffffff",
          accentColor: "#082f49",
          borderWidth: 0,
          borderStyle: "dotted",
          fontSize: 20,
        },
      },
    },
    {
      id: "branch-a",
      type: "shape",
      position: { x: 0, y: 48 },
      style: { width: 240, height: 120 },
      data: { text: "First branch", parentId: "root", childOrder: ["a-child"] },
    },
    {
      id: "a-child",
      type: "shape",
      position: { x: 0, y: 168 },
      style: { width: 240, height: 80 },
      data: { text: "A child", parentId: "branch-a", childOrder: [] },
    },
    {
      id: "branch-b",
      type: "shape",
      position: { x: 240, y: 48 },
      style: { width: 360, height: 200 },
      data: { richText: "<p>Second &amp; branch</p>", parentId: "root", childOrder: [] },
    },
  ];
  const edges: Edge[] = [
    { id: "root-a", source: "root", target: "branch-a" },
    { id: "a-child", source: "branch-a", target: "a-child" },
    { id: "root-b", source: "root", target: "branch-b" },
  ];
  return { nodes, edges };
}

function exactMatrixFoldFixture(rootMode: "continuous" | "divided"): {
  nodes: Node[];
  edges: Edge[];
} {
  const divided = rootMode === "divided";
  const nodes: Node[] = [
    {
      id: "root",
      type: "shape",
      position: { x: 0, y: 0 },
      style: { width: divided ? 240 : 540, height: 48 },
      data: {
        text: "Matrix title",
        layoutMode: "matrix",
        matrixCell: true,
        matrixFoldRootMode: rootMode,
        fillColor: "#1e3a5f",
        borderColor: "#0f172a",
        surfaceEffect: "glass",
        surfaceEffectDepth: 8,
        surfaceEffectStrength: 70,
        surfaceEffectAngle: 35,
        childOrder: ["branch-a", "branch-b"],
        matrixFoldSections: [
          { x: 0, y: 48, width: 240, height: 200, repeatedCells: [] },
          { x: 300, y: 48, width: 240, height: 200, repeatedCells: [] },
        ],
      },
    },
    {
      id: "branch-a",
      type: "shape",
      position: { x: 0, y: 48 },
      style: { width: 240, height: 200 },
      data: { text: "First branch", parentId: "root", childOrder: [] },
    },
    {
      id: "branch-b",
      type: "shape",
      position: { x: 300, y: 48 },
      style: { width: 240, height: 200 },
      data: { text: "Second branch", parentId: "root", childOrder: [] },
    },
    {
      id: "matrix-frame-root-0",
      type: "frame",
      position: { x: 0, y: 48 },
      style: { width: 240, height: 200 },
      data: {
        title: "",
        matrixFrameFor: "root",
        matrixFoldSectionIndex: 0,
        matrixFoldSectionNodeIds: divided
          ? ["root", "branch-a"]
          : ["branch-a"],
      },
    },
    {
      id: "matrix-frame-root-1",
      type: "frame",
      position: { x: 300, y: 48 },
      style: { width: 240, height: 200 },
      data: {
        title: "",
        matrixFrameFor: "root",
        matrixFoldSectionIndex: 1,
        matrixFoldSectionNodeIds: ["branch-b"],
      },
    },
    ...(divided ? [{
      id: "matrix-fold-root-root-1-0",
      type: "frame",
      position: { x: 300, y: 0 },
      style: { width: 240, height: 48 },
      data: {
        title: "",
        matrixFrameFor: "root",
        matrixFoldSectionIndex: 1,
        matrixRepeatedCells: [{ role: "header", sourceNodeId: "root" }],
      },
    } satisfies Node] : []),
  ];
  const edges: Edge[] = [
    { id: "root-a", source: "root", target: "branch-a" },
    { id: "root-b", source: "root", target: "branch-b" },
  ];
  return { nodes, edges };
}

test("compacts distant folded groups toward the parent on the separated axis", () => {
  assert.deepEqual(
    compactHierarchyPlacement(
      { x: 0, y: 0, width: 500, height: 120 },
      { x: 130, y: 800, width: 1_200, height: 700 }
    ),
    {
      direction: "below",
      dx: 0,
      dy: -632,
      bounds: { x: 0, y: 0, width: 1_330, height: 868 },
    }
  );
  assert.deepEqual(
    compactHierarchyPlacement(
      { x: 0, y: 100, width: 100, height: 40 },
      { x: 400, y: 0, width: 200, height: 300 }
    ),
    {
      direction: "right",
      dx: -252,
      dy: 0,
      bounds: { x: 0, y: 0, width: 348, height: 300 },
    }
  );
});

test("plans one export per top-level Matrix branch with a resized root header", () => {
  const { nodes, edges } = fixture();
  const plan = resolveHierarchySectionExportPlan("root", nodes, edges, { padding: 12 });

  assert.ok(plan);
  assert.equal(plan.parentLabel, "Matrix title");
  assert.equal(plan.parentIsMatrix, true);
  assert.equal(plan.sections.length, 2);
  assert.equal(plan.folds.length, 1);
  assert.deepEqual(plan.sections.map((section) => section.label), [
    "First branch",
    "Second & branch",
  ]);

  const first = plan.sections[0];
  const second = plan.sections[1];
  const firstHeader = first.headerOverlay;
  const secondHeader = second.headerOverlay;
  assert.ok(firstHeader);
  assert.ok(secondHeader);
  assert.deepEqual(first.nodeIds, ["branch-a", "a-child"]);
  assert.deepEqual(first.edgeIds, ["a-child"]);
  assert.equal(first.kind, "child");
  assert.deepEqual(first.childIds, ["branch-a"]);
  assert.equal(firstHeader.bounds.width, 240);
  assert.equal(secondHeader.bounds.width, 360);
  assert.equal(firstHeader.bounds.height, 48);
  assert.equal(firstHeader.bounds.y + firstHeader.bounds.height, 48);
  assert.deepEqual(first.bounds, {
    x: -12,
    y: -12,
    width: 264,
    height: 272,
  });
  assert.equal(firstHeader.text, "Matrix title");
  assert.equal(firstHeader.backgroundColor, "#0c4a6e");
  assert.equal(firstHeader.color, "#ffffff");
  assert.equal(firstHeader.borderStyle, "dotted");
});

test("Matrix section exports keep empty-cell artwork without enlarging the section crop", () => {
  const { nodes, edges } = fixture();
  const before = resolveHierarchySectionExportPlan("root", nodes, edges, { padding: 12 });
  nodes.push({
    id: "matrix-frame-root",
    type: "frame",
    position: { x: 0, y: 48 },
    style: { width: 600, height: 200 },
    data: {
      matrixFrameFor: "root",
      matrixEmptyCells: [{ x: 120, y: 0, width: 120, height: 120, background: "#aabbcc" }],
    },
  });
  const after = resolveHierarchySectionExportPlan("root", nodes, edges, { padding: 12 });
  assert.ok(before && after);
  for (const [index, section] of after.sections.entries()) {
    assert.ok(section.nodeIds.includes("matrix-frame-root"));
    assert.deepEqual(section.bounds, before.sections[index].bounds);
  }
});

test("plans authored root folds and manual breakpoints as full-width printable groups", () => {
  const { nodes, edges } = fixture();
  nodes[0] = {
    ...nodes[0],
    style: { width: 1_840, height: 48 },
    data: {
      ...nodes[0].data,
      childOrder: ["branch-a", "branch-b", "branch-c", "branch-d"],
      layoutFoldCount: 3,
      layoutFoldBreakAfter: ["branch-a", "branch-c"],
    },
  };
  nodes[3] = {
    ...nodes[3],
    position: { x: 620, y: 48 },
    style: { width: 240, height: 200 },
  };
  nodes.push(
    {
      id: "branch-c",
      type: "shape",
      position: { x: 860, y: 48 },
      style: { width: 360, height: 200 },
      data: { text: "Third branch", parentId: "root", childOrder: [] },
    },
    {
      id: "branch-d",
      type: "shape",
      position: { x: 1_240, y: 48 },
      style: { width: 600, height: 160 },
      data: { text: "Fourth branch", parentId: "root", childOrder: [] },
    }
  );
  edges.push(
    { id: "root-c", source: "root", target: "branch-c" },
    { id: "root-d", source: "root", target: "branch-d" }
  );

  const plan = resolveHierarchySectionExportPlan("root", nodes, edges);

  assert.ok(plan);
  assert.equal(plan.sections.length, 4);
  assert.equal(plan.folds.length, 3);
  assert.deepEqual(plan.folds.map((fold) => fold.label), [
    "Fold 1 · First branch",
    "Fold 2 · Second & branch – Third branch",
    "Fold 3 · Fourth branch",
  ]);
  assert.deepEqual(plan.folds.map((fold) => fold.childIds), [
    ["branch-a"],
    ["branch-b", "branch-c"],
    ["branch-d"],
  ]);
  assert.deepEqual(plan.folds[0].nodeIds, ["branch-a", "a-child"]);
  const foldHeaders = plan.folds.map((fold) => fold.headerOverlay);
  assert.ok(foldHeaders.every((header) => header !== undefined));
  assert.equal(foldHeaders[0]!.bounds.x, 0);
  assert.equal(foldHeaders[1]!.bounds.x, 620);
  assert.equal(foldHeaders[2]!.bounds.x, 1_240);
  assert.equal(foldHeaders[0]!.bounds.width, 600);
  assert.equal(foldHeaders[1]!.bounds.width, 600);
  assert.equal(foldHeaders[2]!.bounds.width, 600);
  assert.equal(plan.folds[0].bounds.width, 600);
  assert.equal(plan.folds[1].bounds.width, 600);
  assert.equal(plan.folds[2].bounds.width, 600);
});

test("plans continuous Matrix terminal-row folds from their exact generated frames", () => {
  const { nodes, edges } = exactMatrixFoldFixture("continuous");
  const plan = resolveHierarchySectionExportPlan("root", nodes, edges);

  assert.ok(plan);
  assert.equal(plan.folds.length, 2);
  assert.deepEqual(plan.folds[0].nodeIds, [
    "branch-a",
    "matrix-frame-root-0",
  ]);
  assert.deepEqual(plan.folds[1].nodeIds, [
    "branch-b",
    "matrix-frame-root-1",
  ]);
  assert.deepEqual(plan.folds.map((fold) => fold.bounds), [
    { x: 0, y: 0, width: 240, height: 248 },
    { x: 300, y: 0, width: 240, height: 248 },
  ]);
  assert.deepEqual(plan.folds.map((fold) => fold.headerOverlay?.bounds), [
    { x: 0, y: 0, width: 240, height: 48 },
    { x: 300, y: 0, width: 240, height: 48 },
  ]);
  const continuousHeaders = plan.folds.map((fold) => fold.headerOverlay);
  assert.ok(continuousHeaders.every((header) =>
    header?.backgroundImage?.includes("linear-gradient")
    && header.backgroundBlendMode === "screen,soft-light"
    && header.backdropFilter?.includes("blur")
    && header.boxShadow?.includes("inset")
    && header.surfaceEffectShadowLayers?.length === 1
    && header.surfaceEffectShadow?.includes("inset")));
});

test("plans divided Matrix folds with their selectable native root frames", () => {
  const { nodes, edges } = exactMatrixFoldFixture("divided");
  const plan = resolveHierarchySectionExportPlan("root", nodes, edges);

  assert.ok(plan);
  assert.equal(plan.folds.length, 2);
  assert.deepEqual(plan.folds[0].nodeIds, [
    "root",
    "branch-a",
    "matrix-frame-root-0",
  ]);
  assert.deepEqual(plan.folds[1].nodeIds, [
    "branch-b",
    "matrix-frame-root-1",
    "matrix-fold-root-root-1-0",
  ]);
  assert.equal(plan.folds[0].headerOverlay, undefined);
  assert.equal(plan.folds[1].headerOverlay, undefined);
  assert.deepEqual(plan.folds.map((fold) => fold.bounds), [
    { x: 0, y: 0, width: 240, height: 248 },
    { x: 300, y: 0, width: 240, height: 248 },
  ]);
});

test("exports combined Matrix header and body frames without duplicating headers or spanning folds", () => {
  for (const fillGaps of [false, true]) {
    const { nodes: legacyNodes, edges } = exactMatrixFoldFixture("divided");
    const nodes = legacyNodes.filter((node) => node.type !== "frame");
    Object.assign(nodes[0].data, {
      matrixBorderFillGaps: fillGaps,
      matrixCellRole: "header",
      matrixFoldSections: [
        { x: 0, y: 48, width: 240, height: 200, repeatedCells: [] },
        {
          x: 300, y: 48, width: 240, height: 200,
          repeatedCells: [{ sourceNodeId: "root", role: "header", x: 300, y: 0, width: 240, height: 48 }],
        },
      ],
    });
    const frames = buildMatrixFrameNodes(nodes, "root");
    assert.equal(frames.length, 2, "each fold uses one frame for its header and body");
    const board = [...nodes, ...frames];
    const before = structuredClone(board);
    const plan = resolveHierarchySectionExportPlan("root", board, edges);
    assert.ok(plan);
    assert.equal(plan.folds.length, 2);
    assert.deepEqual(plan.folds[0].nodeIds, ["root", "branch-a", "matrix-frame-root-0"]);
    assert.deepEqual(plan.folds[1].nodeIds, ["branch-b", "matrix-frame-root-1"]);
    for (const [index, fold] of plan.folds.entries()) {
      assert.equal(fold.headerOverlay, undefined, "the native header must not be painted twice");
      assert.ok(fold.bounds.y <= 0, "the header is included in the exported bounds");
      assert.ok(fold.bounds.y + fold.bounds.height >= 248, "the whole body is included");
      assert.ok(fold.bounds.width < 300, "the neighboring fold is outside this export");
      assert.equal(fold.nodeIds.some((id) => id === `matrix-frame-root-${1 - index}`), false);
    }
    assert.deepEqual(board, before, "export planning does not change saved Matrix geometry");
  }
});

test("continuous Matrix fold exports keep the shared header frame out of individual sections", () => {
  for (const fillGaps of [false, true]) {
    const { nodes: legacyNodes, edges } = exactMatrixFoldFixture("continuous");
    const nodes = legacyNodes.filter((node) => node.type !== "frame");
    Object.assign(nodes[0].data, { matrixBorderFillGaps: fillGaps, matrixCellRole: "header" });
    const frames = buildMatrixFrameNodes(nodes, "root");
    const headerFrames = frames.filter((frame) => typeof frame.data.matrixFoldSectionIndex !== "number");
    assert.equal(headerFrames.length, 1, "one separate frame outlines the continuous shared header");
    const plan = resolveHierarchySectionExportPlan("root", [...nodes, ...frames], edges);
    assert.ok(plan);
    assert.equal(plan.folds.length, 2);
    for (const fold of plan.folds) {
      assert.ok(fold.headerOverlay, "each fold receives its own localized header");
      assert.equal(fold.headerOverlay.bounds.width, 240);
      assert.equal(fold.nodeIds.includes(headerFrames[0].id), false);
      assert.equal(fold.nodeIds.includes("root"), false);
      assert.ok(fold.bounds.width < 300, "shared header geometry does not widen the exported fold");
    }
  }
});

test("localized continuous headers retain shared border paint, toggles, and transparent fills", () => {
  const cases = [
    { gaps: true, outer: true, color: "#e02424", density: "compact", width: 3, style: "solid" },
    { gaps: true, outer: true, color: "transparent", density: "presentation", width: 6, style: "solid" },
    { gaps: true, outer: false, color: "#e02424", density: "comfortable", width: 0, style: "dashed" },
    { gaps: false, outer: true, color: "#e02424", density: "comfortable", width: 2.5, style: "dashed" },
    { gaps: false, outer: false, color: "#e02424", density: "comfortable", width: 9, style: "dashed" },
  ];
  for (const scenario of cases) {
    const { nodes: legacyNodes, edges } = exactMatrixFoldFixture("continuous");
    const nodes = legacyNodes.filter((node) => node.type !== "frame");
    Object.assign(nodes[0].data, {
      matrixCellRole: "header",
      matrixBorderFillGaps: scenario.gaps,
      matrixOuterBorderVisible: scenario.outer,
      matrixBorderColor: scenario.color,
      matrixDensity: scenario.density,
      layoutAutoBorder: false,
      borderColor: "#000000",
      borderWidth: 9,
      borderStyle: "dashed",
      layoutBorderWidth: 2.5,
      fillColor: "transparent",
      surfaceEffect: undefined,
    });
    const frames = buildMatrixFrameNodes(nodes, "root");
    const plan = resolveHierarchySectionExportPlan("root", [...nodes, ...frames], edges);
    assert.ok(plan);
    for (const [index, fold] of plan.folds.entries()) {
      const overlay = fold.headerOverlay!;
      assert.equal(overlay.borderWidth, scenario.width);
      assert.equal(overlay.borderStyle, scenario.style);
      if (scenario.outer) assert.equal(overlay.borderColor, scenario.color);
      else if (!scenario.gaps) assert.equal(overlay.borderColor, "#000000", "manual border resumes outside shared gap mode");
      assert.equal(overlay.backgroundColor, "transparent", "shared decoration must not make the header opaque");
      assert.deepEqual(overlay.bounds, { x: index * 300, y: 0, width: 240, height: 48 });
      assert.equal(overlay.fontSize, 20, "border paint leaves the requested text size unchanged");
    }
  }
});

test("legacy continuous folds use shared border defaults before their header frame is rebuilt", () => {
  const { nodes, edges } = exactMatrixFoldFixture("continuous");
  Object.assign(nodes[0].data, {
    matrixBorderFillGaps: true,
    matrixBorderColor: "#135724",
    matrixDensity: "compact",
    borderWidth: 9,
    fillOpacity: 0,
  });
  const plan = resolveHierarchySectionExportPlan("root", nodes, edges);
  assert.ok(plan);
  for (const fold of plan.folds) {
    assert.equal(fold.headerOverlay?.borderColor, "#135724");
    assert.equal(fold.headerOverlay?.borderWidth, 3);
    assert.equal(fold.headerOverlay?.borderStyle, "solid");
    assert.equal(fold.headerOverlay?.backgroundColor, "rgba(30, 58, 95, 0)");
  }
});

test("plans folds for List, horizontal, and other hierarchy layouts", () => {
  for (const layoutMode of ["list", "horizontal", "vertical", "linear", "topDown"]) {
    const { nodes, edges } = fixture();
    nodes[0] = {
      ...nodes[0],
      data: {
        ...nodes[0].data,
        layoutMode,
        layoutFoldCount: 2,
      },
    };

    const plan = resolveHierarchySectionExportPlan("root", nodes, edges);

    assert.ok(plan);
    assert.equal(plan.parentIsMatrix, false);
    assert.equal(plan.sections.length, 2);
    assert.equal(plan.folds.length, 2);
    assert.deepEqual(plan.sections[0].nodeIds, ["root", "branch-a", "a-child"]);
    assert.deepEqual(plan.sections[0].edgeIds, ["root-a", "a-child"]);
    assert.equal(plan.sections[0].headerOverlay, undefined);
    assert.deepEqual(plan.folds[0].nodeIds, ["root", "branch-a", "a-child"]);
    assert.deepEqual(plan.folds[1].nodeIds, ["root", "branch-b"]);
    assert.deepEqual(plan.folds[1].edgeIds, ["root-b"]);
  }
});
