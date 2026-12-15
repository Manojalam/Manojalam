// This check only uses guest data in Puppeteer's temporary Chrome profile.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281";
const id = "guest-template-panel";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
page.on("dialog", dialog => { if (dialog.type() === "beforeunload") void dialog.accept(); else void dialog.dismiss(); });
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(120000);
await page.setRequestInterception(true);
page.on("request", request => {
  const url = new URL(request.url());
  if (url.origin === new URL(base).origin || ["data:", "blob:"].includes(url.protocol)) void request.continue();
  else void request.abort();
});

async function seedBoard(id, hasLibrary = true) {
  const template = (id, name) => ({
    id, name, style: { fillColor: "", borderColor: "", textColor: "#2563eb", fontSize: 20, lineSpacing: 1.5, width: 420 },
    rows: [{ id: "step", indent: 0, fields: [{ id: "answer", label: "Answer", kind: "text", color: "#2563eb" }] }],
  });
  const objectDesign = template("root", "Dhātu");
  const cellDesign = template("derivation", "Prakriya");
  const nodes = [
    { id: "old", type: "shape", position: { x: 150, y: 130 }, style: { width: 530, height: 190 }, data: {
      shapeType: "rectangle", autoSizeMode: "fixed", text: "भू", cardTemplateId: objectDesign.id,
      // Older single cards store answers directly, without cardSections.
      cardTemplateSnapshot: objectDesign, cardFieldValues: { answer: { text: "भू" } }, cardExtraRows: ["Original note"],
    } },
    { id: "grid", type: "table", position: { x: 150, y: 360 }, style: { width: 530, height: 180 }, data: {
      text: "भवति", table: { columns: [{ id: "col", name: "एकवचनम्", width: 530 }],
        rows: [{ id: "row", cells: [""], templates: { col: {
          independent: true, template: cellDesign,
          sections: [{ id: "one", values: { answer: { text: "भवति" } }, extraRows: [] }],
        } } }, { id: "next", cells: [""] }, { id: "last", cells: [""] }] },
    } },
    { id: "empty", type: "shape", position: { x: 730, y: 130 }, style: { width: 220, height: 120 },
      data: { text: "", shapeType: "rectangle", layoutMode: "matrix" } },
  ];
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
    tx.objectStore("boards").add({
      id, title: "Sanskrit practice", storageMode: "local", accessRole: "owner", createdAt: now, updatedAt: now,
      content: { nodes, edges: [], settings: { cardTemplates: hasLibrary ? [template("other", "Homework"), objectDesign, cellDesign] : [] },
        viewport: { x: 0, y: 0, zoom: 1 } },
    });
  });
  db.close();
}

const panel = "#properties-template";
const select = panel + ' select[aria-label="Template"]';
const library = panel + ' [aria-label="Templates from all boards"]';
const object = '[data-id="old"]';
const cell = '[data-id="grid"] [data-cell-row="row"]';
const input = ' [data-inline-template] textarea[data-template-control="answer"]';
const answers = ' [data-field-label="answer"]';
const sections = panel + ' select[aria-label="Manage section"]';
const click = text => page.locator(panel + " ::-p-text(" + text + ")").click();
const checkWidth = async () => assert.ok(await page.$eval(panel, el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1));
const screenshot = async name => {
  if (process.env.PANEL_SCREENSHOT) {
    const sidebar = await page.$("#board-properties");
    // Element screenshots can briefly shrink Chromium to 1px and unmount
    // virtualized table cells. Clip the visible page without resizing it.
    const clip = await sidebar.boundingBox();
    assert.ok(clip, "Template sidebar is visible");
    await page.screenshot({ path: process.env.PANEL_SCREENSHOT + "-" + name + ".png", clip, captureBeyondViewport: false });
  }
};

async function selectSaved(target, design) {
  // Clicking the existing answer should already open controls, without reapplying the design.
  await page.locator(target + " [data-field-instance]").click();
  await page.waitForSelector(target + input, { visible: true });
  await page.keyboard.press("Escape");
  await page.waitForSelector(target + input, { hidden: true });
  await page.locator('[role="tab"][aria-controls="properties-template"]').click();
  await page.waitForFunction((selector, expected) => document.querySelector(selector)?.value === expected, {}, select, design);
  await page.waitForSelector(panel + " button::-p-text(Update template)", { visible: true });
  assert.doesNotMatch(await page.$eval(panel, el => el.innerText), /Edit fields|Edit in place/);
  assert.equal(await page.$(panel + ' [contenteditable="true"], ' + panel + " textarea"), null);
  await checkWidth();
}

async function expectFocus(target, before) {
  await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, target + input);
  assert.equal(await page.$eval(target + input, el => el.value), before);
}

