// Disposable guest board. Record clipboard writes within this page.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281";
const id = "guest-copy-object-text";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});

async function seed(id) {
  const template = {
    id: "prakriya", name: "Prakriya",
    style: { fillColor: "", borderColor: "", textColor: "#334155", fontSize: 18, lineSpacing: 1.4, width: 400 },
    rows: [{ id: "step", indent: 0, fields: [
      { id: "ending", label: "Pratyaya", kind: "text", color: "#2563eb" },
      { id: "rule", label: "Sūtra", kind: "sutra", color: "#334155" },
    ] }],
  };
  const values = {
    ending: { text: "महे" },
    rule: { text: "हलन्त्यम् १.३.३", href: "https://ashtadhyayi.com/sutraani/1/3/3" },
  };
  const sections = [{ id: "one", values, extraRows: [], rowRepeats: [
    { id: "copy", rowId: "step", values: { ending: { text: "पठ्" } }, newLine: true },
    { id: "second", rowId: "step", values: { ending: { text: "गम्" } }, newLine: true },
  ] }];
  const table = {
    columns: [{ id: "left", name: "Practice", width: 440 }, { id: "right", name: "Other", width: 200 }],
    rows: [
      { id: "plain", cells: ["पपाठ", "पठति"] },
      { id: "filled", cells: ["Extra note", "Unrelated"], templates: { left: { template, sections, independent: true } } },
    ],
  };
  const nodes = [
    { id: "grid", type: "table", position: { x: 100, y: 120 }, style: { width: 640, height: 260 }, data: { table, text: "" } },
    { id: "outside", type: "shape", position: { x: 100, y: 460 }, style: { width: 260, height: 120 },
      data: { text: "कृतिः", richText: '<p><a href="https://example.org/word">कृतिः</a></p>' } },
    { id: "matrix", type: "shape", position: { x: 440, y: 460 }, style: { width: 480, height: 250 },
      data: { text: "stale", cardTemplateId: template.id, cardTemplateSnapshot: template, cardSections: sections, matrixCell: true } },
  ];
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
    tx.objectStore("boards").put({ id, title: "Copy text", storageMode: "local", accessRole: "owner", createdAt: now, updatedAt: now,
      content: { nodes, edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 } } });
  });
  db.close();
}

try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(90000);
  await page.setViewport({ width: 1500, height: 1000 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(seed, id);
  await page.goto(base + "/app/boards/" + id, { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    navigator.clipboard.write = async ([item]) => {
      const read = async type => (await item.getType(type)).text();
      window.copied = { text: await read("text/plain"), html: await read("text/html") };
    };
  });
  const field = '[data-template-control="ending"]';
  const left = '[data-cell-row="filled"][data-cell-column="left"]';
  const copy = async (selector = '#board-properties [aria-label="Copy text"]') => {
    await page.evaluate(() => { window.copied = null; });
    await page.locator(selector).click();
    await page.waitForFunction(() => !!window.copied);
    return page.evaluate(() => window.copied);
  };
  const copyEvent = () => page.evaluate(() => {
    const clipboardData = new DataTransfer();
    const event = new ClipboardEvent("copy", { clipboardData, bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(event);
    return { text: clipboardData.getData("text/plain"), html: clipboardData.getData("text/html"),
      types: clipboardData.types, prevented: event.defaultPrevented };
  });
  await page.click('[data-id="outside"]', { offset: { x: 24, y: 24 } });
  const object = await copy();
  assert.equal(object.text, "कृतिः");
  assert.match(object.html, /href="https:\/\/example.org\/word"/);
  assert.ok((await copyEvent()).types.includes("application/x-manojalam-nodes"));
  await page.click('[data-cell-row="plain"][data-cell-column="left"]');
  assert.equal((await copy()).text, "पपाठ");
  await page.keyboard.down("Shift");
  await page.click('[data-cell-row="plain"][data-cell-column="right"]');
  await page.keyboard.up("Shift");
  assert.equal((await copy()).text, "पपाठ\tपठति");
  await page.click(left + " [data-field-instance]");
  await page.waitForSelector(left + " " + field, { visible: true });
  await page.$eval(left + " " + field, input => input.select());
  assert.equal((await copyEvent()).prevented, false, "A highlighted field keeps native copy");
  await page.keyboard.sendCharacter("अतुस्");
  const cell = await copy();
  assert.match(cell.text, /^अतुस्.*हलन्त्यम् १.३.३\nपठ्\nगम्\nExtra note$/u);
  assert.match(cell.html, /href="https:\/\/ashtadhyayi.com\/sutraani\/1\/3\/3"/);
  assert.doesNotMatch(cell.html, /data-field-instance|Unrelated/);
  await page.click(left + " [data-edit-sutra]");
  const sutra = await copy('[aria-label="Copy sūtra text"]');
  assert.equal(sutra.text, "हलन्त्यम् १.३.३");
  assert.match(sutra.html, /href="https:\/\/ashtadhyayi.com\/sutraani\/1\/3\/3"/);
  await page.click('[aria-label="Close lookup"]');
  await page.click(left + ' [aria-label="Select row 1"]');
  await page.keyboard.down("Shift");
  await page.click(left + ' [aria-label="Select row 2"]');
  await page.keyboard.up("Shift");
  const rows = await copy("[data-template-row-actions] button::-p-text(Copy text)");
  assert.equal(rows.text, cell.text.split("\n").slice(0, 2).join("\n"));
  assert.match(rows.html, /href="https:\/\/ashtadhyayi.com\/sutraani\/1\/3\/3"/);
  const shortcut = await copyEvent();
  assert.equal(shortcut.text, rows.text);
  assert.deepEqual(shortcut.types.sort(), ["application/x-manojalam-template-rows", "text/html", "text/plain"]);
  // Capture the browser's real shortcut target, but keep writes in page memory.
  await page.evaluate(() => {
    document.addEventListener("copy", event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const clipboardData = new DataTransfer();
      event.target.dispatchEvent(new ClipboardEvent("copy", { clipboardData, bubbles: true, cancelable: true }));
      window.shortcutText = clipboardData.getData("text/plain");
    }, { capture: true, once: true });
  });
  await page.keyboard.down("Control");
  await page.keyboard.press("c");
  await page.keyboard.up("Control");
  assert.equal(await page.evaluate(() => window.shortcutText), rows.text);
  await page.click('[data-id="matrix"] [data-field-instance]');
  await page.waitForSelector('[data-id="matrix"] ' + field, { visible: true });
  const matrix = await copy();
  assert.match(matrix.text, /^महे.*हलन्त्यम् १.३.३\nपठ्\nगम्$/u);
  assert.deepEqual(errors, []);
  console.log("Copy text passed for ordinary objects, a cell, ranges, filled template rows, a single sūtra, links and matrix cells.");
} finally {
  await browser.close();
}
