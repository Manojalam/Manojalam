// Disposable guest fixture. Both Shobhika weights come from real HTTP requests.
// Optional fault injection exercises bounded font retry and exact-font proxying.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import ts from 'typescript';
import puppeteer from 'puppeteer-core';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3106';
const executablePath = process.env.BOARD_TEST_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const largeObjects = process.env.BOARD_TEST_LARGE_OBJECTS === '1';
const tableRows = Math.max(1, Number(process.env.BOARD_TEST_TABLE_ROWS ?? 12));
const expectSizeError = process.env.EXPECT_SIZE_ERROR === '1';
const combinedRequest = process.env.BOARD_TEST_COMBINED_REQUEST === '1';
const fault = process.env.BOARD_TEST_FONT_FAULT ?? '';
assert.ok(['', 'first-fail', 'direct-fail', 'all-fail'].includes(fault), 'Choose a supported font fault');
const output = path.resolve('tmp/pdfs', `shobhika-http-smoke${largeObjects ? `-tables-${tableRows}` : fault ? `-${fault}` : ''}`);
const runtime = path.join(output, 'runtime');
fs.mkdirSync(runtime, { recursive: true });
process.env.PDF_CHROMIUM_EXECUTABLE_PATH ??= executablePath;
for (const name of ['pdf-source-text', 'server-pdf']) {
  const source = fs.readFileSync(`src/lib/export/${name}.ts`, 'utf8').replaceAll('"./pdf-source-text"', '"./pdf-source-text.mjs"');
  fs.writeFileSync(path.join(runtime, `${name}.mjs`), ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText);
}
const { renderBoardPdf } = await import(pathToFileURL(path.join(runtime, 'server-pdf.mjs')));
const browser = await puppeteer.launch({ executablePath, headless: true, protocolTimeout: 120_000 });
const page = await browser.newPage();
page.setDefaultTimeout(30_000);
await page.setCacheEnabled(false);
const fontResponses = [], fontReads = [], reports = [], errors = [], pdfRequests = [], proxyRequests = [];
let fontDirectAttempts = 0;
let currentName = 'setup', nativeRequests = 0;
page.on('pageerror', error => errors.push(error.message));
page.on('response', response => {
  const url = new URL(response.url());
  if (url.origin !== new URL(base).origin || !/^\/fonts\/shobhika\/Shobhika-(Regular|Bold)\.otf$/.test(url.pathname)) return;
  const phase = currentName;
  fontReads.push((async () => {
    assert.equal(response.status(), 200, `The real font endpoint serves ${url.pathname}`);
    let body;
    try { body = await response.buffer(); }
    catch (error) {
      // Image export destroys its temporary iframe before CDP can always read
      // a completed response; earlier app/export requests prove the bytes.
      if (String(error).includes('Network.getResponseBody')) return;
      throw error;
    }
    const bytes = Buffer.from(body);
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'OTTO', 'HTTP response contains actual OpenType font bytes');
    assert.ok(bytes.length > 100_000, 'The font body is complete');
    fontResponses.push({ name: path.basename(url.pathname), resourceType: response.request().resourceType(), phase,
      status: response.status(), servedMime: response.headers()['content-type'], byteLength: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex') });
  })().catch(error => { errors.push(error.message); }));
});
await page.setRequestInterception(true);
page.on('request', request => {
  void (async () => {
    const url = new URL(request.url());
    if (url.origin === new URL(base).origin && url.pathname === '/api/export-asset' && fault) {
      const requested = JSON.parse(request.postData());
      assert.equal(requested.kind, 'font');
      assert.equal(new URL(requested.url).origin, new URL(base).origin);
      assert.match(new URL(requested.url).pathname, /^\/fonts\/shobhika\/Shobhika-(Regular|Bold)\.otf$/);
      proxyRequests.push(requested);
      if (fault === 'all-fail') {
        await request.respond({ status: 502, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic font proxy unavailable' }) });
      } else {
        // Local-only test bridge: production SSRF policy intentionally refuses
        // localhost, so return the exact HTTP font from this disposable server.
        const response = await fetch(requested.url);
        const bytes = Buffer.from(await response.arrayBuffer());
        assert.equal(response.status, 200);
        assert.equal(bytes.subarray(0, 4).toString('ascii'), 'OTTO');
        const original = fontResponses.find(font => font.name === path.basename(new URL(requested.url).pathname));
        assert.equal(createHash('sha256').update(bytes).digest('hex'), original?.sha256, 'Proxy preserves the exact loaded font');
        await request.respond({ status: response.status, contentType: response.headers.get('content-type'), body: bytes });
      }
      return;
    }
    if (url.origin === new URL(base).origin && /^\/fonts\/shobhika\/Shobhika-(Regular|Bold)\.otf$/.test(url.pathname)) {
      if (fault && currentName !== 'setup' && url.pathname.endsWith('Regular.otf') && ['fetch', 'xhr'].includes(request.resourceType())) {
        fontDirectAttempts++;
        if (fault !== 'first-fail' || fontDirectAttempts === 1) { await request.abort('failed'); return; }
      }
      await request.continue();
    } else if (url.origin === new URL(base).origin || ['data:', 'blob:'].includes(url.protocol)) await request.continue();
    else await request.abort('blockedbyclient');
  })().catch(async error => { errors.push(error.message); await request.abort().catch(() => {}); });
});
await page.exposeFunction('__renderShobhikaPdf', async zipped => {
  nativeRequests++;
  const html = gunzipSync(Buffer.from(zipped)).toString('utf8');
  const sheets = html.match(/<section\b[^>]*\bdata-board-print-page="\d+"/g)?.length ?? 0;
  const fontFaces = html.match(/@font-face\s*\{[^}]*\bShobhika\b[^}]*\}/gi) ?? [];
  pdfRequests.push({ phase: currentName, sheets, fontFaces: fontFaces.length, rawBytes: Buffer.byteLength(html), gzipBytes: zipped.length });
  fs.writeFileSync(path.join(output, `${currentName}-${nativeRequests}.html`), html);
  return Array.from(await renderBoardPdf(html));
});
await page.evaluateOnNewDocument(() => {
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (new URL(url, location.href).pathname !== '/api/export-pdf') return originalFetch(input, init);
    const body = input instanceof Request && !init?.body ? await input.arrayBuffer() : await new Response(init?.body).arrayBuffer();
    const bytes = await window.__renderShobhikaPdf(Array.from(new Uint8Array(body)));
    return new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'application/pdf' } });
  };
  const originalClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download.toLowerCase().endsWith('.pdf')) {
      window.__downloadedPdf = originalFetch(this.href).then(response => response.arrayBuffer()).then(buffer => Array.from(new Uint8Array(buffer)));
    } else originalClick.call(this);
  };
});
const phrases = largeObjects ? ['प्रथमा तालिका', 'द्वितीया तालिका', 'तृतीया तालिका', 'चतुर्थी तालिका', 'पञ्चमी तालिका']
  : ['भूवादयो धातवः १.३.१', 'उपदेशेऽजनुनासिक इत् १.३.२'];