async function finishAnswer(target, after) {
  if (after !== undefined) await page.keyboard.sendCharacter(after);
  await page.keyboard.press("Escape");
  await page.waitForSelector(target + input, { hidden: true });
  if (after === undefined) return;
  await page.waitForFunction((selector, answer) => Array.from(document.querySelectorAll(selector))
    .some(el => el.textContent.trim() === answer && el.getClientRects().length), {}, target + answers, after);
}

async function editSaved(target, before, after) {
  const answer = await page.waitForFunction((selector, value) => Array.from(document.querySelectorAll(selector))
    .find(el => el.textContent.trim() === value && el.getClientRects().length), {}, target + answers, before);
  await answer.asElement().click();
  await expectFocus(target, before);
  await finishAnswer(target, after);
}

async function addSection(target, original, draft, final) {
  await page.locator('[role="tab"][aria-controls="properties-template"]').click();
  await click("Sections and values");
  await click("Add another section");
  await expectFocus(target, "");
  // Fill the shape immediately. Leave the new cell section blank and reopen it later.
  await finishAnswer(target, target === object ? draft : undefined);

  await page.waitForSelector(sections, { visible: true });
  const ids = await page.$$eval(sections + " option:not([disabled])", options => options.map(option => option.value));
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
  if (target === cell) {
    await page.select(sections, ids[1]);
    await expectFocus(target, "");
    await finishAnswer(target);
  }
  await page.select(sections, ids[0]);
  await expectFocus(target, original);
  await finishAnswer(target);
  await page.select(sections, ids[1]);
  await expectFocus(target, target === object ? draft : "");
  await finishAnswer(target, target === cell ? draft : undefined);
  await page.select(sections, ids[0]);
  await expectFocus(target, original);
  await finishAnswer(target);
  await editSaved(target, draft, final);
  assert.deepEqual(await page.$$eval(target + answers, spans => spans.map(span => span.textContent.trim())), [original, final]);
  // The sidebar must follow a click in the second section, even though we
  // last chose the first section from the dropdown.
  assert.equal(await page.$eval(sections, el => el.selectedOptions[0].textContent), "Section 2 of 2");
  await click("Add my own row");
  const note = target + ' [data-inline-section="' + ids[1] + '"] textarea[data-extra-row="0"]';
  await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, note);
  await page.keyboard.sendCharacter("अभ्यासः");
  await page.keyboard.press("Escape");
  await page.waitForSelector(note, { hidden: true });
  await page.locator(target + ' [data-field-instance*="@extra:"]::-p-text(अभ्यासः)').click();
  await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, note);
  await page.keyboard.sendCharacter("उदाहरणम्");
  await page.keyboard.press("Escape");
  await page.waitForSelector(note, { hidden: true });
  await click("Move up");
  await page.waitForFunction((selector, value) => document.querySelector(selector)?.textContent === value, {}, target + answers, final);
  await click("Move down");
  await page.waitForFunction((selector, value) => document.querySelector(selector)?.textContent === value, {}, target + answers, original);
}

