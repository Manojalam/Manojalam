import assert from "node:assert/strict";
import test from "node:test";
import { groupPdfObjects, resolvePdfObjectPageLayouts, type PdfObjectPageLayout, type PdfObjectArrangement } from "./pdf-object-layout";
import { resolvePrintPdfPagePlacement } from "./pdf";

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
const squares = Array.from({ length: 4 }, () => ({ width: 100, height: 100 }));

function assertContained(page: PdfObjectPageLayout) {
  assert.ok(page.pageWidth > 0 && page.pageWidth <= 14_400);
  assert.ok(page.pageHeight > 0 && page.pageHeight <= 14_400);
  for (const item of page.items) {
    assert.ok(item.width > 0 && item.height > 0);
    assert.ok(item.x >= -1e-7 && item.y >= -1e-7);
    assert.ok(item.x + item.width <= page.pageWidth + 1e-7);
    assert.ok(item.y + item.height <= page.pageHeight + 1e-7);
  }
}

test("groups ordered objects without mutation, including final partial groups", () => {
  const items = Object.freeze([{ id: "a" }, { id: "b" }, { id: "c" }]);
  assert.deepEqual(groupPdfObjects(items, 2), [[items[0], items[1]], [items[2]]]);
  assert.deepEqual(groupPdfObjects(items), items.map(item => [item]));
  assert.deepEqual(groupPdfObjects([], Number.MAX_SAFE_INTEGER), []);
  assert.equal(groupPdfObjects(items, 2)[0][0], items[0]);
  for (const count of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => groupPdfObjects(items, count), /positive safe integer/);
    assert.throws(() => resolvePdfObjectPageLayouts([], { objectsPerPage: count }), /positive safe integer/);
  }
});

test("one object exactly matches the existing print placement on both paper sizes", () => {
  for (const size of [{ width: 1600, height: 900 }, { width: 200, height: 900 }, { width: 500, height: 500 }]) {
    for (const paperSize of ["letter", "a4"] as const) for (const orientation of ["auto", "portrait", "landscape"] as const) {
      const expected = resolvePrintPdfPagePlacement(size.width, size.height, paperSize, orientation, 24);
      const [actual] = resolvePdfObjectPageLayouts([size], { paperSize, orientation });
      assert.deepEqual(actual, { pageWidth: expected.pageWidth, pageHeight: expected.pageHeight,
        items: [{ index: 0, x: expected.imageX, y: expected.imageY, width: expected.imageWidth, height: expected.imageHeight }] });
    }
  }
});

test("auto orientation packs wide objects vertically and tall objects horizontally", () => {
  const [wide] = resolvePdfObjectPageLayouts([{ width: 1000, height: 250 }, { width: 1000, height: 250 }], { objectsPerPage: 2 });
  assert.equal(wide.pageWidth, 792);
  assert.equal(wide.items[0].x, wide.items[1].x);
  assert.ok(wide.items[0].y < wide.items[1].y);
  close(wide.items[0].width, 744);
  const [tall] = resolvePdfObjectPageLayouts([{ width: 250, height: 1000 }, { width: 250, height: 1000 }], { objectsPerPage: 2 });
  assert.equal(tall.pageWidth, 612);
  assert.equal(tall.items[0].y, tall.items[1].y);
  assert.ok(tall.items[0].x < tall.items[1].x);
  close(tall.items[0].height, 744);
});

test("explicit auto preserves the existing automatically chosen grids", () => {
  for (const sizes of [squares, [{ width: 1000, height: 250 }, { width: 250, height: 1000 }],
    [{ width: 1000, height: 250 }, { width: 1000, height: 250 }]]) {
    for (const fit of ["paper", "content"] as const) {
      const options = { objectsPerPage: 2, fit };
      assert.deepEqual(resolvePdfObjectPageLayouts(sizes, { ...options, arrangement: "auto" }), resolvePdfObjectPageLayouts(sizes, options));
    }
  }
});

