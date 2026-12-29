// Disposable guest boards only; native PDF requests run through the real renderer
// via a test-page bridge, without changing the application's authentication.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import ts from 'typescript';
import puppeteer from 'puppeteer-core';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3106';
const suite = process.env.BOARD_PDF_SMOKE_SUITE ?? 'all';
assert.ok(['all', 'arrangement', 'defaults', 'large'].includes(suite), 'BOARD_PDF_SMOKE_SUITE must be all, arrangement, defaults or large');
const executablePath = process.env.BOARD_TEST_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
process.env.PDF_CHROMIUM_EXECUTABLE_PATH ??= executablePath;
const output = path.resolve('tmp/pdfs/object-page-smoke');
const runtime = path.join(output, 'runtime');
fs.mkdirSync(runtime, { recursive: true });
for (const name of ['pdf-source-text', 'server-pdf']) {
  const source = fs.readFileSync(`src/lib/export/${name}.ts`, 'utf8').replaceAll('"./pdf-source-text"', '"./pdf-source-text.mjs"');
  fs.writeFileSync(path.join(runtime, `${name}.mjs`), ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText);
}
const { renderBoardPdf } = await import(pathToFileURL(path.join(runtime, 'server-pdf.mjs')));
const browser = await puppeteer.launch({ executablePath, headless: true, protocolTimeout: 120_000 });
const page = await browser.newPage();
browser.on('targetcreated', target => { if (target.type() === 'page' && target !== page.target()) void target.page().then(extra => extra?.close()).catch(() => {}); });
page.setDefaultTimeout(30_000);
const errors = [];
const reports = [];
const renderRequests = [];
let nativeRequests = 0;
let currentName = 'setup';
page.on('pageerror', error => errors.push(error.message));
await page.setRequestInterception(true);
page.on('request', request => {
  const url = request.url();
  if (url.startsWith('data:') || url.startsWith('blob:') || new URL(url).origin === new URL(base).origin) void request.continue();
  else void request.abort('blockedbyclient');
});
await page.exposeFunction('__renderSmokePdf', async zipped => {
  nativeRequests++;
  const html = gunzipSync(Buffer.from(zipped)).toString('utf8');
  const sheets = html.match(/<section\b[^>]*\bdata-board-print-page="\d+"/g)?.length ?? 0;
  assert.ok(sheets >= 1 && sheets <= 6, 'Every native request has one to six object sheets');
  assert.ok(Buffer.byteLength(html) <= 40_000_000 && zipped.length <= 4_000_000, 'The batch fits production limits');
  fs.writeFileSync(path.join(output, `${currentName}-request-${nativeRequests}.html`), html);
  const bytes = await renderBoardPdf(html);
  const document = await PDFDocument.load(bytes);
  assert.equal(document.getPageCount(), sheets, 'The renderer returns exactly one page per object in a batch');
  renderRequests.push({ name: currentName, sheets, sizes: document.getPages().map(sheet => sheet.getSize()) });
  return Array.from(bytes);
});
await page.evaluateOnNewDocument(() => {
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (new URL(url, location.href).pathname !== '/api/export-pdf') return originalFetch(input, init);
    const body = input instanceof Request && !init?.body ? await input.arrayBuffer() : await new Response(init?.body).arrayBuffer();
    const bytes = await window.__renderSmokePdf(Array.from(new Uint8Array(body)));
    return new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'application/pdf' } });
  };
  const originalClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download.toLowerCase().endsWith('.pdf')) {
      window.__downloadedPdf = originalFetch(this.href).then(response => response.arrayBuffer()).then(buffer => Array.from(new Uint8Array(buffer)));
    } else originalClick.call(this);
  };
});

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const shape = (id, x, y, text, fillColor, extra = {}) => ({
  id, type: 'shape', position: { x, y }, style: { width: 400, height: 150 }, data: {
    text, richText: `<p>${text}</p>`, shapeType: 'rectangle', fontFamily: 'Noto Serif Devanagari', fontSize: 24,
    fillColor, fillOpacity: 1, borderColor: '#334155', borderWidth: 2, autoSizeMode: 'fixed', ...extra,
  },
});
async function seed(folded = false, includeSixth = false) {
  const id = folded ? 'guest-object-pages-folds' : includeSixth ? 'guest-object-pages-six' : 'guest-object-pages';
  const first = shape('first', 60, 80, 'आदिः', '#dbeafe', { richText: '<p><a href="https://example.com/first">आदिः</a></p><p>क्षत्रियः ज्ञानम्</p>' });
  const table = { id: 'table', type: 'table', position: { x: 850, y: 80 }, style: { width: 840, height: 220 }, data: {
    text: 'तालिका', fontFamily: 'Noto Serif Devanagari', fontSize: 24, textColor: '#111827', fillColor: '#fef3c7', fillOpacity: 1,
    table: { columns: [{ id: 'col', name: 'तालिका', width: 420 }, { id: 'meaning', name: 'विवरणम्', width: 420 }], rows: [
      { id: 'row1', cells: ['पठति', 'पठनक्रिया'], richCells: { col: '<p><a href="https://example.com/table">पठति</a></p>' } },
      { id: 'row2', cells: ['लिखति', 'लेखनक्रिया'] },
    ] },
  } };
  const root = shape('hierarchy', 60, 650, 'समूहः', '#dcfce7', {
    layoutMode: 'matrix', childOrder: ['child1', 'child2'], matrixSizingMode: 'children', matrixLeafWidth: 280,
    matrixLeafHeight: 90, matrixLeafGap: 5, matrixBorderFillGaps: true, matrixBorderColor: '#64748b', layoutAutoFill: false,
  });
  const children = ['उपदेशः प्रथमः', 'उपदेशः द्वितीयः'].map((text, index) => shape(`child${index + 1}`, 280, 650 + index * 95, text, '#dcfce7', {
    parentId: 'hierarchy', matrixRootId: 'hierarchy', childOrder: [], layoutAutoFill: false,
    ...(index === 0 ? { richText: `<p><a href="https://example.com/hierarchy">${text}</a></p>` } : {}),
  }));
  const tall = { id: 'tall', type: 'table', position: { x: 60, y: 1400 }, style: { width: 260, height: 620 }, data: {
    text: 'पञ्चमी', fontFamily: 'Noto Serif Devanagari', fontSize: 24, textColor: '#111827', fillColor: '#e0e7ff', fillOpacity: 1, tableMinHeight: 620,
    table: { columns: [{ id: 'col', name: 'पञ्चमी', width: 260 }], rows: Array.from({ length: 8 }, (_, index) => ({
      id: `tall-row-${index}`, cells: [index === 0 ? 'गच्छति' : index === 7 ? 'समाप्तिः' : 'वदति'], minHeight: 65,
      ...(index === 0 ? { richCells: { col: '<p><a href="https://example.com/tall">गच्छति</a></p>' } } : {}),
    })) },
  } };
  let nodes = [first, table, root, ...children, shape('last', 850, 650, 'अन्तिमः', '#fce7f3'), tall];
  if (includeSixth) nodes.push(shape('sixth', 850, 1400, 'षष्ठः', '#cffafe', {
    richText: '<p><a href="https://example.com/sixth">षष्ठः</a></p>',
  }));
  let edges = children.map(child => ({ id: `e-${child.id}`, source: 'hierarchy', target: child.id, type: 'branch' }));
  if (folded) {
    nodes = [shape('foldroot', 60, 100, 'सूत्राणि', '#ffffff', {
      layoutMode: 'matrix', childOrder: ['group1', 'group2'], matrixSizingMode: 'children', matrixLeafWidth: 300,
      matrixLeafHeight: 85, matrixLeafGap: 5, layoutFoldCount: 2, matrixFoldRootMode: 'divided', matrixBorderFillGaps: true, matrixBorderColor: '#64748b', layoutAutoFill: false,
    })];
    for (let group = 1; group <= 2; group++) {
      nodes.push(shape(`group${group}`, 60, 180, group === 1 ? 'प्रथमवर्गः' : 'द्वितीयवर्गः', '#ffffff', {
        parentId: 'foldroot', matrixRootId: 'foldroot', childOrder: [`leaf${group}a`, `leaf${group}b`], layoutAutoFill: false,
      }));
      for (const suffix of ['a', 'b']) nodes.push(shape(`leaf${group}${suffix}`, 280, 180, `${group === 1 ? 'पूर्वम्' : 'परम्'} ${suffix === 'a' ? 'भूवादयो धातवः' : 'कर्तरि शप्'}`, '#ffffff', {
        parentId: `group${group}`, matrixRootId: 'foldroot', childOrder: [], layoutAutoFill: false,
      }));
    }
    edges = nodes.filter(node => node.data.parentId).map(node => ({ id: `e-${node.id}`, source: node.data.parentId, target: node.id, type: 'branch' }));
  }
  await loadBoard(id, nodes, edges, folded ? '[data-matrix-repeated-cell]' : '[data-id="tall"]');
}

