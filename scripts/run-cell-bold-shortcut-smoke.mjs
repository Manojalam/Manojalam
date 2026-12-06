// Start the app first. Uses an isolated browser and a disposable guest board.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3105";
const boardId = "guest-cell-bold-shortcut-smoke";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
page.setDefaultTimeout(15_000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => dialog.accept());
const matrix = '.react-flow__node[data-id="matrix-a"]';
const matrixEditor = `${matrix} .ProseMirror`;
const matrixOther = '.react-flow__node[data-id="matrix-b"] .ProseMirror';
const cell = '[data-cell-row="row"][data-cell-column="col"]';
const tableEditor = `${cell} .ProseMirror`;
const tableOther = '[data-cell-row="row"][data-cell-column="other"] .ProseMirror';

async function shortcut(key, shift = false) {
  await page.keyboard.down("Control");
  if (shift) await page.keyboard.down("Shift");
  await page.keyboard.press(key);
  if (shift) await page.keyboard.up("Shift");
  await page.keyboard.up("Control");
}

async function settled() {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function caretPosition(selector) {
  return page.$eval(selector, editor => {
    const selection = getSelection();
    if (!selection?.isCollapsed || !editor.contains(selection.anchorNode)) return null;
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.setEnd(selection.anchorNode, selection.anchorOffset);
    return range.toString().length;
  });
}

async function assertBold(selector, bold, text) {
  await page.waitForFunction(({ selector, bold, text }) => {
    const editor = document.querySelector(selector);
    if (!editor) return false;
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const characters = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const weight = Number.parseInt(getComputedStyle(node.parentElement).fontWeight, 10);
      characters.push(...[...node.textContent].map(character => ({ character, bold: weight >= 600 })));
    }
    const fullText = characters.map(item => item.character).join("");
    const start = text ? fullText.indexOf(text) : 0;
    if (start < 0) return false;
    const target = characters.slice(start, text ? start + text.length : undefined).filter(item => item.character.trim());
    return target.length > 0 && target.every(item => item.bold === bold);
  }, {}, { selector, bold, text });
}

async function selectText(selector, text) {
  await page.evaluate(({ selector, text }) => {
    const editor = document.querySelector(selector);
    editor.focus();
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const start = nodes.map(node => node.textContent).join("").indexOf(text);
    if (start < 0) throw new Error("Text selection target missing");
    const range = document.createRange();
    let offset = 0, started = false;
    for (const node of nodes) {
      const end = offset + node.textContent.length;
      if (!started && start < end) { range.setStart(node, start - offset); started = true; }
      if (started && start + text.length <= end) { range.setEnd(node, start + text.length - offset); break; }
      offset = end;
    }
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  }, { selector, text });
  await settled();
}

async function waitSaved() {
  await page.waitForFunction(async boardId => {
    const request = indexedDB.open("manojalam-guest-boards", 1);
    const db = await new Promise(resolve => request.onsuccess = () => resolve(request.result));
    const query = db.transaction("boards").objectStore("boards").get(boardId);
    const record = await new Promise(resolve => query.onsuccess = () => resolve(query.result));
    db.close();
    const nodes = record?.content?.nodes ?? [];
    const matrix = nodes.find(node => node.id === "matrix-a");
    const table = nodes.find(node => node.id === "table");
    const rich = table?.data?.table?.rows?.find(row => row.id === "row")?.richCells?.col ?? "";
    const doc = new DOMParser().parseFromString(rich, "text/html");
    return matrix?.data?.fontWeight === "bold" && /Alpha beta/.test(doc.body.textContent)
      && Boolean(doc.querySelector('strong,b,[style*="font-weight: bold"],[style*="font-weight: 700"]'));
  }, {}, boardId);
}

