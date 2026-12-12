// Disposable guest boards only; growth is triggered through real table editing controls.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3106';
const browser = await puppeteer.launch({ executablePath: process.env.BOARD_TEST_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage(), results = [], errors = [];
page.setDefaultTimeout(15000);
page.on('pageerror', error => errors.push(error.message));
await page.setRequestInterception(true);
page.on('request', request => { const url = new URL(request.url()); void (['data:', 'blob:'].includes(url.protocol) || url.origin === new URL(base).origin ? request.continue() : request.abort('blockedbyclient')); });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function readBoard(id) {
  return page.evaluate(async id => {
    const request = indexedDB.open('manojalam-guest-boards', 1);
    const db = await new Promise(resolve => { request.onsuccess = () => resolve(request.result); });
    const board = await new Promise(resolve => { const read = db.transaction('boards').objectStore('boards').get(id); read.onsuccess = () => resolve(read.result); }); db.close(); return board;
  }, id);
}
async function bounds() {
  return page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.react-flow__node')].map(element => {
    const rect = element.getBoundingClientRect(); return [element.dataset.id, { x: rect.x, y: rect.y, width: rect.width, height: rect.height }];
  })));
}
async function run(axis, kind) {
  const id = `guest-object-growth-${kind}-${axis}`;
  await page.evaluate(async ({ id, kind }) => {
    const table = { columns: [{ id: 'col', name: 'धातुः', width: 280 }], rows: [{ id: 'row', cells: ['भू'] }] };
    const node = (id, x, y, width, height, text) => ({ id, type: 'table', position: { x, y }, style: { width, height }, data: { text, fillColor: '#ffffff', textColor: '#111111', fontSize: 20, table: { ...table, rows: [{ id: 'row', cells: [text] }] } } });
    const nodes = [node('growing', 80, 140, 280, 120, 'भू'), node('below', 80, 330, 280, 120, 'अधः'), node('below-chain', 80, 520, 280, 120, 'पुनः'), node('right', 410, 140, 280, 120, 'दक्षिणे'), node('right-chain', 740, 140, 280, 120, 'पुनः दक्षिणे'), node('unrelated', 1100, 850, 280, 120, 'स्वतन्त्रः')];
    if (kind === 'shape') nodes[0] = { ...nodes[0], type: 'shape', data: { text: 'भू', shapeType: 'rectangle', autoSizeMode: 'height-only', fillColor: '#ffffff', textColor: '#111111', fontSize: 20 } };
    const request = indexedDB.open('manojalam-guest-boards', 1); request.onupgradeneeded = () => request.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { request.onsuccess = () => resolve(request.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id, title: 'Object growth spacing regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: .8 } } }); }); db.close();
  }, { id, kind });
  await page.goto(`${base}/app/boards/${id}`, { waitUntil: 'networkidle0' });
  const editor = `[data-id="growing"] ${kind === 'table' ? '[data-row]' : '.tiptap'}`;
  await page.waitForSelector(editor); await pause(600);
  const before = await bounds(), storedBefore = await readBoard(id);
  await page.$eval('[data-id="growing"]', element => element.click());
  await page.$eval(editor, element => element.focus());
  if (axis === 'height') {
    await page.$eval(editor, element => { element.focus(); element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })); });
    await page.waitForSelector('[data-id="growing"] [contenteditable="true"]'); await pause(350);
    await page.$eval('[data-id="growing"] [contenteditable="true"]', editor => {
      editor.focus(); const range = document.createRange(); range.selectNodeContents(editor); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); document.dispatchEvent(new Event('selectionchange'));
    });
    await pause(100);
    await page.$eval('[data-id="growing"] [contenteditable="true"]', editor => {
      const lines = Array.from({ length: 15 }, (_, index) => `पङ्क्तिः ${index + 1} भूवादयो धातवः`), transfer = new DataTransfer();
      transfer.setData('text/plain', lines.join('\n')); transfer.setData('text/html', lines.map(line => `<p>${line}</p>`).join(''));
      editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
    });
  } else {
    await page.waitForSelector('[role="toolbar"][aria-label="Table tools"]');
    await page.$$eval('[role="toolbar"][aria-label="Table tools"] button', buttons => buttons.find(button => button.textContent.trim() === 'Add column').click());
  }
  await pause(2500);
  const after = await bounds(), storedAfter = await readBoard(id), failures = [];
  const check = (condition, message) => { if (!condition) failures.push(message); };
  const changed = axis === 'height' ? 'height' : 'width', coordinate = axis === 'height' ? 'y' : 'x';
  const neighbor = axis === 'height' ? 'below' : 'right', chain = `${neighbor}-chain`, other = axis === 'height' ? 'right' : 'below';
  check(after.growing[changed] > before.growing[changed] + 30, 'Editing actually grows the table');
  check(after[neighbor][coordinate] >= after.growing[coordinate] + after.growing[changed] + 8, 'Nearest neighbor moves beyond the grown table with a visible gap');
  check(after[chain][coordinate] >= after[neighbor][coordinate] + after[neighbor][changed] + 8, 'Neighbor chain remains separated');
  check(after[other].x === before[other].x && after[other].y === before[other].y, 'Orthogonal neighbor does not move');
  check(after.unrelated.x === before.unrelated.x && after.unrelated.y === before.unrelated.y, 'Unrelated object does not move');
  const saved = storedAfter.content.nodes.find(node => node.id === neighbor), original = storedBefore.content.nodes.find(node => node.id === neighbor);
  check(saved.position[coordinate] > original.position[coordinate], 'Shifted position is saved');
  await page.screenshot({ path: `.tmp/object-growth-spacing-${kind}-${axis}.png` });
  let undo, redo;
  if (!failures.length) {
    await page.click('button[title^="Undo ("]'); await pause(400); undo = await bounds();
    check(Math.abs(undo[neighbor][coordinate] - before[neighbor][coordinate]) < 1, 'Undo restores the neighbor position together with the edit');
    await page.click('button[title^="Redo ("]'); await pause(2500); redo = await bounds();
    check(Math.abs(redo[neighbor][coordinate] - after[neighbor][coordinate]) < 1, 'Redo restores the growth and neighbor shift');
    await page.reload({ waitUntil: 'networkidle0' }); await pause(400);
    const reloaded = await readBoard(id); assert.deepEqual(reloaded.content.nodes.find(node => node.id === neighbor).position, saved.position);
  }
  results.push({ kind, axis, before, after, undo, redo, saved: storedAfter.content.nodes.map(node => ({ id: node.id, position: node.position, style: node.style })), failures });
  console.log(failures.length ? JSON.stringify(results.at(-1)) : `PASS ${kind} ${axis}: grew, moved neighbors, preserved unrelated objects and saved/reloaded positions`);
}
try {
  await fs.mkdir('.tmp', { recursive: true }); await page.setViewport({ width: 1700, height: 1100 }); await page.goto(base);
  for (const kind of ['shape', 'table'].filter(kind => !process.env.GROWTH_SMOKE_KIND || process.env.GROWTH_SMOKE_KIND === kind)) {
    for (const axis of (kind === 'shape' ? ['height'] : ['height', 'width']).filter(axis => !process.env.GROWTH_SMOKE_AXIS || process.env.GROWTH_SMOKE_AXIS === axis)) await run(axis, kind);
  }
  assert.deepEqual(errors, []); assert.ok(results.every(result => !result.failures.length), 'Growing objects keep neighbors separated');
} finally {
  await fs.writeFile(`.tmp/object-growth-spacing-${process.env.GROWTH_SMOKE_TAG ?? 'results'}.json`, JSON.stringify({ results, errors }, null, 2)); await browser.close();
}