async function loadBoard(id, nodes, edges, selector, layers = []) {
  await page.evaluate(async ({ id, nodes, edges, layers }) => {
    const request = indexedDB.open('manojalam-guest-boards', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore('boards').put({ id, title: 'Object page PDF regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: {
        nodes, edges, layers, settings: {}, viewport: { x: 20, y: 20, zoom: .65 },
      } });
    }); db.close();
  }, { id, nodes, edges, layers });
  await page.goto(`${base}/app/boards/${id}`, { waitUntil: 'networkidle0' });
  await page.bringToFront();
  await page.waitForSelector(selector);
  await page.evaluate(() => document.fonts.ready); await pause(500);
}

async function checkLargeBoard() {
  const expected = Array.from({ length: 48 }, (_, index) => `पाठ${String(index + 1).padStart(2, '0').replace(/\d/g, d => '०१२३४५६७८९'[d])}`);
  // Most tables are offscreen and rely on the mounted DOM for their height.
  // A table on a hidden layer never mounts, even during whole-board export.
  const nodes = [...expected, 'गोप्यम्'].map((text, index) => ({
    id: `table-${index}`, type: 'table', position: { x: 60 + index % 2 * 2600, y: 80 + Math.floor(index / 2) * 1800 },
    style: { width: 2400 }, data: {
      text, fontFamily: 'Noto Serif Devanagari', fontSize: 24,
      ...(index === expected.length ? { layerId: 'hidden' } : {}),
      table: { columns: [{ id: 'col', name: text, width: 2400 }], rows: [
        { id: 'row', cells: ['पठति'] },
        // Test a scaled table taller than the paper before the last sheet of a
        // batch. Chromium can retain searchable text while clipping the link.
        ...(index === 1 ? [
          { id: 'middle', cells: ['वदति'], minHeight: 1050 },
          { id: 'bottom', cells: ['समाप्तिः'], richCells: { col: '<p><a href="https://example.com/bottom">समाप्तिः</a></p>' } },
        ] : []),
      ] },
    },
  }));
  nodes.push({ id: 'empty-note', type: 'sticky', position: { x: 5365, y: 1058 }, style: { width: 180 }, data: { text: '', color: 'yellow' } });
  await loadBoard('guest-object-pages-large', nodes, [], '[data-id="table-0"]',
    [{ id: 'hidden', name: 'Hidden', order: 0, visible: false, locked: false }]);
  assert.ok((await geometry()).length < expected.length, 'The fixture includes offscreen tables');
  const options = { fit: 'content', margin: 2, paper: 'a4', expected };
  const pages = await exportPages({ ...options, name: 'large-whole-board', batches: Array(8).fill(6) });
  for (const [index, sheet] of pages.entries()) {
    assert.deepEqual(sheet.text.match(/पाठ[०-९]{2}/g), [expected[index]], 'Each page contains only its own visible table');
    assert.ok(sheet.text.includes('पठति') && !sheet.text.includes('गोप्यम्'), 'Table bodies are exported and hidden content stays private');
  }
  assert.ok(pages[1].text.includes('समाप्तिः') && pages[1].links.includes('https://example.com/bottom'),
    'The last row and its link print on the tall table');
  const reversed = await exportPages({ ...options, name: 'large-reversed', reverse: true, margin: 12, expected: [...expected].reverse() });
  assert.deepEqual(reversed.map(sheet => sheet.text), pages.map(sheet => sheet.text).reverse(),
    'Changing order and margins reuses the original pages in the new order');
  assert.ok(reversed[0].height > pages.at(-1).height, 'Recomposition applies the new margin to cached content');

  const cell = '[data-id="table-0"] [data-cell-row="row"][data-cell-column="col"]';
  await page.click(cell);
  await page.waitForFunction(selector => document.activeElement?.matches(selector + ' [contenteditable=true]'), {}, cell);
  await page.keyboard.press('End');
  await page.keyboard.sendCharacter(' लिखति');
  await page.mouse.click(600, 520);
  await page.waitForFunction(selector => document.querySelector(selector + ' .ProseMirror')?.textContent === 'पठति लिखति', {}, cell);
  const edited = await exportPages({ ...options, name: 'large-one-edited', batches: [1] });
  assert.ok(edited[0].text.includes('पठति लिखति'), 'The edited table replaces its cached page');
  assert.deepEqual(edited.slice(1).map(sheet => sheet.text), pages.slice(1).map(sheet => sheet.text),
    'The remaining 47 tables retain their original text and order');
}