try {
  mkdirSync(".tmp", { recursive: true });
  await page.setViewport({ width: 1500, height: 1100 });
  await page.goto(base, { waitUntil: "networkidle0" });
  await page.evaluate(async boardId => {
    const shared = { shapeType: "rectangle", fontSize: 22, fillColor: "#ffffff", textColor: "#111111" };
    const nodes = [
      { id: "table", type: "table", position: { x: 120, y: 120 }, style: { width: 600, height: 220 },
        data: { fontSize: 22, table: { columns: [{ id: "col", name: "Target" }, { id: "other", name: "Other" }],
          rows: [{ id: "row", cells: ["Alpha beta", "Table untouched"] }, { id: "row2", cells: ["Gamma", "Delta"] }] } } },
      { id: "matrix", type: "shape", position: { x: 120, y: 450 }, style: { width: 240, height: 100 },
        data: { ...shared, text: "Parent", layoutMode: "matrix", matrixCompositionMode: "oriented", matrixRootId: "matrix", childOrder: ["matrix-a", "matrix-b"] } },
      { id: "matrix-a", type: "shape", position: { x: 370, y: 450 }, style: { width: 320, height: 100 },
        data: { ...shared, text: "Matrix selected", matrixCell: true, parentId: "matrix", matrixRootId: "matrix" } },
      { id: "matrix-b", type: "shape", position: { x: 370, y: 560 }, style: { width: 320, height: 100 },
        data: { ...shared, text: "Matrix untouched", matrixCell: true, parentId: "matrix", matrixRootId: "matrix" } },
    ];
    const request = indexedDB.open("manojalam-guest-boards", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("boards", { keyPath: "id" });
    const db = await new Promise(resolve => request.onsuccess = () => resolve(request.result));
    await new Promise(resolve => {
      const transaction = db.transaction("boards", "readwrite");
      transaction.oncomplete = resolve;
      transaction.objectStore("boards").put({ id: boardId, title: "Cell bold shortcut regression", storageMode: "local", accessRole: "owner",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } });
    });
    db.close();
  }, boardId);
  await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: "networkidle0" });
  await page.waitForSelector(matrixEditor);

  // One click selects the Matrix cell; there is no text caret or highlighted range.
  await page.click(`${matrixEditor} p`);
  await page.waitForSelector(`${matrix}.selected`);
  assert.equal(await page.$(`${matrix} [contenteditable=true]`), null);
  await assertBold(matrixEditor, false);
  await shortcut("b");
  await assertBold(matrixEditor, true);
  await assertBold(matrixOther, false);
  await shortcut("z");
  await assertBold(matrixEditor, false);
  await shortcut("z", true);
  await assertBold(matrixEditor, true);
  await shortcut("b");
  await assertBold(matrixEditor, false);
  await shortcut("b");
  await assertBold(matrixEditor, true);
  console.log("PASS Matrix single-click bold toggle, Undo/redo, neighboring cell unchanged");

  // A normal inspector input must retain Ctrl+B rather than formatting its selected object.
  await page.locator('[role="tab"]::-p-text(Sūtra lookup)').click();
  const lookup = 'section[aria-label="Sūtra lookup"] input[role="combobox"]';
  await page.focus(lookup);
  await page.keyboard.type("1.3.1");
  await shortcut("b");
  await settled();
  assert.equal(await page.$eval(lookup, input => input.value), "1.3.1");
  await assertBold(matrixEditor, true);
  console.log("PASS focused inspector input does not trigger object bold");

  // Tables enter their cell editor on the same single click. A collapsed caret
  // still means formatting the entire cell, matching the cell toolbar.
  await page.click(`${cell} p`);
  await page.waitForSelector(`${tableEditor}[contenteditable=true]`);
  await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, tableEditor);
  await settled();
  assert.equal(await page.evaluate(() => getSelection().isCollapsed), true);
  const initialCaret = await caretPosition(tableEditor);
  assert.notEqual(initialCaret, null);
  await shortcut("b");
  await assertBold(tableEditor, true);
  assert.equal(await caretPosition(tableEditor), initialCaret, "whole-cell bold preserves the collapsed caret position");
  await assertBold(tableOther, false);
  await shortcut("z");
  await assertBold(tableEditor, false);
  await shortcut("z", true);
  await assertBold(tableEditor, true);
  const beforeTyping = await page.$eval(tableEditor, editor => editor.textContent);
  const insertionPoint = await caretPosition(tableEditor);
  assert.notEqual(insertionPoint, null, "redo retains a caret rather than selecting all cell contents");
  await page.keyboard.type("X");
  assert.equal(await page.$eval(tableEditor, editor => editor.textContent),
    beforeTyping.slice(0, insertionPoint) + "X" + beforeTyping.slice(insertionPoint),
    "typing after bold inserts at the caret without replacing the cell text");
  await assertBold(tableEditor, true, "X");
  await shortcut("z");
  await page.waitForFunction(({ selector, text }) => document.querySelector(selector)?.textContent === text,
    {}, { selector: tableEditor, text: beforeTyping });
  await assertBold(tableEditor, true);
  await page.click(`${cell} p`);
  await settled();
  assert.notEqual(await caretPosition(tableEditor), null, "clicking the bold cell collapses the caret before toggling off");
  await shortcut("b");
  await assertBold(tableEditor, false);
  assert.notEqual(await caretPosition(tableEditor), null, "toggling bold off also keeps the caret collapsed");
  console.log("PASS table single-click bold toggle, caret/typing preservation, Undo/redo, neighboring cell unchanged");

  // A real text range continues to format only those highlighted characters.
  await selectText(tableEditor, "Alpha");
  assert.equal(await page.evaluate(() => getSelection().toString()), "Alpha");
  await shortcut("b");
  await assertBold(tableEditor, true, "Alpha");
  await assertBold(tableEditor, false, "beta");
  await assertBold(tableOther, false);
  console.log("PASS highlighted text range remains scoped to that range");
  await shortcut("z");
  await assertBold(tableEditor, false);
  await page.$eval(tableEditor, editor => {
    editor.focus();
    const selection = getSelection();
    selection.collapse(editor.querySelector("p").firstChild, 0);
    document.dispatchEvent(new Event("selectionchange"));
  });
  await settled();
  await shortcut("b");
  await assertBold(tableEditor, true);
  await page.keyboard.press("Escape");
  await waitSaved();
  await page.reload({ waitUntil: "networkidle0" });
  await assertBold(matrixEditor, true);
  await assertBold(matrixOther, false);
  await assertBold(tableEditor, true);
  await assertBold(tableOther, false);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: ".tmp/cell-bold-shortcut-smoke.png" });
  console.log("PASS table and Matrix bold persist after save/reload");
} catch (error) {
  await page.screenshot({ path: ".tmp/cell-bold-shortcut-smoke-failure.png" }).catch(() => {});
  console.error(await page.evaluate(() => ({ active: document.activeElement?.outerHTML?.slice(0, 1200), selection: getSelection()?.toString() })));
  throw error;
} finally {
  await browser.close();
}
