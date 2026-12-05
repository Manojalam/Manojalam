import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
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
    ] };
    const nodes = [{ id: 'table', type: 'table', position: { x: 200, y: 200 }, style: { width: 550, height: 300 }, data: { table } }];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-table-order', title: 'Row delete regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-table-order', { waitUntil: 'networkidle0' });
  const table = '[data-id="table"] table';
  const controls = '[aria-label="Move table rows and columns"]';
  await page.click('[data-id="table"] [data-cell-row="r2"][data-cell-column="b"]');
  await page.locator('[role="tab"]::-p-text(Table)').click();
  await page.waitForSelector(controls);
  const order = () => page.$$eval('[data-id="table"] tbody tr', rows => rows.map(row => row.querySelector('[data-cell-row]')?.dataset.cellRow));
  await page.click(controls+' button[aria-label="Move row up"]');
  await page.waitForFunction(() => document.querySelector('[data-id="table"] tbody tr [data-cell-row]')?.dataset.cellRow === 'r2');
  assert.deepEqual(await order(), ['r2','r1']);
  assert.equal(await page.$eval(controls+' button[aria-label="Move row up"]', e => e.disabled), true);
  await page.click(controls+' button[aria-label="Move column left"]');
  await page.waitForFunction(() => document.querySelector('[data-id="table"] tbody tr [data-cell-column]')?.dataset.cellColumn === 'b');
  assert.ok((await page.$eval('[data-id="table"] tbody tr', e => e.textContent)).startsWith('Second B'));
  await page.mouse.click(1000,150);
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  await page.waitForFunction(() => document.querySelector('[data-id="table"] tbody tr [data-cell-column]')?.dataset.cellColumn === 'a');
  assert.deepEqual(await order(), ['r2','r1']);
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  await page.waitForFunction(() => document.querySelector('[data-id="table"] tbody tr [data-cell-row]')?.dataset.cellRow === 'r1');
  await page.click('[data-id="table"] [data-cell-row="r1"][data-cell-column="a"]');
  await page.locator('[role="tab"]::-p-text(Table)').click();
  assert.equal(await page.$('[data-properties-header] [aria-label="Move table rows and columns"]'), null);
  assert.ok(await page.$('#properties-specific [aria-label="Move row up"]'));
  await page.locator('button::-p-text(Insert row above)').click();
  const withAbove = await order();
  assert.equal(withAbove.length, 3);
  assert.deepEqual(withAbove.slice(1), ['r1','r2']);
  await page.locator('button::-p-text(Insert row below)').click();
  const withBelow = await order();
  assert.equal(withBelow.length, 4);
  assert.equal(withBelow[0], withAbove[0]);
  assert.deepEqual(withBelow.slice(2), ['r1','r2']);
  await page.setViewport({ width: 1100, height: 650 });
  await page.locator('button::-p-text(Insert row above)').click();
  assert.equal((await order()).length, 5);
  await page.locator('[role="tab"]::-p-text(Text)').click();
  assert.equal(await page.$('[data-universal-text-tools="sutra-lookup"]'), null);
  await page.locator('[role="tab"]::-p-text(Sūtra lookup)').click();
  assert.ok(await page.$('#properties-sutra [data-universal-text-tools="sutra-lookup"]'));
  assert.deepEqual(errors, []);
  console.log('PASS visible row/column movement, content follows, section bounds and separate Undo steps');
} finally { await browser.close(); }
