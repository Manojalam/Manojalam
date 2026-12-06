// Start the app first. This test uses an isolated browser and disposable guest board.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3105";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
page.setDefaultTimeout(25_000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => dialog.accept());
const boardId = "guest-custom-text-links-smoke";
const nodeSelector = '.react-flow__node[data-id="varttika"]';
const editorSelector = `${nodeSelector} .ProseMirror`;
const label = "वार्त्तिक परीक्षणम्";
const editedLabel = "स्वतन्त्र वार्त्तिकम्";
const meaning = "अर्थः पृथक् अस्ति।";
// Synthetic destinations test linking behavior, not the source of this sample text.
const firstUrl = "https://ashtadhyayi.com/sutraani/1/3/5";
const editedUrl = "https://ashtadhyayi.com/sutraani/1/3/9";

async function clickText(text) {
  const handle = await page.waitForFunction(text => [...document.querySelectorAll("button,[role=tab]")]
    .find(element => element.textContent.trim() === text && element.getBoundingClientRect().width), {}, text);
  await handle.asElement().click();
}

async function editAndSelect(text) {
  if (!await page.$(`${editorSelector}[contenteditable=true]`)) {
    await page.click(`${editorSelector} p:last-child`);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("vidya:edit-node", { detail: { nodeId: "varttika" } })));
    await page.waitForSelector(`${editorSelector}[contenteditable=true]`);
    await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, editorSelector);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  const properties = await page.$('[aria-label="Object properties"]');
  if (properties && !await page.$('#board-properties')) await properties.click();
  await page.evaluate(({ selector, text }) => {
    const editor = document.querySelector(selector);
    editor.focus();
    const nodes = [];
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const start = nodes.map(node => node.textContent).join("").indexOf(text);
    if (start < 0) throw new Error("Sample text not found");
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
  }, { selector: editorSelector, text });
  await clickText("Text");
  await page.waitForSelector('#board-properties section[aria-label="Tools"]');
}

async function openLink(editing = false) {
  const button = `#board-properties section[aria-label="Tools"] [aria-label="${editing ? "Edit link" : "Add link"}"]`;
  await page.waitForSelector(button);
  assert.match(await page.$eval(button, element => element.textContent), /Link/i,
    "Link is a labeled control beside the other text tools");
  await page.click(button);
  const form = `#board-properties form[aria-label="${editing ? "Edit link" : "Add link"}"]`;
  await page.waitForSelector(form);
  return form;
}

async function replaceInput(selector, text) {
  await page.click(selector);
  await page.keyboard.down("Control");
  await page.keyboard.press("a");
  await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(text);
  assert.equal(await page.$eval(selector, input => input.value), text);
}

async function textSnapshot() {
  return page.$eval(editorSelector, editor => {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const spans = [];
    while (walker.nextNode()) {
      const style = getComputedStyle(walker.currentNode.parentElement);
      spans.push({ text: walker.currentNode.textContent, weight: style.fontWeight, size: style.fontSize });
    }
    return { text: editor.textContent, spans };
  });
}

async function assertLink(text, href) {
  await page.waitForFunction(({ selector, text, href, meaning }) => {
    const editor = document.querySelector(selector);
    const links = [...editor.querySelectorAll("a")];
    return links.length > 0 && links.every(link => link.getAttribute("href") === href)
      && links.map(link => link.textContent).join("") === text
      && !links.some(link => link.textContent.includes(meaning));
  }, {}, { selector: editorSelector, text, href, meaning });
  assert.equal(await page.$eval(editorSelector, editor => editor.querySelectorAll("p")[1].textContent), meaning);
}

async function waitSaved(href, text) {
  await page.waitForFunction(async ({ boardId, href, text }) => {
    const request = indexedDB.open("manojalam-guest-boards", 1);
    const db = await new Promise(resolve => request.onsuccess = () => resolve(request.result));
    const query = db.transaction("boards").objectStore("boards").get(boardId);
    const board = await new Promise(resolve => query.onsuccess = () => resolve(query.result));
    db.close();
    const html = board?.content?.nodes?.find(node => node.id === "varttika")?.data.richText ?? "";
    const doc = new DOMParser().parseFromString(html, "text/html");
    return [...doc.querySelectorAll("a")].map(link => link.textContent).join("") === text
      && [...doc.querySelectorAll("a")].every(link => link.getAttribute("href") === href);
  }, {}, { boardId, href, text });
}

