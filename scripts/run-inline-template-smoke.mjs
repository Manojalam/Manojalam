// Run against a local app. Only the temporary browser profile sees this board.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
page.on("dialog", dialog => { if (dialog.type() === "beforeunload") void dialog.accept(); else void dialog.dismiss(); });
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(120000);
await page.setViewport({ width: 1600, height: 1000 });
await page.setRequestInterception(true);
page.on("request", request => {
  const url = new URL(request.url());
  if (url.origin === new URL(base).origin || ["data:", "blob:"].includes(url.protocol)) void request.continue();
  else void request.abort();
});
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const focus = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
const press = async key => { await page.keyboard.press(key); await wait(80); };
const historyKey = async (redo = false) => {
  await page.keyboard.down("Control");
  if (redo) await page.keyboard.down("Shift");
  await press("z");
  if (redo) await page.keyboard.up("Shift");
  await page.keyboard.up("Control");
};
const type = async text => { await page.keyboard.sendCharacter(text); await wait(60); };
const host = '[data-id="target"]';
const active = host + ' [data-inline-template]';
const first = active + ' [data-template-control="root"]';

async function seed(kind, { repeat = false, bulk = false, navigation = false } = {}) {
  const id = "guest-inline-template-" + kind + (repeat ? "-repeat" : navigation ? "-navigation" : bulk ? "-bulk" : "");
  await page.evaluate(async ({ id, kind, repeat, bulk, navigation }) => {
    const field = (id, label, props = {}) => ({ id, label, kind: "text", color: "#2563eb", ...props });
    const template = {
      id: "inline-practice", name: "Hidden template title",
      rows: [
        { id: "r1", indent: 0, fields: [field("root", "Dhatu"), field("op", "Operator", { kind: "constant", constantWhenFieldId: "suffix", constantText: "+" }), field("suffix", "Pratyaya", { copyOnRepeat: false })] },
        { id: "r2", indent: 0, fields: [field("result", "Result")] },
        { id: "r3", indent: 0, fields: [field("title", "Title")] },
      ],
      fieldLinks: [{ from: "result", to: "title", mode: "live" }],
      style: { fillColor: "", borderColor: "", textColor: "#111111", fontSize: 20, lineSpacing: 1.45, width: 600 },
    };
    if (repeat) {
      template.rows[0].fields = [field("group", "Step", { kind: "multipart", copyOnFieldRepeat: true,
        separator: " / ", parts: [
          field("root", "Dhatu"), field("suffix", "Pratyaya", { prefix: "[ ", suffix: " ]", separator: ", ", maxOccurrences: 3 }),
        ] })];
    }
    const sections = [{ id: "one", values: { root: { text: "धातु" } }, extraRows: [] }];
    if (bulk) {
      sections[0].values.result = { text: "फलम्" };
      sections[0].rowRepeats = ["पठ्", "गम्", "खाद्"].map((text, i) => ({
        id: "repeat-" + i, rowId: "r1", newLine: true,
        values: { root: { text }, suffix: { text: "महे" } },
      }));
    }
    if (navigation) {
      // Push the second Pratyaya past the canvas edge when Properties opens.
      sections[0].rowRepeats[0].values.root.text = "धातु ".repeat(9).trim();
      template.rows.splice(1, 0,
        { id: "r4", indent: 0, fields: [field("root2", "Dhatu"), field("suffix2", "Pratyaya")] },
        { id: "r5", indent: 0, fields: [field("note", "Explanation")] },
        { id: "r6", indent: 0, fields: [field("root3", "Dhatu"), field("suffix3", "Pratyaya")] });
      Object.assign(sections[0].values, {
        suffix: { text: "इ" }, suffix2: { text: "महे" }, note: { text: "अर्थः" }, suffix3: { text: "त" },
      });
    }
    const card = { template, sections, independent: true };
    const data = kind === "table" ? { text: "", table: {
      columns: [{ id: "col", name: "Class", width: 600 }], headerTemplates: { col: card }, rows: [
        { id: "row", cells: ["Extra note"], templates: { col: card } },
        { id: "plain", cells: ["Unrelated"] },
      ] } } : {
      text: "धातु", fillColor: "#ffffff", shapeType: "rectangle", autoSizeMode: "fixed",
      matrixCell: kind === "matrix", cardTemplateId: template.id, cardTemplateSnapshot: template, cardSections: sections,
    };
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open("manojalam-guest-boards", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("boards", { keyPath: "id" });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("boards", "readwrite");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.objectStore("boards").put({ id, title: "Inline template tests", storageMode: "local", accessRole: "owner",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: {
          nodes: [{ id: "target", type: kind === "matrix" ? "shape" : kind, position: { x: navigation ? 920 : 140, y: 140 }, style: { width: 650, height: 330 }, data }],
          edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 },
        } });
    });
    db.close();
  }, { id, kind, repeat, bulk, navigation });
  await page.goto(base + "/app/boards/" + id, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(host + " [data-field-instance]", { visible: true });
  await wait(500);
}

