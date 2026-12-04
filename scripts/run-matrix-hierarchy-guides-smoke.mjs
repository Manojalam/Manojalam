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
      data: { text: id, shapeType: 'rectangle', fontSize: 18, fillColor: '#e7fff0',
        matrixCell: true, matrixRootId: 'root', parentId, matrixChildFlow: id === 'heading' ? 'row' : 'column',
        childOrder: specs.filter(([, parent]) => parent === id).map(([child]) => child),
        ...(id === 'root' ? { layoutMode: 'matrix', matrixCompositionMode: 'oriented', matrixIncompleteRowMode: 'empty' } : {}),
      },
    }));
    const request = indexedDB.open('manojalam-guest-boards', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore('boards').put({ id: 'guest-hierarchy-guides', title: 'Hierarchy guides regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: .7 } } });
    });
    db.close();
  });
  await page.goto(base + '/app/boards/guest-hierarchy-guides', { waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-matrix-branch="heading"]');
  const geometry = () => page.$$eval('.react-flow__node-shape', (elements) => elements.map((el) => [el.dataset.id, el.style.transform, el.style.width, el.style.height]));
  const before = await geometry();
  await page.click('[data-id="heading"]');
  await page.waitForSelector('[aria-label="Selected cell ancestry"]');
  assert.deepEqual(await page.$$eval('[data-matrix-relation]', (elements) => elements.map((el) => [el.dataset.matrixCell, el.dataset.matrixRelation])), [
    ['heading', 'selected'], ['populated', 'parent'], ['sutra-1', 'child'], ['sutra-2', 'child'],
  ]);
  const ancestry = await page.$eval('[aria-label="Selected cell ancestry"]', (el) => el.textContent);
  assert.equal(ancestry, 'root→category→populated→heading');
  assert.deepEqual(await geometry(), before, 'Selecting must not rearrange cells');
  await page.screenshot({ path: '.tmp/matrix-hierarchy-guides.png' });
  await page.click('[role="tab"]::-p-text(Matrix)');
  await page.locator('label::-p-text(Show branch outlines and selection path)').click();
  await page.waitForFunction(() => !document.querySelector('[data-matrix-hierarchy-guides]'));
  assert.deepEqual(await geometry(), before, 'Disabling guides must not rearrange cells');
  await page.locator('label::-p-text(Show branch outlines and selection path)').click();
  await page.waitForSelector('[data-matrix-relation="selected"]');
  assert.deepEqual(await geometry(), before, 'Enabling guides must not rearrange cells');
  await page.mouse.click(950, 600);
  await page.waitForFunction(() => !document.querySelector('[aria-label="Selected cell ancestry"]'));
  assert.ok(await page.$('[data-matrix-branch="heading"]'), 'Branch outlines remain after deselection');
  console.log('PASS: ancestry, direct relationships, noninteractive overlay, toggle and unchanged geometry.');
} finally {
  await browser.close();
}
