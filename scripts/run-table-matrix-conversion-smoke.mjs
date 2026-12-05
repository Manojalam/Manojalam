import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
page.setDefaultTimeout(20000);
page.on('dialog', dialog => dialog.accept());
const errors = []; page.on('pageerror', error => errors.push(error.message));
try {
  await page.setViewport({ width: 1500, height: 1000 });
  await page.goto(base);
  await page.evaluate(async () => {
    const table = { columns: [{ id: 'c', name: 'Heading' }], rows: [
      { id: 'r1', cells: ['सूत्र one'], richCells: { c: '<p><a href="https://example.com/sutra">सूत्र one</a></p>' } },
      { id: 'r2', cells: ['Second cell'] }, { id: 'r3', cells: [''] },
    ] };
    const nodes = [{ id: 'table', type: 'table', position: { x: 200, y: 200 }, style: { width: 400, height: 220 }, data: { table, layoutMode: 'matrix', matrixCell: true, borderWidth: 3, textColor: '#123456' } }];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-table-matrix', title: 'Table conversion regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-table-matrix', { waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-id="table"] table');
  await page.click('[data-id="table"] button[aria-label="Move table"]');
  const convert = () => page.evaluate(() => window.dispatchEvent(new CustomEvent('vidya:apply-measured-layout', { detail: { mode: 'matrix', rootId: 'table', nodeIds: ['table'], fitAfter: true } })));
  await convert();
  await page.waitForFunction(() => !document.querySelector('[data-id="table"] table') && document.querySelectorAll('.react-flow__node-shape').length === 4);
  assert.equal(await page.$('button[aria-label="Move table"]'), null);
  assert.ok(await page.$('a[href="https://example.com/sutra"]'));
  const bounds = await page.$$eval('.react-flow__node-shape', nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }).sort((a,b) => a.top-b.top));
  for (let i=1;i<bounds.length;i++) assert.ok(bounds[i].top >= bounds[i-1].bottom-1, 'Cells must not overlap');
  await page.click('button[title="Undo (⌘Z)"]');
  await page.waitForSelector('[data-id="table"] table');
  assert.ok((await page.$eval('[data-id="table"] table', e => e.textContent)).includes('Second cell'));
  await convert();
  await page.waitForFunction(() => document.querySelectorAll('.react-flow__node-shape').length === 4);
  await page.waitForFunction(async () => {
    const r = indexedDB.open('manojalam-guest-boards', 1);
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    const record = await new Promise(resolve => { const q = db.transaction('boards').objectStore('boards').get('guest-table-matrix'); q.onsuccess = () => resolve(q.result); });
    db.close();
    return record?.content?.nodes?.find(n => n.id === 'table')?.type === 'shape';
  });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelectorAll('.react-flow__node-shape').length === 4);
  assert.equal(await page.$('[data-id="table"] table'), null);
  assert.ok(await page.$('a[href="https://example.com/sutra"]'));
  await page.screenshot({ path: '.tmp/table-matrix-converted.png' });
  assert.deepEqual(errors, []);
  console.log('PASS table cells become independent Matrix shapes; no table renderer; links, Undo and reload preserved');
} catch (error) {
  await page.screenshot({ path: '.tmp/table-matrix-failure.png' });
  console.log(await page.$$eval('.react-flow__node', nodes => nodes.map(n => ({ id: n.dataset.id, class: n.className, text: n.textContent.slice(0,100) }))));
  console.log(errors);
  throw error;
} finally { await browser.close(); }