async function geometry() {
  return page.$$eval('.react-flow__node', nodes => nodes.map(node => [node.dataset.id, node.style.transform, node.style.width, node.style.height]).sort((a, b) => a[0].localeCompare(b[0])));
}
async function inspectPdf(bytes, expected, native, arrangement = 'auto', columns = 2) {
  const groups = expected.map(group => Array.isArray(group) ? group : [group]);
  if (native) {
    const structure = await PDFDocument.load(bytes);
    const fonts = structure.context.enumerateIndirectObjects().map(([, value]) => value instanceof PDFDict ? (value.get(PDFName.of('BaseFont')) ?? value.get(PDFName.of('FontName')))?.toString() ?? '' : '');
    assert.ok(fonts.some(name => name.replaceAll('-', '').includes('NotoSerifDevanagari')), 'Native visible Sanskrit retains its embedded font');
  }
  const task = getDocument({ data: new Uint8Array(bytes), standardFontDataUrl: `${path.resolve('node_modules/pdfjs-dist/standard_fonts').replaceAll('\\', '/')}/` });
  try {
    const pdf = await task.promise;
    assert.equal(pdf.numPages, groups.length, 'One page for each object group, with no blank pages');
    const pages = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const sheet = await pdf.getPage(index);
      const textItems = (await sheet.getTextContent()).items.filter(item => 'str' in item);
      const text = textItems.map(item => item.str + (item.hasEOL ? ' ' : '')).join('').replace(/\s+/g, ' ').trim();
      const annotations = (await sheet.getAnnotations()).filter(annotation => annotation.url);
      const links = annotations.map(annotation => annotation.url);
      const group = groups[index - 1];
      let previous = -1;
      for (const marker of group) {
        assert.ok(text.includes(marker), `Page ${index} has expected object ${marker}: ${text}`);
        assert.equal(text.split(marker).length - 1, 1, `Object ${marker} appears exactly once on its page`);
        assert.ok(text.indexOf(marker) > previous, `Page ${index} preserves requested object order`);
        previous = text.indexOf(marker);
      }
      const markerBoxes = group.map(marker => {
        const item = textItems.find(item => item.str.includes(marker));
        assert.ok(item, `The object heading ${marker} retains a measurable text position`);
        return { marker, x: item.transform[4], y: sheet.view[3] - item.transform[5] - item.height,
          width: item.width, height: item.height };
      });
      for (let markerIndex = 1; markerIndex < markerBoxes.length; markerIndex++) {
        const previousBox = markerBoxes[markerIndex - 1], nextBox = markerBoxes[markerIndex];
        if (arrangement === 'side-by-side') assert.ok(previousBox.x + previousBox.width <= nextBox.x + .5,
          `Page ${index} places ${previousBox.marker} to the left of ${nextBox.marker}`);
        if (arrangement === 'stacked') assert.ok(previousBox.y + previousBox.height <= nextBox.y + .5,
          `Page ${index} places ${previousBox.marker} above ${nextBox.marker}`);
      }
      if (arrangement === 'grid') {
        const actualColumns = Math.min(columns, markerBoxes.length);
        for (let rowStart = 0; rowStart < markerBoxes.length; rowStart += actualColumns) {
          const row = markerBoxes.slice(rowStart, rowStart + actualColumns);
          for (let column = 1; column < row.length; column++) assert.ok(row[column - 1].x + row[column - 1].width <= row[column].x + .5,
            `Grid page ${index} fills ${actualColumns} objects across in reading order`);
          if (rowStart) {
            const previousRow = markerBoxes.slice(rowStart - actualColumns, rowStart);
            assert.ok(Math.max(...previousRow.map(box => box.y + box.height)) <= Math.min(...row.map(box => box.y)) + .5,
              `Grid page ${index} continues down after ${actualColumns} objects`);
          }
        }
      }
      for (const marker of ['आदिः', 'तालिका', 'समूहः', 'अन्तिमः', 'पञ्चमी', 'षष्ठः']) if (!group.includes(marker)) assert.ok(!text.includes(marker), `Page ${index} excludes other logical object ${marker}`);
      assert.ok(!/Move object|React Flow|Select an object/.test(text), 'Editor controls are absent');
      assert.ok(!text.includes('\u0000') && !text.includes('\u200b'), 'Search/copy has no spurious hidden glyphs');
      if (group.includes('आदिः')) { assert.ok(text.includes('क्षत्रियः ज्ञानम्')); assert.ok(links.includes('https://example.com/first')); }
      if (group.includes('तालिका')) { assert.ok(text.includes('पठति') && text.includes('लिखति')); assert.ok(links.includes('https://example.com/table')); }
      if (group.includes('समूहः')) { assert.ok(text.includes('उपदेशः प्रथमः') && text.includes('उपदेशः द्वितीयः')); assert.ok(links.includes('https://example.com/hierarchy')); }
      if (group.includes('पञ्चमी')) { assert.ok(text.includes('गच्छति') && text.includes('समाप्तिः')); assert.equal(text.match(/वदति/g)?.length, 6); assert.ok(links.includes('https://example.com/tall')); }
      if (group.includes('षष्ठः')) assert.ok(links.includes('https://example.com/sixth'));
      for (const annotation of annotations) {
        assert.ok(annotation.rect[0] >= -.1 && annotation.rect[1] >= -.1 && annotation.rect[2] <= sheet.view[2] + .1 && annotation.rect[3] <= sheet.view[3] + .1,
          `Clickable link stays on page ${index}: ${annotation.rect}`);
      }
      for (const [url, label] of [['https://example.com/first', 'आदिः'], ['https://example.com/table', 'पठति'], ['https://example.com/tall', 'गच्छति'], ['https://example.com/sixth', 'षष्ठः']]) {
        if (!links.includes(url)) continue;
        assert.ok(textItems.filter(item => item.str.includes(label)).some(item => {
          const x = item.transform[4] + item.width / 2, y = item.transform[5] + item.height * .3;
          return annotations.some(annotation => annotation.url === url && x >= annotation.rect[0] - 1 && x <= annotation.rect[2] + 1
            && y >= annotation.rect[1] - 1 && y <= annotation.rect[3] + 1);
        }), `Link ${url} covers its text after page composition`);
      }
      pages.push({ text, links, markerBoxes, width: sheet.view[2] - sheet.view[0], height: sheet.view[3] - sheet.view[1] });
    }
    return pages;
  } finally { await task.destroy(); }
}

