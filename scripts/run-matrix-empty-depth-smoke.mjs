import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
try {
  const page = await browser.newPage();
  page.on('dialog', (dialog) => dialog.accept());
  await page.setViewport({ width: 1600, height: 1000 });
  await page.goto(base);
  await page.evaluate(async () => {
    const specs = [['root', null], ['category', 'root'], ['populated', 'category'], ['heading', 'populated'], ['sutra-1', 'heading'], ['sutra-2', 'heading'], ['childless', 'category']];
    const nodes = specs.map(([id, parentId], index) => ({
      id, type: 'shape', position: { x: 60 + index * 120, y: 80 }, style: { width: 180, height: 70 },
      data: { text: id === 'childless' ? 'आत्मनेपदानाम्' : id, shapeType: 'rectangle', fontSize: 18,
        matrixCell: true, matrixRootId: 'root', parentId, matrixChildFlow: 'column',
        childOrder: specs.filter(([, parent]) => parent === id).map(([child]) => child),
        ...(id === 'root' ? { layoutMode: 'matrix', matrixCompositionMode: 'oriented', matrixIncompleteRowMode: 'stretch' } : {}),
      },
    }));
    const request = indexedDB.open('manojalam-guest-boards', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore('boards').put({ id: 'guest-empty-depth', title: 'Empty depth regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: .7 } } });
    });
    db.close();
  });
  await page.goto(base + '/app/boards/guest-empty-depth', { waitUntil: 'networkidle0' });
  await page.click('[data-id="root"]');
  await page.click('[role="tab"]::-p-text(Matrix)');
  const widths = () => page.evaluate(() => Object.fromEntries(['childless', 'populated'].map((id) => [id, parseFloat(document.querySelector(`[data-id="${id}"]`).style.width)])));
  for (const mode of ['Empty slots', 'Stretch cells', 'Empty slots']) {
    await page.locator(`button::-p-text(${mode})`).click();
    await page.waitForFunction((empty) => {
      const width = (id) => parseFloat(document.querySelector(`[data-id="${id}"]`).style.width);
      return empty ? Math.abs(width('childless') - width('populated')) < 1 : width('childless') > width('populated') * 2;
    }, {}, mode === 'Empty slots');
    const measured = await widths();
    assert.ok(measured.childless > 0 && measured.populated > 0);
    console.log(mode, measured);
  }
  await page.select('[aria-label="Children child arrangement"]', 'row');
  await page.locator('button::-p-text(Apply to every cell)').click();
  await page.waitForFunction(() => [...document.querySelectorAll('select[aria-label$="child arrangement"]')].every((el) => el.value === 'column'));
  assert.equal(await page.$eval('[aria-label="Children child direction"]', (el) => el.value), 'horizontal');
  // Native selects remain operable without a mouse.
  await page.focus('[aria-label="Every cell child direction"]');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.$eval('[aria-label="Every cell child direction"]', (el) => el.value), 'vertical');
  await page.locator('button::-p-text(Apply to every cell)').click();
  await page.waitForFunction(() => [...document.querySelectorAll('select[aria-label$="child direction"]')].every((el) => el.value === 'vertical'));
  await page.select('[aria-label="Every cell child direction"]', 'horizontal');
  await page.locator('button::-p-text(Apply to every cell)').click();
  await page.waitForFunction(() => [...document.querySelectorAll('select[aria-label$="child direction"]')].every((el) => el.value === 'horizontal'));
  await page.screenshot({ path: '.tmp/matrix-empty-depth-smoke.png' });
  await page.waitForFunction(async () => {
    const request = indexedDB.open('manojalam-guest-boards', 1);
    const db = await new Promise((resolve) => { request.onsuccess = () => resolve(request.result); });
    const read = db.transaction('boards').objectStore('boards').get('guest-empty-depth');
    const saved = await new Promise((resolve) => { read.onsuccess = () => resolve(read.result); });
    db.close();
    const rules = saved?.content.nodes.find((node) => node.id === 'root')?.data.matrixLevelLayouts;
    return rules?.all?.orientation === 'horizontal' && rules?.all?.childFlow === 'column';
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-id="root"]');
  await page.click('[data-id="root"]');
  await page.click('[role="tab"]::-p-text(Matrix)');
  assert.equal(await page.$eval('[aria-label="Children child arrangement"]', (el) => el.value), 'column');
  await page.locator('button::-p-text(Stack headings, row of final items)').click();
  await page.waitForFunction(() => {
    const rect = (id) => document.querySelector(`[data-id="${id}"]`).getBoundingClientRect();
    const first = rect('sutra-1'), second = rect('sutra-2');
    const populated = rect('populated'), childless = rect('childless');
    return Math.abs(first.y - second.y) < 1 && second.x > first.x
      && Math.abs(populated.x - childless.x) < 1 && childless.y > populated.y;
  });
  await page.screenshot({ path: '.tmp/matrix-hierarchy-arrangement.png' });
  console.log('PASS: headings stack and final items form a horizontal row.');
  console.log('PASS: explicit level choices, apply to every cell, and keyboard entry.');
  console.log('PASS: childless category preserves its column and mode switching works.');
} finally {
  await browser.close();
}
