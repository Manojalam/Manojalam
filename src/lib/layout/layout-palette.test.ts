import { hexToHsv } from "../canvas/custom-colors";
import assert from "node:assert/strict";
import test from "node:test";
import type { Edge, Node } from "@xyflow/react";
import type { LayoutMode, LayoutVisualStyle } from "../types";
import { resolveFillColor, resolveLayoutFillGradient } from "../style-utils";
import { buildHierarchy } from "./hierarchy";
import {
  applyLayoutPalette,
  applyScopedLayoutPalette,
  buildLayoutVisualStyles,
  layoutBorderWidthFor,
  layoutFillScopePatch,
  resetDescendantLayoutFillOverrides,
  supportsAutomaticLayoutColors,
} from "./layout-palette";
import {
  LAYOUT_TEXT_COLOR_VERSION,
  RADIAL_COLOR_SCHEMES,
  automaticLayoutBorderColor,
  automaticLayoutTextColor,
  layoutBranchAnchorColor,
  layoutColorPattern,
  layoutTextTreatment,
  matrixRowAnchorColor,
  radialSectorColors,
  requiresAutomaticTextColorMigration,
  uniformLayoutTextColor,
} from "../radial-layout";

function matrixFrameFixture(owner: string, section: number): Node {
  return {
    id: `matrix-frame-${owner}-${section}`,
    type: "frame",
    position: { x: section * 800, y: 0 },
    style: { width: 700, height: 900 },
    data: {
      matrixFrameFor: owner,
      matrixFoldSectionIndex: section,
      color: "#123456",
      background: "transparent",
      matrixGapFillPath: "M0 0H700V900H0Z M10 10H690V890H10Z",
      matrixGridLines: [{ x1: 0, y1: 200, x2: 700, y2: 200, color: "#abcdef" }],
      matrixHierarchyLines: [{ x1: 200, y1: 0, x2: 200, y2: 900, color: "#fedcba", strokeWidth: 2 }],
    },
  };
}

test("Matrix gap colors and clear cell interiors survive palette changes and reload in every fold", () => {
  for (const color of ["#e02424", "transparent"]) {
    const { nodes, edges } = hierarchyFixture();
    Object.assign(nodes[0].data, {
      layoutMode: "matrix", matrixBorderFillGaps: true, matrixBorderColor: color,
    });
    nodes.push(matrixFrameFixture("root", 0), matrixFrameFixture("root", 1), matrixFrameFixture("other", 0));
    const original = structuredClone(nodes);
    const first = applyLayoutPalette(nodes, edges, buildHierarchy(nodes, edges), "root", "matrix", "forest");
    const saved = JSON.parse(JSON.stringify(first.nodes)) as Node[];
    const reloaded = applyLayoutPalette(saved, edges, buildHierarchy(saved, edges), "root", "matrix", "ocean");
    for (const result of [first, reloaded]) {
      for (const section of [0, 1]) {
        const frame = result.nodes.find((node) => node.id === `matrix-frame-root-${section}`)!;
        assert.equal(frame.data.color, color);
        assert.equal(frame.data.background, "transparent");
        for (const field of ["matrixGridLines", "matrixHierarchyLines"]) {
          const lines = frame.data[field] as Array<{ color: string }>;
          assert.ok(lines.every((line) => line.color === color));
        }
        const before = original.find((node) => node.id === frame.id)!;
        assert.equal(frame.data.matrixGapFillPath, before.data.matrixGapFillPath);
        assert.deepEqual(frame.position, before.position);
        assert.deepEqual(frame.style, before.style);
      }
      assert.deepEqual(result.nodes.find((node) => node.id === "matrix-frame-other-0"), original.at(-1));
    }
    assert.deepEqual(nodes, original);
  }
});

test("automatic Matrix gap borders follow the new palette and respect a manual root border", () => {
  const { nodes, edges } = hierarchyFixture();
  Object.assign(nodes[0].data, { layoutMode: "matrix", matrixBorderFillGaps: true });
  nodes.push(matrixFrameFixture("root", 0));
  const apply = (input: Node[], scheme: string) =>
    applyLayoutPalette(input, edges, buildHierarchy(input, edges), "root", "matrix", scheme);
  const first = apply(nodes, "forest");
  const changed = apply(first.nodes, "ocean");
  for (const result of [first, changed]) {
    const rootStyle = result.nodes[0].data.layoutVisualStyle as LayoutVisualStyle;
    const frame = result.nodes.at(-1)!;
    assert.equal(frame.data.color, rootStyle.borderColor);
    assert.equal(frame.data.background, "transparent");
    assert.equal((frame.data.matrixGridLines as Array<{ color: string }>)[0].color, rootStyle.borderColor);
    assert.equal((frame.data.matrixHierarchyLines as Array<{ color: string }>)[0].color, rootStyle.borderColor);
  }
  const manual = structuredClone(changed.nodes);
  Object.assign(manual[0].data, { layoutAutoBorder: false, borderColor: "#135724" });
  assert.equal(apply(manual, "forest").nodes.at(-1)!.data.color, "#135724");
  const reset = applyLayoutPalette(manual, edges, buildHierarchy(manual, edges), "root", "matrix", "forest", { resetBorderOverrides: true });
  assert.equal(reset.nodes.at(-1)!.data.color, (reset.nodes[0].data.layoutVisualStyle as LayoutVisualStyle).borderColor);
});

test("custom Matrix border colors remain uniform when gap fill is disabled", () => {
  const { nodes, edges } = hierarchyFixture();
  Object.assign(nodes[0].data, { layoutMode: "matrix", matrixBorderColor: "#e02424" });
  nodes.push(matrixFrameFixture("root", 0));
  const result = applyLayoutPalette(nodes, edges, buildHierarchy(nodes, edges), "root", "matrix", "forest");
  const frame = result.nodes.at(-1)!;
  assert.equal(frame.data.color, "#e02424");
  assert.equal((frame.data.matrixGridLines as Array<{ color: string }>)[0].color, "#e02424");
  assert.equal((frame.data.matrixHierarchyLines as Array<{ color: string }>)[0].color, "#e02424");
  assert.notEqual(frame.data.background, "transparent");
});

test("Matrix automatic palettes apply to any child branch without changing siblings or geometry", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  const hierarchy = buildHierarchy(nodes, edges);
  const initial = applyLayoutPalette(nodes, edges, hierarchy, "root", "matrix", "spectrum");
  const changed = applyScopedLayoutPalette(initial.nodes, initial.edges, hierarchy, "a-1", { layoutColorScheme: "forest" });
  assert.ok(changed);
  const style = (list: Node[], id: string) => list.find((node) => node.id === id)!.data.layoutVisualStyle as Record<string, unknown>;
  assert.notDeepEqual(style(changed.nodes, "a-1"), style(initial.nodes, "a-1"));
  assert.equal(style(changed.nodes, "a-1-child").scheme, "forest");
  for (const id of ["root", "branch-a", "a-2", "branch-b", "b-1"]) assert.deepEqual(style(changed.nodes, id), style(initial.nodes, id));
  for (const node of changed.nodes) {
    assert.deepEqual(node.position, nodes.find((candidate) => candidate.id === node.id)!.position);
    assert.equal(style(changed.nodes, node.id).fontSize, style(initial.nodes, node.id).fontSize);
    assert.equal(style(changed.nodes, node.id).depth, style(initial.nodes, node.id).depth);
  }
  assert.equal(changed.nodes.find((node) => node.id === "a-1")!.data.layoutMode, undefined);
  assert.equal(changed.nodes.find((node) => node.id === "a-1")!.data.layoutPaletteScope, true);
  const reloaded = applyLayoutPalette(JSON.parse(JSON.stringify(changed.nodes)), changed.edges, hierarchy, "root", "matrix", "spectrum");
  assert.deepEqual(style(reloaded.nodes, "a-1-child"), style(changed.nodes, "a-1-child"));
});

test("nested Matrix palette scopes preserve independent descendant choices", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  const hierarchy = buildHierarchy(nodes, edges);
  const parent = applyScopedLayoutPalette(nodes, edges, hierarchy, "branch-a", { layoutColorScheme: "forest", layoutColorPattern: "flow", layoutStartColor: "#123456" })!;
  const nested = applyScopedLayoutPalette(parent.nodes, parent.edges, hierarchy, "a-1", { layoutColorScheme: "spectrum", layoutStartColor: "#ff0000" })!;
  const changed = applyScopedLayoutPalette(nested.nodes, nested.edges, hierarchy, "root", { layoutColorScheme: "forest" })!;
  const byId = new Map(changed.nodes.map((node) => [node.id, node]));
  assert.equal((byId.get("a-1-child")!.data.layoutVisualStyle as Record<string, unknown>).scheme, "spectrum");
  assert.equal(byId.get("a-1")!.data.layoutColorPattern, "flow");
  const reset = applyScopedLayoutPalette(changed.nodes, changed.edges, hierarchy, "branch-a", { layoutColorScheme: "forest" }, { resetOverrides: true })!;
  assert.equal(reset.nodes.find((node) => node.id === "a-1")!.data.layoutPaletteScope, undefined);
  assert.equal((reset.nodes.find((node) => node.id === "a-1-child")!.data.layoutVisualStyle as Record<string, unknown>).scheme, "forest");
});

