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
      { id: 'matrix', type: 'shape', position: { x: 100, y: 420 }, style: { width: 260, height: 100 }, data: { text: 'Parent', layoutMode: 'matrix', matrixCompositionMode: 'oriented', matrixRootId: 'matrix', childOrder: ['empty-matrix'] } },
      { id: 'empty-matrix', type: 'shape', position: { x: 100, y: 550 }, style: { width: 260, height: 100 }, data: { text: '', matrixCell: true, parentId: 'matrix', matrixRootId: 'matrix' } },
      { id: 'table', type: 'table', position: { x: 550, y: 100 }, style: { width: 500, height: 180 }, data: { table: { columns: [{ id: 'c1', name: 'One' }, { id: 'c2', name: 'Two' }], rows: [{ id: 'r1', cells: ['', 'Untouched'] }] } } },
    ];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-visible-sutra', title: 'Visible lookup', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 0.75 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-visible-sutra', { waitUntil: 'networkidle0' });
  const open = async selector => {
    await page.click(selector);
    await page.locator('[role="tab"]::-p-text(Sūtra lookup)').click();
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
  await open('[data-id="empty"]');
  assert.equal(await page.$('[data-id="empty"] [contenteditable="true"]'), null, 'no prior text editing is necessary');
  await insert('[data-id="empty"]');
  await page.mouse.click(900, 820); await key('z');
  await page.waitForFunction(() => !document.querySelector('[data-id="empty"] a'));
  await open('[data-id="empty"]'); await insert('[data-id="empty"]');
  await page.locator(lookup + ' input[aria-label^="Separator between sūtras"]').fill(' ; ');
  await insert('[data-id="empty"]');
  assert.deepEqual(await page.$$eval('[data-id="empty"] a', links => links.map(link => link.nextSibling?.textContent ?? '')), [' ; ', '']);
  console.log('PASS typed delimiter only between linked sūtras');
  console.log('PASS blank shape lookup without editing, visible header, keyboard results and Undo');

  const meaning = 'ङित्-लकाराणाम् विषये परस्मैपदस्य प्रत्यये विद्यमानस्य इकारस्य लोपः भवति ।';
  assert.equal(await page.$eval(lookup + ' input[type="checkbox"]', e => e.checked), false);
  await page.click(lookup + ' input[type="checkbox"]');
  await page.waitForFunction(() => document.querySelector('section[aria-label="Sūtra lookup"] [role="status"]')?.textContent.includes('concise Sanskrit meaning'));
  await page.focus(input); await page.keyboard.type('1.2.1'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('section[aria-label="Sūtra lookup"]')?.textContent.includes('No concise Sanskrit'));
  assert.equal(await page.$$eval('[data-id="empty"] a', a => a.length), 2);
  await page.focus(input); await key('a'); await page.keyboard.press('Backspace');
  await insert('[data-id="empty"]');
  await page.waitForFunction(value => document.querySelector('[data-id="empty"]')?.textContent.includes(value), {}, meaning);
  assert.ok((await page.$$eval('[data-id="empty"] a', a => a.map(e => e.textContent))).every(text => !text.includes(meaning)));
  assert.equal(await page.$eval(input, e => e === document.activeElement), true);

  await open('[data-id="empty-matrix"]');
  await insert('[data-id="empty-matrix"]');
  const cell = '[data-id="table"] [role="group"][data-row="r1"][data-column="c1"]';
  await open(cell); await insert(cell);
  await page.waitForFunction((selector, value) => document.querySelector(selector)?.textContent.includes(value), {}, cell, meaning);
  await page.waitForFunction(value => document.querySelector('[data-id="empty-matrix"]')?.textContent.includes(value), {}, meaning);
  assert.equal(await page.$eval('[data-id="table"] [role="group"][data-row="r1"][data-column="c2"]', e => e.textContent), 'Untouched');
  await page.mouse.click(900, 820);
  await page.waitForFunction(() => document.body.innerText.includes('Saved on this device'));
  await page.reload({ waitUntil: 'networkidle0' });
  for (const selector of ['[data-id="empty"]', '[data-id="empty-matrix"]', cell]) await page.waitForSelector(selector + ' a[href*="ashtadhyayi.com"]');
  await open('[data-id="empty"]');
  assert.equal(await page.$eval(lookup + ' input[aria-label^="Separator between sūtras"]', e => e.value), ' ; ');
  assert.equal(await page.$eval(lookup + ' input[type="checkbox"]', e => e.checked), true);
  assert.ok((await page.$eval(cell, e => e.textContent)).includes(meaning));
  console.log('PASS optional unlinked meaning in shapes, Matrix and tables; unavailable entry notice; focus and saved preference');
  assert.deepEqual(errors, []);
  console.log('PASS empty Matrix and table cell lookup, independent neighbour content and persisted links');
} catch (error) {
  console.log(await page.evaluate(() => ({ active: document.activeElement?.outerHTML.slice(0, 200), lookup: document.querySelector('section[aria-label="Sūtra lookup"]')?.textContent })));
  await page.screenshot({ path: '.tmp/visible-sutra-failure.png' }); throw error;
} finally { await browser.close(); }