async function testFieldNavigation() {
  await seed("table", { bulk: true, navigation: true });
  const cell = host + ' [data-cell-row="row"]';
  await page.click(cell + " [data-field-instance]");
  await page.waitForSelector('#board-properties [data-properties-header]', { visible: true });
  await page.click(active + ' [data-template-control="suffix"]');
  const check = async (row, value) => {
    assert.deepEqual(await page.evaluate(() => {
      const el = document.activeElement;
      return [el.closest("[data-inline-row]")?.dataset.inlineRow, el.getAttribute("aria-label"), el.value];
    }), [String(row), "Pratyaya", value]);
    const bounds = await page.evaluate(() => {
      const field = document.activeElement.getBoundingClientRect();
      const panel = document.querySelector("#board-properties").getBoundingClientRect();
      return { right: field.right, panel: panel.left };
    });
    assert.ok(bounds.right <= bounds.panel, JSON.stringify(bounds));
  };
  const jump = async (modifier, key, row, value) => {
    await page.keyboard.down(modifier);
    try { await page.keyboard.press(key); } finally { await page.keyboard.up(modifier); }
    await wait(120);
    await check(row, value);
  };
  await check(1, "इ");
  await jump("Alt", "ArrowDown", 2, "महे");
  await page.keyboard.sendCharacter("अ");
  await jump("Alt", "ArrowDown", 3, "महे");
  await jump("Alt", "ArrowDown", 4, "महे");
  await jump("Alt", "ArrowDown", 5, "महे");
  await page.keyboard.sendCharacter("थि");
  await jump("Control", "ArrowDown", 7, "त");
  await jump("Control", "ArrowDown", 7, "त");
  await jump("Control", "ArrowUp", 5, "थि");
  await jump("Control", "ArrowUp", 4, "महे");
  await jump("Control", "ArrowUp", 3, "महे");
  await jump("Control", "ArrowUp", 2, "अ");
  await jump("Control", "ArrowUp", 1, "इ");
  await jump("Control", "ArrowUp", 1, "इ");
  assert.equal(await page.$$eval(active + " [data-inline-row]", rows => rows.length), 9);
  await press("Escape");
  await page.waitForSelector(active, { hidden: true });
  assert.ok((await page.$eval(cell, node => node.innerText)).includes("अर्थः"));
  console.log("Same-field navigation across existing repeats and separate row definitions with Properties open passed.");
}

