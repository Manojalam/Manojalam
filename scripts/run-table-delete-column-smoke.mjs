import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { confirmTableAction, openTableGroup } from './table-properties.mjs';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
page.setDefaultTimeout(15000);
page.on('dialog', dialog => dialog.accept());
const errors = []; page.on('pageerror', error => errors.push(error.message));
try {
  await page.setViewport({ width: 1500, height: 1000 });
  await page.goto(base);
  await page.evaluate(async () => {
    const table = { columns: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], rows: [
      { id: 'heading', aboveHeader: true, header: true, cells: ['Heading', ''] },
      { id: 'r1', cells: ['First', 'First B'] }, { id: 'r2', cells: ['Second', 'Second B'] },
      { id: 'footer', footer: true, cells: ['Footer', ''] }
    ], merges:[{rowIds:["$table-header"],columnIds:["a","b"]}] };
    const nodes = [{ id: 'table', type: 'table', position: { x: 200, y: 200 }, style: { width: 550, height: 300 }, data: { table } }];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-table-delete-column', title: 'Row delete regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-table-delete-column', { waitUntil: 'networkidle0' });

  const cell='[data-id="table"] [data-cell-row="r1"][data-cell-column="b"]';
  await page.click(cell);
  await confirmTableAction(page, 'Delete column');
  await page.waitForFunction(()=>document.querySelectorAll('[data-id="table"] colgroup col').length===1);
  assert.ok((await page.$eval('[data-id="table"]',e=>e.textContent)).includes('First'));
  assert.ok(!(await page.$eval('[data-id="table"]',e=>e.textContent)).includes('First B'));
  assert.equal(await page.$eval('[data-id="table"] [data-cell-row="r1"][data-cell-column="a"]',e=>e.dataset.cellSelected),'true');
  await openTableGroup(page, 'danger');
  assert.equal(await page.locator('::-p-aria([name="Delete column"][role="button"])').map(e=>e.disabled).wait(),true);
  await page.click('button[title="Undo (⌘Z)"]');
  await page.waitForSelector(cell);
  assert.equal(await page.$eval('[data-id="table"] [data-cell-row="$table-header"]',e=>e.colSpan),2);
  assert.ok((await page.$eval(cell,e=>e.textContent)).includes('First B'));
  assert.deepEqual(errors,[]);console.log('PASS Delete column from body cell with merged heading, retained neighbor selection, last-column guard and Undo');

} finally { await browser.close(); }