test("forced arrangements override automatic packing for wide and tall object pairs", () => {
  for (const size of [{ width: 1000, height: 250 }, { width: 250, height: 1000 }]) {
    for (const orientation of ["auto", "portrait", "landscape"] as const) {
      const [side] = resolvePdfObjectPageLayouts([size, size], { objectsPerPage: 2, orientation, arrangement: "side-by-side" });
      assertContained(side);
      close(side.items[0].y, side.items[1].y);
      assert.ok(side.items[0].x + side.items[0].width + 12 <= side.items[1].x + 1e-7);
      const [stacked] = resolvePdfObjectPageLayouts([size, size], { objectsPerPage: 2, orientation, arrangement: "stacked" });
      assertContained(stacked);
      close(stacked.items[0].x, stacked.items[1].x);
      assert.ok(stacked.items[0].y + stacked.items[0].height + 12 <= stacked.items[1].y + 1e-7);
      for (const item of [...side.items, ...stacked.items]) close(item.width / item.height, size.width / size.height);
    }
  }
});

test("forced rows and columns retain supplied order, proportions, centering, and margins for more than two objects", () => {
  const sizes = [{ width: 1400, height: 500 }, { width: 200, height: 900 }, { width: 400, height: 400 }, { width: 300, height: 600 }];
  for (const arrangement of ["side-by-side", "stacked"] as const) for (const order of ["left-to-right", "top-to-bottom"] as const) {
    const [page] = resolvePdfObjectPageLayouts(sizes, { objectsPerPage: 4, arrangement, order, margin: 40, paperSize: "a4" });
    assertContained(page);
    assert.deepEqual(page.items.map(item => item.index), [0, 1, 2, 3]);
    page.items.forEach((item, index) => {
      close(item.width / item.height, sizes[index].width / sizes[index].height);
      assert.ok(item.x >= 40 - 1e-7 && item.y >= 40 - 1e-7);
      assert.ok(item.x + item.width <= page.pageWidth - 40 + 1e-7);
      assert.ok(item.y + item.height <= page.pageHeight - 40 + 1e-7);
      if (arrangement === "side-by-side") close(item.y + item.height / 2, page.pageHeight / 2);
      else close(item.x + item.width / 2, page.pageWidth / 2);
      const previous = page.items[index - 1];
      if (previous && arrangement === "side-by-side") assert.ok(previous.x + previous.width + 12 <= item.x + 1e-7);
      if (previous && arrangement === "stacked") assert.ok(previous.y + previous.height + 12 <= item.y + 1e-7);
    });
    const [otherOrder] = resolvePdfObjectPageLayouts(sizes, { objectsPerPage: 4, arrangement,
      order: order === "left-to-right" ? "top-to-bottom" : "left-to-right", margin: 40, paperSize: "a4" });
    assert.deepEqual(otherOrder, page, "reading order does not override the chosen single row/column");
  }
});

test("forced arrangement content fit trims only outside whitespace and retains partial-page behavior", () => {
  const sizes = [{ width: 1000, height: 250 }, { width: 250, height: 1000 }, { width: 900, height: 300 }];
  for (const arrangement of ["side-by-side", "stacked"] as const) for (const margin of [0, 24]) {
    const options = { objectsPerPage: 2, arrangement, margin };
    const paper = resolvePdfObjectPageLayouts(sizes, options);
    const content = resolvePdfObjectPageLayouts(sizes, { ...options, fit: "content" });
    assert.equal(content.length, 2);
    assert.deepEqual(content.map(page => page.items.map(item => item.index)), [[0, 1], [2]]);
    content.forEach((page, index) => {
      assertContained(page);
      close(Math.min(...page.items.map(item => item.x)), margin);
      close(Math.min(...page.items.map(item => item.y)), margin);
      close(page.pageWidth - Math.max(...page.items.map(item => item.x + item.width)), margin);
      close(page.pageHeight - Math.max(...page.items.map(item => item.y + item.height)), margin);
      page.items.forEach((item, position) => {
        close(item.width, paper[index].items[position].width);
        close(item.height, paper[index].items[position].height);
      });
    });
    const [single] = resolvePdfObjectPageLayouts([sizes[2]], { margin, fit: "content" });
    assert.deepEqual(content[1], { ...single, items: [{ ...single.items[0], index: 2 }] });
  }
});

