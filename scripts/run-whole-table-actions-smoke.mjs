import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { confirmTableAction, tableAction } from './table-properties.mjs';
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
      { id: 'r1', cells: ['First', 'First B'], richCells: {a: '<p><span style="font-size: 10px; color: red; font-weight: normal">First</span></p>',b: '<p><a href="https://ashtadhyayi.com/sutraani/3/4/100" style="font-size: 12px">First B</a></p>'} }, { id: 'r2', cells: ['Second', 'Second B'], templates: { b: { independent: true, template: { id: 'template', name: 'Test', style: { fillColor: 'white', borderColor: 'black', textColor: 'blue', fontSize: 10, lineSpacing: 1, width: 200 }, rows: [{id:'row',indent:0,fields:[{id:'field',kind:'text',label:'Value',color:'blue',fontSize:10}]}] }, sections: [{id:'section',values:{field:{text:'Second B',richText:'<p><span style="font-size:10px">Second B</span></p>'}},extraRows:[]}] } } },
      { id: 'footer', footer: true, cells: ['Footer', ''] }
    ], merges: [{ rowIds: ['r1','r2'], columnIds: ['a'] }] };
    const nodes = [{ id: 'table', type: 'table', position: { x: 200, y: 200 }, style: { width: 550, height: 300 }, data: { table } }];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-whole-table', title: 'Row delete regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-whole-table', { waitUntil: 'networkidle0' });
  await page.click('[data-id="table"] [data-cell-row="r2"][data-cell-column="b"]');
  await tableAction(page, 'whole', 'Select whole table');
  await page.locator('[role="tab"]::-p-text(Text)').click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Text formatting scope"]')?.textContent.includes('Whole table'));
  assert.equal(await page.$('[data-id="table"] [contenteditable="true"]'), null, 'no cell editor takes over whole-table selection');
  await page.locator('button[title="Bold"]').click();
  const allTextStyle = async (property, value) => page.waitForFunction((property, value) => {
    const text = []; const walker = document.createTreeWalker(document.querySelector('[data-id="table"] table'), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (walker.currentNode.textContent.trim() && walker.currentNode.parentElement.closest('.ProseMirror')) text.push(walker.currentNode.parentElement);
    // The template's explicit 10 px field size wins over a table default.
    // It still inherits bold and the same 1.5 line-height multiplier.
    return text.some(e => e.textContent === 'Second B') && text.every(e => {
      const expected = e.textContent !== 'Second B' ? value :
        property === 'fontSize' ? '10px' : property === 'lineHeight' ? '15px' : value;
      return getComputedStyle(e)[property] === expected;
    });
  }, {}, property, value);
  await allTextStyle('fontWeight', '700');
  assert.ok(await page.$('[data-id="table"] a[href*="ashtadhyayi.com"]'));
  const size = '#properties-text input[aria-label="Exact thickness"]';
  await page.locator(size).fill('24');
  await page.focus(size); await page.keyboard.press('Enter');
  await allTextStyle('fontSize', '24px');
  const spacing = '#properties-text input[aria-label="Line spacing"]';
  const paragraph = '#properties-text button[aria-label="Paragraph & lists"]';
  if (await page.$(paragraph + '[aria-expanded="false"]')) await page.click(paragraph);
  await page.locator(spacing).fill('1.5');
  await page.focus(spacing); await page.keyboard.press('Enter');
  await allTextStyle('lineHeight', '36px');
  await page.locator('button[title="Center"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-id="table"] .ProseMirror p')].every(e => getComputedStyle(e).textAlign === 'center'));
  await page.locator('button[aria-label="Align text middle"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-id="table"] [data-cell-row]')].every(e => getComputedStyle(e).verticalAlign === 'middle'));
  console.log('PASS whole-table selection, bold, font size, line spacing, alignment and links');
  await confirmTableAction(page, 'Clear table contents');
  await page.waitForFunction(() => [...document.querySelectorAll('[data-id="table"] .ProseMirror')].every(e => !e.textContent.trim()));
  assert.equal(await page.$$eval('[data-delete-row-id]', elements => elements.length), 4);
  assert.ok(await page.$('[data-id="table"] [rowspan="2"]'));
  await page.mouse.click(1000,150);
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  await page.waitForFunction(() => document.querySelector('[data-id="table"] table')?.textContent.includes('Second B'));
  assert.ok(await page.$('[data-id="table"] a[href*="ashtadhyayi.com"]'));
  console.log('PASS clear all cells including headings and footer, keep merges and Undo');
  await page.waitForFunction(() => document.body.innerText.includes('Saved on this device'));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-id="table"] .ProseMirror');
  await allTextStyle('fontSize', '24px');
  await allTextStyle('fontWeight', '700');
  assert.ok(await page.$('[data-id="table"] a[href*="ashtadhyayi.com"]'));
  console.log('PASS table and template cell formatting persisted after reload');
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
