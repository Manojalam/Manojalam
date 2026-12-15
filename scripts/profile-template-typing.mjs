// Disposable guest-board benchmark. Compare runs on the same machine and build type.
// BOARD_TEST_URL sets the origin. PROFILE_TEMPLATE_REPEATS defaults to 75.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = new URL(process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281").origin;
const repeats = Number(process.env.PROFILE_TEMPLATE_REPEATS ?? 75);
assert.ok(Number.isInteger(repeats) && repeats >= 1 && repeats <= 250, "Choose 1–250 repeated rows");
const boardId = "guest-heavy-template-performance";
const cell = '[data-id="table"] [data-cell-row="row0"][data-cell-column="col0"]';
const input = cell + ' [data-inline-template] textarea[data-template-control="result"]';
const answer = cell + ' [data-field-label="result"]';
const heading = cell + ' [data-field-label="heading"]';
const neighbor = '[data-id="table"] [data-cell-row="row0"][data-cell-column="col1"]';
const typed = " परीक्षणम्".repeat(3);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const round = value => Math.round(value * 10) / 10;

async function seed({ boardId, repeats }) {
  const template = {
    id: "heavy-template", name: "Sanskrit derivation",
    style: { fillColor: "", borderColor: "", textColor: "#111827", fontFamily: "Noto Serif Devanagari", fontSize: 22, lineSpacing: 1.5, width: 650 },
    fieldLinks: [{ from: "result", to: "heading", mode: "live" }],
    rows: [
      { id: "title", indent: 0, fields: [{ id: "heading", label: "Final form", kind: "text", color: "#be185d", fontSize: 30, bold: true }] },
      { id: "row", indent: 0, fields: [
        { id: "result", label: "Result", kind: "text", color: "#7c2d12" },
        { id: "sutra", label: "Sūtra", kind: "sutra", color: "#14532d", fontSize: 26, bold: true },
        { id: "meaning", label: "Sūtrārtha", kind: "multiline", color: "#111827" },
        { id: "note", label: "Note", kind: "text", color: "#1e3a8a", fontSize: 20 },
      ] },
    ],
  };
  const values = text => ({
    result: { text },
    sutra: { text: "भूवादयो धातवः १.३.१", href: "https://ashtadhyayi.com/sutraani/1/3/1" },
    meaning: { text: "भू इत्येवमादयः शब्दाः क्रियावचना धातुसंज्ञा भवन्ति । सर्वधातुके आर्धधातुके च प्रत्यये परे अङ्गस्य गुणादेशः भवति ।" },
    note: { text: "उदाहरणे प्रकृतिप्रत्ययविभागः प्रदर्श्यते ।" },
  });
  const columns = [{ id: "col0", name: "Derivation" }, { id: "col1", name: "Related derivation" }];
  const rows = Array.from({ length: 6 }, (_, row) => ({
    id: "row" + row, cells: ["", ""],
    templates: Object.fromEntries(columns.map(({ id }, col) => [id, {
      template, independent: true,
      sections: [{
        id: "section-one", values: values(col ? "गच्छति" : "भवति"), extraRows: ["सूत्रार्थस्य विस्तृतं विवरणम् ।"],
        rowRepeats: Array.from({ length: row === 0 && col === 0 ? repeats : 3 }, (_, i) => ({
          id: "repeat" + i, rowId: "row", newLine: true, values: values("भू + तिप् → भवति " + i),
        })),
      }],
    }])),
  }));
  const content = {
    nodes: [{ id: "table", type: "table", position: { x: 30, y: 80 }, style: { width: 1350, height: 650 },
      data: { table: { columns, rows }, text: "Sanskrit derivations", fontFamily: "Noto Serif Devanagari", fontSize: 22 } }],
    edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 0.75 },
  };
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("manojalam-guest-boards", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("boards", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const now = new Date().toISOString();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("boards", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    tx.objectStore("boards").add({ id: boardId, title: "Typing fixture", storageMode: "local", accessRole: "owner", createdAt: now, updatedAt: now, content });
  });
  db.close();
}

