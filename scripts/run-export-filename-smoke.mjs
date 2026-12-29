// All data lives in a temporary Chrome profile. Capture downloads before they reach disk.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
import { PDFDocument } from "pdf-lib";

const base = process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281";
const id = "guest-export-filename";
const title = "प्रक्रिया मूल ४";
const heading = "लिट् अभ्यासः";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewport({ width: 1500, height: 960 });
  // Only exercise download naming and page composition. No account or PDF service needed.
  const fixture = await PDFDocument.create();
  fixture.addPage([842, 595]).drawText("Example"); // A4 landscape for the wide test object
  const pdf = Buffer.from(await fixture.save());
  let renderCount = 0;
  await page.setRequestInterception(true);
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/api/export-pdf") {
      renderCount++;
      return void request.respond({ status: 200, contentType: "application/pdf", body: pdf });
    }
    if (url.origin === new URL(base).origin || ["data:", "blob:"].includes(url.protocol)) void request.continue();
    else void request.abort();
  });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(async ({ id, title, heading }) => {
    const open = indexedDB.open("manojalam-guest-boards", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("boards", { keyPath: "id" });
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const now = new Date().toISOString();
    const node = { id: "example", type: "shape", position: { x: 100, y: 120 }, style: { width: 280, height: 90 },
      data: { text: "पठति", title: "कौमुदी ४६४ अभ्यास रूपाणि", shapeType: "rectangle", fontFamily: "Noto Serif Devanagari", fontSize: 22 } };
    const table = { id: "practice", type: "table", position: { x: 100, y: 290 }, style: { width: 600, height: 240 },
      data: { text: heading + "\nपुरुषः\tएकवचनम्\tद्विवचनम्\nप्रथमः\tपपाठ\tपेठतुः\nसमाप्तम्",
        fontFamily: "Noto Serif Devanagari", fontSize: 22, table: {
          showRowLabels: true, labelHeader: "पुरुषः",
          columns: [{ id: "one", name: "एकवचनम्" }, { id: "two", name: "द्विवचनम्" }],
          rows: [
            { id: "heading", aboveHeader: true, header: true, label: heading, cells: ["", ""] },
            { id: "body", label: "प्रथमः", cells: ["पपाठ", "पेठतुः"] },
            { id: "footer", footer: true, label: "समाप्तम्", cells: ["", ""] },
          ],
          merges: ["heading", "footer"].map(row => ({ rowIds: [row], columnIds: ["$row-label", "one", "two"] })),
        } } };
    await new Promise((resolve, reject) => {
      const tx = db.transaction("boards", "readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      for (const [boardId, nodes] of [[id, [node]], [id + "-table", [node, table]]]) {
        tx.objectStore("boards").add({ id: boardId, title, createdAt: now, updatedAt: now, storageMode: "local", accessRole: "owner",
          content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } });
      }
    });
    db.close();
  }, { id, title, heading });
  await page.evaluateOnNewDocument(() => {
    window.downloads = [];
    HTMLAnchorElement.prototype.click = function () {
      window.downloads.push(this.download);
      if (this.download.endsWith(".json")) window.backup = fetch(this.href).then(response => response.json());
    };
  });
  await page.goto(`${base}/app/boards/${id}`, { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-id="example"]');

  const fileName = 'input[aria-label="File name"]';
  const dialogName = '[role="dialog"] ' + fileName;
  const removeMiddle = async (selector, key) => {
    await page.click(selector);
    await page.$eval(selector, input => {
      const start = input.value.indexOf("मूल ");
      input.setSelectionRange(start, start + "मूल ".length);
    });
    await page.keyboard.press(key);
    assert.equal(await page.$eval(selector, el => el.value), "प्रक्रिया ४");
  };
  const openMenu = async () => {
    await page.locator('header button::-p-text(Export)').click();
    await page.waitForSelector(fileName, { visible: true });
    assert.equal(await page.$eval(fileName, el => el.value), title, "Each export starts with the editable board title");
  };
  const menu = async (item, name = title) => {
    await openMenu();
    if (name !== title) {
      await page.$eval(fileName, input => { input.focus(); input.select(); });
      await page.keyboard.press("Backspace");
      await page.keyboard.type(name);
      assert.equal(await page.$eval(fileName, el => el.value), name);
    }
    await page.locator(`[role="menuitem"]::-p-text(${item})`).click();
  };
  const downloaded = async expected => {
    await page.waitForFunction(() => window.downloads.length > 0 || document.querySelector('[data-sonner-toast][data-type="error"]'));
    const message = await page.evaluate(() => document.querySelector('[data-sonner-toast][data-type="error"]')?.textContent);
    assert.ok(!message, expected + " — " + message);
    assert.deepEqual(await page.evaluate(() => window.downloads.splice(0)), [expected]);
    assert.equal(await page.$eval('[aria-label="Board title"]', el => el.value), title);
    console.log("PASS", expected);
  };
  const visual = async (format, name = title) => {
    await menu("Visual board or selection", name);
    await page.waitForSelector(dialogName, { visible: true });
    assert.equal(await page.$eval(dialogName, el => el.value), name);
    await page.locator(`[aria-label="Export file format"] button::-p-text(${format})`).click();
  };

  await menu("JSON backup", "अभ्यास १.vidyamap.json");
  await downloaded("अभ्यास १.vidyamap.json");
  assert.equal(await page.evaluate(async () => (await window.backup).board.title), title);
  await menu("JSON backup");
  await downloaded("प्रक्रिया-मूल-४.vidyamap.json");
  await menu("Markdown", "");
  await downloaded("प्रक्रिया-मूल-४.md");
  await openMenu();
  await removeMiddle(fileName, "Delete");
  await page.locator('[role="menuitem"]::-p-text(Plain text)').click();
  await downloaded("प्रक्रिया ४.txt");
  await menu("Web page", "व्याकरण.html");
  await downloaded("व्याकरण.html");
  await menu("Document", "My outline");
  await downloaded("My outline.pdf");
  await menu("Editable PowerPoint", "My slides.pptx");
  await downloaded("My slides.pptx");

  await visual("SVG", "Draft");
  await page.locator(dialogName).fill("प्रक्रिया ३.svg");
  await page.locator('button::-p-text(Export SVG)').click();
  await downloaded("प्रक्रिया ३.svg");
  await page.waitForSelector('[role="dialog"]', { hidden: true });
  await visual("SVG");
  await page.locator('button::-p-text(Export SVG)').click();
  await downloaded("प्रक्रिया-मूल-४.svg");
  await page.waitForSelector('[role="dialog"]', { hidden: true });

  for (const format of ["PNG", "JPG"]) {
    await visual(format, "My chart.pdf");
    await page.locator(`button::-p-text(Export ${format})`).click();
    await downloaded("My chart." + format.toLowerCase());
    await page.waitForSelector('[role="dialog"]', { hidden: true });
  }
  await visual("PDF");
  await removeMiddle(dialogName, "Backspace");
  await page.locator('button::-p-text(Export 1 page)').click();
  await downloaded("प्रक्रिया ४.pdf");
  await page.locator(dialogName).fill("Practice ४.pdf");
  await page.locator('button::-p-text(Export 1 page)').click();
  await downloaded("Practice ४.pdf");
  await page.locator(dialogName).fill("");
  await page.locator('button::-p-text(Export 1 page)').click();
  await downloaded(title + ".pdf");
  assert.equal(renderCount, 1, "Renaming exports reuses the unchanged object page");
  await page.locator(dialogName).fill("Image ५");
  await page.locator('[aria-label="Selectable PDF"] input[type=checkbox]').click();
  await page.locator('button::-p-text(Export 1 page)').click();
  await downloaded("Image ५.pdf");
  assert.equal(renderCount, 1, "Image export stays local");
  await page.waitForSelector('[role="dialog"]', { hidden: true });
  const selectedPdf = async (selector, expected) => {
    await page.locator(selector).click();
    await page.locator('#board-properties [role="tab"]::-p-text(Actions)').click();
    await page.locator('#board-properties button[aria-label="Export PDF"]').click();
    await page.waitForSelector(dialogName, { visible: true });
    assert.equal(await page.$eval(dialogName, el => el.value), expected);
  };
  await selectedPdf('[data-id="example"]', "कौमुदी ४६४ अभ्यास रूपाणि");
  await page.click(dialogName);
  await page.$eval(dialogName, input => {
    const start = input.value.indexOf("अभ्यास ");
    input.setSelectionRange(start, start + "अभ्यास ".length);
  });
  await page.keyboard.press("Delete");
  await page.locator('button::-p-text(Export 1 page)').click();
  await downloaded("कौमुदी ४६४ रूपाणि.pdf");
  const rendersBeforeBoardChange = renderCount;
  await page.goto(`${base}/app/boards/${id}-table`, { waitUntil: "networkidle0" });
  await selectedPdf('[data-id="practice"] [data-cell-row="body"][data-cell-column="one"]', heading);
  const scope = async (label, expected) => {
    await page.locator(`[aria-label="Export content scope"] button::-p-text(${label})`).click();
    assert.equal(await page.$eval(dialogName, el => el.value), expected);
  };
  await scope("Whole board", title);
  await scope("Selection", heading);
  await page.locator('button::-p-text(Export 1 page)').click();
  await downloaded(heading + ".pdf");
  await page.locator(dialogName).fill("My table");
  await scope("Whole board", "My table");
  await scope("Selection", "My table");
  assert.equal(renderCount, rendersBeforeBoardChange + 1, "Exporting a different board renders its own page");
  assert.deepEqual(errors, []);
  console.log("PASS editable board title, partial deletion, automatic and custom filenames, extensions and unchanged board title");
} finally {
  await browser.close();
}
