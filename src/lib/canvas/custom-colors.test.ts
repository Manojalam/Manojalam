import assert from "node:assert/strict";
import test from "node:test";
import { renderedBorderColor } from "./node-border-color";

test("rendered border colors include defaults, accent inheritance and manual overrides", () => {
  assert.equal(renderedBorderColor("shape", {}), "#4262ff");
  assert.equal(renderedBorderColor("shape", { color: "#4f46e5" }), "#4f46e5");
  assert.equal(renderedBorderColor("shape", { color: "#4f46e5", borderColor: "#4262ff" }), "#4262ff");
  assert.equal(renderedBorderColor("shape", { borderColor: "transparent" }), "transparent");
  const layoutVisualStyle = { rootId: "root", fillColor: "#ffffff", borderColor: "#123456", textColor: "#000000" };
  assert.equal(renderedBorderColor("shape", { layoutVisualStyle, borderColor: "#4262ff" }), "#123456");
  assert.equal(renderedBorderColor("shape", { layoutVisualStyle, layoutAutoBorder: false, borderColor: "#4262ff" }), "#4262ff");
  const used = colorsUsedOnBoard([{ type: "shape", data: {} }, { type: "mindmap", data: {} }], []);
  assert.ok(used.includes("#4262ff"));
  assert.ok(used.includes("#6366f1"));
  assert.ok(colorSwatchMatches(renderedBorderColor("shape", {}), used.find((color) => color === "#4262ff")));
});

import {
  arrangeColorPalette,
  COLOR_SWATCH_GROUPS,
  colorInputValue,
  colorSwatchHex,
  colorSwatchMatches,
  colorsUsedOnBoard,
  extractColorSwatches,
  forgetCustomColor,
  GENERAL_COLOR_PALETTE,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  isMetallicColor,
  MAX_CUSTOM_COLORS,
  METALLIC_COLORS,
  mergeCustomColors,
  normalizeHexColor,
  normalizeCustomColors,
  rememberCustomColor,
  rgbToHex,
  selectionBorderColorState,
} from "./custom-colors";

const radialSector = (radialBorderColor?: string | null, borderColor = "#4262ff") => ({
  type: "shape",
  data: { sunburstHiddenFor: "chart", radialBorderColor, borderColor },
});

const radialBorderState = (...nodes: ReturnType<typeof radialSector>[]) =>
  selectionBorderColorState(nodes, true);

test("radial selection reads its override, not a freeform border", () => {
  const state = radialBorderState(radialSector("#2563eb"), radialSector("#2563eb", "#dc2626"));
  assert.deepEqual(state, { value: "#2563eb", mixed: false, automatic: false });
  assert.ok(colorSwatchMatches(state.value, "#2563eb", state.mixed));
});

test("radial selection compares normalized swatches", () => {
  const state = radialBorderState(radialSector("#FF0000"), radialSector("rgb(255, 0, 0)"));
  assert.deepEqual(state, { value: "#FF0000", mixed: false, automatic: false });
});

test("different radial overrides are mixed even when freeform borders match", () => {
  const state = radialBorderState(radialSector("#2563eb"), radialSector("#dc2626"));
  assert.equal(state.mixed, true);
  assert.equal(state.automatic, false);
  assert.equal(colorSwatchMatches(state.value, "#2563eb", state.mixed), false);
});

test("unset radial overrides are automatic, not mixed or transparent", () => {
  const state = radialBorderState(radialSector(), radialSector(null, "#dc2626"));
  assert.deepEqual(state, { value: undefined, mixed: false, automatic: true });
});

test("manual and automatic radial overrides are mixed in either order", () => {
  for (const manual of ["#2563eb", "transparent"]) {
    const nodes = [radialSector(manual), radialSector()];
    for (const selection of [nodes, [...nodes].reverse()]) {
      const state = selectionBorderColorState(selection, true);
      assert.equal(state.mixed, true);
      assert.equal(state.automatic, false);
    }
  }
});

