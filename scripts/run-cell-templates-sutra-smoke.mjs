import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.on('dialog', dialog => dialog.accept());
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const cell = (row, col) => `[data-id="table"] [role="group"][data-row="r${row}"][data-column="c${col}"]`;
const key = async letter => { await page.keyboard.down('Control'); await page.keyboard.press(letter); await page.keyboard.up('Control'); };
try {
  await page.setViewport({ width: 1600, height: 1000 });
  await page.goto(base);
  await page.evaluate(async () => {
    const template = { id: 'step', name: 'Step', rows: [{ id: 'row', indent: 0, fields: [{ id: 'answer', label: 'Answer', kind: 'text' }] }], style: { fontSize: 18, lineSpacing: 1.5, width: 240 } };
    const nodes = [{ id: 'table', type: 'table', position: { x: 100, y: 120 }, style: { width: 600, height: 200 }, data: { table: { columns: [0, 1, 2].map(i => ({ id: 'c' + i, name: 'Column ' + i })), merges: [{ rowIds: ['r1'], columnIds: ['c1', 'c2'] }], rows: [0, 1, 2].map(i => ({ id: 'r' + i, cells: [i ? '' : 'Keep me', '', ''] })) } } },
      ...['root', 'first', 'second'].map((id, i) => ({ id, type: 'shape', position: { x: 100 + i * 260, y: 500 }, style: { width: 240, height: 100 }, data: { text: i === 1 ? 'Existing Matrix text' : i ? '' : 'Matrix', shapeType: 'rectangle', matrixCell: true, matrixRootId: 'root', ...(i ? { parentId: 'root' } : { layoutMode: 'matrix', matrixCompositionMode: 'oriented', matrixChildFlow: 'row' }) } }))];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-cell-tools', title: 'Cell tools', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 0.8 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-cell-tools', { waitUntil: 'networkidle0' });
  await page.click(cell(0, 0));
  await page.keyboard.down('Shift'); await page.click(cell(1, 1)); await page.keyboard.up('Shift');
  await page.locator('[role="tab"]::-p-text(Template)').click();
  await page.locator('button::-p-text(Use in 5 selected cells)').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-id="table"] [aria-label^="Template text"]').length === 5);
  assert.ok((await page.$eval('[data-id="table"]', el => el.textContent)).includes('Keep me'));
  await page.mouse.click(1050, 850); await key('z');
  await page.waitForFunction(() => document.querySelectorAll('[data-id="table"] [aria-label^="Template text"]').length === 0);
  console.log('PASS table range templates, preserved text, one-step undo');

  await page.click('[data-id="first"]');
  await page.keyboard.down('Shift'); await page.click('[data-id="second"]'); await page.keyboard.up('Shift');
  await page.locator('[role="tab"]::-p-text(Template)').click();
  await page.locator('button::-p-text(Use in 2 selected cells)').click();
  await page.mouse.click(1050, 850);
  await page.waitForFunction(() => document.body.innerText.includes('Saved on this device'));
  const read = () => page.evaluate(async () => {
    const r = indexedDB.open('manojalam-guest-boards', 1); const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    const result = await new Promise(resolve => { const q = db.transaction('boards').objectStore('boards').get('guest-cell-tools'); q.onsuccess = () => resolve(q.result.content); }); db.close(); return result;
  });
  let content = await read();
  assert.equal(content.nodes.find(n => n.id === 'first').data.cardTemplateId, 'step');
  assert.equal(content.nodes.find(n => n.id === 'second').data.cardTemplateId, 'step');
  await key('z');
  console.log('PASS Matrix multi-cell templates');

  const lookup = async selector => {
    await page.click(selector);
    if (!selector.includes('data-row')) await page.evaluate(() => window.dispatchEvent(new CustomEvent('vidya:edit-node', { detail: { nodeId: 'first' } }))); 
    await page.waitForSelector(selector + ' [contenteditable="true"]');
    await page.click(selector + ' [contenteditable="true"]');
    await page.keyboard.press('End');
    if (selector.includes('data-row')) { await page.locator('[role="tab"]::-p-text(Text)').click(); await page.waitForSelector('[aria-label="Look up sūtra"]'); await page.waitForFunction(() => !document.querySelector('[data-sonner-toast][data-visible="true"]')); await page.click('[aria-label="Look up sūtra"]'); }
    else {
      await page.keyboard.down('Alt'); await page.keyboard.down('Shift'); await page.keyboard.press('s'); await page.keyboard.up('Shift'); await page.keyboard.up('Alt');
      await page.locator('[data-universal-text-tools="palette"] button::-p-text(Sūtras)').click();
    }
    await page.waitForSelector('input[aria-label="Find sūtra for cell text"]');
    await page.focus('input[aria-label="Find sūtra for cell text"]');
    await page.keyboard.type('3.4.100');
    await page.waitForSelector('[role="option"]');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await page.waitForSelector(selector + ' a[href*="ashtadhyayi.com"]');
    await page.keyboard.press('Escape');
  };
  await lookup(cell(0, 0));
  assert.ok((await page.$eval(cell(0, 0), el => el.textContent)).includes('Keep me'));
  await page.mouse.click(1050, 850);
  await lookup('[data-id="first"]');
  await page.mouse.click(1050, 850);
  await page.waitForFunction(() => document.body.innerText.includes('Saved on this device'));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector(cell(0, 0) + ' a[href*="ashtadhyayi.com"]');
  await page.waitForSelector('[data-id="first"] a[href*="ashtadhyayi.com"]');
  assert.deepEqual(errors, []);
  console.log('PASS keyboard sūtra insertion into table and Matrix cells, links and existing text persist after reload');
} catch (error) {
  console.log(await page.evaluate(() => ({ active: document.activeElement?.outerHTML.slice(0, 300), buttons: [...document.querySelectorAll('button')].filter(e => e.getBoundingClientRect().width).map(e => e.textContent.trim()).filter(Boolean).slice(-60) })));
  await page.screenshot({ path: '.tmp/cell-tools-failure.png' });
  throw error;
} finally { await browser.close(); }