async function measure(page) {
  const session = await page.createCDPSession();
  await session.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await session.send("Performance.getMetrics")).metrics.map(item => [item.name, item.value]));
  await page.$eval(input, element => {
    element.setSelectionRange(element.value.length, element.value.length);
    const timings = { longTasks: [], frames: [] };
    const start = performance.now();
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) if (entry.startTime >= start) timings.longTasks.push(entry.duration);
    });
    observer.observe({ type: "longtask" });
    // The second frame is a proxy for the first paint after input, not a hardware display timestamp.
    element.addEventListener("beforeinput", () => {
      const t = performance.now();
      requestAnimationFrame(() => requestAnimationFrame(() => timings.frames.push(performance.now() - t)));
    });
    window.finishTypingSample = () => { observer.disconnect(); return timings; };
  });
  const before = await metrics();
  const start = performance.now();
  for (const character of typed) {
    await page.keyboard.sendCharacter(character);
    await pause(35);
  }
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const wallMs = round(performance.now() - start);
  const after = await metrics();
  const { longTasks, frames } = await page.evaluate(() => window.finishTypingSample());
  await session.detach();
  assert.equal(frames.length, [...typed].length, "Every character reached the focused field");
  frames.sort((a, b) => a - b);
  const delta = key => round(1000 * (after[key] - before[key]));
  return {
    repeats, inputs: frames.length, wallMs, scriptMs: delta("ScriptDuration"), layoutMs: delta("LayoutDuration"),
    styleMs: delta("RecalcStyleDuration"), longTasks: longTasks.length, maxTaskMs: round(Math.max(0, ...longTasks)),
    p50InputToFrameMs: round(frames[Math.ceil(frames.length * 0.5) - 1]),
    p95InputToFrameMs: round(frames[Math.ceil(frames.length * 0.95) - 1]),
  };
}

const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true, protocolTimeout: 30000,
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", dialog => { if (dialog.type() === "beforeunload") void dialog.accept(); else void dialog.dismiss(); });
  page.setDefaultTimeout(20000);
  await page.setViewport({ width: 1920, height: 1100 });
  await page.setRequestInterception(true);
  page.on("request", request => {
    const url = new URL(request.url());
    void (url.origin === base || ["blob:", "data:"].includes(url.protocol) ? request.continue() : request.abort());
  });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(seed, { boardId, repeats });
  await page.goto(base + "/app/boards/" + boardId, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(answer, { visible: true });
  await page.evaluate(() => document.fonts.ready);
  const neighborText = () => page.$eval(neighbor, el => el.textContent);
  const originalNeighbor = await neighborText();
  const expected = "भवति" + typed;
  await page.locator(answer).click();
  await page.waitForSelector(input, { visible: true });
  await page.keyboard.press("Escape");
  await page.waitForSelector(input, { hidden: true });
  await page.locator('[role="tab"][aria-controls="properties-template"]').click();
  await page.locator(answer).click();
  await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, input);
  assert.equal(await page.$eval(input, el => el.value), "भवति");
  assert.equal(await page.$$eval(cell + " [data-inline-row]", rows => rows.length), repeats + 2);
  await pause(500);

  const summary = await measure(page);
  assert.equal(await page.$eval(input, el => el.value), expected);
  await page.waitForFunction((selector, text) => document.querySelector(selector)?.textContent === text,
    {}, cell + ' [data-row-field="heading"]', expected);
  // Check autosave while the field still owns focus. Blurring it would force
  // a commit and mask a stalled autosave.
  await page.waitForFunction(async ({ boardId, expected }) => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open("manojalam-guest-boards", 1);
      request.onsuccess = () => resolve(request.result);
    });
    const saved = await new Promise(resolve => {
      const request = db.transaction("boards").objectStore("boards").get(boardId);
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    const values = saved.content.nodes[0].data.table.rows[0].templates.col0.sections[0].values;
    return values.result.text === expected && values.heading?.text === expected;
  }, { polling: 200 }, { boardId, expected });
  assert.ok(await page.$eval(input, element => element === document.activeElement));
  await page.keyboard.press("Escape");
  await page.waitForSelector(input, { hidden: true });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(answer, { visible: true });
  assert.equal(await page.$eval(answer, el => el.textContent), expected);
  assert.equal(await page.$eval(heading, el => el.textContent), expected);
  assert.equal(await neighborText(), originalNeighbor);
  assert.deepEqual(errors, []);
  console.log("Inline typing", JSON.stringify(summary));
  console.log("PASS linked heading, neighboring cell and reload");
} finally {
  await browser.close();
}
