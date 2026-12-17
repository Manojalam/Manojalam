// Run with BOARD_TEST_URL pointing at a running app. Puppeteer uses a fresh guest profile.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281";
const fitButton = '.canvas-zoom-controls button[aria-label="Fit board"]';
const views = {
  panned: { width: 1024, viewport: { x: 40, y: 65, zoom: 1.25 } },
  tiny: { width: 700, viewport: { x: 150, y: 100, zoom: 0.03 } },
  delayed: { width: 1500, viewport: { x: -2200, y: -480, zoom: 0.8 } },
  phone: { width: 390, viewport: { x: 0, y: 0, zoom: 1 } },
};

async function seed(views) {
  // Saved objects have dimensions in style, with no React Flow measurements.
  const table = (id, x, y) => ({
    id, type: "table", position: { x, y }, style: { width: 1800, height: 840 },
    data: { text: "अभ्यासः", table: {
      columns: [1, 2, 3].map(i => ({ id: "c" + i, name: "Column " + i, width: 600 })),
      rows: [1, 2, 3].map(i => ({ id: "r" + i, cells: ["पपाठ", "पेठतुः", "पेठुः"] })),
    } },
  });
  const shape = (id, x, y) => ({
    id, type: "shape", position: { x, y }, style: { width: 440, height: 160 },
    data: { shapeType: "rectangle", text: id },
  });
  const nodes = [
    shape("start", 80, 90), table("left", -2100, -600), table("right", 3700, 150),
    table("bottom", 100, 2400),
    { ...shape("end", 4200, 2600), data: { text: "पपाठ", matrixCell: true, locked: true } },
    { ...shape("hidden", 90000, 90000), hidden: true },
  ];
  const open = indexedDB.open("manojalam-guest-boards", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("boards", { keyPath: "id" });
  const db = await new Promise((resolve, reject) => {
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  const now = new Date().toISOString();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("boards", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    for (const [name, { viewport }] of Object.entries(views)) {
      tx.objectStore("boards").add({
        id: "guest-fit-" + name, title: "Fit " + name, storageMode: "local", accessRole: "owner",
        createdAt: now, updatedAt: now, content: { nodes, edges: [], settings: {}, viewport },
      });
    }
  });
  db.close();
  return nodes.filter(node => !node.hidden).map(node => node.id);
}

async function snapshot() {
  const root = document.querySelector("[data-board-export-root]");
  const viewport = root.querySelector(".react-flow__viewport");
  // Wait for any zoom animation and newly mounted objects to settle.
  let transform, changed;
  const start = performance.now();
  do {
    await new Promise(requestAnimationFrame);
    const next = getComputedStyle(viewport).transform;
    if (transform !== next) {
      transform = next;
      changed = performance.now();
    }
    if (performance.now() - start > 5000) throw new Error("Viewport did not settle");
  } while (performance.now() - changed < 180);
  const { a: zoom, e: x, f: y } = new DOMMatrix(transform);
  const canvas = root.getBoundingClientRect();
  const shown = [], clipped = [];
  let left = Infinity, right = -Infinity;
  for (const element of root.querySelectorAll(".react-flow__node")) {
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height || getComputedStyle(element).visibility === "hidden") continue;
    shown.push(element.dataset.id);
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
    if (rect.left < canvas.left - 1 || rect.top < canvas.top - 1 ||
        rect.right > canvas.right + 1 || rect.bottom > canvas.bottom + 1) clipped.push(element.dataset.id);
  }
  return { x, y, zoom, shown: shown.sort(), clipped, fraction: shown.length ? (right - left) / canvas.width : 0 };
}

function zoomControlsClear(button) {
  const { x, y, right, bottom } = button.getBoundingClientRect();
  const controls = button.closest(".canvas-zoom-controls").getBoundingClientRect();
  for (const el of document.querySelectorAll(".react-flow__minimap, #board-properties, .vidya-float-panel")) {
    const rect = el.getBoundingClientRect();
    if (rect.width && rect.height && rect.left < controls.right && rect.right > controls.left &&
        rect.top < controls.bottom && rect.bottom > controls.top) return false;
  }
  return button.contains(document.elementFromPoint((x + right) / 2, (y + bottom) / 2));
}

function checkFit(view, expected, previous) {
  assert.deepEqual(view.shown, expected, "All visible objects should mount after Fit board");
  assert.deepEqual(view.clipped, [], "Every object should fit inside the canvas");
  assert.ok(view.fraction > 0.5, "The hidden outlier must not shrink the visible board");
  if (previous) {
    assert.ok(Math.abs(view.x - previous.x) < 2 && Math.abs(view.y - previous.y) < 2 &&
      Math.abs(view.zoom - previous.zoom) < 0.001, "Fit should stay consistent after objects mount");
  }
}

const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const expected = (await page.evaluate(seed, views)).sort();
  // Hold back just the rightmost table's measurement until after the click.
  await page.evaluateOnNewDocument(() => {
    if (!location.pathname.endsWith("guest-fit-delayed")) return;
    const deferred = [];
    window.ResizeObserver = class extends ResizeObserver {
      observe(element, options) {
        if (element.matches('.react-flow__node[data-id="right"]')) {
          deferred.push(() => super.observe(element, options));
        } else super.observe(element, options);
      }
    };
    window.releaseMeasurement = () => deferred.splice(0).forEach(resume => resume());
  });
  for (const [name, { width, viewport: initial }] of Object.entries(views)) {
    await page.setViewport({ width, height: 840 });
    await page.goto(base + "/app/boards/guest-fit-" + name, { waitUntil: "networkidle0" });
    await page.waitForSelector("#board-properties", { visible: true });
    await page.waitForSelector(fitButton, { visible: true });
    const before = await page.evaluate(snapshot);
    assert.ok(await page.$eval(fitButton, zoomControlsClear), "Zoom controls covered at width " + width);
    assert.ok(Math.abs(before.zoom - initial.zoom) < 0.001, "Expected saved " + name + " zoom");
    if (name === "panned") assert.ok(before.shown.length < expected.length || before.clipped.length > 0);
    await page.click(fitButton);
    let fitted = await page.evaluate(snapshot);
    if (name === "delayed") {
      assert.ok(!fitted.shown.includes("right"), "The table should still be pending");
      assert.notEqual(fitted.zoom, before.zoom, "Fit board waited for measurement");
      await page.evaluate(() => window.releaseMeasurement());
      fitted = await page.evaluate(snapshot);
    }
    assert.equal(await page.$eval("#board-properties", el => el.hidden), name === "phone");
    assert.notEqual(fitted.zoom, before.zoom, "Fit board did not move from " + name + " view");
    checkFit(fitted, expected);
    await page.click(fitButton);
    checkFit(await page.evaluate(snapshot), expected, fitted);
    await page.click('.canvas-zoom-controls button[aria-label="Zoom in"]');
    assert.ok((await page.evaluate(snapshot)).zoom > fitted.zoom, "Zoom in should change the view");
    await page.keyboard.press("f");
    checkFit(await page.evaluate(snapshot), expected, fitted);
    if (name === "panned") {
      await page.click('.canvas-zoom-controls button[aria-label="Zoom in"]');
      assert.ok((await page.evaluate(snapshot)).zoom > fitted.zoom);
      await page.click('button[aria-label="Board settings"]');
      await page.locator('#board-properties button[aria-label="Repair tools"]').setTimeout(5000).click();
      await page.locator('#board-properties ::-p-text(Fit board to view)').setTimeout(5000).click();
      checkFit(await page.evaluate(snapshot), expected, fitted);
    }
    console.log(name, width, before.zoom, "→", fitted.zoom, fitted.shown);
  }
  assert.deepEqual(errors, []);
  console.log("Fit board, Board settings and keyboard shortcut passed.");
} finally {
  await browser.close();
}
