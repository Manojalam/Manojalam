// Only the temporary browser profile sees these guest boards.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = new URL(process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281").origin;
const id = "guest-delete-template-rows";
const left = ["धातुः", "पठ्", "पठ् + लिट्", "पपाठ"];
const right = ["प्रक्रिया", "गम्", "गम् + लिट्", "जगाम"];

async function seed({ id, left, right, withSutras = false, repeatSutra = false }) {
  const template = {
    id: "practice", name: "Prakriya", style: { fontSize: 18, lineSpacing: 1.4, width: 400 },
    rows: ["title", "step", "result"].map(id => ({ id: id + "-row", indent: 0, fields: [{ id, label: id, kind: "text" }] })),
  };
  // Display row 2 is the original on the left and an independent repeat on the right.
  const card = (key, words, before) => ({ template, independent: true, sections: [{
    id: key, extraRows: [],
    values: { title: { text: words[0] }, step: { text: words[before ? 2 : 1] }, result: { text: words[3] } },
    rowRepeats: [{
      id: key + "-copy", rowId: "step-row", position: before ? "before" : "after", newLine: true,
      values: { step: { text: words[before ? 1 : 2] } },
    }],
  }] });
  const short = { template, independent: true, sections: [{
    id: "short", extraRows: [], values: { title: { text: "Only heading" } }, deletedRowIds: ["step-row", "result-row"],
  }] };
  const nodes = ["grid", "other"].map((id, i) => ({
    id, type: "table", position: { x: 80, y: 150 + i * 360 }, style: { width: 800, height: 300 },
    data: { text: "", table: {
      columns: ["left", "right"].map(id => ({ id, name: id, width: 400 })),
      rows: [
        { id: "body", cells: ["", ""], templates: { left: card(id + "-a", left, false), right: card(id + "-b", right, true) } },
        { id: "more", cells: ["", "Ordinary text"], templates: { left: short } },
      ],
    } },
  }));
  if (withSutras) {
    template.rows[1].fields.push({ id: "sutra", label: "Sūtra", kind: "sutra" });
    for (const node of nodes) {
      const { left, right } = node.data.table.rows[0].templates;
      // One linked rule in a pair on row 2 also occurs as a plain reference on row 3.
      left.sections[0].values.sutra = {
        text: "भूवादयो धातवः १.३.१, परोक्षे लिट् ३.२.११५",
        richText: '<a href="https://ashtadhyayi.com/sutraani/1/3/1">भूवादयो धातवः १.३.१</a>, '
          + '<a href="https://ashtadhyayi.com/sutraani/3/2/115">परोक्षे लिट् ३.२.११५</a>',
      };
      right.sections[0].values.sutra = { text: "परोक्षे लिट् 3.2.115" };
      for (const card of [left, right]) {
        card.sections[0].rowRepeats[0].values.sutra = { text: "कर्मणि द्वितीया २.३.२" };
      }
      // The repeat on the right comes before the original in display order.
      if (repeatSutra) right.sections[0].rowRepeats[0].values.sutra = { text: "परोक्षे लिट् ३.२.११५" };
    }
  }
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
    tx.objectStore("boards").add({ id, title: "Delete template rows", accessRole: "owner", storageMode: "local",
      createdAt: now, updatedAt: now, content: { nodes, edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 } } });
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
const cell = (column, row = "body", table = "grid") =>
  `[data-id="${table}"] [data-cell-row="${row}"][data-cell-column="${column}"]`;
const dialog = '[role="dialog"][data-table-row-delete]';
const click = (scope, name) => page.locator(`${scope} ::-p-aria([name="${name}"][role="button"])`).click();
async function shortcut(modifier, key) {
  await page.keyboard.down(modifier);
  try { await page.keyboard.press(key); } finally { await page.keyboard.up(modifier); }
}
async function preview(multiple = false) {
  const number = cell("left") + ' [aria-label="Select row 2"]';
  if (!await page.$(number + '[aria-pressed="true"]')) await page.locator(number).click();
  if (multiple) await shortcut("Shift", "ArrowDown");
  await click("[data-template-row-actions]", "Delete across table…");
  await page.waitForSelector(dialog, { visible: true });
  const text = await page.$eval(dialog, el => el.innerText);
  assert.match(text, /2 cells/i);
  assert.match(text, multiple ? /rows?\s+2\D+3/i : /row\s+2/i);
}
async function closePreview(button) {
  await click(dialog, button);
  await page.waitForSelector(dialog, { hidden: true });
}
async function check(removed = [], removedRight = removed) {
  const expected = (words, rows) => words.filter((_, i) => !rows.includes(i + 1));
  // A cell in edit mode also has a hidden read view. Check the active inputs instead.
  for (const [selector, words] of [
    [cell("left"), expected(left, removed)], [cell("right"), expected(right, removedRight)], [cell("left", "more"), ["Only heading"]],
    [cell("left", "body", "other"), left], [cell("right", "body", "other"), right],
  ]) {
    await page.waitForFunction((selector, words) => {
      const host = document.querySelector(selector);
      if (!host) return false;
      const editor = host.querySelector("[data-inline-template]");
      // Ignore the automatic spacing spans between each step and its sūtras.
      const fields = [...(editor ?? host).querySelectorAll(editor ? "[data-row-field],[data-template-control]" : "[data-field-label]")]
        .filter(el => ["title", "step", "result"].includes(el.dataset.rowField ?? el.dataset.templateControl ?? el.dataset.fieldLabel));
      return fields.length === words.length && fields.every((field, i) => (field.value ?? field.textContent).trim() === words[i]);
    }, {}, selector, words);
  }
  assert.match(await page.$eval(cell("right", "more"), el => el.innerText), /Ordinary text/);
}

