// Only a temporary Chrome profile sees this guest board.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = new URL(process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281").origin;
const id = "guest-find-table-cells";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => { if (dialog.type() === "beforeunload") void dialog.accept(); else void dialog.dismiss(); });
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(120000);
await page.setRequestInterception(true);
page.on("request", request => {
  const url = new URL(request.url());
  if (url.origin === base || ["data:", "blob:"].includes(url.protocol)) void request.continue();
  else void request.abort();
});

async function seed(id) {
  const template = {
    id: "prakriya", name: "Prakriya",
    style: { fillColor: "", borderColor: "", textColor: "#334155", fontSize: 20, lineSpacing: 1.4, width: 300 },
    rows: [{ id: "step", indent: 0, fields: [
      { id: "ending", label: "Pratyaya", kind: "text", color: "#2563eb" },
      { id: "note", label: "Explanation", kind: "text", color: "#334155" },
    ] }],
  };
  const values = { ending: { text: "महे" }, note: { text: "महे" } };
  const columns = ["left", "middle", "right"].map(id => ({ id, name: id, width: 260 }));
  const templates = Object.fromEntries(columns.map(column => [column.id, {
    independent: true, template,
    sections: [{ id: "one", values, extraRows: [], rowRepeats: [{ id: "copy", rowId: "step", values, newLine: true }] }],
  }]));
  const table = { columns, rows: [
    { id: "plain", cells: ["कृतिः", "कृतिः कृतिः", "कृतिः"], richCells: { middle: "<p><strong>कृतिः</strong> कृतिः</p>" } },
    { id: "practice", cells: ["", "Extra note", ""], templates },
    { id: "words", cells: ["मतिः मति", "मति, विमति", "मति। Pit pit Pitta"], richCells: { middle: "<p><strong>मति</strong>, विमति</p>" } },
  ] };
  const nodes = [
    { id: "grid", type: "table", position: { x: 160, y: 250 }, style: { width: 780, height: 225 }, data: { table, text: "" } },
    { id: "outside", type: "shape", position: { x: 160, y: 590 }, style: { width: 240, height: 110 }, data: { text: "कृतिः" } },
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
    tx.objectStore("boards").put({ id, title: "Cell scope", storageMode: "local", accessRole: "owner", createdAt: now, updatedAt: now,
      content: { nodes, edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 } } });
  });
  db.close();
}

const panel = '[role="search"]';
const scope = panel + ' [aria-label="Search scope"]';
const fields = panel + ' [aria-label="Template field"]';
const query = panel + ' input[name="board-search"]';
const replacement = panel + ' [aria-label="Replace with"]';
const cell = (column, row = "plain") => `[data-id="grid"] [data-cell-row="${row}"][data-cell-column="${column}"]`;
const button = text => page.locator(`::-p-aria(${text}[role="button"])`).click();
async function control(key) {
  await page.keyboard.down("Control");
  try { await page.keyboard.press(key); } finally { await page.keyboard.up("Control"); }
}
async function open(text) {
  await control("f");
  await page.waitForSelector(scope);
  assert.equal(await page.$eval(scope, el => el.value), "cells");
  await page.locator(query).fill(text);
}
async function match(status, target) {
  await page.waitForFunction((status, target) => {
    const active = [...(CSS.highlights.get("board-search-active") ?? [])][0];
    return document.querySelector('[role="search"] [role="status"]')?.textContent === status
      && (target ? !!active?.startContainer.parentElement.closest(target) : !active);
  }, {}, status, target);
}
async function replace(text, all) {
  if (!await page.$(replacement)) await button("Replace…");
  await page.locator(replacement).fill(text);
  await button(all ? "Replace all" : "Replace");
}
async function checkPlain(middle, right) {
  await page.waitForFunction((middle, right) => {
    const value = column => document.querySelector(`[data-cell-row="plain"][data-cell-column="${column}"] p`)?.textContent;
    return value("middle") === middle && value("right") === right;
  }, {}, middle, right);
  assert.equal(await page.$eval(cell("left") + " p", el => el.textContent), "कृतिः");
  assert.equal(await page.$eval('[data-id="outside"] p', el => el.textContent), "कृतिः");
}
async function undo() {
  await page.keyboard.press("Escape");
  await page.waitForSelector(panel, { hidden: true });
  await control("z");
  await checkPlain("कृतिः कृतिः", "कृतिः");
}

async function checkWordFilters() {
  const left = cell("left", "words"), middle = cell("middle", "words"), right = cell("right", "words");
  const whole = panel + ' button[aria-label="Whole words"]';
  const exactCase = panel + ' button[aria-label="Match case"]';
  await page.locator(left).click();
  await open("मति");
  await match("1 of 2", left);
  assert.equal(await page.$eval(whole, el => el.getAttribute("aria-pressed")), "false");
  await page.select(scope, "selection");
  await match("1 of 5", left);
  await page.click(whole);
  await match("1 of 3", left);
  assert.equal(await page.$eval(whole, el => el.getAttribute("aria-pressed")), "true");
  // A cell boundary separates words even when the next cell starts with a letter.
  assert.deepEqual(await page.evaluate(() => [...CSS.highlights.get("board-search-match")].map(range => [
    range.startContainer.parentElement.closest("[data-cell-column]").dataset.cellColumn,
    range.toString(),
  ])), [["left", "मति"], ["middle", "मति"], ["right", "मति"]]);
  await page.keyboard.press("Tab");
  await match("2 of 3", middle);
  await page.locator(query).fill("pit");
  await match("1 of 2", right);
  await page.click(exactCase);
  await match("1 of 1", right);
  assert.equal(await page.evaluate(() => [...CSS.highlights.get("board-search-active")][0].toString()), "pit");
  await page.locator(query).fill("मति");
  await match("1 of 3", left);
  await replace("बुद्धि", true);
  await match("No matches");
  const row = () => page.$$eval('[data-id="grid"] [data-cell-row="words"] p', ps => ps.map(p => p.textContent));
  assert.deepEqual(await row(), ["मतिः बुद्धि", "बुद्धि, विमति", "बुद्धि। Pit pit Pitta"]);
  assert.equal(await page.$eval(middle + " strong", el => el.textContent), "बुद्धि");
  await undo();
  await page.waitForFunction(selector => document.querySelector(selector)?.textContent === "मति", {}, middle + " strong");
  assert.deepEqual(await row(), ["मतिः मति", "मति, विमति", "मति। Pit pit Pitta"]);
  console.log("PASS whole words, case, cell boundaries, punctuation, highlights, replace all and Undo");
}

