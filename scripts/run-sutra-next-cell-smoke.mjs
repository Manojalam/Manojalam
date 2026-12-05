import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(15000);
page.on('dialog', dialog => dialog.accept());
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const lookup = 'section[aria-label="Sūtra lookup"]';
const input = lookup + ' input[role="combobox"]';
const key = async letter => { await page.keyboard.down('Control'); await page.keyboard.press(letter); await page.keyboard.up('Control'); };
try {
  await page.setViewport({ width: 1500, height: 1000 });
  await page.goto(base);
  await page.evaluate(async () => {
    const nodes = [
      { id: 'empty', type: 'shape', position: { x: 100, y: 100 }, style: { width: 260, height: 180 }, data: { text: '', shapeType: 'rectangle' } },
      { id: 'matrix', type: 'shape', position: { x: 100, y: 420 }, style: { width: 260, height: 100 }, data: { text: 'Parent', layoutMode: 'matrix', matrixCompositionMode: 'oriented', matrixRootId: 'matrix', childOrder: ['empty-matrix', 'next-matrix'], matrixChildFlow: 'row' } },
      { id: 'empty-matrix', type: 'shape', position: { x: 100, y: 550 }, style: { width: 260, height: 100 }, data: { text: '', matrixCell: true, parentId: 'matrix', matrixRootId: 'matrix' } },
      { id: 'next-matrix', type: 'shape', position: { x: 380, y: 550 }, style: { width: 260, height: 100 }, data: { text: '', matrixCell: true, parentId: 'matrix', matrixRootId: 'matrix' } },
      { id: 'table', type: 'table', position: { x: 550, y: 100 }, style: { width: 500, height: 180 }, data: { table: { columns: [{ id: 'c1', name: 'One' }, { id: 'c2', name: 'Two' }], rows: [{ id: 'r1', cells: ['', ''] }, { id: 'r2', cells: ['', ''] }] } } },
    ];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-next-sutra', title: 'Visible lookup', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 0.75 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-next-sutra', { waitUntil: 'networkidle0' });
  const open = async selector => {
    await page.click(selector);
    await page.locator('[role="tab"]::-p-text(Text)').click();
    await page.waitForSelector(input);
    const rect = await page.$eval(input, e => ({ top: e.getBoundingClientRect().top, bottom: e.getBoundingClientRect().bottom }));
    assert.ok(rect.top >= 0 && rect.bottom < 500, 'lookup is visible at the top without scrolling');
  };
  const insert = async selector => {
    await page.focus(input); await page.keyboard.type('3.4.100');
    await page.waitForSelector(lookup + ' [role="option"]');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await page.waitForSelector(selector + ' a[href*="ashtadhyayi.com"]');
  };
  const cell = (r,c) => '[data-id="table"] [role="group"][data-row="'+r+'"][data-column="'+c+'"]';
  await open(cell('r1','c1'));
  await page.select(lookup+' select', 'across');
  await insert(cell('r1','c1'));
  await insert(cell('r1','c2'));
  await insert(cell('r2','c1'));
  await insert(cell('r2','c2'));
  assert.equal(await page.$eval(input, e => e === document.activeElement), true);
  console.log('PASS across traversal, row wrapping, focus retention');
  await open(cell('r1','c1'));
  await page.select(lookup+' select', 'down');
  await insert(cell('r1','c1'));
  await page.focus(input); await page.keyboard.type('3.4.101');
  await page.waitForSelector(lookup+' [role="option"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector(cell('r2','c1')+' a[href$="/3/4/101"]');
  console.log('PASS down traversal');
  await open('[data-id="empty-matrix"]');
  await page.select(lookup+' select', 'across');
  await insert('[data-id="empty-matrix"]');
  await insert('[data-id="next-matrix"]');
  console.log('PASS Matrix sibling advance');
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