test("invalid arrangements and impossible forced rows/columns are rejected without changing arrangement", () => {
  for (const arrangement of ["", "horizontal", null, 1] as unknown as PdfObjectArrangement[]) {
    assert.throws(() => resolvePdfObjectPageLayouts([], { arrangement }), /Unsupported PDF object arrangement/);
    assert.throws(() => resolvePdfObjectPageLayouts(squares, { arrangement }), /Unsupported PDF object arrangement/);
  }
  for (const arrangement of ["side-by-side", "stacked"] as const) {
    // With Letter and 24pt margins the longest available edge is 744pt.
    // 63 objects require 62*12=744pt gutters alone, leaving no object space.
    const sizes = Array.from({ length: 63 }, () => ({ width: 100, height: 100 }));
    assert.throws(() => resolvePdfObjectPageLayouts(sizes, { objectsPerPage: 63, arrangement }), /Too many objects/);
    const [fitting] = resolvePdfObjectPageLayouts(sizes.slice(0, 62), { objectsPerPage: 62, arrangement });
    assertContained(fitting);
    assert.equal(fitting.items.length, 62);
    assert.throws(() => resolvePdfObjectPageLayouts(sizes.slice(0, 20), { objectsPerPage: 20, arrangement, margin: 1e300 }), /Too many objects/);
    assert.equal(resolvePdfObjectPageLayouts(squares, { objectsPerPage: Number.MAX_SAFE_INTEGER, arrangement }).length, 1);
  }
});

test("grid fills configured columns across before continuing down", () => {
  const sizes = Array.from({ length: 6 }, () => ({ width: 100, height: 100 }));
  for (const columns of [2, 3]) for (const orientation of ["auto", "portrait", "landscape"] as const) {
    const [page] = resolvePdfObjectPageLayouts(sizes, { objectsPerPage: 6, arrangement: "grid", columns, orientation });
    assertContained(page);
    assert.deepEqual(page.items.map(item => item.index), [0, 1, 2, 3, 4, 5]);
    assert.equal(new Set(page.items.map(item => item.x)).size, columns);
    assert.equal(new Set(page.items.map(item => item.y)).size, 6 / columns);
    page.items.forEach((item, index) => {
      const firstInRow = page.items[Math.floor(index / columns) * columns];
      close(item.y, firstInRow.y);
      close(item.x, page.items[index % columns].x);
      if (index % columns) assert.ok(page.items[index - 1].x + page.items[index - 1].width + 12 <= item.x + 1e-7);
      if (index >= columns) assert.ok(page.items[index - columns].y + page.items[index - columns].height + 12 <= item.y + 1e-7);
    });
  }
  assert.deepEqual(resolvePdfObjectPageLayouts(sizes, { objectsPerPage: 6, arrangement: "grid" }),
    resolvePdfObjectPageLayouts(sizes, { objectsPerPage: 6, arrangement: "grid", columns: 2 }));
});

test("grid row-major placement is separate from upstream board reading order", () => {
  const sizes = [{ width: 1200, height: 400 }, { width: 200, height: 800 }, { width: 400, height: 400 },
    { width: 500, height: 700 }, { width: 600, height: 200 }, { width: 350, height: 550 }];
  for (const fit of ["paper", "content"] as const) {
    const options = { arrangement: "grid" as const, objectsPerPage: 6, columns: 3, margin: 32, fit };
    const across = resolvePdfObjectPageLayouts(sizes, { ...options, order: "left-to-right" });
    assert.deepEqual(resolvePdfObjectPageLayouts(sizes, { ...options, order: "top-to-bottom" }), across);
    const [page] = across;
    assertContained(page);
    page.items.forEach((item, index) => {
      close(item.width / item.height, sizes[index].width / sizes[index].height);
      assert.ok(item.x >= 32 - 1e-7 && item.y >= 32 - 1e-7);
      assert.ok(item.x + item.width <= page.pageWidth - 32 + 1e-7);
      assert.ok(item.y + item.height <= page.pageHeight - 32 + 1e-7);
      const rowFirst = page.items[Math.floor(index / 3) * 3];
      close(item.y + item.height / 2, rowFirst.y + rowFirst.height / 2);
      if (index >= 3) close(item.x + item.width / 2, page.items[index - 3].x + page.items[index - 3].width / 2);
    });
  }
  const paper = resolvePdfObjectPageLayouts(sizes, { arrangement: "grid", objectsPerPage: 6, columns: 3, margin: 32 });
  const content = resolvePdfObjectPageLayouts(sizes, { arrangement: "grid", objectsPerPage: 6, columns: 3, margin: 32, fit: "content" });
  content[0].items.forEach((item, index) => {
    close(item.width, paper[0].items[index].width);
    close(item.height, paper[0].items[index].height);
  });
});