async function testOccurrences() {
  await seed("table", { repeat: true });
  const row = host + ' [data-cell-row="row"]';
  const suffix = active + ' textarea[aria-label="Pratyaya"]';
  const answers = () => page.$$eval(suffix, fields => fields.map(field => field.value));
  const repeat = async (group = false) => {
    await page.keyboard.down("Alt");
    if (group) await page.keyboard.down("Shift");
    await press("Enter");
    if (group) await page.keyboard.up("Shift");
    await page.keyboard.up("Alt");
  };
  await page.click(row + " [data-field-instance]");
  await page.waitForSelector(first);
  await press("Tab");
  await type("इ");
  await repeat();
  assert.equal(await focus(), "Pratyaya");
  await type("महे");
  await page.click(suffix);
  await repeat();
  await type("न");
  assert.deepEqual(await answers(), ["इ", "न", "महे"]);
  await repeat();
  assert.deepEqual(await answers(), ["इ", "न", "महे"]);
  await repeat(true);
  assert.equal(await focus(), "Dhatu");
  await type("पठ्");
  assert.deepEqual(await answers(), ["इ", "न", "महे", "इ", "न", "महे"]);
  await press("Escape");
  await page.waitForSelector(active, { hidden: true });
  const read = () => page.$eval(row, node => node.innerText.trim());
  assert.match(await read(), /धातु \[ इ, न, महे \] \/ पठ् \[ इ, न, महे \]/);
  await page.click(row + " [data-field-instance]");
  await page.waitForSelector(first);
  await press("Tab");
  const clickVisible = async name => {
    const buttons = await page.$$(active + ' button[aria-label="' + name + '"]');
    for (const button of buttons) if (await button.isVisible()) { await button.click(); await wait(150); return; }
    assert.fail("No visible button for " + name);
  };
  await clickVisible("Remove field Pratyaya");
  assert.deepEqual(await answers(), ["न", "महे", "इ", "न", "महे"]);
  await clickVisible("Remove group Step");
  assert.deepEqual(await answers(), ["इ", "न", "महे"]);
  assert.equal(await page.$eval(first, el => el.value), "पठ्");
  await press("Tab");
  await press("Tab");
  await clickVisible("Remove field Pratyaya");
  assert.deepEqual(await answers(), ["इ", "महे"]);
  await press("Tab");
  assert.equal(await focus(), "Dhatu");
  assert.deepEqual(await answers(), ["इ", "महे"]);
  await press("Escape");
  await wait(1800);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(row + " [data-field-instance]");
  assert.match(await read(), /पठ् \[ इ, महे \]\n+पठ् \[ इ, महे \]/);
  console.log("Field and group insertion, order, limits, deletion, row copy, shared brackets and reload passed.");

  // Prepending must leave the original linked identity on the existing group.
  const roots = active + ' textarea[aria-label="Dhatu"]';
  const checkGroups = async (expected, focused) => {
    await page.waitForFunction((selector, count) => document.querySelectorAll(selector).length === count, {}, roots, expected.length);
    const state = await page.$$eval(roots, fields => ({
      words: fields.map(field => field.value),
      focus: fields.indexOf(document.activeElement),
    }));
    assert.deepEqual(state.words, expected);
    if (focused !== undefined) assert.equal(state.focus, focused);
    assert.deepEqual(await answers(), expected.flatMap(() => ["इ", "महे"]));
    assert.equal(await page.$eval(first, field => field.value), "पठ्");
  };
  await page.click(row + " [data-field-instance]");
  await page.waitForSelector(first, { visible: true });
  await clickVisible("Add group before Step");
  await checkGroups(["पठ्", "पठ्"], 0);
  await historyKey();
  await checkGroups(["पठ्"]);
  await historyKey(true);
  await checkGroups(["पठ्", "पठ्"], 0);
  await type("गम्");
  await page.focus(first);
  await clickVisible("Add group after Step");
  await checkGroups(["गम्", "पठ्", "पठ्"], 2);
  await type("भू");
  await page.focus(first);
  await clickVisible("Add group before Step");
  await checkGroups(["गम्", "पठ्", "पठ्", "भू"], 1);
  await type("कृ");
  await clickVisible("Add group after Step");
  await checkGroups(["गम्", "कृ", "कृ", "पठ्", "भू"], 2);
  await clickVisible("Remove group Step");
  const final = ["गम्", "कृ", "पठ्", "भू"];
  await checkGroups(final);
  await press("Escape");
  await page.waitForSelector(active, { hidden: true });
  await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(row + " [data-field-instance]", { visible: true });
  const sentence = final.map(word => word + " [ इ, महे ]").join(" / ");
  assert.ok((await read()).replace(/\s+/g, " ").includes(sentence + " पठ् [ इ, महे ]"));
  await page.click(row + " [data-field-instance]");
  await checkGroups(final);
  await press("Escape");
  console.log("Group insertion on either side, focus, copy settings, undo/redo, removal and reload passed.");
}

