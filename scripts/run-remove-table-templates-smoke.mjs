import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3095";
const boardId = "guest-remove-table-templates";
const removeButton = "#properties-template button::-p-text(Remove templates and contents from entire table)";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
page.setDefaultNavigationTimeout(120000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));

async function seedBoard(id) {
  const template = {
    id: "answer", name: "Saved answer",
    rows: [{ id: "row", indent: 0, fields: [{ id: "value", label: "Answer", kind: "text", color: "#2563eb" }] }],
    style: { fillColor: "", borderColor: "", textColor: "#333333", fontSize: 18, lineSpacing: 1.5, width: 300 },
  };
  const card = text => ({
    template, independent: true,
    sections: [{ id: "section", values: { value: { text } }, extraRows: [] }],
  });
  const table = {
    showRowLabels: true, labelHeader: "Case",
    columns: [{ id: "a", name: "Left" }, { id: "b", name: "Right" }],
    rows: [
      { id: "title", aboveHeader: true, header: true, label: "Worksheet", cells: ["", ""] },
      { id: "one", label: "First", cells: ["Extra note", "Keep formatting"], templates: { a: card("Alpha") },
        richCells: { a: "<p>Extra note</p>", b: "<p><strong>Keep formatting</strong></p>" } },
      { id: "two", label: "Second", cells: ["Plain text", ""], templates: { b: card("Beta") } },
    ],
    merges: [{ rowIds: ["title"], columnIds: ["$row-label", "a", "b"] }],
  };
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
    tx.objectStore("boards").add({
      id, title: "Table template removal", storageMode: "local", accessRole: "owner", createdAt: now, updatedAt: now,
      content: {
        nodes: [{ id: "table", type: "table", position: { x: 150, y: 180 }, style: { width: 750, height: 350 },
          data: { table, text: "Alpha Beta Extra note" } }],
        edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 },
      },
    });
  });
  db.close();
}

async function checkTable(withTemplates) {
  await page.waitForFunction(expected => {
    const table = document.querySelector('[data-id="table"] table');
    if (!table?.textContent.includes("Keep formatting")) return false;
    const cards = table.querySelectorAll('[aria-label^="Template text,"]');
    return expected
      ? cards.length === 2 && cards[0].textContent.includes("Alpha") && cards[1].textContent.includes("Beta")
      : cards.length === 0 && !table.querySelector("textarea");
  }, {}, withTemplates);
  const rows = await page.$$eval('[data-id="table"] table tr', rows => rows.map(row =>
    [...row.querySelectorAll("[data-cell-row]")].map(cell => {
      const group = cell.querySelector("[role=group][data-row]");
      return group.getAttribute("aria-label").startsWith("Template text,") ? "template" : group.textContent.trim();
    })
  ));
  assert.deepEqual(rows, [
    ["Worksheet"], ["Case", "Left", "Right"],
    ["First", withTemplates ? "template" : "", "Keep formatting"],
    ["Second", "Plain text", withTemplates ? "template" : ""],
  ]);
  assert.ok(await page.$('[data-id="table"] th[data-cell-row="title"][colspan="3"]'));
  if (withTemplates) assert.equal(await page.$eval('[data-cell-row="one"] textarea', el => el.value), "Extra note");
}

async function removeTemplates(action) {
  await page.locator(removeButton).click();
  const dialog = '[role="dialog"][data-state="open"]';
  await page.waitForSelector(dialog, { visible: true });
  assert.match(await page.$eval(dialog, el => el.innerText), /\b2\s+cells\b/i);
  await page.locator(`${dialog} button::-p-text(${action})`).click();
  await page.waitForSelector('[role="dialog"]', { hidden: true });
}

try {
  await page.setViewport({ width: 1600, height: 1000 });
  await page.goto(base);
  await page.evaluate(seedBoard, boardId);
  await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: "networkidle0" });
  await checkTable(true);
  await page.locator('[data-id="table"] [aria-label="Move table"]').click();
  await page.locator('[role="tab"][aria-controls="properties-specific"]').click();
  await page.waitForSelector("#properties-specific button::-p-text(Remove templates and contents from entire table)", { visible: true });
  await page.locator('[role="tab"][aria-controls="properties-template"]').click();
  assert.equal(await page.$('[data-id="table"] [data-cell-selected="true"]'), null);
  await removeTemplates("Cancel");
  await checkTable(true);
  await removeTemplates("Remove and empty cells");
  await checkTable(false);
  assert.equal(await page.$eval(removeButton, el => el.disabled), true);
  await page.locator('button[title^="Undo ("]').click();
  await checkTable(true);
  await page.locator('button[title^="Redo ("]').click();
  await checkTable(false);

  await page.waitForFunction(() => document.body.innerText.includes("Saved on this device"));
  const saved = await page.evaluate(async id => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("manojalam-guest-boards", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const content = await new Promise((resolve, reject) => {
      const request = db.transaction("boards").objectStore("boards").get(id);
      request.onsuccess = () => resolve(request.result.content);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return content;
  }, boardId);
  const { table, text } = saved.nodes.find(node => node.id === "table").data;
  assert.equal(table.rows[1].richCells?.a, undefined);
  assert.equal(table.rows[1].richCells.b, "<p><strong>Keep formatting</strong></p>");
  assert.match(text, /Plain text/);
  assert.doesNotMatch(text, /Alpha|Beta|Extra note/);
  assert.ok(saved.settings.cardTemplates.some(template => template.id === "answer" && template.name === "Saved answer"));
  await page.reload({ waitUntil: "networkidle0" });
  await checkTable(false);
  assert.deepEqual(errors, []);
  console.log("PASS whole-table template removal, cancellation, Undo, Redo and reload");
} finally {
  await browser.close();
}
