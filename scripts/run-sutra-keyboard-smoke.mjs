// A guest-only table with a linked first line, a table size override and a
// legacy answer that still carries the old font size inside a nested span.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = new URL(process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281").origin;
const id = "guest-inline-sutra-keys";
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
await page.setViewport({ width: 1550, height: 950 });
await page.setRequestInterception(true);
page.on("request", request => {
  const url = new URL(request.url());
  if (url.origin === base || ["data:", "blob:"].includes(url.protocol)) void request.continue();
  else void request.abort();
});

async function seed(id) {
  const text = (id, label, props = {}) => ({ id, label, kind: "text", color: "", ...props });
  const template = {
    id: "practice", name: "Prakriya",
    style: { fillColor: "", borderColor: "", textColor: "#334155", fontSize: 22, lineSpacing: 1.5, width: 700 },
    fieldLinks: [{ from: "result", to: "heading", mode: "live" }],
    rows: [
      { id: "headingRow", indent: 0, fields: [text("heading", "Form", { bold: true, fontSize: 26, color: "#fb80ca" })] },
      { id: "step", indent: 1, fields: [
        text("root", "Dhatu"), text("suffix", "Pratyaya", { prefix: "+ " }),
        text("sutra", "Sutra", { kind: "sutra", prefix: "[ ", suffix: " ]", separator: ", " }),
        text("note", "Explanation"),
      ] },
      { id: "reference", indent: 1, fields: [text("lookup", "Reference", { kind: "sutra" })] },
      { id: "last", indent: 1, fields: [text("result", "FinalForm")] },
    ],
  };
  const cell = result => ({ template, independent: true, sections: [{ id: "one", extraRows: [], values: {
    root: { text: "पठ्" }, suffix: { text: "अ" }, result: { text: result },
    heading: { text: result, richText: '<span style="font-size: 18px">' + result + "</span>" },
  } }] });
  const data = { text: "", fontSize: 20, tableTextStyle: { fontSize: 20 }, table: {
    columns: [{ id: "col", name: "एकवचनम्", width: 760 }],
    rows: [{ id: "a", cells: [""], templates: { col: cell("पपाठ") } }, { id: "b", cells: [""], templates: { col: cell("बभूव") } }],
  } };
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("manojalam-guest-boards", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("boards", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction("boards", "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    const now = new Date().toISOString();
    tx.objectStore("boards").put({ id, title: "Keyboard and type size", storageMode: "local", accessRole: "owner",
      createdAt: now, updatedAt: now, content: {
        nodes: [{ id: "table", type: "table", position: { x: 140, y: 140 }, style: { width: 760, height: 400 }, data }],
        edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 },
      } });
  });
  db.close();
}

const first = '[data-cell-row="a"]';
const second = '[data-cell-row="b"]';
const title = ' [data-field-label="heading"]';
const active = first + " [data-inline-template]";
const suffix = active + ' textarea[aria-label="Pratyaya"]';
const search = '[data-inline-template-popup] input[role="combobox"]';
const selected = '[data-inline-template-popup] [role="option"][aria-selected="true"]';
const waitFocus = selector => page.waitForFunction(selector => document.activeElement?.matches(selector), {}, selector);
const press = key => page.keyboard.press(key);
const rowCount = () => page.$$eval(active + " [data-inline-row]", rows => rows.length);
async function jump(key, selector) {
  await page.keyboard.down("Alt");
  try { await press(key); } finally { await page.keyboard.up("Alt"); }
  await waitFocus(selector);
  assert.equal(await rowCount(), 4);
}
async function previous() {
  await page.keyboard.down("Shift");
  try { await press("Tab"); } finally { await page.keyboard.up("Shift"); }
  await waitFocus(suffix);
  assert.equal(await page.$(search), null);
  assert.equal(await page.$eval(suffix, el => el.value), "अ");
}

async function checkSize(selector, expected) {
  await page.waitForSelector(selector, { visible: true });
  const actual = await page.$eval(selector, el => {
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
    return getComputedStyle(text.parentElement).fontSize;
  });
  assert.equal(actual, expected + "px", selector + " actual text size");
}

