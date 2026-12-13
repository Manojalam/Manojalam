import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
let page;
try {
  page = await browser.newPage();
  page.on('dialog', (dialog) => dialog.accept());
  await page.setViewport({ width: 1600, height: 1000 });
  await page.goto(base);
  await page.evaluate(async () => {
    const specs = [['root', null], ['category', 'root'], ['populated', 'category'], ['heading', 'populated'], ['sutra-1', 'heading'], ['sutra-2', 'heading'], ['childless', 'category'], ['category-b', 'root'], ['parent-b', 'category-b'], ['heading-b', 'parent-b'], ['sutra-b1', 'heading-b'], ['sutra-b2', 'heading-b'], ['heading-c', 'parent-b'], ['sutra-c1', 'heading-c']];
    const nodes = specs.map(([id, parentId], index) => ({
      id, type: 'shape', position: { x: 60 + index * 120, y: 80 }, style: { width: 180, height: 70 },
      data: { text: id, shapeType: 'rectangle', fontSize: 18, fontFamily: "Noto Serif Devanagari", fillColor: '#e7fff0', layoutAutoFill: false, fillOpacity: 1,
        matrixCell: true, matrixRootId: 'root', parentId, matrixChildFlow: id.startsWith('heading') ? 'row' : 'column',
        childOrder: specs.filter(([, parent]) => parent === id).map(([child]) => child),
        ...(id === 'root' ? { layoutMode: 'matrix', matrixCompositionMode: 'oriented', matrixIncompleteRowMode: 'empty' } : {}),
      },
    }));
    const request = indexedDB.open('manojalam-guest-boards', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore('boards').put({ id: 'guest-hierarchy-guides', title: 'Exportable hierarchy borders', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: .7 } } });
    });
    db.close();
  });
  await page.goto(base + '/app/boards/guest-hierarchy-guides', { waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-id="heading"]');
  await page.click('[data-id="heading"]');
  await page.click('[role="tab"]::-p-text(Matrix)');
  await page.locator('label::-p-text(Border around this children group)').click();
  await page.waitForSelector('[data-matrix-branch-border="heading"]');
  const geometry = () => page.$$eval('.react-flow__node-shape', elements => elements.map(el => [el.dataset.id, el.style.transform, el.style.width, el.style.height]));
  const before = await geometry();
  assert.equal(await page.$('[aria-label="Selected cell ancestry"]'), null);
  await page.click('[data-id="heading"]');
  await page.click('[role="tab"]::-p-text(Matrix)');
  await page.locator('label::-p-text(Border around this children group)').click();
  await page.waitForFunction(() => !document.querySelector('[data-matrix-branch-border]'));
  assert.deepEqual(await geometry(), before);
  await page.locator('label::-p-text(Border around this children group)').click();
  await page.waitForSelector('[data-matrix-branch-border="heading"]');
  assert.deepEqual(await geometry(), before);
  await page.focus('[aria-label="Children group gap"]');
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  await page.keyboard.type('24.5'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => {
    const a = document.querySelector('[data-id="sutra-1"]');
    const b = document.querySelector('[data-id="sutra-2"]');
    const x = el => parseFloat(el.style.transform.split('(')[1]);
    return Math.abs(x(b) - x(a) - parseFloat(a.style.width) - 24.5) < 1;
  });
  await page.focus('[aria-label="Children group border width"]');
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  await page.keyboard.type('3.5'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-matrix-branch-border="heading"]')?.getAttribute('stroke-width') === '3.5');
  await page.click('[data-id="category"]');
  await page.click('[role="tab"]::-p-text(Matrix)');
  await page.focus('[aria-label="Children group gap"]');
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  await page.keyboard.type('18.5'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => {
    const a = document.querySelector('[data-id="populated"]'), b = document.querySelector('[data-id="childless"]');
    const y = el => parseFloat(el.style.transform.split(',')[1]);
    return Math.abs(y(b) - y(a) - parseFloat(a.style.height) - 18.5) < 1;
  });
  await page.mouse.click(950, 600);
  await page.screenshot({ path: '.tmp/matrix-permanent-borders.png' });
  await page.evaluate(() => {
    window.exportedFiles = {};
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
      if (this.download.endsWith('.svg')) {
        window.exportedSvgPromise = fetch(this.href).then(r => r.text());
      } else if (/\.(png|pdf)$/.test(this.download)) {
        const ext = this.download.split('.').pop();
        window.exportedFiles[ext] = fetch(this.href).then(r => r.arrayBuffer()).then(buffer => Array.from(new Uint8Array(buffer)));
      } else original.call(this);
    };
  });
  await page.locator('button::-p-text(Export)').click();
  await page.locator('[role="menuitem"]::-p-text(Visual board or selection)').click();
  await page.locator('[aria-label="Export file format"] button::-p-text(SVG)').click();
  await page.locator('button::-p-text(Export SVG)').click();
  await page.waitForFunction(() => !!window.exportedSvgPromise, { timeout: 60000 });
  const svg = await page.evaluate(() => window.exportedSvgPromise);
  assert.ok(svg.includes('data-matrix-branch-border="heading"'));
  assert.ok(!svg.includes('Selected cell ancestry'));
  writeFileSync('.tmp/matrix-hierarchy-export.svg', svg);
  const exported = await browser.newPage();
  await exported.setViewport({ width: 1200, height: 700 });
  await exported.setContent(svg);
  await exported.evaluate(() => document.fonts.ready);
  const borderCount = await exported.$$eval('[data-matrix-branch-border]', els => els.length);
  assert.ok(borderCount > 0);
  await exported.screenshot({ path: '.tmp/matrix-hierarchy-export.png' });
  await exported.close();
  await page.bringToFront();
  for (const format of ['PNG', 'PDF']) {
    console.log('Exporting', format);
    await page.waitForFunction(() => !document.querySelector('[role=dialog]')); console.log('previous closed', format);
    await page.locator('button::-p-text(Export)').click();
    await page.locator('[role="menuitem"]::-p-text(Visual board or selection)').click();
    await page.locator('[aria-label="Export file format"] button::-p-text(' + format + ')').click();
    if (format === 'PDF') await page.select('[aria-label="PDF pages"]', 'whole');
    console.log('format chosen', format); await page.locator('button::-p-text(Export ' + format + ')').click(); console.log('submitted', format);
    await page.waitForFunction(ext => !!window.exportedFiles[ext], {timeout: 60000}, format.toLowerCase());
    const bytes = Buffer.from(await page.evaluate(ext => window.exportedFiles[ext], format.toLowerCase()));
    writeFileSync('.tmp/matrix-hierarchy-download.' + format.toLowerCase(), bytes);
    if (format === 'PDF') assert.ok((await PDFDocument.load(bytes)).getPageCount() > 0);
    else assert.equal(bytes.subarray(1,4).toString(), 'PNG');
  }
  console.log('PASS: PNG and native PDF downloads;');
  console.log('PASS: permanent borders without selection, toggle without geometry changes, actual SVG export retains hierarchy borders.');
} catch(error) { if(page){console.log((await page.evaluate(()=>document.body.innerText)).slice(-5000)); await page.screenshot({path:'.tmp/export-failure.png'});} throw error; } finally { await browser.close(); }