test("grid caps columns to partial groups and leaves a final unpaired object unchanged", () => {
  const sizes = Array.from({ length: 8 }, () => ({ width: 100, height: 100 }));
  const pages = resolvePdfObjectPageLayouts(sizes, { arrangement: "grid", columns: 3, objectsPerPage: 6 });
  assert.deepEqual(pages.map(page => page.items.map(item => item.index)), [[0, 1, 2, 3, 4, 5], [6, 7]]);
  assert.ok(pages[1].items[0].x < pages[1].items[1].x);
  close(pages[1].items[0].y, pages[1].items[1].y);
  const oneLast = resolvePdfObjectPageLayouts(sizes.slice(0, 7), { arrangement: "grid", columns: 3, objectsPerPage: 6 });
  const [single] = resolvePdfObjectPageLayouts([sizes[6]]);
  assert.deepEqual(oneLast[1], { ...single, items: [{ ...single.items[0], index: 6 }] });
  assert.deepEqual(resolvePdfObjectPageLayouts(sizes.slice(0, 6), { arrangement: "grid", columns: Number.MAX_SAFE_INTEGER, objectsPerPage: 6 }),
    resolvePdfObjectPageLayouts(sizes.slice(0, 6), { arrangement: "side-by-side", objectsPerPage: 6 }));
});

test("grid columns are validated even without objects and impossible gutters never change the grid", () => {
  for (const columns of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, null, "2"] as unknown as number[]) {
    for (const sizes of [[], squares.slice(0, 1), squares]) {
      assert.throws(() => resolvePdfObjectPageLayouts(sizes, { arrangement: "grid", columns }), /columns must be a positive safe integer/);
    }
    for (const arrangement of ["auto", "side-by-side", "stacked"] as const) {
      assert.deepEqual(resolvePdfObjectPageLayouts(squares, { arrangement, columns, objectsPerPage: 4 }),
        resolvePdfObjectPageLayouts(squares, { arrangement, objectsPerPage: 4 }));
    }
  }
  const sizes = Array.from({ length: 126 }, () => ({ width: 100, height: 100 }));
  assert.throws(() => resolvePdfObjectPageLayouts(sizes, { arrangement: "grid", columns: 2, objectsPerPage: 126 }), /Too many objects/);
  assert.throws(() => resolvePdfObjectPageLayouts(sizes.slice(0, 63), { arrangement: "grid", columns: 63, objectsPerPage: 63 }), /Too many objects/);
  const [fits] = resolvePdfObjectPageLayouts(sizes.slice(0, 62), { arrangement: "grid", columns: 62, objectsPerPage: 62 });
  assertContained(fits);
  assert.equal(fits.items.length, 62);
});

test("reading direction chooses row-major or column-major slots without reordering indices", () => {
  const [across] = resolvePdfObjectPageLayouts(squares, { objectsPerPage: 4, orientation: "portrait" });
  const [down] = resolvePdfObjectPageLayouts(squares, { objectsPerPage: 4, orientation: "portrait", order: "top-to-bottom" });
  assert.deepEqual(across.items.map(item => item.index), [0, 1, 2, 3]);
  assert.deepEqual(down.items.map(item => item.index), [0, 1, 2, 3]);
  assert.equal(across.items[0].y, across.items[1].y);
  assert.equal(across.items[0].x, across.items[2].x);
  assert.equal(down.items[0].x, down.items[1].x);
  assert.equal(down.items[0].y, down.items[2].y);
  close(across.items[1].x - across.items[0].x - across.items[0].width, 12);
  assert.ok(across.items[2].y - across.items[0].y - across.items[0].height >= 12);
});