async function testBulkRows(kind) {
  await seed(kind, { bulk: true });
  const target = host + (kind === "table" ? ' [data-cell-row="row"]' : "");
  const toolbar = "[data-template-row-actions]";
  const choose = async (number, modifier) => {
    if (modifier) await page.keyboard.down(modifier);
    try {
      await page.click(active + ` [data-inline-row="${number}"] button[aria-label="Select row ${number}"]`);
    } finally {
      if (modifier) await page.keyboard.up(modifier);
    }
  };
  const selection = async (...expected) => {
    await page.waitForSelector(toolbar, expected.length ? { visible: true } : { hidden: true });
    assert.deepEqual(await page.$$eval(active + ' button[aria-label^="Select row "][aria-pressed=true]',
      buttons => buttons.map(button => Number(button.closest("[data-inline-row]").dataset.inlineRow))), expected);
  };
  const action = name => page.locator(toolbar + " button::-p-text(" + name + ")").click();
  const rows = async expected => {
    await page.waitForFunction((selector, count) =>
      document.querySelector(selector)?.querySelectorAll("[data-inline-row]").length === count, {}, active, expected.length);
    await selection();
    // Check actual answers in both editable and read-only rows, including the linked title.
    const values = await page.$$eval(active + " [data-inline-row]", items => items.map(item => {
      const field = item.querySelector("[data-template-control],[data-row-field]");
      return field.value ?? field.textContent;
    }));
    assert.deepEqual(values, expected);
  };
  await page.click(target + " [data-field-instance]");
  await page.waitForSelector(first, { visible: true });
  // Stay on Pratyaya through repeats, then fall back to the first editable
  // field on a different row. The linked heading at the end is display-only.
  const jump = async (key, row, field) => {
    await page.keyboard.down("Alt");
    try { await press(key); } finally { await page.keyboard.up("Alt"); }
    assert.equal(await focus(), field);
    assert.equal(await page.evaluate(() => document.activeElement.closest("[data-inline-row]")?.dataset.inlineRow), String(row));
  };
  await press("Tab");
  await jump("ArrowUp", 1, "Pratyaya");
  await jump("ArrowDown", 2, "Pratyaya");
  await jump("ArrowDown", 3, "Pratyaya");
  await jump("ArrowUp", 2, "Pratyaya");
  await type("अ");
  await jump("ArrowDown", 3, "Pratyaya");
  await jump("ArrowUp", 2, "Pratyaya");
  assert.equal(await page.evaluate(() => document.activeElement.value), "अ");
  await press("Backspace");
  await jump("ArrowDown", 3, "Pratyaya");
  await jump("ArrowDown", 4, "Pratyaya");
  await jump("ArrowDown", 5, "Result");
  await jump("ArrowDown", 5, "Result");
  await jump("ArrowUp", 4, "Dhatu");
  await rows(["धातु", "पठ्", "गम्", "खाद्", "फलम्", "फलम्"]);
  // Returning to a field must cancel row selection before handling Delete.
  await choose(1);
  await choose(4, "Shift");
  await selection(1, 2, 3, 4);
  await page.click(active + ' [data-inline-row="1"] [data-row-field="root"]');
  await page.waitForSelector(first, { visible: true });
  await selection();
  await page.$eval(first, input => input.select());
  await press("Delete");
  await rows(["", "पठ्", "गम्", "खाद्", "फलम्", "फलम्"]);
  await type("धातुः");
  const initial = ["धातुः", "पठ्", "गम्", "खाद्", "फलम्", "फलम्"];
  await choose(2);
  await selection(2);
  await choose(4, "Shift");
  await selection(2, 3, 4);
  const bar = await (await page.$(toolbar)).boundingBox();
  const selectedStart = await (await page.$(active + ' [data-inline-row="2"]')).boundingBox();
  const selectedEnd = await (await page.$(active + ' [data-inline-row="4"]')).boundingBox();
  assert.ok(bar.y + bar.height <= selectedStart.y || bar.y >= selectedEnd.y + selectedEnd.height,
    "The row actions should leave the selected answers visible");
  if (kind === "table" && process.env.BULK_ROWS_PREVIEW) await page.screenshot({ path: process.env.BULK_ROWS_PREVIEW });
  await choose(3, "Control");
  await selection(2, 4);
  await choose(1);
  await selection(1);
  await action("Cancel");
  await rows(initial);

  await choose(4);
  await page.keyboard.down("Shift");
  await press("ArrowUp");
  await page.keyboard.up("Shift");
  await selection(3, 4);
  await press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Duplicate");
  await press("Escape");
  await rows(initial);

  await choose(2);
  await choose(3, "Shift");
  await action("Duplicate");
  const copies = ["धातुः", "पठ्", "गम्", "पठ्", "गम्", "खाद्", "फलम्", "फलम्"];
  await rows(copies);
  await historyKey();
  await rows(initial);
  // Exercise both quick undo and undo after the table has been remeasured.
  for (const pause of kind === "table" ? [0, 250, 0] : [0]) {
    await historyKey(true);
    await rows(copies);
    if (pause) await wait(pause);
    await historyKey();
    await rows(initial);
  }

  await choose(2);
  await choose(4, "Control");
  await selection(2, 4);
  await page.keyboard.down("Delete");
  await page.keyboard.down("Delete");
  await page.keyboard.up("Delete");
  await rows(["धातुः", "गम्", "फलम्", "फलम्"]);
  await historyKey();
  await rows(initial);

  await choose(1);
  await choose(6, "Shift");
  await action("Delete");
  await rows([]);
  await historyKey();
  await rows(initial);
  if (kind === "table") {
    await choose(3);
    await choose(1, "Shift");
    await selection(1, 2, 3);
    await action("Delete");
    await rows(["खाद्", "फलम्", "फलम्"]);
  }
  await press("Escape");
  await page.waitForSelector(active, { hidden: true });
  if (kind === "table") {
    await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(target + " [data-field-instance]");
    const content = await page.$eval(target, element => element.innerText);
    assert.match(content, /खाद्/);
    assert.doesNotMatch(content, /धातुः|पठ्|गम्/);
    assert.equal(await page.$eval(target + " textarea", input => input.value), "Extra note");
    assert.ok((await page.$eval(host, el => el.innerText)).includes("Unrelated"));
  }
  console.log(kind, "row selection, cancel, duplicate, delete, empty-state undo and redo passed.");
}