test("radial color edits, Clear and automatic reset are reflected in the picker", () => {
  const original = [radialSector("#2563eb"), radialSector("#dc2626")];
  // Model the existing inspector's radialBorderColor writes, leaving ordinary fields intact.
  const update = (nodes: typeof original, value: string | undefined) => nodes.map((node) => ({
    ...node, data: { ...node.data, radialBorderColor: value },
  }));
  const painted = update(original, "#16a34a");
  assert.deepEqual(selectionBorderColorState(painted, true), {
    value: "#16a34a", mixed: false, automatic: false,
  });
  const cleared = update(painted, "transparent");
  assert.deepEqual(selectionBorderColorState(cleared, true), {
    value: "transparent", mixed: false, automatic: false,
  });
  const reset = update(cleared, undefined);
  assert.deepEqual(selectionBorderColorState(reset, true), {
    value: undefined, mixed: false, automatic: true,
  });
  assert.deepEqual(reset.map((node) => node.data.borderColor), original.map((node) => node.data.borderColor));
});

test("transparent and colored radial overrides are mixed", () => {
  assert.equal(radialBorderState(radialSector("transparent"), radialSector("#2563eb")).mixed, true);
});

test("ordinary selection continues to resolve effective border colors", () => {
  const layoutVisualStyle = { rootId: "root", fillColor: "#ffffff", borderColor: "#4262ff", textColor: "#000000" };
  const nodes = [
    { type: "shape", data: { radialBorderColor: "#dc2626" } },
    { type: "shape", data: { layoutVisualStyle, borderColor: "#123456", radialBorderColor: "#16a34a" } },
  ];
  assert.deepEqual(selectionBorderColorState(nodes, false), {
    value: "#4262ff", mixed: false, automatic: false,
  });
  const manual = { type: "shape", data: { ...nodes[1].data, layoutAutoBorder: false } };
  assert.equal(selectionBorderColorState([nodes[0], manual], false).mixed, true);
  assert.deepEqual(selectionBorderColorState([
    { type: "text", data: {} }, { type: "shape", data: { borderColor: "transparent" } },
  ], false), { value: "transparent", mixed: false, automatic: false });
});

test("empty or unsupported ordinary selections do not report mixed colors", () => {
  assert.deepEqual(selectionBorderColorState([], true), { value: undefined, mixed: false, automatic: false });
  assert.deepEqual(selectionBorderColorState([{ type: "unknown", data: {} }, { type: "unknown", data: {} }], false), {
    value: undefined, mixed: false, automatic: false,
  });
});

test("keeps native color inputs synchronized with the selected color", () => {
  assert.equal(colorInputValue("#AABBCC", "#111827"), "#aabbcc");
  assert.equal(colorInputValue(undefined, "#111827"), "#111827");
  assert.equal(colorInputValue("mixed", "not-a-color"), "#000000");
});

test("accepts exact six-digit hex colors with or without a hash", () => {
  assert.equal(normalizeHexColor("#F0443E"), "#f0443e");
  assert.equal(normalizeHexColor("17A052"), "#17a052");
  assert.equal(normalizeHexColor("#fff"), null);
  assert.equal(normalizeHexColor("not-a-color"), null);
});

test("matches the active swatch after normalizing exact colors", () => {
  assert.equal(colorSwatchMatches("#4F9DA7", "#4f9da7"), true);
  assert.equal(colorSwatchMatches("4f9da7", "#4F9DA7"), true);
  assert.equal(colorSwatchMatches("hsl(184, 54%, 58%)", "#5ac6ce"), true);
  assert.equal(colorSwatchMatches("#4f9da7", "#3b82f6"), false);
  assert.equal(colorSwatchMatches("#4f9da7", "#4f9da7", true), false);
});

test("converts generated HSL and RGB fills into visible hex swatches", () => {
  assert.equal(colorSwatchHex("hsl(0, 100%, 50%)"), "#ff0000");
  assert.equal(colorSwatchHex("hsl(184, 54%, 58%)"), "#5ac6ce");
  assert.equal(colorSwatchHex("rgb(40, 120, 255)"), "#2878ff");
  assert.equal(colorSwatchHex("rgba(40, 120, 255, 0.42)"), "#2878ff");
  assert.equal(colorSwatchHex("transparent"), null);
});

test("extracts colors embedded in rich text and composite styles", () => {
  assert.deepEqual(
    extractColorSwatches(
      "color:#FF0000;background:linear-gradient(rgb(0, 255, 0), hsl(240, 100%, 50%))"
    ),
    ["#ff0000", "#00ff00", "#0000ff"]
  );
});