try {
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(seed, id);
  await page.goto(base + "/app/boards/" + id, { waitUntil: "domcontentloaded" });
  await checkSize(first + title, 26);
  await page.locator(first + ' [data-field-label="suffix"]').click();
  await waitFocus(suffix);
  await press("Escape");
  await page.locator('[role="tab"][aria-controls="properties-template"]').click();
  await page.locator('#properties-template button::-p-text(Update template)').click();
  await page.locator('[aria-label="Template row 1"] > summary').click();
  await page.locator('[data-template-field="heading"] summary::-p-text(Field styling)').click();
  await page.locator('input[aria-label="Form font size"]').fill("30");
  await press("Enter");
  await checkSize('[aria-label="Template text preview"]' + title, 30);
  await page.locator('[role="dialog"] button::-p-text(Save template)').click();
  await page.waitForSelector('[role="dialog"]', { hidden: true });
  await checkSize(first + title, 30);
  await checkSize(second + title, 30);
  await checkSize(first + ' [data-field-label="result"]', 20);
  await page.locator(first + ' [data-field-label="suffix"]').click();
  await waitFocus(suffix);
  await checkSize(active + ' [data-row-field="heading"]', 30);
  await press("Tab");
  await waitFocus(search);
  await page.keyboard.type("xyz-no-match");
  await previous();
  await press("Tab");
  await waitFocus(search);
  await page.keyboard.type("3.4.");
  await page.waitForSelector(selected);
  const choice = () => page.$eval(selected, el => el.id);
  const original = await choice();
  await press("Tab");
  const secondChoice = await choice();
  assert.notEqual(secondChoice, original);
  await press("ArrowUp");
  assert.equal(await choice(), original);
  await press("ArrowDown");
  assert.equal(await choice(), secondChoice);
  // The linked heading has no inputs. An upward jump must keep this search intact.
  await jump("ArrowUp", search);
  assert.equal(await choice(), secondChoice);
  await previous();
  assert.equal(await page.$(active + " [data-edit-sutra]"), null);
  await press("Tab");
  await waitFocus(search);
  await page.keyboard.type("1.3.1");
  await page.waitForFunction(sel => document.querySelector(sel)?.textContent.includes("1.3.1"), {}, selected);
  await press("Enter");
  await waitFocus(active + ' textarea[aria-label="Explanation"]');
  const existing = active + " [data-edit-sutra]";
  const label = await page.$eval(existing, el => el.textContent);
  const before = () => page.locator('[data-inline-template-popup] button::-p-text(Insert before)').click();
  const lookup = async number => {
    await waitFocus(search);
    await page.keyboard.type(number);
    await page.waitForFunction((sel, n) => document.querySelector(sel)?.textContent.includes(n), {}, selected, number);
  };
  const labels = () => page.$$eval(existing, els => els.map(el => el.textContent));
  // Dismiss an insertion without adding a blank item or moving the existing one.
  await page.click(existing);
  await before();
  await waitFocus(search);
  assert.equal(await page.$eval('[data-inline-template-popup] strong', el => el.textContent), "Insert before " + label);
  await press("Escape");
  await waitFocus(active + ' textarea[aria-label="Explanation"]');
  assert.deepEqual(await labels(), [label]);
  await page.click(existing);
  await before();
  await lookup("1.3.2");
  await press("Enter");
  await waitFocus(active + ' textarea[aria-label="Explanation"]');
  const [inserted, preserved] = await labels();
  assert.ok(inserted.includes("१.३.२"));
  assert.equal(preserved, label);
  // A result chosen before clicking Insert before also keeps the selected entry.
  await (await page.$$(existing))[1].click();
  await lookup("1.3.3");
  await before();
  await waitFocus(active + ' textarea[aria-label="Explanation"]');
  const middle = (await labels())[1];
  assert.ok(middle.includes("१.३.३"));
  assert.deepEqual(await labels(), [inserted, middle, label]);
  assert.equal(await page.$eval(active + ' [data-template-control="sutra"]', el => el.textContent.trim()),
    [inserted, middle, label].join(", "));
  console.log("PASS insert before the first and middle sūtras, cancel, separators and focus");
  await page.click(existing);
  await waitFocus(search);
  await page.keyboard.type("1.3.2");
  await previous();
  assert.deepEqual(await labels(), [inserted, middle, label]);
  // Move directly between existing rows without accepting either lookup's suggestion.
  const reference = search + '[aria-label="Find sūtra for Reference"]';
  const final = active + ' textarea[aria-label="FinalForm"]';
  await page.click(existing);
  await waitFocus(search);
  await page.keyboard.type("1.3.2");
  await page.waitForSelector(selected);
  await jump("ArrowDown", reference);
  await page.keyboard.type("1.3.3");
  await page.waitForSelector(selected);
  await jump("ArrowDown", final);
  await jump("ArrowDown", final);
  assert.equal(await page.$eval(active + ' [data-row-field="lookup"]', el => el.textContent), "");
  await jump("ArrowUp", reference);
  await jump("ArrowUp", active + ' textarea[aria-label="Dhatu"]');
  assert.deepEqual(await labels(), [inserted, middle, label]);
  await press("Tab");
  await waitFocus(suffix);
  await press("Tab");
  await waitFocus(search);
  await page.click('[data-inline-template-popup] [aria-label="Close lookup"]');
  await waitFocus(active + " [data-add-sutra]");
  await previous();
  // Tab after a row that starts with a lookup immediately opens a new picker.
  // Undo must reach the repeated row even while the popup owns focus.
  await page.keyboard.down("Control");
  await press("Enter");
  await page.keyboard.up("Control");
  await waitFocus(search);
  await page.click('[data-inline-template-popup] [aria-label="Close lookup"]');
  await waitFocus(active + ' [aria-label="Add sūtra for Reference"]');
  await press("Tab");
  await waitFocus(search);
  assert.equal(await rowCount(), 5);
  await page.keyboard.down("Control");
  await press("z");
  await page.keyboard.up("Control");
  await page.waitForFunction(sel => document.querySelectorAll(sel).length === 4, {}, active + " [data-inline-row]");
  await waitFocus(search);
  await page.click('[data-inline-template-popup] [aria-label="Close lookup"]');
  await waitFocus(active + ' [aria-label="Add sūtra for Reference"]');
  await press("Escape");
  await page.waitForSelector(active, { hidden: true });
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
    const section = saved.content.nodes[0].data.table.rows[0].templates.col.sections[0];
    return !section.rowRepeats?.length && section.values.sutra?.text.includes("१.३.३");
  }, { polling: 200 }, id);
  await page.reload({ waitUntil: "domcontentloaded" });
  await checkSize(first + title, 30);
  await checkSize(second + title, 30);
  assert.deepEqual(await page.$$eval(first + ' a[href*="/sutraani/1/3/"]',
    els => els.map(el => el.getAttribute("href").split("/").at(-1))), ["2", "3", "1"]);
  assert.deepEqual(errors, []);
  console.log("PASS 30px linked heading in preview, saved cells, editing and reload, 20px body, sūtra Tab, Shift+Tab, arrows, Alt+arrows and Enter");
} catch (error) {
  console.error(errors, await page.evaluate(() => [document.activeElement?.outerHTML.slice(0, 230), document.body.innerText.slice(0, 430)]));
  throw error;
} finally {
  await browser.close();
}
