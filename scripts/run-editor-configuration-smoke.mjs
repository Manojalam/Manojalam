// Uses a disposable guest board and the actual TipTap instance, never user data.
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3106";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
page.setDefaultTimeout(20_000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => dialog.accept());
await page.setRequestInterception(true);
page.on("request", request => {
  const url = new URL(request.url());
  void (url.origin === new URL(base).origin || ["data:", "blob:"].includes(url.protocol)
    ? request.continue() : request.abort("blockedbyclient"));
});
const selector = '.react-flow__node[data-id="text"] .ProseMirror';
const shortcut = async (key, shift = false) => {
  await page.keyboard.down("Control");
  if (shift) await page.keyboard.down("Shift");
  await page.keyboard.press(key);
  if (shift) await page.keyboard.up("Shift");
  await page.keyboard.up("Control");
};
try {
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${base}/auth/update-password`);
  await page.evaluate(async () => {
    const request = indexedDB.open("manojalam-guest-boards", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("boards", { keyPath: "id" });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("boards", "readwrite");
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore("boards").put({ id: "guest-editor-options", title: "Editor configuration regression", storageMode: "local", accessRole: "owner",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        content: { nodes: [{ id: "text", type: "shape", position: { x: 100, y: 150 }, style: { width: 500, height: 200 },
          data: { shapeType: "rectangle", text: "भूवादयो धातवः", richText: "<p>भूवादयो धातवः</p>", fontSize: 24 } }],
          edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } });
    });
    db.close();
  });
  await page.goto(`${base}/app/boards/guest-editor-options`, { waitUntil: "networkidle0" });
  await page.waitForSelector(selector);
  await page.click('.react-flow__node[data-id="text"]');
  await page.waitForSelector('.react-flow__node[data-id="text"].selected');
  await page.$eval('.react-flow__node[data-id="text"] [data-shape-label-content]', element => element.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  await page.waitForSelector(`${selector}[contenteditable="true"]`);
  await page.$eval(selector, element => {
    const editor = element.editor;
    editor.commands.focus("end");
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.$eval(selector, element => {
    const editor = element.editor;
    const original = editor.setOptions;
    window.__editorOptionUpdates = 0;
    editor.setOptions = function (options) {
      window.__editorOptionUpdates++;
      return original.call(this, options);
    };
  });
  for (const character of " परीक्षणम्") await page.keyboard.sendCharacter(character);
  await page.waitForFunction(selector => document.querySelector(selector).textContent.endsWith("परीक्षणम्"), {}, selector);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(() => window.__editorOptionUpdates), 0, "typing echoes must not reconfigure the editor view");
  await shortcut("z");
  await page.waitForFunction(selector => document.querySelector(selector).textContent === "भूवादयो धातवः", {}, selector);
  await shortcut("z", true);
  await page.waitForFunction(selector => document.querySelector(selector).textContent.endsWith("परीक्षणम्"), {}, selector);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => [...document.querySelectorAll("span")].some(element => element.textContent === "Saved on this device"));
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(selector => document.querySelector(selector)?.textContent.endsWith("परीक्षणम्"), {}, selector);
  assert.deepEqual(errors, []);
  console.log("PASS: typing does not reconfigure TipTap; Sanskrit input, undo/redo, blur and saved reload stay intact.");
} finally {
  await browser.close();
}