try {
  await page.setViewport({ width: 1700, height: 1050 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(seed, id);
  await page.goto(base + "/app/boards/" + id, { waitUntil: "domcontentloaded" });
  await page.locator(cell("middle")).click();
  await open("कृतिः");
  await match("1 of 2", cell("middle"));
  // Visit the whole table and the board, then return to the original cell.
  await page.select(scope, "selection");
  await match("1 of 4", cell("left"));
  await page.select(scope, "board");
  await match("1 of 5", cell("left"));
  await page.select(scope, "cells");
  await match("1 of 2", cell("middle"));
  await page.keyboard.press("Tab");
  await match("2 of 2", cell("middle"));
  await replace("गतिः", false);
  await checkPlain("कृतिः गतिः", "कृतिः");
  assert.equal(await page.$eval(cell("middle") + " strong", el => el.textContent), "कृतिः");
  await undo();

  await page.locator(cell("middle")).click();
  await page.keyboard.down("Shift");
  try { await page.click(cell("right")); } finally { await page.keyboard.up("Shift"); }
  await page.waitForFunction(() => document.querySelectorAll('[data-cell-selected="true"]').length === 2);
  await open("कृतिः");
  await match("1 of 3", cell("middle"));
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await match("3 of 3", cell("right"));
  await replace("गतिः", true);
  await match("No matches");
  await checkPlain("गतिः गतिः", "गतिः");
  await undo();

  // Both fields and all three cells have the same answer, twice per cell.
  const ending = cell("middle", "practice") + ' [data-field-label="ending"]';
  await page.locator(ending).click();
  await page.waitForSelector('[data-inline-template] [aria-label="Pratyaya"]');
  await open("महे");
  await match("1 of 4", ending);
  await page.select(scope, "selection");
  await match("1 of 12", cell("left", "practice"));
  await page.select(scope, "cells");
  await match("1 of 4", ending);
  await page.select(fields, JSON.stringify(["prakriya", "ending"]));
  await match("1 of 2", ending);
  await replace("महि", true);
  await match("No matches");
  for (const column of ["left", "middle", "right"]) {
    const contents = await page.$$eval(cell(column, "practice") + ' :is([data-field-label="ending"], [data-field-label="note"])', els => els.map(el => el.textContent.trim()));
    const expected = column === "middle" ? "महि" : "महे";
    assert.deepEqual(contents, [expected, "महे", expected, "महे"], column);
  }
  await page.select(fields, "");
  await page.locator(query).fill("Extra note");
  await match("1 of 1", cell("middle", "practice"));
  await replace("Edited note", true);
  await match("No matches");
  assert.equal(await page.$eval(cell("middle", "practice") + " textarea[data-table-input]", el => el.value), "Edited note");
  // A new Ctrl+F from a different cell re-captures the selection. Search
  // navigation alone must never redirect a subsequent Replace all.
  await page.locator(cell("right", "practice") + ' [data-field-label="ending"]').click();
  await page.waitForSelector('[data-inline-template] [aria-label="Pratyaya"]');
  await open("महे");
  await match("1 of 4", cell("right", "practice"));
  await replace("तिप्", true);
  await match("No matches");
  await page.keyboard.press("Escape");
  await page.waitForFunction(async id => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open("manojalam-guest-boards", 1);
      request.onsuccess = () => resolve(request.result);
    });
    const saved = await new Promise(resolve => {
      const request = db.transaction("boards").objectStore("boards").get(id);
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return saved.content.nodes[0].data.table.rows[1].templates.right.sections[0].values.ending.text === "तिप्";
  }, { polling: 200 }, id);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(ending);
  for (const column of ["left", "middle", "right"]) {
    const contents = await page.$$eval(cell(column, "practice") + ' :is([data-field-label="ending"], [data-field-label="note"])', els => els.map(el => el.textContent.trim()));
    const expected = column === "middle" ? "महि" : "महे";
    assert.deepEqual(contents, column === "right" ? Array(4).fill("तिप्") : [expected, "महे", expected, "महे"], column);
  }
  await checkWordFilters();
  assert.deepEqual(errors, []);
  console.log("PASS cell, table and board scopes, navigation, replace, range replace all, undo, repeated Pratyaya, extra notes and reload");
} catch (error) {
  console.error(errors, await page.evaluate(() => ({
    search: document.querySelector('[role="search"]')?.innerText,
    scope: document.querySelector('[aria-label="Search scope"]')?.value,
    selected: [...document.querySelectorAll('[data-cell-selected="true"]')].map(el => [el.dataset.cellRow, el.dataset.cellColumn]),
    active: [...(CSS.highlights.get("board-search-active") ?? [])].map(range => range.toString()),
    table: document.querySelector('[data-id="grid"] table')?.innerText,
  })));
  throw error;
} finally {
  await browser.close();
}
