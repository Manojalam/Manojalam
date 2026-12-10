// Disposable guest matrix. All non-local requests are blocked; no real board
// data or desktop browser is accessed. Timing is diagnostic, not a CI limit.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3105";
const tag = process.env.PROFILE_TAG ?? "baseline";
const throttle = Number(process.env.PROFILE_CPU_RATE ?? 1);
const measureDomReads = process.env.PROFILE_DOM_READS === "1";
const folder = `.tmp/matrix-profile-${tag}`;
mkdirSync(folder, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, protocolTimeout: 30_000 });
const page = await browser.newPage();
page.setDefaultTimeout(45_000);
await page.setViewport({ width: 1920, height: 1100 });
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => dialog.accept());
await page.setRequestInterception(true);
page.on("request", request => {
  const url = new URL(request.url());
  void (url.origin === new URL(base).origin || ["blob:", "data:"].includes(url.protocol)
    ? request.continue() : request.abort("blockedbyclient"));
});
await page.evaluateOnNewDocument(measureDomReads => {
  window.__matrixProfile = { start: performance.now(), longTasks: [], frames: [], events: [], animations: [], reads: {} };
  const observe = (type, callback, options = {}) => {
    if (PerformanceObserver.supportedEntryTypes.includes(type)) new PerformanceObserver(list => list.getEntries().filter(entry => entry.startTime >= window.__matrixProfile.start).forEach(callback)).observe({ type, buffered: false, ...options });
  };
  observe("longtask", entry => window.__matrixProfile.longTasks.push({ start: entry.startTime, duration: entry.duration }));
  observe("event", entry => window.__matrixProfile.events.push({ name: entry.name, duration: entry.duration, delay: entry.processingStart - entry.startTime, processing: entry.processingEnd - entry.processingStart }), { durationThreshold: 16 });
  observe("long-animation-frame", entry => window.__matrixProfile.animations.push({ duration: entry.duration, blocking: entry.blockingDuration,
    scripts: entry.scripts.map(script => ({ duration: script.duration, forcedLayout: script.forcedStyleAndLayoutDuration, invoker: script.invoker, function: script.sourceFunctionName, url: script.sourceURL, position: script.sourceCharPosition })) }));
  const frame = now => { const data = window.__matrixProfile; if (data.previousFrame !== undefined) data.frames.push(now - data.previousFrame); data.previousFrame = now; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  const wrap = (owner, name, label) => {
    const original = owner[name];
    owner[name] = function (...args) {
      const start = performance.now();
      try { return original.apply(this, args); }
      finally {
        const duration = performance.now() - start;
        const read = window.__matrixProfile.reads[label] ??= { count: 0, total: 0, maximum: 0, slow: [] };
        read.count++; read.total += duration; read.maximum = Math.max(read.maximum, duration);
        if (duration > 5 && read.slow.length < 8) read.slow.push({ start, duration, stack: new Error().stack });
      }
    };
  };
  if (measureDomReads) {
    wrap(Element.prototype, "getBoundingClientRect", "elementBounds");
    wrap(Range.prototype, "getBoundingClientRect", "rangeBounds");
    wrap(Range.prototype, "getClientRects", "rangeRects");
    wrap(window, "getComputedStyle", "computedStyle");
  }
}, measureDomReads);
const cdp = await page.createCDPSession();
await cdp.send("Performance.enable");
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const metric = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(item => [item.name, item.value]));
const round = n => Math.round(n * 100) / 100;
function summarizeCpu(profile) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const parents = new Map();
  profile.nodes.forEach(node => node.children?.forEach(child => parents.set(child, node.id)));
  const self = new Map(), inclusive = new Map();
  profile.samples?.forEach((id, index) => {
    const ms = (profile.timeDeltas[index] ?? 0) / 1000;
    self.set(id, (self.get(id) ?? 0) + ms);
    for (let cursor = id; cursor; cursor = parents.get(cursor)) inclusive.set(cursor, (inclusive.get(cursor) ?? 0) + ms);
  });
  const top = values => [...values].map(([id, time]) => ({ ...nodes.get(id).callFrame, ms: round(time) }))
    .filter(item => !["(root)", "(idle)", "(program)"].includes(item.functionName))
    .sort((a, b) => b.ms - a.ms).slice(0, 30);
  return { self: top(self), inclusive: top(inclusive) };
}
const results = { throttle, errors, phases: {} };
async function phase(name, action) {
  console.log(`Starting ${name}`);
  await page.evaluate(() => { window.__matrixProfile = { start: performance.now(), longTasks: [], frames: [], events: [], animations: [], reads: {} }; });
  const before = await metric();
  await cdp.send("Profiler.start");
  const start = performance.now();
  let actionResult;
  try { actionResult = await action(); }
  catch (error) {
    const failed = await cdp.send("Profiler.stop").catch(() => null);
    if (failed) writeFileSync(`${folder}/${name}-failed.cpuprofile`, JSON.stringify(failed.profile));
    throw error;
  }
  await delay(350);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const wallMs = performance.now() - start;
  const profile = (await cdp.send("Profiler.stop")).profile;
  const after = await metric();
  const data = await page.evaluate(() => ({ ...window.__matrixProfile, panelVisible: document.querySelector('[data-properties-header]')?.checkVisibility() ?? false }));
  const frames = data.frames.sort((a, b) => a - b);
  const summary = { wallMs: round(wallMs), longTasks: data.longTasks.length,
    blockedMs: round(data.longTasks.reduce((sum, item) => sum + item.duration, 0)), maxTaskMs: round(Math.max(0, ...data.longTasks.map(item => item.duration))),
    p95FrameMs: round(frames[Math.floor(frames.length * .95)] ?? 0), maxFrameMs: round(Math.max(0, ...frames)),
    layoutMs: round((after.LayoutDuration - before.LayoutDuration) * 1000), styleMs: round((after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000),
    scriptMs: round((after.ScriptDuration - before.ScriptDuration) * 1000), taskMs: round((after.TaskDuration - before.TaskDuration) * 1000),
    domNodes: after.Nodes, heapMB: round(after.JSHeapUsedSize / 1024 / 1024), reads: data.reads };
  results.phases[name] = { summary, actionResult, raw: data, cpu: summarizeCpu(profile) };
  writeFileSync(`${folder}/${name}.cpuprofile`, JSON.stringify(profile));
  writeFileSync(`${folder}/results.json`, JSON.stringify(results, null, 2));
  console.log(name, JSON.stringify({ ...summary, reads: Object.fromEntries(Object.entries(summary.reads).map(([key, value]) => [key, { count: value.count, total: round(value.total), max: round(value.maximum) }])) }));
}
const boardId = "guest-matrix-performance";
const selector = id => `.react-flow__node[data-id="${id}"]`;
const select = async id => {
  const box = await (await page.waitForSelector(selector(id))).boundingBox();
  await page.mouse.click(box.x + Math.min(20, box.width / 3), box.y + Math.min(12, box.height / 3));
  await page.waitForSelector(`${selector(id)}.selected`);
};
const type = async id => {
  await page.$eval(`${selector(id)} [data-shape-label-content]`, element => element.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  await page.waitForSelector(`${selector(id)} .ProseMirror[contenteditable="true"]`);
  await page.$eval(`${selector(id)} .ProseMirror`, element => { element.focus(); const selection = getSelection(); const range = document.createRange(); range.selectNodeContents(element); range.collapse(false); selection.removeAllRanges(); selection.addRange(range); });
  const inputMs = [];
  for (const character of " परीक्षणम्") { const start = performance.now(); await page.keyboard.sendCharacter(character); inputMs.push(round(performance.now() - start)); await delay(40); }
  await page.keyboard.press("Escape");
  const ordered = [...inputMs].sort((a, b) => a - b);
  assert.ok(await page.$eval(`${selector(id)} .ProseMirror`, element => element.textContent.includes("परीक्षणम्")), "typing updates the selected Sanskrit cell");
  return { inputMs, p95InputMs: ordered[Math.floor(ordered.length * .95)] };
};
try {
  console.log("Opening seed page");
  await page.goto(`${base}/auth/update-password`, { waitUntil: "networkidle0" });
  await page.evaluate(async boardId => {
    const sutras = ["भूवादयो धातवः १.३.१", "उपदेशेऽजनुनासिक इत् १.३.२", "हलन्त्यम् १.३.३", "न विभक्तौ तुस्माः १.३.४"];
    const meanings = ["भू इत्येवमादयः शब्दाः क्रियावचना धातुसंज्ञा भवन्ति।", "उपदेशे विद्यमानोऽनुनासिकः स्वरः इत्संज्ञकः भवति।", "उपदेशस्य अन्तिमव्यञ्जनम् इत्संज्ञकं भवति।", "उपदेशे विभक्तौ तुस्माः न इत्।"];
    const nodes = [];
    const add = (id, parentId, childOrder, text, extra = {}) => nodes.push({ id, type: "shape", position: { x: 100, y: 100 }, style: { width: 320, height: 100 }, data: {
      text, fontFamily: "Noto Serif Devanagari", fontSize: 28, shapeType: "rectangle", parentId, childOrder, fillOpacity: 1,
      fillColor: "#ffffff", textColor: "#111827", layoutAutoFill: false, ...(id !== "root" ? { matrixRootId: "root" } : {}), ...extra } });
    add("root", null, Array.from({ length: 10 }, (_, i) => `p-${i}`), "आशीर्लिङ्क्रिया — सूत्राणि", {
      layoutMode: "matrix", matrixSizingMode: "children", matrixLeafWidth: 600, matrixLeafHeight: 100, matrixLeafGap: 6,
      layoutFoldCount: 4, matrixFoldRootMode: "divided", matrixBorderFillGaps: true, matrixBorderColor: "#888888", matrixBorderWidth: 3 });
    for (let i = 0; i < 10; i++) {
      add(`p-${i}`, "root", Array.from({ length: 3 }, (_, j) => `g-${i}-${j}`), `${i + 1}. लकारस्य तिबादिः, तस्य आदेशः आगमः च`);
      for (let j = 0; j < 3; j++) {
        add(`g-${i}-${j}`, `p-${i}`, Array.from({ length: 4 }, (_, k) => `n-${i}-${j}-${k}`), ["पदनिर्णयः", "पुरुषनिर्णयः", "वचननिर्णयः"][j]);
        for (let k = 0; k < 4; k++) add(`n-${i}-${j}-${k}`, `g-${i}-${j}`, [], sutras[k], {
          richText: `<p>${sutras[k]}</p><p style="font-size:80%">${meanings[k]}</p>` });
      }
    }
    const edges = nodes.filter(node => node.data.parentId).map(node => ({ id: `edge-${node.id}`, source: node.data.parentId, target: node.id, type: "branch" }));
    const request = indexedDB.open("manojalam-guest-boards", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("boards", { keyPath: "id" });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => { const tx = db.transaction("boards", "readwrite"); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore("boards").put({ id: boardId, title: "161-cell Sanskrit performance fixture", storageMode: "local", accessRole: "owner",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges, settings: {}, viewport: { x: 80, y: 50, zoom: .27 } } }); });
    db.close();
  }, boardId);
  console.log("Seeded disposable 161-cell board");
  await phase("load", async () => {
    await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: "networkidle0", timeout: 45_000 });
    await page.waitForSelector("[data-matrix-repeated-cell]");
    await page.evaluate(() => document.fonts.ready);
  });
  await delay(1500);
  results.visibleCells = await page.$$eval(".react-flow__node", nodes => nodes.length);
  assert.ok(results.visibleCells >= 140, "the benchmark mounts the full-size matrix fixture");
  await page.screenshot({ path: `${folder}/fixture.png` });
  await phase("idle", () => delay(2000));
  await phase("leaf-selection-panel-open", async () => {
    for (const id of ["n-0-0-0", "n-0-0-1", "n-0-0-2", "n-0-0-3", "n-0-1-0"]) await select(id);
  });
  await phase("typing-panel-open", () => type("n-0-1-0"));
  await phase("leaf-selection-warm", async () => {
    for (const id of ["n-0-0-0", "n-0-0-1", "n-0-0-2", "n-0-0-3", "n-0-1-0"]) await select(id);
  });
  await page.click('[aria-label="Close editing panel"]');
  await phase("typing-panel-closed", () => type("n-0-1-0"));
  assert.equal(results.phases["typing-panel-closed"].raw.panelVisible, false, "closed-panel typing keeps the comparison panel closed");
  await phase("pan-leaf-selected", async () => { await page.mouse.move(1550, 1000); await page.mouse.down({ button: "middle" }); await page.mouse.move(1590, 1020, { steps: 30 }); await page.mouse.up({ button: "middle" }); });
  await phase("zoom", async () => { for (let i = 0; i < 3; i++) { await page.click('[aria-label="Zoom in"]'); await page.click('[aria-label="Zoom out"]'); } });
  await phase("root-selection", () => select("root"));
  await phase("pan-root-selected", async () => { await page.mouse.move(1550, 1000); await page.mouse.down({ button: "middle" }); await page.mouse.move(1510, 980, { steps: 30 }); await page.mouse.up({ button: "middle" }); });
  await phase("continuous-leaf-resize", async () => {
    await select("n-0-0-0");
    const handle = await page.waitForSelector(`${selector("n-0-0-0")} .react-flow__resize-control.handle.bottom.right`);
    const box = await handle.boundingBox();
    const before = await page.$eval(selector("n-0-0-0"), element => element.getBoundingClientRect().width);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 30, { steps: 30 });
    const during = await page.$eval(selector("n-0-0-0"), element => element.getBoundingClientRect().width);
    await page.mouse.up();
    assert.ok(during > before + 20, "resizing updates cell geometry during the drag");
    return { before, during };
  });
  assert.deepEqual(errors, []);
  console.log(`Profiles and timing summaries saved to ${folder}`);
} catch (error) {
  results.failure = String(error);
  await page.screenshot({ path: `${folder}/failure.png` }).catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  writeFileSync(`${folder}/results.json`, JSON.stringify(results, null, 2));
  await browser.close();
}
