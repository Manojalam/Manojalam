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
const type = async text => { await page.keyboard.sendCharacter(text); await wait(60); };
const host = '[data-id="target"]';
const active = host + ' [data-inline-template]';
const first = active + ' [data-template-control="root"]';

async function seed(kind) {
  const id = "guest-inline-template-" + kind;
  await page.evaluate(async ({ id, kind }) => {
    const field = (id, label, props = {}) => ({ id, label, kind: "text", color: "#2563eb", ...props });
    const template = {
      id: "inline-practice", name: "Hidden template title",
      rows: [
        { id: "r1", indent: 0, fields: [field("root", "Dhatu"), field("op", "Operator", { kind: "constant", constantWhenFieldId: "suffix", constantText: " + " }), field("suffix", "Pratyaya", { copyOnRepeat: false })] },
        { id: "r2", indent: 0, fields: [field("result", "Result")] },
        { id: "r3", indent: 0, fields: [field("title", "Title")] },
      ],
      fieldLinks: [{ from: "result", to: "title", mode: "live" }],
      style: { fillColor: "", borderColor: "", textColor: "#111111", fontSize: 20, lineSpacing: 1.45, width: 600 },
    };
    const sections = [{ id: "one", values: { root: { text: "धातु" } }, extraRows: [] }];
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
          nodes: [{ id: "target", type: kind === "matrix" ? "shape" : kind, position: { x: 140, y: 140 }, style: { width: 650, height: 330 }, data }],
          edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 },
        } });
    });
    db.close();
  }, { id, kind });
  await page.goto(base + "/app/boards/" + id, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(host + " [data-field-instance]", { visible: true });
  await wait(500);
}

try {
  await page.goto(base, { waitUntil: "domcontentloaded" });
  for (const kind of ["table", "shape", "matrix", "text", "sticky", "mindmap"]) {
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
    await page.click(active + ' [data-inline-row="2"] button');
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
  console.log("Inline keyboard navigation, selective repeats, removal, linked fields and persistence passed.");
} catch (error) {
  console.error(errors, await focus(), await page.evaluate(() => document.body.innerText.slice(0, 550)));
  if (process.env.INLINE_TEST_SCREENSHOT) await page.screenshot({ path: process.env.INLINE_TEST_SCREENSHOT });
  throw error;
} finally {
  await browser.close();
}