try {
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const groupsOnly = process.env.INLINE_GROUPS_ONLY === "1";
  const navigationOnly = process.env.INLINE_NAVIGATION_ONLY === "1";
  if (!groupsOnly) await testFieldNavigation();
  if (!groupsOnly && !navigationOnly) {
    await testBulkRows("table");
    await testBulkRows("shape");
    await testBulkRows("matrix");
  }
  if (!navigationOnly) await testOccurrences();
  for (const kind of groupsOnly || navigationOnly ? [] : ["table", "shape", "matrix", "text", "sticky", "mindmap"]) {
    console.log("Checking", kind);
    await seed(kind);
    const target = host + (kind === "table" ? ' [data-cell-row="row"]' : "");
    const click = async () => page.click(target + " [data-field-instance]");
    assert.equal(await page.$(active), null);
    await click();
    await page.waitForSelector(first, { visible: true });
    assert.equal(await focus(), "Dhatu");
    await type("खाद्");
    await press("Tab");
    assert.equal(await focus(), "Pratyaya");
    await type("महे");
    await press("Tab");
    assert.equal(await focus(), "Dhatu");
    assert.equal(await page.$eval(first, el => el.value), "खाद्");
    assert.equal(await page.$eval(active + ' [aria-label="Pratyaya"]', el => el.value), "");
    assert.equal(await page.$$eval(active + " [data-inline-row]", rows => rows.length), 4);
    await historyKey();
    assert.equal(await page.$$eval(active + " [data-inline-row]", rows => rows.length), 3, "undo removes just the repeated row");
    assert.equal(await focus(), "Pratyaya");
    assert.equal(await page.$eval(active + ' [aria-label="Pratyaya"]', el => el.value), "महे");
    assert.equal(await page.$eval(first, el => el.value), "खाद्");
    await historyKey(true);
    assert.equal(await page.$$eval(active + " [data-inline-row]", rows => rows.length), 4, "redo restores repeat");
    assert.equal(await focus(), "Dhatu");
    if (kind === "table") {
      await type("x");
      await historyKey();
      assert.equal(await page.$$eval(active + " [data-inline-row]", rows => rows.length), 4, "native text undo keeps the row");
      assert.equal(await page.$eval(first, el => el.value), "खाद्");
    }
    await type("ख");
    await page.keyboard.down("Control"); await press("Enter"); await page.keyboard.up("Control");
    assert.equal(await focus(), "Result");
    await type("फलम्");
    await press("Escape");
    await page.waitForSelector(active, { hidden: true });
    const text = await page.$eval(target, element => element.innerText);
    assert.ok(text.includes("खाद् + महे"), text);
    assert.equal(text.split("फलम्").length, 3, text);
    assert.ok(!text.includes("Hidden template title"), text);
    if (kind === "table") {
      assert.equal(await page.$eval(target + " textarea", input => input.value), "Extra note");
      assert.ok(!(await page.$eval(host + " th", element => element.innerText)).includes("खाद्"));
      assert.ok((await page.$eval(host, el => el.innerText)).includes("Unrelated"));
    }
    await click();
    await page.waitForSelector(first);
    await page.click(active + ' [data-inline-row="2"] [data-row-field="root"]');
    await page.click(active + ' [aria-label="Remove row"]');
    await wait(130);
    assert.equal(await page.$$eval(active + " [data-inline-row]", rows => rows.length), 3);
    await press("Escape");
    await wait(1800);
    if (kind === "table") {
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector(target + " [data-field-instance]");
      assert.ok((await page.$eval(target, element => element.innerText)).includes("खाद् + महे"));
    }
  }
  assert.deepEqual(errors, []);
  if (!groupsOnly && !navigationOnly) console.log("Inline navigation, row undo/redo, native text undo, linked fields and persistence passed.");
} catch (error) {
  console.error(errors, await focus(), await page.evaluate(() => document.body.innerText.slice(0, 550)));
  if (process.env.INLINE_TEST_SCREENSHOT) await page.screenshot({ path: process.env.INLINE_TEST_SCREENSHOT });
  throw error;
} finally {
  await browser.close();
}
