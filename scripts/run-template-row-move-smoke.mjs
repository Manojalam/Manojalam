// Use two cells of the same design in a disposable browser profile. Only one should move.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = new URL(process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281").origin;
const id = "guest-template-row-move";
const initial = ["धातुः", "पठ्", "गम्", "फलम्"];
const urls = ["https://ashtadhyayi.com/sutraani/1/3/1", "https://ashtadhyayi.com/sutraani/1/3/3"];

async function seed({ id, initial, urls }) {
  const field = id => ({ id, label: id, kind: "text" });
  const template = {
    id: "practice", name: "Prakriya", style: { fontSize: 18, lineSpacing: 1.4, width: 500 },
    rows: [
      { id: "heading", indent: 0, fields: [field("title")] },
      { id: "step", indent: 0, fields: [field("root"), { id: "rule", label: "Sūtra", kind: "sutra", copyOnRepeat: false }] },
      { id: "end", indent: 0, fields: [field("result")] },
    ],
  };
  const section = {
    id: "section", extraRows: [],
    values: { title: { text: initial[0] }, root: { text: initial[1] }, rule: { text: "भूवादयो धातवः", href: urls[0] }, result: { text: initial[3] } },
    rowRepeats: [{ id: "repeat", rowId: "step", newLine: true, values: {
      root: { text: initial[2] }, rule: { text: "हलन्त्यम्", href: urls[1] },
    } }],
  };
  const card = { template, independent: true, sections: [section] };
  const table = {
    columns: ["move", "control"].map(id => ({ id, name: id, width: 500 })),
    rows: [{ id: "body", cells: ["", ""], templates: { move: card, control: structuredClone(card) } }],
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
    tx.objectStore("boards").add({ id, title: "Move rows", accessRole: "owner", storageMode: "local", createdAt: now, updatedAt: now,
      content: { nodes, edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 } } });
  });
  db.close();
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
const action = label => page.locator(`[data-template-row-actions] ::-p-aria([name="${label}"][role="button"])`);
const open = () => page.locator(cell("move") + ' [data-field-label="root"]').click();
async function shortcut(modifier, key) {
  await page.keyboard.down(modifier);
  try { await page.keyboard.press(key); } finally { await page.keyboard.up(modifier); }
}
async function select(row) {
  const number = cell("move") + ` [aria-label="Select row ${row}"]`;
  await page.locator(number).click();
  await page.waitForFunction(number => document.activeElement?.matches(number + '[aria-pressed="true"]'), {}, number);
}
async function checkRows(expected, selected) {
  await page.waitForFunction((selector, expected) => {
    const rows = [...document.querySelectorAll(selector + " [data-inline-row]")];
    return rows.length === expected.length && rows.every((row, index) => {
      const field = row.querySelector("[data-row-field], [data-template-control]");
      return (field?.value ?? field?.textContent)?.trim() === expected[index];
    });
  }, {}, cell("move"), expected);
  if (selected) {
    const numbers = await page.$$eval('[data-select-template-row][aria-pressed="true"]', buttons => buttons.map(button => Number(button.textContent)));
    assert.deepEqual(numbers, selected);
    assert.ok(await page.evaluate(() => document.activeElement?.matches('[data-select-template-row][aria-pressed="true"]')));
  }
}
async function checkReadMode(expected) {
  for (const column of ["move", "control"]) {
    await page.waitForSelector(cell(column) + " [data-field-instance]", { visible: true });
    const words = await page.$$eval(cell(column) + ' :is([data-field-label="title"],[data-field-label="root"],[data-field-label="result"])', fields => fields.map(el => el.textContent.trim()));
    const links = await page.$$eval(cell(column) + " a[href]", anchors => anchors.map(a => a.getAttribute("href")));
    assert.deepEqual(words, column === "move" ? expected : initial);
    assert.deepEqual(links, column === "move" ? [...urls].reverse() : urls);
  }
}

try {
  await page.setViewport({ width: 1650, height: 1050 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(seed, { id, initial, urls });
  await page.goto(base + "/app/boards/" + id, { waitUntil: "networkidle0" });
  await open();
  await select(2);
  await action("Move earlier").click();
  await checkRows(["पठ्", "धातुः", "गम्", "फलम्"], [1]);
  assert.ok(await action("Move earlier").map(button => button.disabled).wait());
  await action("Move later").click();
  await checkRows(initial, [2]);

  // Select the repeat and original in reverse order and move them past another definition.
  await select(3);
  await shortcut("Shift", "ArrowUp");
  await checkRows(initial, [2, 3]);
  await shortcut("Alt", "ArrowDown");
  await checkRows(["धातुः", "फलम्", "पठ्", "गम्"], [3, 4]);
  assert.ok(await action("Move later").map(button => button.disabled).wait());
  await shortcut("Alt", "ArrowUp");
  await checkRows(initial, [2, 3]);
  await shortcut("Alt", "ArrowUp");
  const moved = ["पठ्", "गम्", "धातुः", "फलम्"];
  await checkRows(moved, [1, 2]);
  await shortcut("Control", "z");
  await checkRows(initial);
  await shortcut("Control", "y");
  await checkRows(moved);

  await select(2);
  await action("Move earlier").click();
  const final = ["गम्", "पठ्", "धातुः", "फलम्"];
  await checkRows(final, [1]);
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-template-row-actions]", { hidden: true });
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-inline-template]", { hidden: true });
  await checkReadMode(final);
  await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
  await page.reload({ waitUntil: "networkidle0" });
  await checkReadMode(final);
  await open();
  await checkRows(final);
  assert.deepEqual(errors, []);
  console.log("PASS moving originals and repeats, range selection, boundaries, undo/redo, links, cell isolation and reload");
} catch (error) {
  console.error(errors, await page.evaluate(() => document.querySelector('[data-id="grid"]')?.innerText));
  throw error;
} finally {
  await browser.close();
}