try {
  mkdirSync(".tmp", { recursive: true });
  await page.setViewport({ width: 1500, height: 1100 });
  await page.goto(base, { waitUntil: "networkidle0" });
  await page.evaluate(async ({ boardId, meaning }) => {
    const richText = `<p><strong>वार्त्तिक</strong> <span style="font-size:28px;color:#c026d3">परीक्षणम्</span></p><p><span style="font-size:16px">${meaning}</span></p>`;
    const request = indexedDB.open("manojalam-guest-boards", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("boards", { keyPath: "id" });
    const db = await new Promise(resolve => request.onsuccess = () => resolve(request.result));
    await new Promise(resolve => {
      const tx = db.transaction("boards", "readwrite");
      tx.oncomplete = resolve;
      tx.objectStore("boards").put({ id: boardId, title: "Custom text link regression", storageMode: "local", accessRole: "owner",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: {
          nodes: [{ id: "varttika", type: "shape", position: { x: 130, y: 180 }, style: { width: 620, height: 240 },
            data: { text: "वार्त्तिक परीक्षणम्", richText, shapeType: "rectangle", fontSize: 22, autoSizeMode: "fixed", fillColor: "#ffffff", textColor: "#111111" } }],
          edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 },
        } });
    });
    db.close();
  }, { boardId, meaning });
  await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: "networkidle0" });
  console.log("Loaded guest board");

  await editAndSelect(label);
  console.log("Selected sample text");
  const before = await textSnapshot();
  let form = await openLink();
  console.log("Opened Add link");
  assert.equal(await page.$eval(`${form} input[id^="rich-text-link-text"]`, input => input.value), label);
  await page.locator(`${form} input[inputmode=url]`).fill(firstUrl);
  await page.click(`${form} button[type=submit]`);
  await assertLink(label, firstUrl);
  console.log("Added link");
  assert.deepEqual(await textSnapshot(), before, "adding only a URL preserves text and mixed formatting");
  await waitSaved(firstUrl, label);
  console.log("Saved first link");
  await page.reload({ waitUntil: "networkidle0" });
  await assertLink(label, firstUrl);
  console.log("Reloaded first link");

  await editAndSelect(label);
  form = await openLink(true);
  console.log("Opened Edit link");
  await page.screenshot({ path: ".tmp/custom-text-link-ui.png" });
  assert.equal(await page.$eval(`${form} input[inputmode=url]`, input => input.value), firstUrl);
  await replaceInput(`${form} input[id^="rich-text-link-text"]`, editedLabel);
  assert.equal(await page.$eval(`${form} input[id^="rich-text-link-text"]`, input => input.value), editedLabel,
    "the display-text field contains only the replacement label before submitting");
  console.log("Filled edited label");
  await replaceInput(`${form} input[inputmode=url]`, editedUrl);
  assert.equal(await page.$eval(`${form} input[inputmode=url]`, input => input.value), editedUrl);
  console.log("Filled edited URL");
  await page.click(`${form} button[type=submit]`);
  await assertLink(editedLabel, editedUrl);
  console.log("Edited label and URL");
  await waitSaved(editedUrl, editedLabel);
  await page.reload({ waitUntil: "networkidle0" });
  await assertLink(editedLabel, editedUrl);
  console.log("Reloaded edited link");

  await editAndSelect(editedLabel);
  await openLink(true);
  await clickText("Remove link");
  await page.waitForFunction(selector => !document.querySelector(selector).querySelector("a"), {}, editorSelector);
  assert.equal((await textSnapshot()).text, editedLabel + meaning, "removing the link retains its label and meaning");
  await page.$eval(editorSelector, editor => editor.focus());
  await page.keyboard.down("Control");
  await page.keyboard.press("z");
  await page.keyboard.up("Control");
  await assertLink(editedLabel, editedUrl);
  await waitSaved(editedUrl, editedLabel);
  await editAndSelect(editedLabel);
  await openLink(true);
  await page.screenshot({ path: ".tmp/custom-text-link-ui.png" });
  await page.screenshot({ path: ".tmp/custom-text-links-smoke.png" });
  assert.deepEqual(errors, []);
  console.log("PASS: labeled Link tool, mixed-format Sanskrit selection, independent label/URL editing, unlinked meaning, remove/undo, and saved reload.");
} catch (error) {
  await page.screenshot({ path: ".tmp/custom-text-links-smoke-failure.png" }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