// A warm export, image fallback or matrix fold must make no native requests.
async function exportPages({ name, order = 'left-to-right', reverse = false, fallback = false, mode = 'objects', scope = 'Whole board', expected, batches = [],
  objectsPerPage = 1, arrangement = 'auto', columns = 2, fit = 'paper', margin = fit === 'content' ? 0 : 24, paper = 'letter', verifyDefaults = false }) {
  currentName = name;
  const native = !fallback && mode === 'objects';
  console.log(`CHECK ${name}`);
  const viewportBefore = await geometry(); const requestCount = nativeRequests;
  await page.evaluate(() => { window.__downloadedPdf = null; });
  await page.locator('button::-p-text(Export)').click();
  await page.locator('[role="menuitem"]::-p-text(Visual board or selection)').click();
  await page.locator('[aria-label="Export file format"] button::-p-text(PDF)').click();
  await page.locator(`[aria-label="Export content scope"] button::-p-text(${scope})`).click();
  assert.equal(await page.$eval('[aria-label="PDF pages"]', input => input.value), 'objects');
  assert.equal(await page.$eval('[aria-label="PDF page fit"]', input => input.value), 'content');
  assert.equal(await page.$eval('[aria-label="PDF page margin"]', input => input.value), '2');
  assert.match(await page.$eval('[aria-label="PDF paper size"] [aria-pressed="true"]', button => button.textContent), /^A4/);
  if (mode !== 'objects') await page.select('[aria-label="PDF pages"]', mode);
  if (order !== 'left-to-right') await page.select('[aria-label="Page order"]', order);
  assert.equal(await page.$('[aria-label="PDF orientation"]'), null, 'Page order does not expose an unrelated orientation control');
  if (reverse) await page.locator(`label::-p-text(${mode === 'objects' ? 'Reverse object order' : 'Reverse page order'})`).click();
  if (fallback) await page.locator('label::-p-text(Use image-based PDF fallback)').click();
  if (mode === 'objects') {
    assert.equal(await page.$eval('[aria-label="Objects per page"]', input => input.value), '1', 'Objects per page starts at one');
    assert.equal(await page.$eval('[aria-label="Object arrangement"]', input => input.value), 'auto', 'Object arrangement starts automatic');
    assert.equal(await page.$eval('[aria-label="Object arrangement"]', input => input.disabled), true, 'One object has no arrangement to change');
    if (verifyDefaults) {
      for (const invalid of ['0', '2.5', '']) {
        await page.locator('[aria-label="Objects per page"]').fill(invalid);
        assert.ok(await page.$eval('[role="dialog"]', dialog => Array.from(dialog.querySelectorAll('button'))
          .some(button => /^Export\s/.test(button.textContent.trim()) && button.disabled)), `Invalid count ${JSON.stringify(invalid)} disables export`);
        assert.match(await page.$eval('[role="dialog"]', dialog => dialog.textContent), /whole number of at least 1/);
      }
      await page.locator('[aria-label="Objects per page"]').fill('1');
      await page.locator('[aria-label="PDF page margin"]').fill('12');
      await page.select('[aria-label="PDF page fit"]', 'paper');
      await page.select('[aria-label="PDF page fit"]', 'content');
      assert.equal(await page.$eval('[aria-label="PDF page margin"]', input => input.value), '12', 'Changing fit preserves a custom margin');
      await page.locator('[aria-label="PDF page margin"]').fill('2');
    }
    if (objectsPerPage !== 1) await page.locator('[aria-label="Objects per page"]').fill(String(objectsPerPage));
    assert.equal(await page.$eval('[aria-label="Object arrangement"]', input => input.disabled), objectsPerPage <= 1,
      'Arrangement is available when a page contains multiple objects');
    if (objectsPerPage > 1) await page.select('[aria-label="Object arrangement"]', arrangement);
    if (arrangement === 'grid' && objectsPerPage > 1) {
      assert.equal(await page.$eval('[aria-label="Objects across"]', input => input.value), '2', 'Grid starts with two objects across');
      if (verifyDefaults) {
        for (const invalid of ['0', '2.5', '']) {
          await page.locator('[aria-label="Objects across"]').fill(invalid);
          assert.ok(await page.$eval('[role="dialog"]', dialog => Array.from(dialog.querySelectorAll('button'))
            .some(button => /^Export\s/.test(button.textContent.trim()) && button.disabled)), `Invalid columns ${JSON.stringify(invalid)} disables export`);
        }
        await page.locator('[aria-label="Objects per page"]').fill('1');
        assert.ok(await page.$eval('[role="dialog"]', dialog => Array.from(dialog.querySelectorAll('button'))
          .some(button => /^Export\s/.test(button.textContent.trim()) && !button.disabled)), 'Inactive invalid column input does not block a one-object export');
        await page.locator('[aria-label="Objects per page"]').fill(String(objectsPerPage));
      }
      await page.locator('[aria-label="Objects across"]').fill(String(columns));
    }
    const preview = await page.$$eval('[aria-label="PDF page preview"] li', rows => rows.map(row => row.textContent));
    if (name === 'large-whole-board') assert.match(await page.$eval('[role="dialog"]', dialog => dialog.innerText), /Skipped 1 empty sticky note/);
    assert.equal(preview.length, expected.length, 'The preview lists the resulting pages');
    expected.forEach((group, index) => {
      const markers = Array.isArray(group) ? group : [group];
      let previous = -1;
      for (const marker of markers) {
        assert.ok(preview[index].includes(marker), `Preview page ${index + 1} includes ${marker}`);
        assert.ok(preview[index].indexOf(marker) > previous, `Preview page ${index + 1} preserves object order`);
        previous = preview[index].indexOf(marker);
      }
    });
  } else assert.equal(await page.$('[aria-label="Object arrangement"]'), null, 'Fold export does not show object arrangement');
  if (paper === 'letter') await page.locator('[aria-label="PDF paper size"] button::-p-text(Letter)').click();
  if (fit !== 'content') await page.select('[aria-label="PDF page fit"]', fit);
  if (margin !== 2) await page.locator('[aria-label="PDF page margin"]').fill(String(margin));
  assert.equal(await page.$eval('[role="dialog"]', dialog => Array.from(dialog.querySelectorAll('button'))
    .find(button => /^Export\s/.test(button.textContent.trim()) && !button.disabled)?.textContent.trim()),
  `Export ${expected.length} page${expected.length === 1 ? '' : 's'}`, 'Export action reports resulting page count');
  // Opening the dialog mounts offscreen objects. Compare all of them while
  // it stays open and check the original viewport again after it closes.
  const before = await geometry();
  await page.$eval('[role="dialog"]', dialog => {
    const buttons = Array.from(dialog.querySelectorAll('button')).filter(button => /^Export\s/.test(button.textContent.trim()) && !button.disabled);
    if (buttons.length !== 1) throw new Error(`Expected one export action, found ${buttons.map(button => button.textContent).join(', ')}`);
    buttons[0].click();
  });
  if (mode === 'objects' && objectsPerPage > 1) {
    await page.waitForFunction(() => !!window.__downloadedPdf || document.querySelector('[aria-label="Object arrangement"]')?.disabled === true);
    if (!await page.evaluate(() => !!window.__downloadedPdf)) {
      assert.equal(await page.$eval('[aria-label="Object arrangement"]', input => input.disabled), true, 'Arrangement cannot change during export');
    }
  }
  await page.waitForFunction(() => !!window.__downloadedPdf, { timeout: Math.max(120_000, expected.length * 6000) });
  const bytes = new Uint8Array(await page.evaluate(() => window.__downloadedPdf));
  fs.writeFileSync(path.join(output, `${name}.pdf`), bytes);
  assert.equal(nativeRequests - requestCount, batches.length, `${name} renders only uncached object batches`);
  assert.deepEqual(renderRequests.slice(requestCount).map(request => request.sheets), batches,
    `${name} renders the expected number of sheets in each request`);
  const pages = await inspectPdf(bytes, expected, native, arrangement, columns);
  if (fit === 'paper') assert.ok(pages.every(page => Math.abs(Math.min(page.width, page.height) - (paper === 'a4' ? 595.28 : 612)) < 1
    && Math.abs(Math.max(page.width, page.height) - (paper === 'a4' ? 841.89 : 792)) < 1), `Each object group fits one automatically oriented ${paper} sheet`);
  assert.deepEqual(await geometry(), before, 'Export does not mutate source canvas geometry');
  reports.push({ name, pages, byteLength: bytes.length, native, fit, margin, objectsPerPage, arrangement, columns, paper });
  if (await page.$('[role="dialog"]')) await page.locator('[role="dialog"] button::-p-text(Cancel)').click();
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
  assert.deepEqual(await geometry(), viewportBefore, 'Closing the export restores the visible canvas');
  console.log(`PASS ${name}: ${pages.length} searchable pages, ${native ? 'native fonts, ' : ''}ordered content, unchanged canvas`);
  return pages;
}

