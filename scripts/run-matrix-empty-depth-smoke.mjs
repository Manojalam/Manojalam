import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
try {
  const page = await browser.newPage();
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
  await page.screenshot({ path: '.tmp/matrix-empty-depth-smoke.png' });
  console.log('PASS: childless category preserves its column and mode switching works.');
} finally {
  await browser.close();
}