async function previewSutra(expectOccurrence = false) {
  await preview();
  const select = dialog + ' select[aria-label="Match rows by"]';
  const options = await page.$eval(select, el => [...el.options].map(option => ({ text: option.text, value: option.value })));
  assert.equal(options.length, 3);
  for (const [name, count] of [["भूवादयो", 1], ["परोक्षे", 2]]) {
    const option = options.find(item => item.text.includes(name));
    assert.ok(option, name + " should be selectable separately");
    await page.select(select, option.value);
    if (expectOccurrence && name === "परोक्षे") return;
    await page.waitForFunction((scope, count) => document.querySelector(scope)?.innerText.includes(count + " cell"), {}, dialog, count);
    assert.equal(await page.$(dialog + ' select[aria-label="Occurrence"]'), null);
    assert.match(await page.$eval(dialog, el => el.innerText), /all other sūtras and text on that row/i);
  }
}

try {
  await page.setViewport({ width: 1650, height: 1050 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(seed, { id, left, right });
  await page.goto(base + "/app/boards/" + id, { waitUntil: "networkidle0" });
  await check();
  await page.locator(cell("left") + ' [data-field-label="step"]').click();
  await preview();
  await closePreview("Cancel");
  await check();
  await preview();
  await closePreview("Delete across table");
  await check([2]);
  await shortcut("Control", "z");
  await check();
  await shortcut("Control", "y");
  await check([2]);
  await shortcut("Control", "z");
  await check();
  await preview(true);
  await closePreview("Delete across table");
  await check([2, 3]);
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-inline-template]", { hidden: true });
  await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
  await page.reload({ waitUntil: "networkidle0" });
  await check([2, 3]);

  const sutraId = id + "-sutras";
  await page.evaluate(seed, { id: sutraId, left, right, withSutras: true });
  await page.goto(base + "/app/boards/" + sutraId, { waitUntil: "networkidle0" });
  await check();
  await page.locator(cell("left") + ' [data-field-label="step"]').click();
  await previewSutra();
  await closePreview("Cancel");
  await check();
  await previewSutra();
  await closePreview("Delete across table");
  await check([2], [3]);
  await shortcut("Control", "z");
  await check();
  assert.match(await page.$eval(cell("left") + " [data-inline-template]", el => el.innerText), /भूवादयो.*परोक्षे/s);
  await shortcut("Control", "y");
  await check([2], [3]);
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-inline-template]", { hidden: true });
  await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
  await page.reload({ waitUntil: "networkidle0" });
  await check([2], [3]);
  for (const column of ["left", "right"]) {
    const text = await page.$eval(cell(column), el => el.innerText);
    assert.doesNotMatch(text, /भूवादयो|परोक्षे/);
    assert.match(text, /कर्मणि द्वितीया/);
  }
  const repeatedId = id + "-occurrences";
  await page.evaluate(seed, { id: repeatedId, left, right, withSutras: true, repeatSutra: true });
  await page.goto(base + "/app/boards/" + repeatedId, { waitUntil: "networkidle0" });
  await check();
  await page.locator(cell("left") + ' [data-field-label="step"]').click();
  const occurrence = dialog + ' select[aria-label="Occurrence"]';
  for (const [choice, removedLeft, removedRight] of [
    ["1", [2], [2]], // The first match includes the only match in the source cell.
    ["2", [], [3]], // The source stays intact when only the other cell has a second match.
    ["all", [2], [2, 3]],
  ]) {
    await previewSutra(true);
    await page.waitForSelector(occurrence, { visible: true });
    assert.ok(await page.$eval(occurrence, select => select.selectedOptions[0].disabled));
    assert.ok(await page.$eval(dialog, el => [...el.querySelectorAll("button")]
      .some(button => button.textContent.trim() === "Delete across table" && button.disabled)));
    await page.select(occurrence, choice);
    const rowCount = removedLeft.length + removedRight.length;
    const cellCount = [removedLeft, removedRight].filter(rows => rows.length).length;
    await page.waitForFunction((scope, rows, cells) => {
      const text = document.querySelector(scope)?.innerText;
      return text?.includes(rows + " template row") && text.includes(cells + " cell");
    }, {}, dialog, rowCount, cellCount);
    await closePreview("Delete across table");
    await check(removedLeft, removedRight);
    if (choice !== "all") assert.match(await page.$eval(cell("right"), el => el.innerText), /परोक्षे/);
    await shortcut("Control", "z");
    await check();
  }
  assert.deepEqual(errors, []);
  console.log("PASS table-wide template deletion by number and sūtra occurrence, preview, cancellation, repeats, undo/redo, ranges, table isolation and reload");
} catch (error) {
  console.error(errors, await page.evaluate(() => [
    document.querySelector("[data-table-row-delete]")?.innerText, document.querySelector('[data-id="grid"]')?.innerText,
    document.activeElement?.outerHTML.slice(0, 250),
  ]));
  throw error;
} finally {
  await browser.close();
}