try {
  await page.setViewport({ width: 1700, height: 1100 });
  await page.goto(base, { waitUntil: 'networkidle0' });
  if (suite !== 'large') await seed();
  if (suite === 'all' || suite === 'defaults') {
    const expected = ['आदिः', 'तालिका', 'समूहः', 'अन्तिमः', 'पञ्चमी'];
    for (const fallback of [false, true]) {
      const pages = await exportPages({ name: fallback ? 'defaults-image' : 'defaults-native', fallback,
        fit: 'content', margin: 2, paper: 'a4', expected, batches: fallback ? [] : [5] });
      assert.ok(Math.abs(pages[0].width - 841.89) < .1 && pages[0].height < 595,
        'The wide first object uses the A4 landscape width and trims unused height');
      assert.ok(Math.abs(pages.at(-1).height - 841.89) < .1 && pages.at(-1).width < 595,
        'The tall last object uses the A4 portrait height and trims unused width');
    }
  }
  if (suite === 'all' || suite === 'arrangement') {
  const twoGroups = [['आदिः', 'तालिका'], ['समूहः', 'अन्तिमः'], ['पञ्चमी']];
  const threeGroups = [['आदिः', 'तालिका', 'समूहः'], ['अन्तिमः', 'पञ्चमी']];
  await exportPages({ name: 'arrangement-native-horizontal-two', arrangement: 'side-by-side', objectsPerPage: 2,
    verifyDefaults: true, expected: twoGroups, batches: [5] });
  await exportPages({ name: 'arrangement-native-vertical-three', arrangement: 'stacked', objectsPerPage: 3,
    fit: 'content', expected: threeGroups });
  await exportPages({ name: 'arrangement-image-horizontal-three', arrangement: 'side-by-side', objectsPerPage: 3,
    fallback: true, paper: 'a4', expected: threeGroups });
  await exportPages({ name: 'arrangement-image-vertical-two', arrangement: 'stacked', objectsPerPage: 2,
    fallback: true, expected: twoGroups });
  await exportPages({ name: 'arrangement-grid-partial-three', arrangement: 'grid', columns: 2, objectsPerPage: 3,
    verifyDefaults: true, fit: 'content', expected: threeGroups });
  await seed(false, true);
  const sixObjects = [['आदिः', 'तालिका', 'समूहः', 'अन्तिमः', 'पञ्चमी', 'षष्ठः']];
  for (const fallback of [false, true]) for (const columns of [3, 2]) {
    await exportPages({ name: `arrangement-${fallback ? 'image' : 'native'}-grid-six-across-${columns}`,
      arrangement: 'grid', columns, objectsPerPage: 6, fallback, expected: sixObjects, batches: !fallback && columns === 3 ? [6] : [] });
  }
  }
  if (suite === 'all') {
  await seed();
  await exportPages({ name: 'objects-one-per-page', verifyDefaults: true, expected: ['आदिः', 'तालिका', 'समूहः', 'अन्तिमः', 'पञ्चमी'], batches: [5] });
  await exportPages({ name: 'objects-two-per-page', objectsPerPage: 2, paper: 'a4', expected: [['आदिः', 'तालिका'], ['समूहः', 'अन्तिमः'], ['पञ्चमी']], batches: [5] });
  await exportPages({ name: 'objects-three-down', objectsPerPage: 3, order: 'top-to-bottom', expected: [['आदिः', 'समूहः', 'पञ्चमी'], ['तालिका', 'अन्तिमः']] });
  await exportPages({ name: 'objects-two-reversed', objectsPerPage: 2, reverse: true, expected: [['पञ्चमी', 'अन्तिमः'], ['समूहः', 'तालिका'], ['आदिः']] });
  await exportPages({ name: 'objects-eight-per-page', objectsPerPage: 8, expected: [['आदिः', 'तालिका', 'समूहः', 'अन्तिमः', 'पञ्चमी']] });
  await exportPages({ name: 'objects-two-image', objectsPerPage: 2, fallback: true, expected: [['आदिः', 'तालिका'], ['समूहः', 'अन्तिमः'], ['पञ्चमी']] });
  const contentNative = await exportPages({ name: 'objects-two-content', objectsPerPage: 2, fit: 'content', expected: [['आदिः', 'तालिका'], ['समूहः', 'अन्तिमः'], ['पञ्चमी']] });
  const contentImage = await exportPages({ name: 'objects-two-content-image', objectsPerPage: 2, fit: 'content', fallback: true, expected: [['आदिः', 'तालिका'], ['समूहः', 'अन्तिमः'], ['पञ्चमी']] });
  contentNative.forEach((sheet, index) => {
    assert.ok(Math.abs(sheet.width - contentImage[index].width) < 1 && Math.abs(sheet.height - contentImage[index].height) < 1,
      'Native and image paths use the same grouped content-fit geometry');
  });
  await page.$eval('[data-id="first"]', element => element.click());
  // Selection changes the computed corner styling of this shape.
  await exportPages({ name: 'objects-selection', scope: 'Selection', expected: ['आदिः'], batches: [1] });
  await exportPages({ name: 'selection-content-zero', scope: 'Selection', fit: 'content', expected: ['आदिः'] });
  await exportPages({ name: 'selection-content-margin', scope: 'Selection', fit: 'content', margin: 12, expected: ['आदिः'] });
  await seed(true);
  const forward = await exportPages({ name: 'folds-forward', mode: 'folds', expected: ['प्रथमवर्गः', 'द्वितीयवर्गः'] });
  const reversed = await exportPages({ name: 'folds-reverse', mode: 'folds', reverse: true, expected: ['द्वितीयवर्गः', 'प्रथमवर्गः'] });
  assert.deepEqual(reversed.map(page => page.text), forward.map(page => page.text).reverse(), 'Reverse preserves each fold and changes only page order');
  }
  if (suite === 'all' || suite === 'large') await checkLargeBoard();
  assert.deepEqual(errors, [], 'No uncaught application errors');
  console.log(`PASS ${reports.length} actual PDF exports (${suite}) covering arrangements, object geometry, page fit, Sanskrit, and links`);
} catch (error) {
  await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  console.error((await page.evaluate(() => document.body.innerText).catch(() => '')).slice(-5000));
  throw error;
} finally {
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ suite, reports, renderRequests, errors }, null, 2));
  await browser.close();
}
