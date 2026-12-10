// Disposable guest board; no user board, remote request, or desktop browser.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3106";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true, protocolTimeout: 30_000,
});
const page = await browser.newPage();
page.setDefaultTimeout(20_000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => dialog.accept());
await page.setRequestInterception(true);
page.on("request", request => {
  const url = new URL(request.url());
  void (url.origin === new URL(base).origin || ["data:", "blob:"].includes(url.protocol)
    ? request.continue() : request.abort("blockedbyclient"));
});
const pathSelector = id => `.react-flow__edge[data-id="${id}"] .react-flow__edge-path`;
const anchorSelector = id => `.react-flow__node[data-id="a"] [data-handleid="connector-anchor:${id}:source"]`;
const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function pathEndpoints(id) {
  await page.waitForSelector(pathSelector(id));
  return page.$eval(pathSelector(id), path => {
    const total = path.getTotalLength(), matrix = path.getScreenCTM();
    const point = distance => { const p = path.getPointAtLength(distance).matrixTransform(matrix); return { x: p.x, y: p.y }; };
    return { length: total, start: point(0), end: point(total), d: path.getAttribute("d") };
  });
}
async function assertAttachment(id, sourceNodeId, sourceHandle, targetNodeId, targetHandle) {
  const path = await pathEndpoints(id);
  assert.ok(path.length > 100 && !/NaN|Infinity/.test(path.d), `${id} has a valid visible path`);
  for (const [nodeId, handle, point] of [[sourceNodeId, sourceHandle, path.start], [targetNodeId, targetHandle, path.end]]) {
    const center = await page.$eval(`.react-flow__node[data-id="${nodeId}"] [data-handleid="${handle}"]`, element => {
      const r = element.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    assert.ok(Math.hypot(center.x - point.x, center.y - point.y) < 8, `${id} endpoint follows ${handle}: ${JSON.stringify({ point, center })}`);
  }
  return path;
}
async function dragSourceTo(fraction, steps = 6) {
  const button = await page.waitForSelector('button[aria-label="Move connector source along its shape"]');
  const from = await button.boundingBox();
  const to = await page.$eval('.react-flow__node[data-id="a"]', (element, fraction) => {
    const r = element.getBoundingClientRect(); return { x: r.right, y: r.top + r.height * fraction };
  }, fraction);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await settle();
  await page.mouse.down();
  await settle();
  await page.waitForFunction(element => element.hasPointerCapture(1), {}, button);
  for (let step = 1; step <= steps; step++) {
    await page.mouse.move(from.x + from.width / 2 + (to.x - from.x - from.width / 2) * step / steps,
      from.y + from.height / 2 + (to.y - from.y - from.height / 2) * step / steps);
    await settle();
  }
  await page.mouse.up();
  await settle();
}
try {
  await page.setViewport({ width: 1500, height: 950 });
  await page.goto(`${base}/auth/update-password`);
  await page.evaluate(async () => {
    const request = indexedDB.open("manojalam-guest-boards", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("boards", { keyPath: "id" });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const node = (id, x, y) => ({ id, type: "shape", position: { x, y }, style: { width: 200, height: 100 },
      data: { shapeType: "rectangle", text: id, richText: `<p>${id}</p>`, fontSize: 24, sizeMode: "fixed", color: "#dbeafe" } });
    const edges = [
      { id: "fixed", type: "default", source: "a", target: "b", sourceHandle: "right", targetHandle: "left", data: { curveStyle: "straight", manualRoute: true, preserveHandles: true } },
      { id: "anchored", type: "default", source: "c", target: "d", sourceHandle: "connector-anchor:anchored:source", targetHandle: "connector-anchor:anchored:target",
        data: { curveStyle: "straight", manualRoute: true, preserveHandles: true, sourceAnchor: { x: 100, y: 25, side: "right" }, targetAnchor: { x: 0, y: 75, side: "left" } } },
    ];
    await new Promise((resolve, reject) => {
      const tx = db.transaction("boards", "readwrite"); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore("boards").put({ id: "guest-node-handles", title: "Connector handle regression", storageMode: "local", accessRole: "owner",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        content: { nodes: [node("a", 120, 170), node("b", 570, 170), node("c", 120, 410), node("d", 570, 410)], edges,
          settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } });
    }); db.close();
  });
  await page.goto(`${base}/app/boards/guest-node-handles`, { waitUntil: "networkidle0" });
  await settle();
  const initial = await assertAttachment("fixed", "a", "right", "b", "left");
  await assertAttachment("anchored", "c", "connector-anchor:anchored:source", "d", "connector-anchor:anchored:target");
  // Select the fixed edge, add a custom anchor, move it, then undo both changes.
  await page.mouse.click((initial.start.x + initial.end.x) / 2, (initial.start.y + initial.end.y) / 2);
  await dragSourceTo(0.8, 1);
  await page.waitForSelector(anchorSelector("fixed"));
  const added = await assertAttachment("fixed", "a", "connector-anchor:fixed:source", "b", "left");
  assert.ok(Math.abs(added.start.y - initial.start.y) > 10, `Anchor addition moved source: ${JSON.stringify({ initial, added })}`);
  await dragSourceTo(0.2);
  const moved = await assertAttachment("fixed", "a", "connector-anchor:fixed:source", "b", "left");
  assert.ok(Math.abs(moved.start.y - added.start.y) > 20, `Anchor drag moved source: ${JSON.stringify({ added, moved })}`);
  for (let index = 0; index < 2; index++) {
    // Selecting an edge focuses its label input. Return focus to the canvas so
    // Ctrl+Z undoes the endpoint operation, rather than editing that label.
    await page.$eval(".react-flow__pane", element => { element.tabIndex = -1; element.focus(); });
    await settle();
    await page.keyboard.down("Control"); await page.keyboard.press("z"); await page.keyboard.up("Control"); await settle();
  }
  await page.waitForFunction(selector => !document.querySelector(selector), {}, anchorSelector("fixed"));
  const restored = await assertAttachment("fixed", "a", "right", "b", "left");
  assert.ok(Math.hypot(restored.start.x - initial.start.x, restored.start.y - initial.start.y) < 8);
  assert.deepEqual(errors, []);
  console.log("PASS: initial fixed and custom anchors connect; adding, moving and undoing a dynamic anchor preserve endpoint geometry.");
} finally {
  await browser.close();
}
