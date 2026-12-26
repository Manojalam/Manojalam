import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { tableAction } from './table-properties.mjs';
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
    ], merges: [{ rowIds: ['heading'], columnIds: ['a','b'] }, { rowIds: ['r1','r2'], columnIds: ['a'] }] };
    const nodes = [{ id: 'table', type: 'table', position: { x: 200, y: 200 }, style: { width: 550, height: 300 }, data: { table } }];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-row-delete', title: 'Row delete regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-row-delete', { waitUntil: 'networkidle0' });
  const table = '[data-id="table"] table';
  const before = await page.$eval(table, e => e.getBoundingClientRect().width);
  await page.click('[data-id="table"] [data-cell-row="r2"][data-cell-column="b"]');
  await page.waitForSelector('[data-delete-row-id="r2"]');
  assert.equal(await page.$$eval('[data-delete-row-id]', elements => elements.length), 4);
  const after = await page.$eval(table, e => e.getBoundingClientRect().width);
  assert.ok(Math.abs(before-after) < 2, 'row controls do not change table width');
  assert.ok(await page.$$eval('[data-delete-row-id]', buttons => buttons.every(button => {
    const b = button.getBoundingClientRect(), row = button.closest('tr').getBoundingClientRect();
    return b.right <= row.left && b.top >= row.top-1 && b.bottom <= row.bottom+1 && !!button.closest('[data-export-ignore]');
  })), 'icons are beside rows, including rows under merged cells, and excluded from exports');
  await page.click('[data-delete-row-id="r2"]');
  await page.waitForFunction(() => !document.querySelector('[data-delete-row-id="r2"]'));
  assert.ok(await page.$('[data-cell-row="r1"]'));
  assert.equal(await page.$('[data-cell-row="r2"]'), null);
  await page.mouse.click(1000, 150);
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  await page.waitForSelector('[data-cell-row="r2"]');
  await page.click('[data-id="table"] [data-cell-row="r2"][data-cell-column="b"]');
  assert.ok((await page.$eval(table, e => e.textContent)).includes('Second B'));
  console.log('PASS row icons, merged rows, unchanged width, deletion and Undo');
  const heading = '[data-cell-row="heading"][colspan="2"]';
  const confirm = '#properties-table-tools [data-table-group="row"] [data-table-confirm]';
  await page.click(heading);
  await tableAction(page, 'row', 'Delete heading 1');
  await page.waitForSelector(confirm, { visible: true });
  await tableAction(page, 'row', 'Cancel');
  assert.ok(await page.$(heading));
  await tableAction(page, 'row', 'Delete heading 1');
  await page.click(confirm);
  await page.waitForSelector('[data-cell-row="heading"]', { hidden: true });
  assert.deepEqual(await page.$$eval('[data-id="table"] tr[data-grid-row]', rows => rows.map(row => row.dataset.gridRow)),
    ['$table-header', 'r1', 'r2', 'footer']);
  assert.ok((await page.$eval(table, e => e.textContent)).includes('Second B'));
  await page.mouse.click(1000, 150);
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  await page.waitForSelector(heading);
  await page.click(heading);
  assert.ok((await page.$eval(heading, e => e.textContent)).includes('Heading'));
  console.log('PASS cancel, delete only the merged heading from its row controls, and Undo');
  for (const id of ['heading','footer','r2']) {
    await page.click('[data-delete-row-id="'+id+'"]');
    await page.waitForFunction(id => !document.querySelector('[data-delete-row-id="'+id+'"]'), {}, id);
  }
  assert.equal(await page.$eval('[data-delete-row-id="r1"]', e => e.disabled), true);
  await page.mouse.click(1000,150);
  await page.waitForFunction(() => document.body.innerText.includes('Saved on this device'));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-cell-row="r1"]');
  assert.equal(await page.$('[data-cell-row="r2"]'), null);
  assert.ok((await page.$eval(table, e => e.textContent)).includes('First B'));
  assert.deepEqual(errors, []);
  console.log('PASS heading/footer deletion, last-row guard and persisted remaining content');
} finally { await browser.close(); }