test("branch automatic border and text resets stay local to the selected Matrix branch", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  for (const node of nodes) Object.assign(node.data, { layoutAutoBorder: false, layoutAutoText: false });
  const hierarchy = buildHierarchy(nodes, edges);
  const result = applyScopedLayoutPalette(nodes, edges, hierarchy, "branch-a", { layoutBorderTreatment: "coordinated", layoutTextTreatment: "contrast" }, { resetBorderOverrides: true, resetTextOverrides: true })!;
  assert.equal(result.nodes.find((node) => node.id === "a-1")!.data.layoutAutoBorder, undefined);
  assert.equal(result.nodes.find((node) => node.id === "a-1")!.data.layoutAutoText, undefined);
  assert.equal(result.nodes.find((node) => node.id === "b-1")!.data.layoutAutoBorder, false);
  assert.equal(result.nodes.find((node) => node.id === "b-1")!.data.layoutAutoText, false);
});

function hierarchyFixture(): { nodes: Node[]; edges: Edge[] } {
  const specs = [
    { id: "root", parentId: null },
    { id: "branch-a", parentId: "root" },
    { id: "a-1", parentId: "branch-a" },
    { id: "a-1-child", parentId: "a-1" },
    { id: "a-2", parentId: "branch-a" },
    { id: "branch-b", parentId: "root" },
    { id: "b-1", parentId: "branch-b" },
  ];
  const childOrder = new Map<string, string[]>();
  for (const spec of specs) {
    if (spec.parentId) childOrder.set(spec.parentId, [...(childOrder.get(spec.parentId) ?? []), spec.id]);
  }
  const nodes = specs.map<Node>((spec, index) => ({
    id: spec.id,
    type: "shape",
    position: { x: index * 20, y: index * 12 },
    data: {
      text: spec.id,
      fillColor: "#ffffff",
      borderColor: "#111827",
      textColor: "#111827",
      parentId: spec.parentId,
      childOrder: childOrder.get(spec.id) ?? [],
      ...(spec.id === "root" ? { layoutMode: "list" } : {}),
    },
  }));
  const edges = specs
    .filter((spec): spec is { id: string; parentId: string } => spec.parentId !== null)
    .map<Edge>((spec) => ({
      id: `edge-${spec.parentId}-${spec.id}`,
      source: spec.parentId,
      target: spec.id,
      type: "branch",
      markerEnd: { type: "arrowclosed", color: "#123456" },
      data: { layoutMode: "list" },
    }));
  return { nodes, edges };
}

test("hierarchy colors keep descendants related while separating root branches", () => {
  const { nodes, edges } = hierarchyFixture();
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "list", "spectrum");

  assert.equal(styles.get("root")?.branchIndex, -1);
  assert.equal(styles.get("root")?.fillColor, "#29344f");
  assert.equal(styles.get("branch-a")?.branchIndex, 0);
  assert.equal(styles.get("a-1")?.branchIndex, 0);
  assert.equal(styles.get("branch-b")?.branchIndex, 1);
  assert.equal(styles.get("branch-a")?.textColor, styles.get("branch-b")?.textColor);
  assert.equal(styles.get("a-1")?.textColor, styles.get("a-2")?.textColor);
  assert.equal(styles.get("a-1")?.textColor, styles.get("b-1")?.textColor);
  assert.notEqual(styles.get("branch-a")?.fillColor, styles.get("branch-b")?.fillColor);
  assert.notEqual(styles.get("a-1")?.fillColor, styles.get("a-2")?.fillColor);
  assert.equal(styles.get("a-1")?.depth, 2);
  assert.equal(styles.get("root")?.fontSize, 22);
  assert.equal(styles.get("branch-a")?.fontSize, 19);
  assert.ok((styles.get("a-1")?.fontSize ?? 0) >= 17);
  assert.ok((styles.get("root")?.borderWidth ?? 0) > (styles.get("a-1")?.borderWidth ?? 0));
});

test("automatic text treatment defaults to uniform levels and supports explicit treatments", () => {
  assert.equal(layoutTextTreatment(undefined), "uniform-level");
  assert.equal(layoutTextTreatment("unsupported"), "uniform-level");
  assert.equal(layoutTextTreatment("uniform-level"), "uniform-level");
  assert.equal(layoutTextTreatment("contrast"), "contrast");
  assert.equal(layoutTextTreatment("hierarchy"), "hierarchy");
  assert.equal(layoutTextTreatment("uniform-dark"), "uniform-dark");
  assert.equal(layoutTextTreatment("uniform-light"), "uniform-light");
  assert.equal(
    automaticLayoutTextColor("#ffffff", "#bf4059", "contrast", 1),
    "#ffffff"
  );
  assert.equal(
    automaticLayoutTextColor("#111827", "not-a-color", "hierarchy", 1),
    "#111827"
  );
  assert.match(
    automaticLayoutTextColor("#ffffff", "#bf4059", "hierarchy", 1),
    /^color-mix\(in srgb, hsl\(348\.\d, 49\.\d%, 50\.0%\) 62%, var\(--foreground\)\)$/
  );
  assert.equal(
    automaticLayoutTextColor("#ffffff", "#bf4059", "uniform-dark", 1),
    "#020617"
  );
  assert.equal(
    automaticLayoutTextColor("#020617", "#bf4059", "uniform-light", 2),
    "#ffffff"
  );
  assert.equal(
    automaticLayoutTextColor("#fffaf2", "#bf4059", "uniform-dark", 0),
    "#fffaf2"
  );
  assert.equal(requiresAutomaticTextColorMigration(undefined, undefined), true);
  assert.equal(requiresAutomaticTextColorMigration("uniform-level", 0), true);
  assert.equal(requiresAutomaticTextColorMigration("contrast", undefined), false);
  assert.equal(
    requiresAutomaticTextColorMigration("uniform-level", LAYOUT_TEXT_COLOR_VERSION),
    false
  );
});

test("uniform level text chooses one foreground against the weakest fill contrast", () => {
  assert.equal(
    uniformLayoutTextColor(["hsl(42, 50%, 70%)", "hsl(164, 50%, 70%)"]),
    "#020617"
  );
  assert.equal(
    uniformLayoutTextColor(["hsl(246, 50%, 35%)", "hsl(330, 50%, 35%)"]),
    "#ffffff"
  );
});

