// A temporary guest board. Both the row menu and keyboard shortcuts use a page-only clipboard.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = new URL(process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281").origin;
const id = "guest-template-row-paste";
const source = ["पठ्", "खाद्", "गम्", "भू"];
const target = ["कृ", "वद्", "लिख्"];
const urls = ["https://ashtadhyayi.com/sutraani/1/3/1", "https://ashtadhyayi.com/sutraani/1/3/3"];

async function seed({ id, source, target, urls }) {
  const template = {
    id: "practice", name: "Prakriya", style: { fontSize: 18, lineSpacing: 1.4, width: 500 },
    rows: [{ id: "step", indent: 0, fields: [
      { id: "root", label: "Dhatu", kind: "text" },
      { id: "rule", label: "Sūtra", kind: "sutra", copyOnRepeat: false },
    ] }],
  };
  const rule = {
    text: "भूवादयो धातवः १.३.१, हलन्त्यम् १.३.३",
    richText: `<a href="${urls[0]}">भूवादयो धातवः १.३.१</a>, <a href="${urls[1]}">हलन्त्यम् १.३.३</a>`,
  };
  const card = (words, linked) => {
    const values = text => ({ root: { text }, ...(linked ? { rule } : {}) });
    return { template, independent: true, sections: [{ id: "section", extraRows: [], values: values(words[0]),
      rowRepeats: words.slice(1).map((word, index) => ({ id: "copy" + index, rowId: "step", newLine: true, values: values(word) })),
    }] };
  };
  const table = {
    columns: ["from", "to"].map(id => ({ id, name: id, width: 500 })),
    rows: [{ id: "body", cells: ["", ""], templates: { from: card(source, true), to: card(target, false) } }],
  };
  const nodes = [{ id: "grid", type: "table", position: { x: 80, y: 200 }, style: { width: 1000, height: 360 }, data: { text: "", table } }];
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
    tx.objectStore("boards").add({ id, title: "Paste rows", accessRole: "owner", storageMode: "local", createdAt: now, updatedAt: now,
      content: { nodes, edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 } } });
  });
  db.close();
}

function isolateClipboard() {
  const clipboardData = new DataTransfer();
  Object.defineProperty(navigator, "clipboard", { value: { write: async () => {}, writeText: async () => {} } });
  window.addEventListener("keydown", event => {
    if (!event.ctrlKey || !["c", "v"].includes(event.key)) return;
    // Suppress Chrome's native clipboard access. Route the browser event to the actual focused row.
    event.preventDefault();
    const type = event.key === "c" ? "copy" : "paste";
    const action = new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true });
    event.target.dispatchEvent(action);
    window.rowShortcut = { type, prevented: action.defaultPrevented, types: clipboardData.types, text: clipboardData.getData("text/plain") };
  }, true);
}

const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
page.setDefaultTimeout(12000);
page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const cell = column => `[data-cell-row="body"][data-cell-column="${column}"]`;
const action = label => page.locator(`[data-template-row-actions] button::-p-text(${label})`).click();
async function shortcut(key, modifier = "Control") {
  await page.keyboard.down(modifier);
  try { await page.keyboard.press(key); } finally { await page.keyboard.up(modifier); }
}
async function select(column, row) {
  if (!await page.$(cell(column) + " [data-inline-template]")) {
    await page.locator(cell(column) + ' [data-field-label="root"]').click();
  }
  const number = cell(column) + ` [aria-label="Select row ${row}"]`;
  await page.locator(number).click();
  await page.waitForFunction(number => document.activeElement?.matches(number + '[aria-pressed="true"]'), {}, number);
}
async function checkRows(expected) {
  const selector = cell("to") + " [data-inline-row]";
  await page.waitForFunction((selector, count) => document.querySelectorAll(selector).length === count, {}, selector, expected.length);
  const values = await page.$$eval(selector, rows => rows.map(row => {
    const field = row.querySelector('[data-row-field="root"], [data-template-control="root"]');
    return field.value ?? field.textContent.trim();
  }));
  assert.deepEqual(values, expected);
}
async function checkSaved() {
  for (const column of ["from", "to"]) {
    await page.waitForSelector(cell(column) + " [data-field-instance]", { visible: true });
    const words = await page.$$eval(cell(column) + ' [data-field-label="root"]', fields => fields.map(el => el.textContent.trim()));
    assert.deepEqual(words, column === "from" ? source : ["कृ", "वद्", "गम्", "लिख्"]);
    const links = await page.$$eval(cell(column) + " a[href]", anchors => anchors.map(a => a.getAttribute("href")));
    assert.deepEqual(links, column === "from" ? source.flatMap(() => urls) : urls);
  }
}

try {
  await page.evaluateOnNewDocument(isolateClipboard);
  await page.setViewport({ width: 1650, height: 1050 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(seed, { id, source, target, urls });
  await page.goto(base + "/app/boards/" + id, { waitUntil: "networkidle0" });
  // Select backwards so the copied rows must follow display order, not click order.
  await select("from", 3);
  await shortcut("ArrowUp", "Shift");
  await action("Copy rows");
  await select("to", 2);
  await action("Paste above");
  await checkRows(["कृ", "खाद्", "गम्", "वद्", "लिख्"]);
  await shortcut("z");
  await checkRows(target);
  await select("to", 2);
  await action("Paste below");
  await checkRows(["कृ", "वद्", "खाद्", "गम्", "लिख्"]);
  await shortcut("z");
  await checkRows(target);

  await select("from", 3);
  await shortcut("c");
  const copy = await page.evaluate(() => window.rowShortcut);
  assert.ok(copy.prevented && copy.types.includes("application/x-manojalam-template-rows"));
  assert.match(copy.text, /^गम्.*हलन्त्यम्/u);
  await select("to", 2);
  await shortcut("v");
  assert.ok(await page.evaluate(() => window.rowShortcut.type === "paste" && window.rowShortcut.prevented));
  await checkRows(["कृ", "वद्", "गम्", "लिख्"]);
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-inline-template]", { hidden: true });
  await checkSaved();
  await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
  await page.reload({ waitUntil: "networkidle0" });
  await checkSaved();
  assert.deepEqual(errors, []);
  console.log("PASS single and multi-row paste, insertion order, one-step undo, shortcuts, links and reload");
} catch (error) {
  console.error(errors, await page.evaluate(() => document.querySelector('[data-id="grid"]')?.innerText));
  throw error;
} finally {
  await browser.close();
}