const links = phrases.map((_, index) => `https://ashtadhyayi.com/sutraani/1/3/${index + 1}`);
const geometry = () => page.$$eval('.react-flow__node', nodes => nodes.map(node => [node.dataset.id, node.style.transform, node.style.width, node.style.height]));

async function seed() {
  await page.goto(base, { waitUntil: 'networkidle0' });
  await page.evaluate(async ({ phrases, links, largeObjects, tableRows }) => {
    const id = 'guest-shobhika-http-pdf';
    const nodes = phrases.map((text, index) => largeObjects ? ({
      id: `weight-${index}`, type: 'table', position: { x: index * 700, y: 80 }, style: { width: 620, height: 900 }, data: {
        text, fontFamily: 'Shobhika, serif', fontSize: 22, textColor: '#111827', fillColor: '#fef3c7', fillOpacity: 1,
        table: { columns: [{ id: 'sutra', name: text, width: 310 }, { id: 'meaning', name: 'अर्थः', width: 310 }],
          rows: Array.from({ length: tableRows }, (_, row) => ({ id: `row-${row}`, cells: ['भूवादयो धातवः', 'क्षत्रियः ज्ञानम्'],
            richCells: { sutra: `<p><a href="${links[index]}">भूवादयो धातवः</a></p>`, meaning: '<p><strong>क्षत्रियः ज्ञानम्</strong></p>' } })) },
      },
    }) : ({
      id: `weight-${index}`, type: 'shape', position: { x: 80, y: 80 + index * 250 }, style: { width: 620, height: 180 }, data: {
        text, richText: `<p><a href="${links[index]}">${text}</a></p><p>क्षत्रियः ज्ञानम्</p>`,
        shapeType: 'rectangle', fontFamily: 'Shobhika, serif', fontSize: 32, fontWeight: index ? 'bold' : 'normal',
        fillColor: index ? '#dcfce7' : '#dbeafe', fillOpacity: 1, textColor: '#111827', borderColor: '#475569', borderWidth: 2, autoSizeMode: 'fixed',
      },
    }));
    const request = indexedDB.open('manojalam-guest-boards', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore('boards').put({ id, title: 'Shobhika HTTP regression', storageMode: 'local', accessRole: 'owner',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        content: { nodes, edges: [], settings: {}, viewport: { x: 20, y: 20, zoom: largeObjects ? .3 : 1 } } });
    }); db.close();
  }, { phrases, links, largeObjects, tableRows });
  await page.goto(`${base}/app/boards/guest-shobhika-http-pdf`, { waitUntil: 'networkidle0' });
  await page.waitForSelector(`[data-id="weight-${phrases.length - 1}"]`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const weight of [400, 700]) if (!document.fonts.check(`${weight} 32px Shobhika`, 'भूवादयो धातवः')) throw new Error(`Shobhika ${weight} failed to load`);
  });
  await Promise.all(fontReads);
  for (const weight of ['Regular', 'Bold']) assert.ok(fontResponses.some(response => response.name === `Shobhika-${weight}.otf`), `The page loaded Shobhika ${weight} over HTTP`);
}

