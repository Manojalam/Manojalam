import assert from "node:assert/strict";
import test from "node:test";
import { groupPdfObjects, resolvePdfObjectPageLayouts, type PdfObjectPageLayout } from "./pdf-object-layout";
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