try {
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(seedBoard, id);
  await page.goto(base + "/app/boards/" + id, { waitUntil: "domcontentloaded" });
  await selectSaved(object, "root");
  await screenshot("object");
  assert.equal(await page.$(library), null);
  const nodeIds = () => page.$$eval(".react-flow__node", nodes => nodes.map(node => node.dataset.id).sort());
  const initialIds = await nodeIds();
  const shortcuts = await page.waitForSelector(panel + " summary::-p-text(Keyboard shortcuts)");
  await shortcuts.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(selector => document.querySelector(selector).innerText.includes("Enter"), {}, panel);
  await checkWidth();
  await screenshot("shortcuts");
  await page.keyboard.press("Tab");
  assert.deepEqual(await nodeIds(), initialIds, "panel keys must not add children or siblings");
  await click("Sections and values");
  await page.waitForSelector(panel + " button::-p-text(Add another section)", { visible: true });
  assert.equal(await page.$$eval(panel + " details[open]", entries => entries.length), 1);
  await screenshot("sections");
  await click("Sections and values");
  assert.doesNotMatch(await page.$eval(panel, el => el.innerText), /Live template sync/);
  await click("From other boards");
  await page.waitForSelector(library, { visible: true });
  await checkWidth();
  await click("From other boards");
  await page.locator(panel + ' [aria-label="More template actions"]').click();
  await page.waitForSelector('[role="menuitem"]::-p-text(Duplicate template)', { visible: true });
  await page.locator('[role="menuitem"]::-p-text(Delete template)').click();
  await page.locator('[role="dialog"] button::-p-text(Cancel)').click();
  await page.waitForSelector('[role="dialog"]', { hidden: true });
  assert.equal(await page.$eval(select, el => el.value), "root");
  await editSaved(object, "भू", "पठ्");
  await addSection(object, "पठ्", "गम्", "खाद्");
  await page.select(select, "other");
  assert.equal(await page.$eval(select, el => el.value), "other");
  await selectSaved(cell, "derivation");
  await screenshot("cell");
  await page.setViewport({ width: 900, height: 680 });
  await checkWidth();
  await screenshot("narrow");
  await page.setViewport({ width: 1440, height: 900 });
  await editSaved(cell, "भवति", "पठति");
  await addSection(cell, "पठति", "गच्छति", "खादति");

  // Confirm both edits reached the stored guest board before reloading.
  await page.waitForFunction(async id => {
    const db = await new Promise(resolve => {
      const r = indexedDB.open("manojalam-guest-boards", 1);
      r.onsuccess = () => resolve(r.result);
    });
    const board = await new Promise(resolve => {
      const r = db.transaction("boards").objectStore("boards").get(id);
      r.onsuccess = () => resolve(r.result);
    });
    db.close();
    const get = key => board.content.nodes.find(node => node.id === key).data;
    const shape = get("old").cardSections;
    const cell = get("grid").table.rows[0].templates.col.sections;
    return shape?.[0]?.values.answer?.text === "पठ्" && shape[0].extraRows[0] === "Original note"
      && shape[1]?.values.answer?.text === "खाद्" && cell[0].values.answer.text === "पठति"
      && cell[1]?.values.answer?.text === "खादति"
      && shape[1]?.extraRows[0] === "उदाहरणम्" && cell[1]?.extraRows[0] === "उदाहरणम्";
  }, { polling: 200 }, id);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(cell + " [data-field-instance]", { visible: true });
  assert.deepEqual(await page.$$eval(cell + answers, spans => spans.map(span => span.textContent.trim())), ["पठति", "खादति"]);
  await page.waitForSelector(object + " [data-field-instance]", { visible: true });
  assert.match(await page.$eval(object, el => el.innerText), /पठ्[\s\S]*Original note[\s\S]*खाद्/);

  // Apply one template to a range and ensure it never touches the filled cell above.
  const next = '[data-id="grid"] [data-cell-row="next"]';
  const last = '[data-id="grid"] [data-cell-row="last"]';
  await page.locator(next).click();
  await page.locator('[role="tab"][aria-controls="properties-template"]').click();
  await page.select(select, "derivation");
  await page.keyboard.down("Shift");
  await page.click(last);
  await page.keyboard.up("Shift");
  await page.waitForSelector(panel + " button::-p-text(Apply to 2 cells)", { visible: true });
  await screenshot("range");
  await click("Apply to 2 cells");
  for (const row of [next, last]) {
    await page.waitForSelector(row + ' [aria-label^="Template text,"]');
  }
  await page.locator(next + ' [aria-label^="Template text,"]').click();
  await expectFocus(next, "");
  await finishAnswer(next, "नमः");
  assert.match(await page.$eval(cell, el => el.innerText), /पठति/);

  // Saved snapshots still open if the board no longer has a template library.
  await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
  const snapshotId = id + "-snapshot";
  await page.evaluate(seedBoard, snapshotId, false);
  await page.goto(base + "/app/boards/" + snapshotId, { waitUntil: "domcontentloaded" });
  await selectSaved(object, "root");
  await editSaved(object, "भू", "कृ");
  await page.locator('[data-id="empty"]').click();
  await page.locator('[role="tab"][aria-controls="properties-template"]').click();
  await page.waitForSelector(panel + " button::-p-text(Create template)", { visible: true });
  await page.waitForSelector(select, { hidden: true });
  await checkWidth();
  await screenshot("empty");
  await click("Create template");
  await page.waitForSelector('[role="dialog"] button::-p-text(Save template)', { visible: true });
  assert.deepEqual(errors, []);
  console.log("PASS legacy inline edits, adding and reopening independent object and cell sections, library, shortcuts, reload, cell ranges, snapshots and empty state");
} catch (error) {
  console.error(errors, await page.evaluate(() => ({
    focus: document.activeElement?.outerHTML.slice(0, 230),
    opened: [...document.querySelectorAll("[data-inline-section]")].map(el => [
      el.dataset.inlineSection, el.querySelector("[data-active]")?.textContent, el.querySelector("textarea")?.value,
    ]),
    panel: document.querySelector("#board-properties")?.innerText,
  })));
  if (process.env.PANEL_SCREENSHOT) await page.screenshot({ path: process.env.PANEL_SCREENSHOT + "-failure.png" });
  throw error;
} finally {
  await browser.close();
}