test("partial pages use only their remaining objects and preserve global input indices", () => {
  const sizes = [...squares, { width: 1000, height: 100 }];
  const pages = resolvePdfObjectPageLayouts(sizes, { objectsPerPage: 4 });
  assert.equal(pages.length, 2);
  assert.deepEqual(pages.map(page => page.items.map(item => item.index)), [[0, 1, 2, 3], [4]]);
  const [last] = resolvePdfObjectPageLayouts([sizes[4]]);
  assert.deepEqual(pages[1], { ...last, items: [{ ...last.items[0], index: 4 }] });
});

test("mixed aspect ratios remain proportional, separated, centered and inside the page", () => {
  const sizes = [{ width: 1700, height: 900 }, { width: 100, height: 800 }, { width: 200, height: 200 }, { width: 50, height: 1200 }, { width: 2000, height: 500 }];
  const before = JSON.stringify(sizes);
  for (const orientation of ["auto", "portrait", "landscape"] as const) for (const order of ["left-to-right", "top-to-bottom"] as const) {
    const [page] = resolvePdfObjectPageLayouts(sizes, { objectsPerPage: 5, paperSize: "a4", orientation, order, margin: 40 });
    assertContained(page);
    for (const item of page.items) {
      close(item.width / item.height, sizes[item.index].width / sizes[item.index].height);
      assert.ok(item.x >= 40 - 1e-7 && item.y >= 40 - 1e-7);
      for (const other of page.items.filter(other => other.index > item.index)) {
        assert.ok(item.x + item.width + 12 <= other.x + 1e-7 || other.x + other.width + 12 <= item.x + 1e-7
          || item.y + item.height + 12 <= other.y + 1e-7 || other.y + other.height + 12 <= item.y + 1e-7);
      }
    }
  }
  assert.equal(JSON.stringify(sizes), before);
});

test("content fit trims only outer unused bounds and preserves the requested margin", () => {
  for (const sizes of [[{ width: 1600, height: 900 }], [...squares, { width: 1200, height: 100 }]]) {
    for (const margin of [0, 24, 72]) {
      const options = { objectsPerPage: 5, margin };
      const paper = resolvePdfObjectPageLayouts(sizes, options);
      const content = resolvePdfObjectPageLayouts(sizes, { ...options, fit: "content" });
      for (const [index, page] of content.entries()) {
        assertContained(page);
        close(Math.min(...page.items.map(item => item.x)), margin);
        close(Math.min(...page.items.map(item => item.y)), margin);
        close(page.pageWidth - Math.max(...page.items.map(item => item.x + item.width)), margin);
        close(page.pageHeight - Math.max(...page.items.map(item => item.y + item.height)), margin);
        assert.ok(page.pageWidth <= paper[index].pageWidth + 1e-7 && page.pageHeight <= paper[index].pageHeight + 1e-7);
        page.items.forEach((item, position) => {
          close(item.width, paper[index].items[position].width);
          close(item.height, paper[index].items[position].height);
        });
      }
    }
  }
});

test("invalid geometry is rejected and oversized sources or margins remain bounded", () => {
  assert.deepEqual(resolvePdfObjectPageLayouts([]), []);
  for (const value of [0, -1, NaN, Infinity]) {
    assert.throws(() => resolvePdfObjectPageLayouts([{ width: value, height: 100 }]), /positive finite/);
    assert.throws(() => resolvePdfObjectPageLayouts([{ width: 100, height: value }]), /positive finite/);
  }
  for (const margin of [-1, NaN, Infinity]) assert.throws(() => resolvePdfObjectPageLayouts(squares, { margin }), /finite non-negative/);
  for (const fit of ["paper", "content"] as const) {
    const pages = resolvePdfObjectPageLayouts([{ width: 1e300, height: 5e299 }, ...squares], { objectsPerPage: 2, margin: 1e300, fit });
    pages.forEach(assertContained);
  }
  assert.throws(() => resolvePdfObjectPageLayouts([{ width: Number.MIN_VALUE, height: Number.MAX_VALUE }]), /cannot be represented/);
});
