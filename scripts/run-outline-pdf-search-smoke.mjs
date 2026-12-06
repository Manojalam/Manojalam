import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

// Run against the local app. A fresh browser profile owns every test record.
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
const boardId = "guest-searchable-outline-pdf";
const title = "Outline PDF — सूत्राणि परीक्षणम्";
const meaning = "क्षत्रियः ज्ञानम् विधिनिर्णयः";
const wrappedDetail = "This longer English explanation must wrap across several lines while retaining every word in the searchable outline. It includes a second sentence to exercise pagination, indentation, and text selection across a wrapped detail.";
const notesFor = index => `${meaning} — Detail ${String(index).padStart(2, "0")}\n${wrappedDetail}`;

const contentSnapshot = () => page.evaluate(async boardId => {
  const request = indexedDB.open("manojalam-guest-boards", 1);
  const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const query = db.transaction("boards").objectStore("boards").get(boardId);
  const board = await new Promise((resolve, reject) => { query.onsuccess = () => resolve(query.result); query.onerror = () => reject(query.error); });
  db.close();
  return board.content;
}, boardId);

const geometrySnapshot = () => page.$$eval(".react-flow__node", nodes => nodes.map(node => ({
  id: node.dataset.id, transform: node.style.transform, width: node.style.width, height: node.style.height,
})));