async function exportPdf(mode, fallback = false) {
  currentName = `${fallback ? 'image' : 'native'}-${mode}`;
  console.log(`CHECK ${currentName} with actual HTTP fonts${fault ? `; fault=${fault}` : ''}`);
  const before = await geometry(), nativeBefore = nativeRequests, fontsBefore = fontResponses.length;
  await page.evaluate(() => { window.__downloadedPdf = null; });
  await page.locator('button::-p-text(Export)').click();
  await page.locator('[role="menuitem"]::-p-text(Visual board or selection)').click();
  await page.locator('[aria-label="Export file format"] button::-p-text(PDF)').click();
  await page.locator('[aria-label="Export content scope"] button::-p-text(Whole board)').click();
  await page.select('[aria-label="PDF pages"]', mode);
  if (largeObjects) await page.select('[aria-label="PDF page fit"]', 'paper');
  if (fallback) await page.locator('label::-p-text(Use image-based PDF fallback)').click();
  await page.$eval('[role="dialog"]', dialog => {
    const buttons = Array.from(dialog.querySelectorAll('button')).filter(button => /^Export\s/.test(button.textContent.trim()) && !button.disabled);
    if (buttons.length !== 1) throw new Error('Expected one enabled export action');
    buttons[0].click();
  });
  if (expectSizeError || fault === 'all-fail') {
    await page.waitForFunction(size => size ? /too large/i.test(document.body.innerText)
      : /font/i.test(document.body.innerText) && document.body.innerText.includes('Shobhika-Regular.otf'), { timeout: 120_000 }, expectSizeError);
    assert.equal(await page.evaluate(() => window.__downloadedPdf), null);
    assert.equal(nativeRequests, nativeBefore, 'Rejected font never reaches the PDF renderer');
    const toast = await page.$$eval('[data-sonner-toast]', rows => rows.map(row => row.textContent));
    if (fault === 'all-fail') { assert.equal(fontDirectAttempts, 2); assert.equal(proxyRequests.length, 1); assert.match(toast.join(' '), /Direct request:.*Proxy request:.*Synthetic font proxy unavailable/); }
    reports.push({ name: currentName, expectedFontError: fault === 'all-fail', expectedSizeError: expectSizeError, toast });
    await page.screenshot({ path: path.join(output, 'baseline-font-error.png') });
    console.log(`PASS: expected ${expectSizeError ? 'combined-size' : 'font'} failure stops before native rendering`);
    return;
  }
  await page.waitForFunction(() => !!window.__downloadedPdf, { timeout: 120_000 });
  const bytes = new Uint8Array(await page.evaluate(() => window.__downloadedPdf));
  await Promise.all(fontReads);
  fs.writeFileSync(path.join(output, `${currentName}.pdf`), bytes);
  const requests = pdfRequests.slice(nativeBefore);
  if (fallback) assert.equal(requests.length, 0, 'Image export stays local');
  else if (mode === 'whole') assert.equal(requests.length, 1, 'Whole-board rendering makes one request');
  else {
    assert.ok(requests.every(request => request.sheets >= 1 && request.sheets <= 6), 'Each batch has one to six object sheets');
    assert.equal(requests.reduce((count, request) => count + request.sheets, 0), phrases.length, 'Each object renders exactly once');
    assert.ok(requests.every(request => request.rawBytes <= 40_000_000 && request.gzipBytes <= 4_000_000),
      'Every batch stays within production limits');
    // The five 28-row tables previously exceeded 40 MB with all inherited
    // variables duplicated. The compact snapshots now fit in a single job.
    if (!largeObjects || combinedRequest || tableRows <= 28) assert.equal(requests.length, 1, 'Share one print job when the pages fit');
    for (const request of requests) if (request.sheets > 1) {
      assert.equal(request.fontFaces, 2, 'A batch embeds each Shobhika weight only once');
    }
  }
  let fontNames = [];
  if (!fallback) {
    const structure = await PDFDocument.load(bytes);
    fontNames = structure.context.enumerateIndirectObjects().map(([, value]) => value instanceof PDFDict
      ? (value.get(PDFName.of('BaseFont')) ?? value.get(PDFName.of('FontName')))?.toString() ?? '' : '').filter(Boolean);
    for (const weight of ['Regular', 'Bold']) assert.ok(fontNames.some(name => name.includes(`Shobhika-${weight}`)), `Visible ${weight} text retains its actual embedded Shobhika font`);
  }
  const task = getDocument({ data: new Uint8Array(bytes), standardFontDataUrl: `${path.resolve('node_modules/pdfjs-dist/standard_fonts').replaceAll('\\', '/')}/` });
  const pages = [];
  try {
    const pdf = await task.promise;
    assert.equal(pdf.numPages, mode === 'objects' ? phrases.length : 1);
    for (let index = 1; index <= pdf.numPages; index++) {
      const sheet = await pdf.getPage(index);
      if (largeObjects) {
        const dimensions = [sheet.view[2] - sheet.view[0], sheet.view[3] - sheet.view[1]].sort((a, b) => a - b);
        assert.ok(Math.abs(dimensions[0] - 595.28) < 1 && Math.abs(dimensions[1] - 841.89) < 1, 'Each table fits one A4 page');
      }
      const text = (await sheet.getTextContent()).items.map(item => 'str' in item ? item.str + (item.hasEOL ? ' ' : '') : '').join('').replace(/\s+/g, ' ').trim();
      const annotations = (await sheet.getAnnotations()).filter(item => item.url).map(item => item.url);
      const expected = mode === 'objects' ? [index - 1] : [0, 1];
      for (const target of expected) { assert.ok(text.includes(phrases[target]), text); assert.ok(annotations.includes(links[target])); }
      if (mode === 'objects') {
        assert.deepEqual([...new Set(annotations)], [links[index - 1]], 'Each sheet contains only its own object link');
        assert.deepEqual(phrases.filter(phrase => text.includes(phrase)), [phrases[index - 1]], 'Each sheet contains only its own heading');
      }
      assert.equal(text.match(/क्षत्रियः ज्ञानम्/g)?.length, expected.length * (largeObjects ? tableRows : 1), 'Original Sanskrit appears once per source row');
      pages.push({ text, links: annotations });
    }
  } finally { await task.destroy(); }
  if (mode === 'whole' && !fallback) for (const weight of ['Regular', 'Bold']) {
    assert.ok(fontResponses.slice(fontsBefore).some(response => response.name === `Shobhika-${weight}.otf`
      && ['fetch', 'xhr'].includes(response.resourceType)) || proxyRequests.some(request => request.url.endsWith(`Shobhika-${weight}.otf`)),
    `Export fetched ${weight} from HTTP rather than bypassing asset validation`);
  }
  assert.deepEqual(await geometry(), before, 'Export leaves the board unchanged');
  reports.push({ name: currentName, pages, fontNames, byteLength: bytes.length });
  if (fault === 'first-fail') { assert.equal(fontDirectAttempts, 2); assert.equal(proxyRequests.length, 0); }
  if (fault === 'direct-fail') { assert.equal(fontDirectAttempts, 2); assert.equal(proxyRequests.length, 1); }
  if (await page.$('[role="dialog"]')) await page.locator('[role="dialog"] button::-p-text(Cancel)').click();
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
  console.log(`PASS ${currentName}: ${pages.length} searchable pages, both Shobhika weights, preserved links`);
}

try {
  await page.setViewport({ width: 1500, height: 1000 });
  await seed();
  await exportPdf(largeObjects ? 'objects' : 'whole');
  if (!largeObjects && !fault) { await exportPdf('objects'); await exportPdf('objects', true); }
  assert.deepEqual(errors, [], 'No uncaught browser or font request errors');
} catch (error) {
  await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  console.error((await page.evaluate(() => document.body.innerText).catch(() => '')).slice(-4000));
  throw error;
} finally {
  fs.writeFileSync(path.join(output, expectSizeError ? 'baseline-results.json' : 'results.json'), JSON.stringify({ fontResponses, pdfRequests, fontDirectAttempts, proxyRequests, reports, errors }, null, 2));
  await browser.close();
}
