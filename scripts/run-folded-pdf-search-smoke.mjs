import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

// Run against the local app; all data belongs to a disposable browser profile.
const base = process.env.BOARD_TEST_URL ?? "http://localhost:3105";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
page.setDefaultTimeout(30_000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => dialog.accept());
const boardId = "guest-searchable-folded-pdf";
mkdirSync(".tmp", { recursive: true });
try {
  await page.setViewport({ width: 1600, height: 1000 });
  await page.goto(base, { waitUntil: "networkidle0" });
  await page.evaluate(async boardId => {
    const definitions = [["root", null, ["p1", "p2", "p3"]],
      ...[1, 2, 3].map(i => ["p" + i, "root", [1, 2, 3].map(j => `n${i}-${j}`)]),
      ...[1, 2, 3].flatMap(i => [1, 2, 3].map(j => [`n${i}-${j}`, "p" + i, []]))];
    const nodes = definitions.map(([id, parentId, childOrder], index) => {
      const leaf = id.startsWith("n");
      const text = id === "root" ? "सूत्राणि परीक्षणम्" : leaf ? "भूवादयो धातवः १.३.१" : "विधिनिर्णयः " + id;
      return { id, type: "shape", position: { x: 230, y: 180 + index * 50 }, style: { width: 220, height: 80 }, data: {
        text, ...(leaf ? { richText: '<p><a href="https://ashtadhyayi.com/sutraani/1/3/1">भूवादयो धातवः १.३.१</a></p><p>अर्थः क्षत्रियः ज्ञानम्</p>' } : {}),
        fontFamily: "Noto Serif Devanagari", fontSize: 18,
        shapeType: "rectangle", parentId, childOrder, fillOpacity: 1, fillColor: "#ffffff", layoutAutoFill: false,
        ...(id === "root" ? { layoutMode: "matrix", matrixSizingMode: "children", matrixLeafWidth: 300, matrixLeafHeight: 100, matrixLeafGap: 6,
          layoutFoldCount: 2, matrixFoldRootMode: "divided", matrixBorderFillGaps: true, matrixBorderColor: "#777777" } : { matrixRootId: "root" }),
      } };
    });
    const edges = nodes.filter(node => node.data.parentId).map(node => ({ id: "e-" + node.id, source: node.data.parentId, target: node.id, type: "branch" }));
    const request = indexedDB.open("manojalam-guest-boards", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("boards", { keyPath: "id" });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("boards", "readwrite"); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore("boards").put({ id: boardId, title: "Searchable folded PDF", storageMode: "local", accessRole: "owner",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges, settings: {}, viewport: { x: 50, y: 30, zoom: .4 } } });
    }); db.close();
  }, boardId);
  await page.goto(base + "/app/boards/" + boardId, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-matrix-repeated-cell]");
  const geometry = () => page.$$eval(".react-flow__node-shape", nodes => nodes.map(n => [n.dataset.id, n.style.transform, n.style.width, n.style.height]));
  const before = await geometry();
  await page.evaluate(() => {
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download.endsWith(".pdf")) window.testPdf = fetch(this.href).then(r => r.arrayBuffer()).then(buffer => Array.from(new Uint8Array(buffer)));
      else original.call(this);
    };
  });
  await page.locator("button::-p-text(Export)").click();
  await page.locator('[role="menuitem"]::-p-text(Visual board or selection)').click();
  await page.locator('[aria-label="Export file format"] button::-p-text(PDF)').click();
  await page.locator('[aria-label="Hierarchy export arrangement"] button::-p-text(Folds)').click();
  await page.locator('[aria-label="PDF export scale"] button::-p-text(1×)').click();
  await page.locator('button::-p-text(Export 2 folds)').click();
  await page.waitForFunction(() => !!window.testPdf, { timeout: 90_000 });
  const bytes = new Uint8Array(await page.evaluate(() => window.testPdf));
  writeFileSync(".tmp/searchable-folded-ui.pdf", bytes);
  assert.deepEqual(await geometry(), before, "export leaves board layout untouched");
  const task = getDocument({ data: bytes });
  try {
    const pdf = await task.promise;
    assert.equal(pdf.numPages, 2);
    let sutras = 0, meanings = 0, links = 0;
    for (let index = 1; index <= pdf.numPages; index++) {
      const sheet = await pdf.getPage(index);
      const content = await sheet.getTextContent();
      const text = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? " " : "") : "").join("").replace(/\s+/g, " ");
      assert.ok(text.includes("सूत्राणि परीक्षणम्"), `fold ${index} includes its repeated header: ${text}`);
      assert.ok(!text.includes("Move object") && !text.includes("Fold "), "editor UI stays absent");
      sutras += text.match(/भूवादयो धातवः/g)?.length ?? 0;
      meanings += text.match(/अर्थः क्षत्रियः ज्ञानम्/g)?.length ?? 0;
      links += (await sheet.getAnnotations()).filter(a => a.url === "https://ashtadhyayi.com/sutraani/1/3/1").length;
    }
    assert.equal(sutras, 9); assert.equal(meanings, 9); assert.equal(links, 9);
  } finally { await task.destroy(); }
  assert.deepEqual(errors, []);
  console.log("PASS: real folded PDF download; 2 searchable Sanskrit pages, 9 sutras, 9 meanings, repeated headers, 9 links, unchanged board.");
} catch (error) {
  await page.screenshot({ path: ".tmp/searchable-folded-ui-failure.png" }).catch(() => {});
  console.error((await page.evaluate(() => document.body.innerText)).slice(-2500));
  throw error;
} finally { await browser.close(); }
