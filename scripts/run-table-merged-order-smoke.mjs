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
      { id: 'r1', cells: ['First', 'First B'] }, { id: 'r2', cells: ['', 'Second B'] }, { id: 'r3', cells: ['Other group', 'Third B'] }, { id: 'r4', cells: ['', 'Fourth B'] }, { id: 'r5', cells: ['', 'Fifth B'] },
      { id: 'footer', footer: true, cells: ['Footer', ''] }
    ], merges: [{rowIds:['r1','r2'],columnIds:['a']},{rowIds:['r3','r4','r5'],columnIds:['a']}] };
    const nodes = [{ id: 'table', type: 'table', position: { x: 200, y: 200 }, style: { width: 550, height: 300 }, data: { table } }];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-merged-row-order', title: 'Row delete regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-merged-row-order', { waitUntil: 'networkidle0' });
  const target='[data-id="table"]';
  const order=()=>page.$$eval(target+' tbody tr',rows=>rows.map(row=>row.dataset.gridRow));
  await page.click(target+' [data-cell-row="r1"][data-cell-column="a"]');
  await page.locator('[role="tab"]::-p-text(Table)').click();
  await page.click('button[aria-label="Move row down"]');
  await page.waitForFunction(()=>document.querySelector('[data-id="table"] tbody tr')?.dataset.gridRow==='r3');
  assert.deepEqual(await order(),['r3','r4','r5','r1','r2']);
  assert.equal(await page.$eval(target+' [data-cell-row="r1"][data-cell-column="a"]',e=>e.rowSpan),2);
  assert.equal(await page.$eval(target+' [data-cell-row="r3"][data-cell-column="a"]',e=>e.rowSpan),3);
  for(const [id,text] of [['r1','First B'],['r2','Second B'],['r3','Third B'],['r4','Fourth B'],['r5','Fifth B']]) assert.ok((await page.$eval(target+' [data-cell-row="'+id+'"][data-cell-column="b"]',e=>e.textContent)).includes(text));
  await page.click(target+' [data-cell-row="r1"][data-cell-column="a"]');
  await page.click('button[aria-label="Move row up"]');
  await page.waitForFunction(()=>document.querySelector('[data-id="table"] tbody tr')?.dataset.gridRow==='r1');
  assert.deepEqual(await order(),['r1','r2','r3','r4','r5']);
  await page.click('button[title="Undo (⌘Z)"]');
  await page.waitForFunction(()=>document.querySelector('[data-id="table"] tbody tr')?.dataset.gridRow==='r3');
  await page.waitForFunction(()=>document.body.innerText.includes('Saved on this device'));
  await page.reload({waitUntil:'networkidle0'});
  assert.deepEqual(await order(),['r3','r4','r5','r1','r2']);
  assert.equal(await page.$eval(target+' [data-cell-row="r1"][data-cell-column="a"]',e=>e.rowSpan),2);
  assert.deepEqual(errors,[]);
  console.log('PASS merged row groups move down/up with attached columns, intact spans, Undo and persistence');

} finally { await browser.close(); }