test("hierarchy text colors separate branches while descendants retain their branch hue", () => {
  const { nodes, edges } = hierarchyFixture();
  const hierarchy = buildHierarchy(nodes, edges);
  const baseline = buildLayoutVisualStyles("root", hierarchy, "list", "spectrum", nodes);
  const configuredNodes = nodes.map((node) => node.id === "root"
    ? {
        ...node,
        data: {
          ...node.data,
          layoutTextTreatment: "hierarchy",
        },
      }
    : node);
  const styles = buildLayoutVisualStyles(
    "root",
    hierarchy,
    "list",
    "spectrum",
    configuredNodes
  );
  const hierarchyHue = (nodeId: string) => {
    const color = styles.get(nodeId)?.textColor ?? "";
    const match = color.match(/hsl\(([\d.]+),/);
    assert.ok(match, `${nodeId} should use a hierarchy text color`);
    return Number.parseFloat(match[1]);
  };

  assert.equal(styles.get("branch-a")?.fillColor, baseline.get("branch-a")?.fillColor);
  assert.equal(styles.get("a-1")?.fillColor, baseline.get("a-1")?.fillColor);
  assert.equal(hierarchyHue("branch-a"), hierarchyHue("a-1"));
  assert.notEqual(hierarchyHue("branch-a"), hierarchyHue("branch-b"));
  assert.match(styles.get("root")?.textColor ?? "", /^color-mix\(/);
});

test("uniform text treatments keep the root contrasting and make every descendant consistent", () => {
  const { nodes, edges } = hierarchyFixture();
  const hierarchy = buildHierarchy(nodes, edges);
  const darkNodes = nodes.map((node) => node.id === "root"
    ? { ...node, data: { ...node.data, layoutTextTreatment: "uniform-dark" } }
    : node);
  const lightNodes = nodes.map((node) => node.id === "root"
    ? { ...node, data: { ...node.data, layoutTextTreatment: "uniform-light" } }
    : node);
  const darkStyles = buildLayoutVisualStyles("root", hierarchy, "list", "spectrum", darkNodes);
  const lightStyles = buildLayoutVisualStyles("root", hierarchy, "list", "spectrum", lightNodes);

  assert.equal(darkStyles.get("root")?.textColor, "#ffffff");
  assert.equal(lightStyles.get("root")?.textColor, "#ffffff");
  for (const nodeId of ["branch-a", "a-1", "a-1-child", "a-2", "branch-b", "b-1"]) {
    assert.equal(darkStyles.get(nodeId)?.textColor, "#020617");
    assert.equal(lightStyles.get(nodeId)?.textColor, "#ffffff");
  }
});

test("choosing a chart text treatment reclaims descendant manual text overrides", () => {
  const { nodes, edges } = hierarchyFixture();
  const configuredNodes = nodes.map((node) => {
    if (node.id === "root") {
      return { ...node, data: { ...node.data, layoutTextTreatment: "uniform-level" } };
    }
    if (node.id === "a-1") {
      return {
        ...node,
        data: {
          ...node.data,
          layoutAutoText: false,
          textColor: "#ff0000",
          richText: '<p style="color: #ff0000; background-color: #fef3c7"><font color="#00ff00">a-1</font></p>',
        },
      };
    }
    return node;
  });
  const hierarchy = buildHierarchy(configuredNodes, edges);
  const result = applyLayoutPalette(
    configuredNodes,
    edges,
    hierarchy,
    "root",
    "list",
    "spectrum",
    { resetTextOverrides: true }
  );
  const childData = result.nodes.find((node) => node.id === "a-1")!.data as Record<string, unknown>;

  assert.equal(childData.layoutAutoText, undefined);
  assert.equal(childData.textColor, undefined);
  assert.match(String(childData.richText), /background-color:\s*#fef3c7/i);
  assert.doesNotMatch(String(childData.richText), /(?:^|[;"'])\s*color\s*:/i);
  assert.doesNotMatch(String(childData.richText), /\scolor\s*=/i);
  assert.notEqual(
    (childData.layoutVisualStyle as { textColor: string }).textColor,
    "#ff0000"
  );
});

test("a manual empty fill remains independent from automatic hierarchy text", () => {
  const { nodes, edges } = hierarchyFixture();
  const configuredNodes = nodes.map((node) => {
    if (node.id === "root") {
      return {
        ...node,
        data: {
          ...node.data,
          layoutTextTreatment: "hierarchy",
        },
      };
    }
    if (node.id === "branch-a") {
      return {
        ...node,
        data: {
          ...node.data,
          fillColor: "transparent",
          layoutAutoFill: false,
        },
      };
    }
    return node;
  });
  const hierarchy = buildHierarchy(configuredNodes, edges);
  const result = applyLayoutPalette(
    configuredNodes,
    edges,
    hierarchy,
    "root",
    "list",
    "spectrum"
  );
  const childData = result.nodes.find((node) => node.id === "branch-a")!.data as Record<string, unknown>;
  const visualStyle = childData.layoutVisualStyle as { textColor: string };

  assert.equal(childData.fillColor, "transparent");
  assert.equal(childData.layoutAutoFill, false);
  assert.notEqual(childData.layoutAutoText, false);
  assert.match(visualStyle.textColor, /^color-mix\(/);
});

test("automatic border treatments change contrast without changing widths", () => {
  const { nodes, edges } = hierarchyFixture();
  const hierarchy = buildHierarchy(nodes, edges);
  const baseline = buildLayoutVisualStyles("root", hierarchy, "list", "spectrum", nodes);
  const configuredNodes = nodes.map((node) => node.id === "root"
    ? {
        ...node,
        data: {
          ...node.data,
          layoutBorderTreatment: "hierarchy",
          layoutBorderStyle: "dashed",
        },
      }
    : node);
  const hierarchyStyles = buildLayoutVisualStyles(
    "root",
    hierarchy,
    "list",
    "spectrum",
    configuredNodes
  );

  for (const nodeId of ["root", "branch-a", "a-1", "a-1-child"]) {
    assert.equal(
      hierarchyStyles.get(nodeId)?.borderWidth,
      baseline.get(nodeId)?.borderWidth,
      `${nodeId} border width should remain fixed`
    );
    assert.equal(hierarchyStyles.get(nodeId)?.borderStyle, "dashed");
  }
  assert.notEqual(
    hierarchyStyles.get("branch-a")?.borderColor,
    hierarchyStyles.get("a-1-child")?.borderColor
  );
});

test("chart border thickness is visible outside Matrix while Matrix reserves it for the shared grid", () => {
  assert.equal(layoutBorderWidthFor("list", 0), 2.5);
  assert.equal(layoutBorderWidthFor("list", 2), 1.5);
  assert.equal(layoutBorderWidthFor("list", 2, 3), 3);
  assert.equal(layoutBorderWidthFor("matrix", 0, 3), 0);

  const { nodes, edges } = hierarchyFixture();
  const configuredNodes = nodes.map((node) => node.id === "root"
    ? {
        ...node,
        data: {
          ...node.data,
          layoutBorderWidth: 3,
        },
      }
    : node);
  const hierarchy = buildHierarchy(configuredNodes, edges);
  const styles = buildLayoutVisualStyles(
    "root",
    hierarchy,
    "list",
    "spectrum",
    configuredNodes
  );

  assert.equal(styles.get("root")?.borderWidth, 3);
  assert.equal(styles.get("branch-a")?.borderWidth, 3);
  assert.equal(styles.get("a-1")?.borderWidth, 3);
});

test("automatic border treatment choices cover coordinated, soft, neutral, and none", () => {
  const fill = "hsl(210.0, 40.0%, 64.0%)";
  const coordinated = "hsla(210.0, 30.0%, 46.0%, 0.62)";

  assert.equal(
    automaticLayoutBorderColor(fill, coordinated, "coordinated", 1),
    coordinated
  );
  assert.match(
    automaticLayoutBorderColor(fill, coordinated, "soft", 2),
    /0\.38\)$/
  );
  assert.equal(
    automaticLayoutBorderColor(fill, coordinated, "neutral", 2),
    "hsla(222.0, 47.0%, 11.0%, 0.34)"
  );
  assert.equal(
    automaticLayoutBorderColor(fill, coordinated, "none", 2),
    "transparent"
  );
});

test("borderless automatic nodes retain connector accent colors", () => {
  const { nodes, edges } = hierarchyFixture();
  const configuredNodes = nodes.map((node) => node.id === "root"
    ? {
        ...node,
        data: { ...node.data, layoutBorderTreatment: "none" },
      }
    : node);
  const hierarchy = buildHierarchy(configuredNodes, edges);
  const styles = buildLayoutVisualStyles(
    "root",
    hierarchy,
    "list",
    "spectrum",
    configuredNodes
  );

  assert.equal(styles.get("branch-a")?.borderColor, "transparent");
  assert.notEqual(styles.get("branch-a")?.accentColor, "transparent");
});

test("applying a palette preserves original style fields and colors hierarchy edges", () => {
  const { nodes, edges } = hierarchyFixture();
  const hierarchy = buildHierarchy(nodes, edges);
  const result = applyLayoutPalette(nodes, edges, hierarchy, "root", "matrix", "ocean");
  const rootData = result.nodes.find((node) => node.id === "root")!.data as Record<string, unknown>;
  const childData = result.nodes.find((node) => node.id === "branch-a")!.data as Record<string, unknown>;
  const firstEdgeData = result.edges[0].data as Record<string, unknown>;

  assert.equal(rootData.fillColor, "#ffffff");
  assert.equal(rootData.layoutColorScheme, "ocean");
  assert.equal(rootData.layoutTextColorVersion, LAYOUT_TEXT_COLOR_VERSION);
  assert.equal((rootData.layoutVisualStyle as { fillColor: string }).fillColor, "#243f56");
  assert.equal((childData.layoutVisualStyle as { rootId: string }).rootId, "root");
  assert.equal(firstEdgeData.layoutColorRootId, "root");
  assert.equal(typeof firstEdgeData.layoutColor, "string");
  assert.equal(firstEdgeData.layoutOriginalMarkerColor, "#123456");
  assert.notEqual((result.edges[0].markerEnd as { color?: string }).color, "#123456");
});

test("an outer List palette preserves a nested Matrix presentation", () => {
  const { nodes, edges } = hierarchyFixture();
  const matrixIds = new Set(["branch-a", "a-1", "a-1-child", "a-2"]);
  const matrixNodes = nodes.map((node) => matrixIds.has(node.id)
    ? {
        ...node,
        data: {
          ...node.data,
          ...(node.id === "branch-a" ? { layoutMode: "matrix" } : {}),
          layoutVisualStyle: {
            rootId: "branch-a",
            mode: "matrix",
            scheme: "ocean",
            depth: node.id === "branch-a" ? 0 : 1,
            branchIndex: 0,
            fillColor: "#aabbcc",
            borderColor: "#223344",
            textColor: "#112233",
            accentColor: "#223344",
            borderWidth: 0,
            borderStyle: "solid",
            fontSize: 17,
          },
        },
      }
    : node);
  const hierarchy = buildHierarchy(matrixNodes, edges);
  const result = applyLayoutPalette(matrixNodes, edges, hierarchy, "root", "list", "forest");

  for (const nodeId of matrixIds) {
    const before = matrixNodes.find((node) => node.id === nodeId)!.data as Record<string, unknown>;
    const after = result.nodes.find((node) => node.id === nodeId)!.data as Record<string, unknown>;
    assert.deepEqual(after.layoutVisualStyle, before.layoutVisualStyle);
  }
  const otherStyle = (
    result.nodes.find((node) => node.id === "branch-b")!.data as Record<string, unknown>
  ).layoutVisualStyle as { rootId: string; mode: string };
  assert.deepEqual(
    { rootId: otherStyle.rootId, mode: otherStyle.mode },
    { rootId: "root", mode: "list" }
  );
});

test("Matrix palette leaves shape borders to the user-controlled node style", () => {
  const { nodes, edges } = hierarchyFixture();
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "forest");

  assert.ok([...styles.values()].every((style) => style.borderWidth === 0));
});

test("Matrix automatic colors use branch hues with one shade per depth", () => {
  const { nodes, edges } = hierarchyFixture();
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "ocean");

  const branchAColor = styles.get("branch-a")?.fillColor;
  const branchBColor = styles.get("branch-b")?.fillColor;
  const branchAGrandchildColors = ["a-1", "a-2"].map((nodeId) => styles.get(nodeId)?.fillColor);
  const branchBGrandchildColor = styles.get("b-1")?.fillColor;
  const branchAGreatGrandchildColor = styles.get("a-1-child")?.fillColor;

  assert.notEqual(branchAColor, branchBColor);
  assert.equal(new Set(branchAGrandchildColors).size, 1);
  assert.notEqual(branchAGrandchildColors[0], branchBGrandchildColor);
  assert.notEqual(branchAColor, branchAGrandchildColors[0]);
  assert.notEqual(branchAGrandchildColors[0], branchAGreatGrandchildColor);
});

function hueFromHsl(color: string): number {
  if (color.startsWith("#")) return hexToHsv(color)!.h;
  const hue = color.match(/^hsl\(([\d.]+),/)?.[1];
  assert.ok(hue, `Expected an HSL color, received ${color}`);
  return Number(hue);
}

function clockwiseHueDistance(from: number, to: number): number {
  return ((to - from) % 360 + 360) % 360;
}

function matrixRowsFixture(
  rowCount: number,
  rootData: Record<string, unknown> = {}
): { nodes: Node[]; edges: Edge[]; rowIds: string[] } {
  const rowIds = Array.from({ length: rowCount }, (_, index) => `row-${index}`);
  const nodes: Node[] = [
    {
      id: "root",
      type: "shape",
      position: { x: 0, y: 0 },
      data: { text: "root", childOrder: rowIds, layoutMode: "matrix", ...rootData },
    },
    ...rowIds.map((id, index) => ({
      id,
      type: "shape",
      position: { x: 0, y: index * 50 },
      data: { text: id, parentId: "root", childOrder: [] },
    })),
  ];
  const edges: Edge[] = rowIds.map((id) => ({
    id: `edge-root-${id}`,
    source: "root",
    target: id,
    type: "branch",
  }));
  return { nodes, edges, rowIds };
}

test("Matrix rows flow continuously through the palette without wrapping", () => {
  const { nodes, edges, rowIds } = matrixRowsFixture(16);
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum");
  const hues = rowIds.map((id) => hueFromHsl(styles.get(id)!.fillColor));
  const steps = hues.slice(1).map((hue, index) => clockwiseHueDistance(hues[index], hue));

  assert.ok(steps.every((step) => step > 0 && step <= 32));
  assert.ok(clockwiseHueDistance(hues[0], hues.at(-1)!) > 300);
  assert.notEqual(hues[0], hues.at(-1));
});

test("Gentle Matrix row colors stay within one analogous hue range", () => {
  const { nodes, edges, rowIds } = matrixRowsFixture(12, {
    matrixRowColorPattern: "gentle",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", nodes);
  const hues = rowIds.map((id) => hueFromHsl(styles.get(id)!.fillColor));
  const totalTravel = clockwiseHueDistance(hues[0], hues.at(-1)!);
  const steps = hues.slice(1).map((hue, index) => clockwiseHueDistance(hues[index], hue));

  assert.ok(totalTravel > 0 && totalTravel <= 56);
  assert.ok(steps.every((step) => step > 0 && step < 8));
});

test("Two-color Matrix rows blend between the selected endpoints", () => {
  const { nodes, edges, rowIds } = matrixRowsFixture(5, {
    matrixRowColorPattern: "duotone",
    layoutStartColor: "#ff0000",
    matrixRowEndColor: "#0000ff",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", nodes);
  const hues = rowIds.map((id) => hueFromHsl(styles.get(id)!.fillColor));

  assert.deepEqual(hues, [0, 330, 300, 270, 240]);
});

test("Alternating Matrix rows repeat exactly two selected hues", () => {
  const { nodes, edges, rowIds } = matrixRowsFixture(6, {
    matrixRowColorPattern: "alternating",
    layoutStartColor: "#ff0000",
    matrixRowEndColor: "#0000ff",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", nodes);
  const hues = rowIds.map((id) => hueFromHsl(styles.get(id)!.fillColor));

  assert.deepEqual(hues, [0, 240, 0, 240, 0, 240]);
});

test("Alternating Matrix rows preserve metallic endpoints on their matching rows", () => {
  const { nodes, edges, rowIds } = matrixRowsFixture(6, {
    matrixRowColorPattern: "alternating",
    layoutStartColor: "#ff0000",
    matrixRowEndColor: "#d4af37",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", nodes);

  assert.deepEqual(
    rowIds.map((id) => styles.get(id)!.surfaceEffect),
    [undefined, "metallic", undefined, "metallic", undefined, "metallic"]
  );
  assert.deepEqual(
    rowIds.map((id) => styles.get(id)!.surfaceEffectStrength),
    [undefined, 72, undefined, 72, undefined, 72]
  );
});

test("Two-color Matrix rows blend metallic intensity between endpoint materials", () => {
  const { nodes, edges, rowIds } = matrixRowsFixture(5, {
    matrixRowColorPattern: "duotone",
    layoutStartColor: "#ff0000",
    matrixRowEndColor: "#d4af37",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", nodes);

  assert.deepEqual(
    rowIds.map((id) => styles.get(id)!.surfaceEffectStrength),
    [undefined, 18, 36, 54, 72]
  );
});

test("Metallic Matrix start colors carry their surface through flowing row hues", () => {
  const { nodes, edges, rowIds } = matrixRowsFixture(4, {
    matrixRowColorPattern: "gentle",
    layoutStartColor: "#c0c0c0",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", nodes);

  assert.deepEqual(
    rowIds.map((id) => styles.get(id)!.surfaceEffect),
    ["metallic", "metallic", "metallic", "metallic"]
  );
  assert.equal(styles.get("root")!.surfaceEffect, undefined);
});

test("Curated Matrix rows use and repeat the selected palette swatches", () => {
  const scheme = RADIAL_COLOR_SCHEMES[0];
  const { nodes, edges, rowIds } = matrixRowsFixture(scheme.hues.length + 2, {
    matrixRowColorPattern: "curated",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", scheme.id, nodes);
  const hues = rowIds.map((id) => hueFromHsl(styles.get(id)!.fillColor));

  assert.deepEqual(hues.slice(0, scheme.hues.length), scheme.hues);
  assert.deepEqual(hues.slice(scheme.hues.length), scheme.hues.slice(0, 2));
});

test("Sectioned Palette holds one hue across each neighboring branch group", () => {
  const { nodes, edges, rowIds } = matrixRowsFixture(8, {
    layoutColorPattern: "sectioned",
    layoutStartColor: "#ff0000",
    layoutEndColor: "#0000ff",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const styles = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", nodes);
  const hues = rowIds.map((id) => hueFromHsl(styles.get(id)!.fillColor));

  assert.deepEqual(hues, [0, 0, 320, 320, 280, 280, 240, 240]);
});

test("every node-based layout supports the same branch color patterns", () => {
  const modes: LayoutMode[] = [
    "freeForm",
    "fromParentFreeForm",
    "mindMap",
    "horizontal",
    "vertical",
    "list",
    "topDown",
    "linear",
    "matrix",
  ];

  for (const mode of modes) {
    const { nodes, edges } = hierarchyFixture();
    const configuredNodes = nodes.map((node) => node.id === "root"
      ? {
          ...node,
          data: {
            ...node.data,
            layoutMode: mode,
            layoutColorPattern: "alternating",
            layoutStartColor: "#ff0000",
            layoutEndColor: "#0000ff",
            layoutBorderTreatment: "none",
            layoutBorderStyle: "dotted",
          },
        }
      : node);
    const hierarchy = buildHierarchy(configuredNodes, edges);
    const styles = buildLayoutVisualStyles(
      "root",
      hierarchy,
      mode,
      "spectrum",
      configuredNodes
    );

    assert.equal(supportsAutomaticLayoutColors(mode), true);
    assert.equal(hueFromHsl(styles.get("branch-a")!.fillColor), 0);
    assert.equal(hueFromHsl(styles.get("branch-b")!.fillColor), 240);
    for (const style of styles.values()) {
      assert.equal(style.borderColor, "transparent", `${mode} should support borderless`);
      assert.equal(style.borderStyle, "dotted", `${mode} should support dotted borders`);
    }
  }
});

test("Radial uses the same Sectioned Palette branch anchors", () => {
  const scheme = RADIAL_COLOR_SCHEMES[0];
  const hues = Array.from({ length: 8 }, (_, branchIndex) => hueFromHsl(
    layoutBranchAnchorColor(
      scheme,
      branchIndex,
      8,
      "#ff0000",
      "sectioned",
      "#0000ff",
      scheme.lightness
    )
  ));

  assert.deepEqual(hues, [0, 0, 320, 320, 280, 280, 240, 240]);
});

test("short Matrix palettes stop before neighboring rows make a large hue jump", () => {
  for (const scheme of RADIAL_COLOR_SCHEMES) {
    const first = hueFromHsl(matrixRowAnchorColor(scheme, 0, 3));
    const second = hueFromHsl(matrixRowAnchorColor(scheme, 1, 3));
    const third = hueFromHsl(matrixRowAnchorColor(scheme, 2, 3));
    const direction = Math.sign(scheme.matrixHueRange[1] - scheme.matrixHueRange[0]);
    const distance = (from: number, to: number) => direction >= 0
      ? clockwiseHueDistance(from, to)
      : clockwiseHueDistance(to, from);

    assert.ok(distance(first, second) <= 32, `${scheme.label} row 1 to 2 should flow`);
    assert.ok(distance(second, third) <= 32, `${scheme.label} row 2 to 3 should flow`);
  }
});

test("a custom Matrix start color rotates the row flow and persists on the root", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0] = {
    ...nodes[0],
    data: {
      ...nodes[0].data,
      layoutMode: "matrix",
      layoutStartColor: "#3b82f6",
    },
  };
  const hierarchy = buildHierarchy(nodes, edges);
  const styled = applyLayoutPalette(nodes, edges, hierarchy, "root", "matrix", "spectrum");
  const rootData = styled.nodes.find((node) => node.id === "root")!.data as Record<string, unknown>;
  const rootStyle = rootData.layoutVisualStyle as { fillGradient?: string; textColor: string };
  const firstRowStyle = (
    styled.nodes.find((node) => node.id === "branch-a")!.data as Record<string, unknown>
  ).layoutVisualStyle as { fillColor: string; textColor: string };
  const firstHue = hueFromHsl(firstRowStyle.fillColor);

  assert.equal(rootData.layoutStartColor, "#3b82f6");
  assert.match(rootStyle.fillGradient ?? "", /^linear-gradient\(100deg,/);
  assert.equal(rootStyle.textColor, "#ffffff");
  assert.ok(firstHue >= 216 && firstHue <= 218);
  assert.equal(firstRowStyle.fillColor, "#3b82f6");
  assert.equal(firstRowStyle.textColor, "#ffffff");
});

test("neutral Matrix start colors remain neutral while descendants lighten", () => {
  const scheme = RADIAL_COLOR_SCHEMES[0];
  const anchor = matrixRowAnchorColor(scheme, 0, 4, "#808080");
  const parent = radialSectorColors(scheme, 0, 1, 0, 1, anchor);
  const child = radialSectorColors(scheme, 0, 2, 0, 1, anchor);

  assert.equal(parent.fill, "#808080");
  assert.match(child.fill, /^hsl\([\d.]+, 0\.0%, 54\.2%\)$/);
  assert.equal(parent.text, "#020617");
  assert.equal(child.text, "#020617");
});

function colorChannels(color: string): [number, number, number] {
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    return [0, 2, 4].map((offset) => (
      Number.parseInt(hex[1].slice(offset, offset + 2), 16) / 255
    )) as [number, number, number];
  }
  const hsl = color.match(/^hsl\(([\d.]+),\s*([\d.]+)%,\s*([\d.]+)%\)$/);
  assert.ok(hsl, `Expected a hex or HSL color, received ${color}`);
  const hue = Number(hsl[1]) / 60;
  const saturation = Number(hsl[2]) / 100;
  const lightness = Number(hsl[3]) / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const secondary = chroma * (1 - Math.abs((hue % 2) - 1));
  const [red, green, blue] = hue < 1 ? [chroma, secondary, 0]
    : hue < 2 ? [secondary, chroma, 0]
      : hue < 3 ? [0, chroma, secondary]
        : hue < 4 ? [0, secondary, chroma]
          : hue < 5 ? [secondary, 0, chroma]
            : [chroma, 0, secondary];
  const match = lightness - chroma / 2;
  return [red + match, green + match, blue + match];
}

function colorLuminance(color: string): number {
  const channels = colorChannels(color).map((channel) => (
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  ));
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function colorContrast(first: string, second: string): number {
  const luminances = [colorLuminance(first), colorLuminance(second)].sort((a, b) => b - a);
  return (luminances[0] + 0.05) / (luminances[1] + 0.05);
}

test("Matrix rows keep one readable dark text color across every palette and depth", () => {
  for (const pattern of ["flow", "gentle", "duotone", "alternating", "curated", "sectioned"] as const) {
    for (const scheme of RADIAL_COLOR_SCHEMES) {
      for (let branchIndex = 0; branchIndex < 16; branchIndex += 1) {
        const anchor = matrixRowAnchorColor(scheme, branchIndex, 16, undefined, pattern);
        for (let depth = 1; depth <= 12; depth += 1) {
          const colors = radialSectorColors(scheme, branchIndex, depth, 0, 1, anchor);
          assert.equal(
            colors.text,
            "#020617",
            `${scheme.label} ${pattern} row ${branchIndex} depth ${depth} should use dark text`
          );
          assert.ok(
            colorContrast(colors.fill, colors.text) >= 4.5,
            `${scheme.label} ${pattern} row ${branchIndex} depth ${depth} needs readable dark text`
          );
        }
      }
    }
  }
});

test("automatic palette fills keep readable text through deep hierarchies", () => {
  for (const scheme of RADIAL_COLOR_SCHEMES) {
    assert.ok(scheme.saturation <= 50, `${scheme.label} should stay below highlighter saturation`);
    for (let branchIndex = 0; branchIndex < scheme.hues.length; branchIndex += 1) {
      for (let depth = 1; depth <= 12; depth += 1) {
        const colors = radialSectorColors(scheme, branchIndex, depth, 0, 1);
        assert.ok(
          colorContrast(colors.fill, colors.text) >= 4.5,
          `${scheme.label} branch ${branchIndex} depth ${depth} needs readable text`
        );
        assert.ok(
          colorContrast(colors.fillEnd, colors.text) >= 4.5,
          `${scheme.label} gradient branch ${branchIndex} depth ${depth} needs readable text`
        );
      }
    }
  }
});

test("manual surface overrides survive palette changes and can be reset", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[2] = {
    ...nodes[2],
    data: {
      ...nodes[2].data,
      layoutAutoFill: false,
      layoutAutoText: false,
      layoutAutoTypography: false,
    },
  };
  const hierarchy = buildHierarchy(nodes, edges);
  const preserved = applyLayoutPalette(nodes, edges, hierarchy, "root", "list", "forest");
  const preservedData = preserved.nodes[2].data as Record<string, unknown>;
  assert.equal(preservedData.layoutAutoFill, false);
  assert.equal(preservedData.layoutAutoText, false);
  assert.equal(preservedData.layoutAutoTypography, false);

  const reset = applyLayoutPalette(
    preserved.nodes,
    preserved.edges,
    hierarchy,
    "root",
    "list",
    "forest",
    { resetOverrides: true }
  );
  const resetData = reset.nodes[2].data as Record<string, unknown>;
  assert.equal(resetData.layoutAutoFill, undefined);
  assert.equal(resetData.layoutAutoText, undefined);
  assert.equal(resetData.layoutAutoTypography, false);
});

test("a chart border setting reclaims descendant borders without resetting fill or text", () => {
  const { nodes, edges } = hierarchyFixture();
  const overriddenNodes = nodes.map((node) => ["branch-a", "a-1", "a-1-child"].includes(node.id)
    ? {
        ...node,
        data: {
          ...node.data,
          layoutAutoBorder: false,
          layoutAutoFill: false,
          layoutAutoText: false,
        },
      }
    : node);
  const hierarchy = buildHierarchy(overriddenNodes, edges);
  const styled = applyLayoutPalette(
    overriddenNodes,
    edges,
    hierarchy,
    "root",
    "list",
    "forest",
    { resetBorderOverrides: true }
  );

  for (const nodeId of ["branch-a", "a-1", "a-1-child"]) {
    const data = styled.nodes.find((node) => node.id === nodeId)!.data as Record<string, unknown>;
    assert.equal(data.layoutAutoBorder, undefined, `${nodeId} should return to automatic borders`);
    assert.equal(data.layoutAutoFill, false, `${nodeId} fill should remain manual`);
    assert.equal(data.layoutAutoText, false, `${nodeId} text should remain manual`);
  }
});

test("a manual parent fill anchors one automatic shade per descendant depth", () => {
  const { nodes, edges } = hierarchyFixture();
  const branchIndex = nodes.findIndex((node) => node.id === "branch-a");
  nodes[branchIndex] = {
    ...nodes[branchIndex],
    data: {
      ...nodes[branchIndex].data,
      fillColor: "#fef3c7",
      layoutAutoFill: false,
    },
  };
  const hierarchy = buildHierarchy(nodes, edges);
  const styled = applyLayoutPalette(nodes, edges, hierarchy, "root", "matrix", "ocean");
  const styleFor = (nodeId: string) => (
    styled.nodes.find((node) => node.id === nodeId)!.data as Record<string, unknown>
  ).layoutVisualStyle as { fillColor: string };
  const lightness = (color: string) => Number(color.match(/,\s*([\d.]+)%\)$/)?.[1]);

  const firstChild = styleFor("a-1").fillColor;
  const sibling = styleFor("a-2").fillColor;
  const grandchild = styleFor("a-1-child").fillColor;

  assert.equal(firstChild, sibling);
  assert.ok(lightness(firstChild) > 89);
  assert.ok(lightness(grandchild) > lightness(firstChild));
  assert.equal((styled.nodes[branchIndex].data as Record<string, unknown>).layoutAutoFill, false);
  assert.equal((styled.nodes[branchIndex].data as Record<string, unknown>).fillColor, "#fef3c7");
});

test("resetting descendant fills keeps the selected parent and unrelated branches manual", () => {
  const { nodes, edges } = hierarchyFixture();
  const manualNodeIds = new Set(["branch-a", "a-1", "a-1-child", "branch-b"]);
  const overriddenNodes = nodes.map((node) => manualNodeIds.has(node.id)
    ? {
        ...node,
        data: {
          ...node.data,
          fillColor: "#fef3c7",
          layoutAutoFill: false,
        },
      }
    : node);
  const hierarchy = buildHierarchy(overriddenNodes, edges);
  const reset = resetDescendantLayoutFillOverrides(overriddenNodes, hierarchy, "branch-a");
  const dataFor = (nodeId: string) => (
    reset.nodes.find((node) => node.id === nodeId)!.data as Record<string, unknown>
  );

  assert.deepEqual(reset.resetNodeIds, ["a-1", "a-1-child"]);
  assert.equal(dataFor("branch-a").layoutAutoFill, false);
  assert.equal(dataFor("a-1").layoutAutoFill, undefined);
  assert.equal(dataFor("a-1-child").layoutAutoFill, undefined);
  assert.equal(dataFor("branch-b").layoutAutoFill, false);
  assert.equal(dataFor("a-1").fillColor, "#fef3c7");

  const styled = applyLayoutPalette(reset.nodes, edges, hierarchy, "root", "matrix", "ocean");
  const styleFor = (nodeId: string) => (
    styled.nodes.find((node) => node.id === nodeId)!.data as Record<string, unknown>
  ).layoutVisualStyle as { fillColor: string };
  assert.notEqual(styleFor("a-1").fillColor, styleFor("branch-a").fillColor);
  assert.notEqual(styleFor("a-1-child").fillColor, styleFor("a-1").fillColor);
});

test("Free Form keeps automatic colors without moving the diagram", () => {
  const { nodes, edges } = hierarchyFixture();
  const hierarchy = buildHierarchy(nodes, edges);
  const styled = applyLayoutPalette(nodes, edges, hierarchy, "root", "horizontal", "lotus");
  const freeForm = applyLayoutPalette(styled.nodes, styled.edges, hierarchy, "root", "freeForm", "lotus");
  const childData = freeForm.nodes[1].data as Record<string, unknown>;
  const edgeData = freeForm.edges[0].data as Record<string, unknown>;
  const childStyle = childData.layoutVisualStyle as { mode: string; fillColor: string };

  assert.equal(childStyle.mode, "freeForm");
  assert.match(childStyle.fillColor, /^hsl\(/);
  assert.equal(childData.fillColor, "#ffffff");
  assert.equal(typeof edgeData.layoutColor, "string");
  assert.equal(edgeData.layoutColorRootId, "root");
  assert.equal(edgeData.layoutOriginalMarkerColor, "#123456");
  assert.deepEqual(
    freeForm.nodes.map((node) => node.position),
    nodes.map((node) => node.position)
  );
});


test("custom alternating shades retain exact RGB values, including same-hue pairs", () => {
  const scheme = RADIAL_COLOR_SCHEMES[0];
  for (const [first, second] of [["#ffbfbf", "#ff5959"], ["#dfbfff", "#8000ff"], ["#ffffff", "#000000"]]) {
    for (const i of [0, 1, 2, 3]) {
      const expected = i % 2 ? second : first;
      const anchor = layoutBranchAnchorColor(scheme, i, 4, first, "alternating", second);
      assert.equal(anchor, expected);
      assert.equal(radialSectorColors(scheme, i, 1, 0, 1, anchor).fill, expected);
    }
  }
});

test("each selected purple shade survives every automatic pattern at the first branch", () => {
  for (const color of ["#f2e6ff", "#dfbfff", "#8000ff", "#1c0038"]) {
    for (const pattern of ["flow", "gentle", "curated", "alternating", "duotone", "sectioned"] as const) {
      const scheme = RADIAL_COLOR_SCHEMES[0];
      const anchor = layoutBranchAnchorColor(scheme, 0, 6, color, pattern, "#ff0000");
      assert.equal(radialSectorColors(scheme, 0, 1, 0, 1, anchor).fill, color);
    }
  }
});


test("manual chart root fill leaves alternating children and descendants unchanged", () => {
  for (const mode of ["matrix", "list", "mindMap", "horizontal", "vertical", "topDown", "linear"] as const) {
    const { nodes, edges } = hierarchyFixture();
    Object.assign(nodes[0].data, { layoutMode: mode, layoutColorPattern: "alternating",
      layoutStartColor: "#8cffff", layoutEndColor: "#8cc6ff" });
    const hierarchy = buildHierarchy(nodes, edges);
    const before = buildLayoutVisualStyles("root", hierarchy, mode, "spectrum", nodes);
    for (const fillColor of ["#8000ff", "#ffffff", "#000000"]) {
      const changed = nodes.map(n => n.id === "root" ? {...n, data: {...n.data, fillColor, layoutAutoFill: false}} : n);
      const after = buildLayoutVisualStyles("root", hierarchy, mode, "spectrum", JSON.parse(JSON.stringify(changed)));
      assert.equal(after.get("root")!.fillColor, fillColor);
      assert.equal(after.get("root")!.fillGradient, undefined);
      for (const node of nodes.slice(1)) assert.deepEqual(after.get(node.id), before.get(node.id), `${mode}: ${node.id}`);
    }
  }
});


test("automatic root gradient preserves pastel shades instead of forcing dark colors", () => {
  const {nodes, edges} = hierarchyFixture();
  Object.assign(nodes[0].data, {layoutMode: "matrix", layoutColorPattern: "alternating",
    layoutStartColor: "#ffbfff", layoutEndColor: "#bfbfff"});
  const styles = buildLayoutVisualStyles("root", buildHierarchy(nodes, edges), "matrix", "spectrum", nodes);
  assert.match(styles.get("root")!.fillGradient!, /87\.5%/);
  assert.equal(styles.get("root")!.textColor, "#020617");
  assert.equal(styles.get("branch-a")!.fillColor, "#ffbfff");
  assert.equal(styles.get("branch-b")!.fillColor, "#bfbfff");
});

test("Matrix column shading preserves pale and vivid selected tones at every depth", () => {
  for (const [color, lightness] of [["#e6ffff", 95.1], ["#ffbfff", 87.5], ["#800080", 25.1], ["#808080", 50.2]] as const) {
    const {nodes, edges} = hierarchyFixture();
    Object.assign(nodes[0].data, {layoutMode: "matrix", layoutColorPattern: "alternating", layoutStartColor: color, layoutEndColor: color});
    const styles = buildLayoutVisualStyles("root", buildHierarchy(nodes, edges), "matrix", "spectrum", nodes);
    assert.equal(styles.get("branch-a")!.fillColor, color);
    let previous: number = lightness;
    for (const id of ["a-1", "a-1-child"]) {
      const fill = styles.get(id)!.fillColor;
      const match = fill.match(/^hsl\([\d.]+, ([\d.]+)%, ([\d.]+)%\)$/)!;
      const next = Number(match[2]);
      assert.ok(next >= previous, `${color}: ${id} must not abruptly darken`);
      assert.ok(next - previous < 5, `${color}: ${id} fades gradually`);
      assert.equal(Number(match[1]), color === "#808080" ? 0 : 100, "keep the selected saturation");
      previous = next;
    }
  }
});

test("Single color keeps the exact chosen fill from the Matrix header through every depth", () => {
  assert.equal(layoutColorPattern("single"), "single");
  for (const color of ["#e6ffff", "#1c0038", "#000000", "#d4af37"]) {
    const { nodes, edges } = hierarchyFixture();
    Object.assign(nodes[0].data, {
      layoutMode: "matrix", layoutColorPattern: "single", layoutStartColor: color,
      layoutEndColor: "#ff0000",
    });
    const hierarchy = buildHierarchy(nodes, edges);
    const result = applyLayoutPalette(nodes, edges, hierarchy, "root", "matrix", "spectrum");
    for (const node of result.nodes) {
      const style = node.data.layoutVisualStyle as LayoutVisualStyle;
      assert.equal(style.fillColor, color, `${node.id} must keep the exact shade`);
      assert.equal(resolveFillColor(node.data), color);
      assert.equal(resolveLayoutFillGradient(node.data), undefined);
      assert.ok(colorContrast(style.fillColor, style.textColor) >= 4.5);
      assert.equal(style.surfaceEffect, color === "#d4af37" ? "metallic" : undefined);
    }
  }
});

test("Single color without a custom shade uses one palette default at every depth", () => {
  for (const scheme of RADIAL_COLOR_SCHEMES) {
    const { nodes, edges } = hierarchyFixture();
    Object.assign(nodes[0].data, { layoutMode: "matrix", layoutColorPattern: "single" });
    const styles = buildLayoutVisualStyles("root", buildHierarchy(nodes, edges), "matrix", scheme.id, nodes);
    const defaultShade = layoutBranchAnchorColor(scheme, 0, 2, undefined, "flow");
    assert.ok([...styles.values()].every((style) => style.fillColor === defaultShade));
    assert.equal(styles.get("root")!.fillGradient, undefined);
  }
});

test("Single color on a Matrix branch leaves other branches and geometry unchanged", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  const hierarchy = buildHierarchy(nodes, edges);
  const initial = applyLayoutPalette(nodes, edges, hierarchy, "root", "matrix", "spectrum");
  const result = applyScopedLayoutPalette(initial.nodes, initial.edges, hierarchy, "branch-a", {
    layoutColorPattern: "single", layoutStartColor: "#bfbfff",
  })!;
  for (const node of result.nodes) {
    const before = initial.nodes.find((candidate) => candidate.id === node.id)!;
    if (["branch-a", "a-1", "a-1-child", "a-2"].includes(node.id)) {
      assert.equal(resolveFillColor(node.data), "#bfbfff");
      assert.equal(resolveLayoutFillGradient(node.data), undefined);
      assert.deepEqual(node.position, before.position);
      assert.deepEqual(node.style, before.style);
      assert.equal((node.data.layoutVisualStyle as LayoutVisualStyle).depth,
        (before.data.layoutVisualStyle as LayoutVisualStyle).depth);
      assert.equal((node.data.layoutVisualStyle as LayoutVisualStyle).fontSize,
        (before.data.layoutVisualStyle as LayoutVisualStyle).fontSize);
    } else {
      assert.deepEqual(node, before);
    }
  }
  assert.equal(result.nodes.find((node) => node.id === "branch-a")!.data.layoutPaletteScope, true);
});

test("choosing Single color replaces manual fills and nested palettes without resetting text or borders", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  for (const node of nodes) {
    Object.assign(node.data, {
      layoutAutoFill: false, layoutAutoBorder: false, layoutAutoText: false,
      layoutAutoTypography: false, fillColor: "#ffffff", borderColor: "#123456",
      borderWidth: 3, textColor: "#654321", fontSize: 23,
      richText: "<p>Unchanged content</p>",
    });
    node.style = { width: 320, height: 100 };
  }
  Object.assign(nodes.find((node) => node.id === "a-1")!.data, {
    layoutPaletteScope: true, layoutColorScheme: "forest",
    layoutColorPattern: "alternating", layoutStartColor: "#ff0000", layoutEndColor: "#0000ff",
  });
  const before = JSON.parse(JSON.stringify(nodes)) as Node[];
  const result = applyScopedLayoutPalette(nodes, edges, buildHierarchy(nodes, edges), "root", {
    layoutColorPattern: "single", layoutStartColor: "#e6ffff",
  })!;
  for (const node of result.nodes) {
    const original = before.find((candidate) => candidate.id === node.id)!;
    assert.equal(node.data.layoutAutoFill, undefined);
    assert.equal(node.data.layoutPaletteScope, undefined);
    assert.equal(resolveFillColor(node.data), "#e6ffff");
    assert.equal(resolveLayoutFillGradient(node.data), undefined);
    for (const field of ["layoutAutoBorder", "layoutAutoText", "layoutAutoTypography",
      "borderColor", "borderWidth", "textColor", "fontSize", "richText"]) {
      assert.deepEqual(node.data[field], original.data[field], `${node.id}: ${field}`);
    }
    assert.deepEqual(node.position, original.position);
    assert.deepEqual(node.style, original.style);
  }
  assert.deepEqual(nodes, before, "applying a palette must not mutate the original board");
});

test("changing a Single color shade reclaims later fill exceptions and survives a saved-board reload", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  const hierarchy = buildHierarchy(nodes, edges);
  const initial = applyScopedLayoutPalette(nodes, edges, hierarchy, "root", {
    layoutColorPattern: "single", layoutStartColor: "#bfbfff",
  })!;
  const withException = initial.nodes.map((node) => node.id === "a-1" ? {
    ...node, data: { ...node.data, layoutAutoFill: false, fillColor: "#ff0000",
      layoutPaletteScope: true, layoutColorPattern: "flow" },
  } : node);
  const recolored = applyScopedLayoutPalette(withException, initial.edges, hierarchy, "root", {
    layoutStartColor: "#8cffff",
  })!;
  for (const node of recolored.nodes) assert.equal(resolveFillColor(node.data), "#8cffff");
  assert.equal(recolored.nodes.find((node) => node.id === "a-1")!.data.layoutPaletteScope, undefined);
  const saved = JSON.parse(JSON.stringify(recolored.nodes)) as Node[];
  const reloaded = applyLayoutPalette(saved, recolored.edges, buildHierarchy(saved, recolored.edges),
    "root", "matrix", "spectrum");
  for (const node of reloaded.nodes) {
    assert.equal(resolveFillColor(node.data), "#8cffff");
    assert.equal(resolveLayoutFillGradient(node.data), undefined);
  }
});

test("changing the palette in Single color updates its default shade without reviving fill exceptions", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  const hierarchy = buildHierarchy(nodes, edges);
  const initial = applyScopedLayoutPalette(nodes, edges, hierarchy, "root", { layoutColorPattern: "single" })!;
  const withException = initial.nodes.map((node) => node.id === "branch-b" ? {
    ...node, data: { ...node.data, layoutAutoFill: false, fillColor: "#ff0000" },
  } : node);
  const changed = applyScopedLayoutPalette(withException, initial.edges, hierarchy, "root", {
    layoutColorScheme: "forest",
  })!;
  const forest = RADIAL_COLOR_SCHEMES.find((scheme) => scheme.id === "forest")!;
  const expected = layoutBranchAnchorColor(forest, 0, 2, undefined, "flow");
  for (const node of changed.nodes) assert.equal(resolveFillColor(node.data), expected);
  assert.notEqual(resolveFillColor(changed.nodes[0].data), resolveFillColor(initial.nodes[0].data));
});

test("switching Single color back to Flow restores row variation and column fading", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  const hierarchy = buildHierarchy(nodes, edges);
  const single = applyScopedLayoutPalette(nodes, edges, hierarchy, "root", {
    layoutColorPattern: "single", layoutStartColor: "#ffbfff",
  })!;
  const result = applyScopedLayoutPalette(single.nodes, single.edges, hierarchy, "root", {
    layoutColorPattern: "flow",
  })!;
  const dataFor = (id: string) => result.nodes.find((node) => node.id === id)!.data;
  assert.equal(resolveFillColor(dataFor("branch-a")), "#ffbfff");
  assert.notEqual(resolveFillColor(dataFor("branch-a")), resolveFillColor(dataFor("branch-b")));
  assert.notEqual(resolveFillColor(dataFor("branch-a")), resolveFillColor(dataFor("a-1")));
  assert.notEqual(resolveFillColor(dataFor("a-1")), resolveFillColor(dataFor("a-1-child")));
  assert.match(resolveLayoutFillGradient(dataFor("root"))!, /^linear-gradient/);
});

test("Matrix cell-only fills leave parents, descendants, siblings, and their typography unchanged", () => {
  for (const targetId of ["branch-a", "a-1", "a-1-child"]) {
    const { nodes, edges } = hierarchyFixture();
    nodes[0].data.layoutMode = "matrix";
    const hierarchy = buildHierarchy(nodes, edges);
    const before = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", nodes);
    const changed = nodes.map((node) => node.id === targetId ? { ...node, data: {
      ...node.data, ...layoutFillScopePatch(node.data, "cell"),
      layoutAutoFill: false, fillColor: "#000000", fillOpacity: 1,
    } } : node);
    const after = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", changed);
    assert.equal(after.get(targetId)!.fillColor, "#000000");
    assert.equal(after.get(targetId)!.textColor, "#ffffff");
    for (const node of nodes.filter((node) => node.id !== targetId)) {
      assert.deepEqual(after.get(node.id), before.get(node.id), `${targetId} must not restyle ${node.id}`);
    }
    assert.deepEqual(changed.map((node) => node.position), nodes.map((node) => node.position));
  }
});

test("a cell-only child passes an earlier manual ancestor shade through to its own children", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  Object.assign(nodes.find((node) => node.id === "branch-a")!.data, {
    layoutAutoFill: false, fillColor: "#fef3c7",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const before = buildLayoutVisualStyles("root", hierarchy, "matrix", "forest", nodes);
  const changed = nodes.map((node) => node.id === "a-1" ? { ...node, data: {
    ...node.data, ...layoutFillScopePatch(node.data, "cell"),
    layoutAutoFill: false, fillColor: "#0000ff",
  } } : node);
  const after = buildLayoutVisualStyles("root", hierarchy, "matrix", "forest", changed);
  assert.equal(after.get("a-1")!.fillColor, "#0000ff");
  for (const node of nodes.filter((node) => node.id !== "a-1")) {
    assert.deepEqual(after.get(node.id), before.get(node.id), node.id);
  }
});

test("changing an existing manual parent to cell-only keeps its previous descendant colors", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  const originalParent = nodes.find((node) => node.id === "branch-a")!;
  Object.assign(originalParent.data, { layoutAutoFill: false, fillColor: "#000000" });
  const hierarchy = buildHierarchy(nodes, edges);
  const before = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", nodes);
  const scopePatch = layoutFillScopePatch(originalParent.data, "cell");
  assert.deepEqual(scopePatch, { layoutFillScope: "cell", layoutDescendantFillColor: "#000000" });
  const cellOnly = nodes.map((node) => node.id === originalParent.id
    ? { ...node, data: { ...node.data, ...scopePatch } } : node);
  const selectedScope = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", cellOnly);
  for (const node of nodes.filter((node) => node.id !== originalParent.id)) {
    assert.deepEqual(selectedScope.get(node.id), before.get(node.id), `scope switch: ${node.id}`);
  }
  for (const fillColor of ["#ffffff", "#8cffff", "#8000ff"]) {
    const recolored = cellOnly.map((node) => node.id === originalParent.id ? {
      ...node, data: { ...node.data, ...layoutFillScopePatch(node.data, "cell"), fillColor },
    } : node);
    const after = buildLayoutVisualStyles("root", hierarchy, "matrix", "spectrum", recolored);
    assert.equal(after.get(originalParent.id)!.fillColor, fillColor);
    assert.equal(recolored.find((node) => node.id === originalParent.id)!.data.layoutDescendantFillColor, "#000000");
    for (const node of nodes.filter((node) => node.id !== originalParent.id)) {
      assert.deepEqual(after.get(node.id), before.get(node.id), `${fillColor}: ${node.id}`);
    }
  }
});

test("cell-only fills and frozen descendant shades survive a saved-board reload", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  const parent = nodes.find((node) => node.id === "branch-a")!;
  Object.assign(parent.data, { layoutAutoFill: false, fillColor: "#fef3c7" });
  Object.assign(parent.data, layoutFillScopePatch(parent.data, "cell"), { fillColor: "#000000" });
  const hierarchy = buildHierarchy(nodes, edges);
  const before = applyLayoutPalette(nodes, edges, hierarchy, "root", "matrix", "ocean");
  const saved = JSON.parse(JSON.stringify(before.nodes)) as Node[];
  const after = applyLayoutPalette(saved, before.edges, buildHierarchy(saved, before.edges), "root", "matrix", "ocean");
  for (const node of after.nodes) {
    assert.deepEqual(node.data.layoutVisualStyle,
      before.nodes.find((candidate) => candidate.id === node.id)!.data.layoutVisualStyle, node.id);
  }
  assert.equal(after.nodes.find((node) => node.id === parent.id)!.data.layoutDescendantFillColor, "#fef3c7");
});

test("switching a local fill back to branch coloring applies its current shade to descendants", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  const parent = nodes.find((node) => node.id === "branch-a")!;
  Object.assign(parent.data, {
    layoutAutoFill: false, fillColor: "#0000ff", layoutFillScope: "cell",
    layoutDescendantFillColor: "#ff0000",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const before = buildLayoutVisualStyles("root", hierarchy, "matrix", "ocean", nodes);
  const patch = layoutFillScopePatch(parent.data, "branch");
  assert.deepEqual(patch, { layoutFillScope: "branch", layoutDescendantFillColor: undefined });
  const branchNodes = nodes.map((node) => node.id === parent.id ? { ...node, data: { ...node.data, ...patch } } : node);
  const after = buildLayoutVisualStyles("root", hierarchy, "matrix", "ocean", branchNodes);
  assert.equal(after.get(parent.id)!.fillColor, "#0000ff");
  for (const id of ["a-1", "a-1-child", "a-2"]) {
    assert.notEqual(after.get(id)!.fillColor, before.get(id)!.fillColor);
    assert.equal(hueFromHsl(after.get(id)!.fillColor), 240);
  }
  for (const id of ["root", "branch-b", "b-1"]) {
    assert.equal(after.get(id)!.fillColor, before.get(id)!.fillColor);
  }
});

test("clearing only a local cell override keeps its saved descendant shade until reset", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  Object.assign(nodes.find((node) => node.id === "branch-a")!.data, {
    layoutAutoFill: false, fillColor: "#fef3c7", layoutFillScope: "cell",
    layoutDescendantFillColor: "#000000",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const before = buildLayoutVisualStyles("root", hierarchy, "matrix", "ocean", nodes);
  const cleared = nodes.map((node) => node.id === "branch-a"
    ? { ...node, data: { ...node.data, layoutAutoFill: undefined, fillColor: undefined } } : node);
  const after = buildLayoutVisualStyles("root", hierarchy, "matrix", "ocean", cleared);
  assert.notEqual(after.get("branch-a")!.fillColor, before.get("branch-a")!.fillColor);
  for (const node of nodes.filter((node) => node.id !== "branch-a")) {
    assert.deepEqual(after.get(node.id), before.get(node.id), node.id);
  }
  const reset = resetDescendantLayoutFillOverrides(cleared, hierarchy, "root");
  assert.deepEqual(reset.resetNodeIds, ["branch-a"]);
  assert.equal(reset.nodes.find((node) => node.id === "branch-a")!.data.layoutDescendantFillColor, undefined);
  const resetStyles = buildLayoutVisualStyles("root", hierarchy, "matrix", "ocean", reset.nodes);
  assert.notEqual(resetStyles.get("a-1")!.fillColor, before.get("a-1")!.fillColor);
});

test("explicit automatic palette resets remove frozen descendant colors", () => {
  const { nodes, edges } = hierarchyFixture();
  nodes[0].data.layoutMode = "matrix";
  Object.assign(nodes.find((node) => node.id === "branch-a")!.data, {
    layoutAutoFill: false, fillColor: "#000000", layoutFillScope: "cell",
    layoutDescendantFillColor: "#fef3c7",
  });
  const hierarchy = buildHierarchy(nodes, edges);
  const single = applyScopedLayoutPalette(nodes, edges, hierarchy, "root", {
    layoutColorPattern: "single", layoutStartColor: "#8cffff",
  })!;
  for (const node of single.nodes) {
    assert.equal(node.data.layoutDescendantFillColor, undefined);
    assert.equal(resolveFillColor(node.data), "#8cffff");
  }
  const scopedReset = applyScopedLayoutPalette(nodes, edges, hierarchy, "root", {
    layoutColorScheme: "forest",
  }, { resetOverrides: true })!;
  const reset = applyLayoutPalette(nodes, edges, hierarchy, "root", "matrix", "forest", { resetOverrides: true });
  for (const result of [scopedReset, reset]) {
    assert.equal(result.nodes.find((node) => node.id === "branch-a")!.data.layoutAutoFill, undefined);
    assert.equal(result.nodes.find((node) => node.id === "branch-a")!.data.layoutDescendantFillColor, undefined);
  }
});

test("cell-only Matrix settings do not change legacy manual fills in other layouts", () => {
  for (const mode of ["list", "mindMap", "horizontal"] as const) {
    const { nodes, edges } = hierarchyFixture();
    Object.assign(nodes.find((node) => node.id === "branch-a")!.data, {
      layoutAutoFill: false, fillColor: "#fef3c7",
    });
    const hierarchy = buildHierarchy(nodes, edges);
    const before = buildLayoutVisualStyles("root", hierarchy, mode, "forest", nodes);
    const changed = nodes.map((node) => node.id === "branch-a" ? { ...node, data: {
      ...node.data, layoutFillScope: "cell", layoutDescendantFillColor: "#000000",
    } } : node);
    const after = buildLayoutVisualStyles("root", hierarchy, mode, "forest", changed);
    assert.deepEqual(after, before);
  }
});