try {
  mkdirSync(".tmp", { recursive: true });
  await page.setViewport({ width: 1600, height: 1000 });
  await page.goto(base, { waitUntil: "networkidle0" });
  await page.evaluate(async ({ boardId, title, meaning, wrappedDetail }) => {
    const makeNode = (id, text, parentId, childOrder, index, notes) => ({
      id, type: "shape", position: { x: 100 + (parentId ? 250 : 0), y: 100 + index * 100 },
      style: { width: 240, height: 70 }, data: {
        text, parentId, childOrder, notes, shapeType: "rectangle", fontFamily: "Noto Sans Devanagari", fontSize: 18,
        fillColor: "#ffffff", fillOpacity: 1, textColor: "#111111", autoSizeMode: "fixed",
      },
    });
    const nodes = [makeNode("root", "धातुविचारः", null, Array.from({ length: 6 }, (_, i) => `section-${i + 1}`), 0)];
    for (let section = 1; section <= 6; section++) {
      const childIds = Array.from({ length: 6 }, (_, i) => `entry-${(section - 1) * 6 + i + 1}`);
      nodes.push(makeNode(`section-${section}`, `Section ${section}`, "root", childIds, nodes.length));
      for (let child = 1; child <= 6; child++) {
        const index = (section - 1) * 6 + child;
        const notes = `${meaning} — Detail ${String(index).padStart(2, "0")}\n${wrappedDetail}`;
        nodes.push(makeNode(`entry-${index}`, `Entry ${String(index).padStart(2, "0")} सूत्रपरीक्षणम्`, `section-${section}`, [], nodes.length, notes));
      }
    }
    const edges = nodes.filter(node => node.data.parentId).map(node => ({
      id: `branch-${node.id}`, source: node.data.parentId, target: node.id, type: "branch",
    }));
    edges.push({ id: "cross-link", source: "entry-1", target: "entry-36", type: "smoothstep", data: { label: "स्वतन्त्रसम्बन्धः cross-reference" } });
    const request = indexedDB.open("manojalam-guest-boards", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("boards", { keyPath: "id" });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("boards", "readwrite"); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore("boards").put({ id: boardId, title, description: "Searchable Sanskrit and English hierarchy with wrapped notes and a cross-link.",
        storageMode: "local", accessRole: "owner", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        content: { nodes, edges, settings: {}, viewport: { x: 20, y: 20, zoom: .8 } },
      });
    });
    db.close();
  }, { boardId, title, meaning, wrappedDetail });
  await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.react-flow__node[data-id="root"]');
  // Let initial hydration/edge routing save its derived measurements before the
  // export baseline, so that first-load autosave is not mistaken for an edit.
  await page.waitForFunction(async boardId => {
    const request = indexedDB.open("manojalam-guest-boards", 1);
    const db = await new Promise(resolve => request.onsuccess = () => resolve(request.result));
    const query = db.transaction("boards").objectStore("boards").get(boardId);
    const board = await new Promise(resolve => query.onsuccess = () => resolve(query.result));
    db.close();
    return Boolean(board?.content.nodes.find(node => node.id === "root")?.data.intrinsicContentSize)
      && board.content.edges.every(edge => edge.sourceHandle && edge.targetHandle);
  }, {}, boardId);
  const beforeContent = await contentSnapshot();
  const beforeGeometry = await geometrySnapshot();
  await page.evaluate(() => {
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download.endsWith(".pdf")) {
        window.testOutlineFilename = this.download;
        window.testOutlinePdf = fetch(this.href).then(response => response.arrayBuffer()).then(buffer => Array.from(new Uint8Array(buffer)));
      } else original.call(this);
    };
  });
  await page.locator("button::-p-text(Export)").click();
  // This is the separate hierarchical document exporter, not visual board PDF.
  await page.locator('[role="menuitem"]::-p-text(Document (.pdf))').click();
  console.log("Requested the hierarchical Outline PDF menu action");
  await page.waitForFunction(() => Boolean(window.testOutlinePdf), { timeout: 90_000 });
  const bytes = new Uint8Array(await page.evaluate(() => window.testOutlinePdf));
  const filename = await page.evaluate(() => window.testOutlineFilename);
  assert.match(filename, /\.pdf$/);
  writeFileSync(".tmp/searchable-outline-ui.pdf", bytes);
  assert.deepEqual(await contentSnapshot(), beforeContent, "outline export leaves stored board content unchanged");
  assert.deepEqual(await geometrySnapshot(), beforeGeometry, "outline export leaves canvas geometry unchanged");

  const task = getDocument({ data: bytes });
  try {
    const pdf = await task.promise;
    assert.ok(pdf.numPages >= 3, `fixture exercises pagination; got ${pdf.numPages} pages`);
    const pageTexts = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const sheet = await pdf.getPage(index);
      const content = await sheet.getTextContent();
      const text = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? " " : "") : "").join("").replace(/\s+/g, " ");
      assert.ok(text.length > 100, `page ${index} contains searchable body text`);
      const footer = `Page ${index} of ${pdf.numPages}`;
      assert.equal(text.split(footer).length - 1, 1, `page ${index} exposes one searchable footer`);
      assert.ok(!text.includes("Move object") && !text.includes("Preparing hierarchical"), "canvas and export UI are absent");
      pageTexts.push(text);
    }
    const allText = pageTexts.join(" ");
    assert.equal(allText.split(title).length - 1, 1, "outline title is searchable exactly once");
    assert.equal(allText.split(meaning).length - 1, 36, "each Sanskrit note occurs once, with intact conjuncts");
    assert.equal(allText.split(wrappedDetail).length - 1, 36, "wrapped English detail text survives each line break without duplication");
    assert.equal(allText.split("स्वतन्त्रसम्बन्धः cross-reference").length - 1, 1);
    assert.ok(allText.includes("Connections"), "semantic cross-link section is searchable");
    for (let index = 1; index <= 36; index++) {
      const marker = `Detail ${String(index).padStart(2, "0")}`;
      assert.equal(allText.split(marker).length - 1, 1, `${marker} occurs once`);
    }

    const metadata = await pdf.getMetadata();
    const encoded = metadata.metadata?.get("jspdf:metadata");
    const prefix = "MANOJALAM_OUTLINE_V1:";
    assert.ok(encoded?.startsWith(prefix), "round-trip hierarchy metadata survives the source text layer");
    const portable = JSON.parse(encoded.slice(prefix.length));
    assert.equal(portable.version, 1);
    assert.equal(portable.title, title);
    assert.equal(portable.roots.length, 1);
    assert.equal(portable.roots[0].title, "धातुविचारः");
    assert.equal(portable.roots[0].children.length, 6);
    const entries = portable.roots[0].children.flatMap(section => {
      assert.equal(section.children.length, 6);
      return section.children;
    });
    assert.equal(entries.length, 36);
    entries.forEach((entry, index) => {
      assert.equal(entry.title, `Entry ${String(index + 1).padStart(2, "0")} सूत्रपरीक्षणम्`);
      assert.deepEqual(entry.details, [{ label: "Notes", value: notesFor(index + 1) }]);
    });
    console.log(`PASS: actual Outline PDF download; ${pdf.numPages} searchable pages and footers, 36 intact Sanskrit notes, wrapped English details, cross-link, preserved hierarchy metadata and unchanged board.`);
  } finally { await task.destroy(); }
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: ".tmp/searchable-outline-ui-failure.png" }).catch(() => {});
  console.error((await page.evaluate(() => document.body.innerText)).slice(-2500));
  throw error;
} finally { await browser.close(); }
