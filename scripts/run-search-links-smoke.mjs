// Run against BOARD_TEST_URL in an isolated Chrome profile with a local guest board.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = new URL(process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281").origin;
const id = "guest-search-links";
const refs = ["भूवादयो धातवः १.३.१", "उपदेशेऽजनुनासिक इत् १.३.२", "हलन्त्यम् १.३.३", "न विभक्तौ तुस्माः १.३.४"]
  .map((label, i) => [label, "https://ashtadhyayi.com/sutraani/1/3/" + (i + 1)]);
const oldURL = "https://example.org/old";
const newURL = "https://example.org/revised";
const target = "https://example.org/note";
const keep = ["परस्मैपदानां णलतुसुस्थलथुसणल्वमाः ३.४.८२", "https://ashtadhyayi.com/sutraani/3/4/82"];
const remove = ["असंयोगाल्लिट् कित् १.२.५", "https://ashtadhyayi.com/sutraani/1/2/5"];
const meaning = "अर्थः, उदाहरणम्";

async function seed({ id, refs, oldURL, deletion }) {
  const template = {
    id: "practice", name: "Prakriya", style: { fontSize: 19, lineSpacing: 1.4, width: 900 },
    rows: [{ id: "step", indent: 0, fields: [
      { id: "root", label: "Dhatu", kind: "text" },
      { id: "refs", label: "Sutra", kind: "sutra", prefix: "[ ", separator: ", ", suffix: " ]" },
      { id: "source", label: "Source", kind: "link" },
    ] }],
  };
  const rules = [refs[0], refs[1], refs[3]];
  const values = {
    root: { text: "पठ्" },
    refs: {
      text: rules.map(([label]) => label).join(", "),
      richText: rules.map(([label, href]) => `<a href="${href}">${label}</a>`).join(", "),
    },
    source: { text: "व्याख्या", href: oldURL },
  };
  const table = {
    columns: [{ id: "col", name: "Steps", width: 900 }],
    rows: ["first", "second"].map(id => ({
      id, cells: [id === "second" ? "Extra note" : ""], templates: { col: { independent: true, template, sections: [{ id, values, extraRows: [] }] } },
    })),
  };
  const nodes = [
    { id: "grid", type: "table", position: { x: 100, y: 180 }, style: { width: 900, height: 240 }, data: { text: "", table } },
    { id: "note", type: "shape", position: { x: 100, y: 520 }, style: { width: 600, height: 110 }, data: {
      text: "वार्तिकम् वार्तिकम् वार्तिकम्",
      richText: `<p><strong>वार्तिकम्</strong> <a href="${oldURL}">वार्तिकम्</a> वार्तिकम्</p>`,
    } },
  ];
  if (deletion) {
    const { keep, remove, meaning } = deletion;
    // The target is last in one list, in the middle of another, and outside the table.
    for (const row of table.rows) {
      const items = row.id === "first" ? [keep, remove] : [keep, remove, refs[3]];
      row.templates.col.sections[0].values = { ...values, refs: {
        text: items.map(([label, href]) => label + (href === remove[1] ? " — " + meaning : "")).join(", "),
        richText: items.map(([label, href]) => `<a href="${href}">${label}</a>`
          + (href === remove[1] ? ` — <span data-sutra-meaning="true">${meaning}</span>` : "")).join(", "),
      } };
    }
    nodes[1].data = { text: remove[0], richText: `<p><a href="${remove[1]}">${remove[0]}</a></p>` };
  }
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open("manojalam-guest-boards", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("boards", { keyPath: "id" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const now = new Date().toISOString();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("boards", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    tx.objectStore("boards").add({ id, title: "Search links", accessRole: "owner", storageMode: "local",
      createdAt: now, updatedAt: now, content: { nodes, edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 } } });
  });
  db.close();
}

const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(120000);
const panel = '[role="search"]';
const mode = panel + ' [aria-label="Search mode"]';
const scope = panel + ' [aria-label="Search scope"]';
const url = panel + ' input[aria-label="New URL"]';
const cell = row => `[data-id="grid"] [data-cell-row="${row}"][data-cell-column="col"]`;
const note = '[data-id="note"]';
const button = label => page.locator(`::-p-aria(${label}[role="button"])`).click();
async function ctrl(key) {
  await page.keyboard.down("Control");
  try { await page.keyboard.press(key); } finally { await page.keyboard.up("Control"); }
}
async function openFromCell() {
  await page.locator(cell("first") + ' [data-field-label="root"]').click();
  await page.waitForSelector(cell("first") + " [data-inline-template]");
  await ctrl("f");
  await page.waitForSelector(mode);
  assert.equal(await page.$eval(scope, el => el.value), "cells");
}
async function search(kind, query, count) {
  await page.select(mode, kind);
  await page.locator(panel + ' input[name="board-search"]').fill(query);
  await page.waitForFunction(count => document.querySelector('[role="search"] [role="status"]')?.textContent === "1 of " + count, {}, count);
  const field = kind === "sutra" ? panel + ' input[aria-label="Replacement sūtra"]' : url;
  if (!await page.$(field)) await button("Replace…");
  return page.locator(field);
}
async function verify(selector, expected) {
  await page.waitForFunction((selector, expected) => {
    const links = [...document.querySelectorAll(selector + " a[href]")].map(a => [a.textContent.trim(), a.getAttribute("href")]);
    return JSON.stringify(links) === JSON.stringify(expected);
  }, {}, selector, expected);
}
const rules = (middle, href) => [refs[0], refs[middle], refs[3], ["व्याख्या", href]];
async function checkFinal() {
  await verify(cell("first"), rules(2, newURL));
  await verify(cell("second"), [...rules(2, newURL), ["Extra note", target]]);
  await verify(note, [target, newURL, target].map(href => ["वार्तिकम्", href]));
  assert.equal(await page.$eval(note + " strong", el => el.textContent), "वार्तिकम्");
}

async function checkDeletion(first, second) {
  for (const [row, items] of [["first", first], ["second", second]]) {
    await verify(cell(row), [...items, ["व्याख्या", oldURL]]);
    const text = await page.$eval(cell(row) + ' [data-field-label="root"]', el => el.closest("p").textContent.replace(/\s+/g, " ").trim());
    const labels = items.map(([label, href]) => label + (href === remove[1] ? " — " + meaning : ""));
    assert.equal(text, "पठ् [ " + labels.join(", ") + " ] व्याख्या");
  }
  await verify(note, [remove]);
}

async function removeEveryMatch(accept) {
  let confirmed = false;
  page.once("dialog", dialog => {
    confirmed = dialog.type() === "confirm";
    return accept ? dialog.accept() : dialog.dismiss();
  });
  await button("Remove all");
  assert.ok(confirmed, "Removing all sūtras must prompt before changing the table");
}

try {
  await page.setViewport({ width: 1600, height: 1050 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(seed, { id, refs, oldURL });
  await page.goto(base + "/app/boards/" + id, { waitUntil: "domcontentloaded" });
  await verify(cell("first"), rules(1, oldURL));
  await openFromCell();
  assert.equal(await page.$eval(mode, el => el.value), "text");
  await (await search("sutra", "१.३.२", 1)).fill("1.3.3");
  await page.waitForFunction(() => document.querySelector('[role="search"]')?.textContent.includes("हलन्त्यम्"));
  if (process.env.SEARCH_LINKS_SCREENSHOT) await page.screenshot({ path: process.env.SEARCH_LINKS_SCREENSHOT });
  await button("Replace");
  await verify(cell("first"), rules(2, oldURL));
  await verify(cell("second"), rules(1, oldURL));
  await page.keyboard.press("Escape");
  await page.waitForSelector(panel, { hidden: true });
  await ctrl("z");
  await verify(cell("first"), rules(1, oldURL));

  await openFromCell();
  await page.select(scope, "selection");
  await (await search("sutra", "1.3.2", 2)).fill("1.3.3");
  await button("Replace all");
  for (const row of ["first", "second"]) await verify(cell(row), rules(2, oldURL));
  await page.select(scope, "board");
  const destination = await search("url", oldURL, 3);
  await destination.fill("javascript:alert(1)");
  assert.ok(await page.$$eval(panel + " button", buttons => buttons.some(b => b.textContent === "Replace all" && b.disabled)));
  await destination.fill(newURL);
  await button("Replace all");
  await verify(note, [["वार्तिकम्", newURL]]);
  await (await search("link", "वार्तिकम्", 2)).fill(target);
  await button("Replace all");
  await (await search("link", "Extra note", 1)).fill(target);
  await button("Replace");
  await checkFinal();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await checkFinal();

  const deletionId = id + "-remove";
  await page.evaluate(seed, { id: deletionId, refs, oldURL, deletion: { keep, remove, meaning } });
  await page.goto(base + "/app/boards/" + deletionId, { waitUntil: "domcontentloaded" });
  const original = () => checkDeletion([keep, remove], [keep, remove, refs[3]]);
  const removed = () => checkDeletion([keep], [keep, refs[3]]);
  await original();
  await openFromCell();
  await search("sutra", "३.४.८२", 1);
  await button("Remove sūtra");
  await checkDeletion([remove], [keep, remove, refs[3]]);
  await page.keyboard.press("Escape");
  await page.waitForSelector(panel, { hidden: true });
  await ctrl("z");
  await original();

  await openFromCell();
  await page.select(scope, "selection");
  const newRule = await search("sutra", remove[1], 2);
  await newRule.fill("9.9.999");
  assert.equal(await page.$eval(panel, el => [...el.querySelectorAll("button")]
    .some(b => !b.disabled && /^(Remove all|Replace all)$/.test(b.textContent))), false);
  await newRule.click();
  await ctrl("a");
  await page.keyboard.press("Backspace");
  await removeEveryMatch(false);
  await original();
  await removeEveryMatch(true);
  await removed();
  await page.keyboard.press("Escape");
  await page.waitForSelector(panel, { hidden: true });
  await ctrl("z");
  await original();
  await page.locator('button[title^="Redo"], button[aria-label^="Redo"]').click();
  await removed();
  await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await removed();
  assert.deepEqual(errors, []);
  console.log("PASS cell, table and board link edits, sūtra removal, separators, meanings, scope, cancel, undo/redo, URL safety, styling and reload");
} catch (error) {
  console.error(errors, await page.evaluate(() => document.querySelector('[role="search"]')?.innerText));
  throw error;
} finally {
  await browser.close();
}
