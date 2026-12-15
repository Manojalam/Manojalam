// Run against a local dev server. The disposable Chrome profile owns this board.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => void dialog.accept());
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(90000);
await page.setRequestInterception(true);
page.on("request", request => {
  const url = new URL(request.url());
  if (url.origin === new URL(base).origin || ["data:", "blob:"].includes(url.protocol)) void request.continue();
  else void request.abort();
});
const label = name => `[aria-label="${name}"]`;
const read = name => page.$eval(label(name), el => el.value);
const check = name => page.$eval(label(name), el => el.checked);
const open = name => page.locator(label(name) + " > summary").click();
const select = (name, value) => page.select(label(name), value);
const fill = (name, value) => page.locator(label(name)).fill(value);
const click = name => page.locator(label(name)).click();
const id = "guest-repeat-designer";

try {
  await page.setViewport({ width: 1600, height: 1000 });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(async id => {
    const template = {
      id: "derivation", name: "Practice",
      rows: [{ id: "step", indent: 0, fields: [
        { id: "pratyaya", label: "Pratyaya", color: "", kind: "text" },
        { id: "sutra", label: "Sūtra", color: "", kind: "sutra", copyOnRepeat: false },
      ] }],
      style: { fillColor: "", borderColor: "", textColor: "#888888", fontSize: 20, lineSpacing: 1.5, width: 500 },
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
      tx.objectStore("boards").put({ id, title: "Repetition checks", storageMode: "local", accessRole: "owner",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: {
          nodes: [{ id: "example", type: "shape", position: { x: 160, y: 120 }, data: { shapeType: "rectangle", text: "" }, style: { width: 550, height: 200 } }],
          edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 },
        } });
    });
    db.close();
  }, id);
  await page.goto(base + "/app/boards/" + id, { waitUntil: "domcontentloaded" });
  await page.locator('[data-id="example"]').click();
  await page.locator('button[role="tab"]::-p-text(Template)').click();
  await page.locator('#properties-template button::-p-text(Update template)').click();
  await open("Template row 1");
  await open("Sūtra repetition and separators");
  assert.equal(await read("Sūtra when repeating row"), "fresh");
  assert.equal(await check("Sūtra space after field"), true);
  await click("Sūtra space after field");
  await click("Sūtra bracketed list");
  if (process.env.DESIGNER_SCREENSHOT) {
    await page.$eval(label("Sūtra repetition and separators"), el => el.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: process.env.DESIGNER_SCREENSHOT });
  }
  assert.equal(await page.$eval(label("Sūtra example"), el => el.textContent), "[ A, B, C ]");
  assert.equal(await check("Sūtra show only when filled"), true);
  await select("Sūtra field type", "multipart");
  await open("Sūtra repetition and separators");
  assert.equal(await read("Sūtra prefix"), "");
  await fill("Sūtra maximum occurrences", "4");
  await select("Sūtra separator", "Plus sign");
  await click("Sūtra copy on field repeat");
  await open("Part 1 repetition and separators");
  assert.equal(await read("Part 1 prefix"), "[ ");
  assert.equal(await read("Part 1 suffix"), " ]");
  assert.equal(await page.$(label("Wrap part 1 in brackets")), null);
  await select("Part 1 when repeating row", "structure");
  await open("Pratyaya repetition and separators");
  await select("Pratyaya separator", "Custom");
  await fill("Pratyaya custom separator", " | ");
  await click("Pratyaya allow repetition");
  assert.equal(await page.$(label("Pratyaya separator")), null);
  await click("Pratyaya allow repetition");
  await page.locator('button::-p-text(Save template)').click();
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
    return board.content.settings.cardTemplates[0].rows[0].fields[1].kind === "multipart";
  }, {}, id);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-id="example"]').click();
  await page.locator('button[role="tab"]::-p-text(Template)').click();
  await page.locator('#properties-template button::-p-text(Update template)').click();
  await open("Template row 1");
  await page.waitForSelector(label("Sūtra maximum occurrences"));
  assert.equal(await read("Sūtra maximum occurrences"), "4");
  assert.equal(await check("Sūtra space after field"), false);
  assert.equal(await check("Part 1 space after field"), true);
  assert.equal(await read("Sūtra separator"), "Plus sign");
  assert.equal(await check("Sūtra copy on field repeat"), true);
  assert.equal(await read("Part 1 separator"), "Comma and space");
  assert.equal(await read("Part 1 when repeating row"), "structure");
  assert.equal(await read("Part 1 prefix"), "[ ");
  assert.equal(await read("Part 1 suffix"), " ]");
  assert.equal(await read("Pratyaya custom separator"), " | ");
  assert.deepEqual(errors, []);
  console.log("Field and group repeat options, wrapping and legacy row settings pass after reload.");
} catch (error) {
  console.error(errors, await page.evaluate(() => document.body.innerText.slice(-700)));
  throw error;
} finally {
  await browser.close();
}