test("collects board colors once and returns them in neutral then hue order", () => {
  const nodes = [{
    data: {
      fillColor: "#00ff00",
      html: "<span style=\"color:#FF0000\">Text</span>",
      borderColor: "#ffffff",
    },
  }];
  const edges = [{
    style: { stroke: "rgb(0, 0, 255)" },
    data: { labelStyle: { textColor: "#ff0000" } },
  }];

  assert.deepEqual(
    colorsUsedOnBoard(nodes, edges),
    ["#ffffff", "#ff0000", "#00ff00", "#0000ff"]
  );
  assert.equal(colorsUsedOnBoard(nodes, edges), colorsUsedOnBoard(nodes, edges));
});

test("used colors follow cell edits, insertion and removal across board snapshots", () => {
  const richText = (color: string) => `<p style="color:${color}">${"भूवादयो धातवः । ".repeat(20)}</p>`;
  const first = { data: { richText: richText("#123456") } };
  const unchanged = { data: { richText: richText("#654321") } };
  assert.deepEqual(colorsUsedOnBoard([first, unchanged], []), arrangeColorPalette(["#123456", "#654321"]));
  const edited = { ...first, data: { richText: richText("#abcdef") } };
  assert.deepEqual(colorsUsedOnBoard([edited, unchanged], []), arrangeColorPalette(["#abcdef", "#654321"]));
  assert.deepEqual(colorsUsedOnBoard([unchanged], []), ["#654321"], "removed cell colors must not remain in the palette");
  const added = { data: { richText: richText("rgb(255, 0, 0)") } };
  assert.deepEqual(colorsUsedOnBoard([unchanged, added], []), arrangeColorPalette(["#654321", "#ff0000"]));
  assert.deepEqual(colorsUsedOnBoard([first, unchanged], []), arrangeColorPalette(["#123456", "#654321"]), "undo must restore the previous colors");
});

test("cached rich text never hides nested table, template, gradient or edge edits", () => {
  const richText = (color: string) => `<span style="color:${color}">${"Independent cell meaning ".repeat(10)}</span>`;
  const nested = {
    table: { rows: [{ richCells: { cell: richText("#123456") } }] },
    template: { fields: [{ richText: richText("#654321") }] },
    fillGradient: `linear-gradient(90deg, #abcdef 0%, #fedcba 100%) ${" ".repeat(50)}`,
  };
  const node = { data: nested };
  const edge = { data: { label: { richText: richText("#102030") } } };
  const initial = colorsUsedOnBoard([node], [edge]);
  assert.deepEqual(initial, arrangeColorPalette(["#123456", "#654321", "#abcdef", "#fedcba", "#102030"]));
  // New snapshot arrays must observe mutations even when callers retain nested
  // object identities. The extraction cache must never trust those identities.
  nested.table.rows[0].richCells.cell = richText("#aabbcc");
  nested.template.fields[0].richText = richText("#ddeeff");
  nested.fillGradient = `linear-gradient(90deg, #112233 0%, #445566 100%) ${" ".repeat(50)}`;
  edge.data.label.richText = richText("#778899");
  assert.deepEqual(colorsUsedOnBoard([node], [edge]), arrangeColorPalette(["#aabbcc", "#ddeeff", "#112233", "#445566", "#778899"]));
  assert.deepEqual(initial, arrangeColorPalette(["#123456", "#654321", "#abcdef", "#fedcba", "#102030"]), "earlier results remain unchanged");
});

test("long-string cache eviction preserves extraction and the source-length limit", () => {
  const original = `<p style="color:#765432">${"Original meaning ".repeat(30)}</p>`;
  assert.deepEqual(colorsUsedOnBoard([{ data: { richText: original } }], []), ["#765432"]);
  for (let index = 0; index < 1100; index += 1) {
    const source = `<p style="color:#abcdef">${index}: ${"Temporary meaning ".repeat(120)}</p>`;
    assert.deepEqual(colorsUsedOnBoard([{ data: { richText: source } }], []), ["#abcdef"]);
  }
  assert.deepEqual(colorsUsedOnBoard([{ data: { richText: original } }], []), ["#765432"]);
  assert.deepEqual(colorsUsedOnBoard([{ data: { richText: `${"x".repeat(50_001)}#ff0000` } }], []), []);
});

test("general palettes offer varied solid colors separately from metals", () => {
  assert.deepEqual(COLOR_SWATCH_GROUPS.map(({ name }) => name),
    ["Neutral", "Red", "Orange", "Yellow", "Lime", "Green", "Emerald", "Cyan", "Azure", "Blue", "Violet", "Magenta", "Rose", "Earth"]);
  assert.equal(GENERAL_COLOR_PALETTE.length, 140);
  assert.equal(new Set(GENERAL_COLOR_PALETTE).size, 140);
  assert.ok(GENERAL_COLOR_PALETTE.every(color => /^#[0-9a-f]{6}$/.test(color)));
  assert.ok(METALLIC_COLORS.every(color => !GENERAL_COLOR_PALETTE.includes(color)));
  for (const color of ["#ffffff", "#000000", "#ff0000", "#00ff00", "#0000ff", "#ffff00", "#ff00ff", "#00ffff", "#a0522d"]) {
    assert.ok(GENERAL_COLOR_PALETTE.includes(color));
  }
});

test("recognizes metallic swatches without treating nearby custom colors as metal", () => {
  assert.equal(isMetallicColor("#D4AF37"), true);
  assert.equal(isMetallicColor("#c0c0c0"), true);
  assert.equal(isMetallicColor("#c0c0c1"), false);
  assert.equal(isMetallicColor("not-a-color"), false);
});

test("converts exact colors between hex, RGB, and HSV", () => {
  assert.deepEqual(hexToRgb("#2878ff"), { r: 40, g: 120, b: 255 });
  assert.equal(rgbToHex({ r: 40, g: 120, b: 255 }), "#2878ff");
  assert.equal(hsvToHex({ h: 0, s: 100, v: 100 }), "#ff0000");
  assert.equal(hsvToHex({ h: 120, s: 100, v: 100 }), "#00ff00");
  const blue = hexToHsv("#0000ff");
  assert.ok(blue);
  assert.equal(Math.round(blue.h), 240);
  assert.equal(Math.round(blue.s), 100);
  assert.equal(Math.round(blue.v), 100);
});

test("arranges palette colors as neutrals followed by the hue wheel", () => {
  assert.deepEqual(
    arrangeColorPalette([
      "#0000ff",
      "#ff00ff",
      "#000000",
      "#00ff00",
      "#808080",
      "#ff0000",
      "#ffffff",
      "#ffff00",
    ]),
    [
      "#ffffff",
      "#808080",
      "#000000",
      "#ff0000",
      "#ffff00",
      "#00ff00",
      "#0000ff",
      "#ff00ff",
    ]
  );
});

test("merges shared and legacy recent-color lists", () => {
  assert.deepEqual(
    mergeCustomColors(["#AABBCC", "#123456"], ["#aabbcc"], ["#DDEEFF"]),
    ["#aabbcc", "#123456", "#ddeeff"]
  );
});

test("normalizes, validates, and deduplicates saved custom colors", () => {
  assert.deepEqual(
    normalizeCustomColors(["#AABBCC", "bad", "#aabbcc", "#123456"]),
    ["#aabbcc", "#123456"]
  );
});

test("moves the most recently chosen color to the end and enforces the limit", () => {
  const colors = Array.from({ length: MAX_CUSTOM_COLORS }, (_, index) => (
    `#${index.toString(16).padStart(6, "0")}`
  ));
  assert.deepEqual(rememberCustomColor(colors, colors[0]), [...colors.slice(1), colors[0]]);
  assert.deepEqual(rememberCustomColor(colors, "#ffffff"), [...colors.slice(1), "#ffffff"]);
});

test("removes only the requested saved color", () => {
  assert.deepEqual(
    forgetCustomColor(["#AABBCC", "#123456", "#abcdef"], "#aabbcc"),
    ["#123456", "#abcdef"]
  );
  assert.deepEqual(
    forgetCustomColor(["#aabbcc"], "not-a-color"),
    ["#aabbcc"]
  );
});


test("hue families cover the wheel with ten consistently light-to-dark shades", () => {
  COLOR_SWATCH_GROUPS.slice(1, -1).forEach((group, index) => {
    assert.equal(group.colors.length, 10);
    const shades = group.colors.map(color => hexToHsv(color)!);
    assert.ok(shades.every(shade => Math.abs(shade.h - index * 30) < 2));
    const luminance = group.colors.map(color => {
      const rgb = hexToRgb(color)!;
      return 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
    });
    assert.ok(luminance.every((value, i) => i === 0 || value <= luminance[i - 1]));
  });
});
