// Only disposable guest fixtures. Copies use the editor's actual clipboard
// serializer; pasted HTML is not rewritten by this test.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3106';
const browser = await puppeteer.launch({ executablePath: process.env.BOARD_TEST_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 30000 });
const page = await browser.newPage();
page.setDefaultTimeout(15000);
const results = [], errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.setRequestInterception(true);
page.on('request', request => {
  const url = new URL(request.url());
  if (['data:', 'blob:'].includes(url.protocol) || url.origin === new URL(base).origin) void request.continue();
  else void request.abort('blockedbyclient');
});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const source = 'इ महे';
const destination = 'ते';
const cases = [
  { id: 'copied-field-replaces-repeat', copy: 'field', point: 'all', expected: source },
  { id: 'copied-plus-and-field', copy: 'plus', point: 'all', expected: ` + ${source}` },
  { id: 'copied-field-at-field-end', copy: 'field', point: 'end', expected: destination + source },
  { id: 'plain-multiline-replaces-repeat', point: 'all', plain: 'इ\nमहे', html: '<p>इ</p><p>महे</p>', expected: 'इ\nमहे' },
  { id: 'copied-field-before-bracket', copy: 'field', point: 'bracket', expected: destination, authored: true },
];
const host = kind => kind === 'shape' ? '[data-id="object"]' : '[data-id="object"] [data-cell-row="row"][data-cell-column="col"]';

async function seed(kind, suffix) {
  const boardId = `guest-field-copy-${kind}-${suffix}`;
  await page.evaluate(async ({ boardId, kind, source, destination }) => {
    const template = { id: 'paste-derivation', name: 'Derivation paste', rows: [{ id: 'r', indent: 0, fields: [{ id: 'parts', label: 'Derivation', kind: 'multipart', parts: [
      { id: 'dhatu', label: 'Dhatu', kind: 'text', bold: true },
      { id: 'plus', label: 'Plus', kind: 'constant', constantText: ' + ', constantAlways: true },
      { id: 'pratyaya', label: 'Pratyaya', kind: 'text', color: '#166534' },
      { id: 'open', label: 'Open bracket', kind: 'constant', constantText: ' [ ', constantAlways: true },
      { id: 'sutra', label: 'Sutra', kind: 'sutra', color: '#1d4ed8' },
      { id: 'close', label: 'Close bracket', kind: 'constant', constantText: ' ]', constantAlways: true },
    ] }] }], style: { fillColor: '', borderColor: '', textColor: '#111111', fontFamily: 'Noto Serif Devanagari', fontSize: 24, lineSpacing: 1.5, width: 760 } };
    const sections = [{ id: 'one', values: { dhatu: { text: 'भू' }, pratyaya: { text: source }, sutra: { text: 'भूवादयो धातवः १.३.१', href: 'https://ashtadhyayi.com/sutraani/1/3/1' } }, extraRows: [], rowRepeats: [
      { id: 'rep', rowId: 'r', newLine: true, values: { dhatu: { text: 'खा खाद्' }, pratyaya: { text: destination }, sutra: { text: 'कर्तरि शप् ३.१.६८', href: 'https://ashtadhyayi.com/sutraani/3/1/68' } } },
      { id: 'other', rowId: 'r', newLine: true, values: { dhatu: { text: 'पठ् पठ' }, pratyaya: { text: 'ति' }, sutra: { text: 'तिप्तस्झि ३.४.७८', href: 'https://ashtadhyayi.com/sutraani/3/4/78' } } },
    ] }];
    const data = kind === 'shape' ? { text: 'Derivation', shapeType: 'rectangle', fillColor: '#ffffff', autoSizeMode: 'height-only', cardTemplateId: template.id, cardTemplateSnapshot: template, cardSections: sections }
      : { text: 'Derivation', fillColor: '#ffffff', textColor: '#111111', fontSize: 24, table: { columns: [{ id: 'col', name: 'Derivation', width: 760 }], rows: [{ id: 'row', cells: [''], templates: { col: { template, sections, independent: true } } }] } };
    const request = indexedDB.open('manojalam-guest-boards', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.objectStore('boards').put({ id: boardId, title: 'Template field clipboard regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes: [{ id: 'object', type: kind, position: { x: 70, y: 100 }, style: { width: 760, height: 420 }, data }], edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 } } }); }); db.close();
  }, { boardId, kind, source, destination });
  await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: 'networkidle0' });
  await page.$eval('[data-id="object"]', element => element.click());
  if (kind === 'table') await page.$eval(`${host(kind)} [data-row]`, element => element.focus());
  await page.$eval(`${host(kind)} ${kind === 'shape' ? '.tiptap' : '[data-row]'}`, element => element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })));
  await page.waitForSelector(`${host(kind)} [contenteditable="true"]`);
  await pause(350);
  return boardId;
}

async function select(kind, repeat, point) {
  const expected = await page.evaluate(({ selector, repeat, point }) => {
    const dom = document.querySelector(`${selector} [contenteditable="true"]`); dom.focus();
    const field = id => [...dom.querySelectorAll('[data-field-instance]')].find(element => element.dataset.fieldInstance === JSON.stringify(['one', repeat, id]) && !element.parentElement.closest('[data-field-instance]'));
    const ends = element => { const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode); return [nodes[0], nodes.at(-1)]; };
    const [first, last] = ends(field(point === 'bracket' ? 'open' : point === 'plus' ? 'plus' : 'pratyaya'));
    const range = document.createRange();
    if (point === 'end') { range.setStart(last, last.length); range.collapse(true); }
    else if (point === 'bracket') { range.setStart(first, Math.max(0, first.textContent.indexOf('['))); range.collapse(true); }
    else { range.setStart(first, 0); const end = point === 'plus' ? ends(field('pratyaya'))[1] : last; range.setEnd(end, end.length); }
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); document.dispatchEvent(new Event('selectionchange'));
    return { from: dom.editor.view.posAtDOM(range.startContainer, range.startOffset), to: dom.editor.view.posAtDOM(range.endContainer, range.endOffset) };
  }, { selector: host(kind), repeat, point });
  await page.waitForFunction(({ selector, expected }) => {
    const selection = document.querySelector(`${selector} .tiptap`).editor.state.selection;
    return selection.from === expected.from && selection.to === expected.to;
  }, {}, { selector: host(kind), expected });
  await pause(80);
}

async function snapshot(kind) {
  return page.$eval(`${host(kind)} .tiptap`, dom => {
    const editor = dom.editor, selection = editor.state.selection;
    return { text: dom.textContent, html: editor.getHTML(), selection: { from: selection.from, to: selection.to, storedMarks: editor.state.storedMarks?.map(mark => mark.toJSON()), marks: selection.$from.marks().map(mark => mark.toJSON()) }, fields: [...dom.querySelectorAll('[data-field-instance]')].filter(element => !element.parentElement.closest('[data-field-instance]')).map(element => ({ identity: JSON.parse(element.dataset.fieldInstance), text: element.textContent })) };
  });
}

async function savedSections(boardId, kind) {
  return page.evaluate(async ({ boardId, kind }) => {
    const request = indexedDB.open('manojalam-guest-boards', 1);
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const board = await new Promise((resolve, reject) => { const request = db.transaction('boards').objectStore('boards').get(boardId); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close();
    const data = board.content.nodes.find(node => node.id === 'object').data;
    return kind === 'shape' ? data.cardSections : data.table.rows[0].templates.col.sections;
  }, { boardId, kind });
}

async function run(kind, test) {
  console.log(`CHECK ${kind}: ${test.id}`);
  const boardId = await seed(kind, test.id);
  let clipboard = { plain: test.plain, html: test.html };
  if (test.copy) {
    await select(kind, '', test.copy === 'plus' ? 'plus' : 'all');
    clipboard = await page.$eval(`${host(kind)} [contenteditable="true"]`, editor => {
      // The canvas and sidebar can finish focusing after a table opens. Ensure
      // the browser selection matches the already-verified editor range before
      // the capturing whole-object copy handler inspects it.
      editor.editor.view.focus();
      const transfer = new DataTransfer();
      editor.dispatchEvent(new ClipboardEvent('copy', { clipboardData: transfer, bubbles: true, cancelable: true }));
      return { plain: transfer.getData('text/plain'), html: transfer.getData('text/html'), types: [...transfer.types], selectedText: getSelection()?.toString() };
    });
    assert.ok(clipboard.html.includes('data-field-instance'), 'Real editor copy supplies field identity');
    assert.equal(clipboard.plain, test.copy === 'plus' ? ` + ${source}` : source, 'Copy uses exactly the selected source field');
  }
  await select(kind, 'rep', test.point);
  const before = await snapshot(kind);
  await page.evaluate(({ selector, clipboard }) => {
    const transfer = new DataTransfer(); transfer.setData('text/plain', clipboard.plain); transfer.setData('text/html', clipboard.html);
    document.querySelector(`${selector} [contenteditable="true"]`).dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
  }, { selector: host(kind), clipboard });
  await pause(300);
  const after = await snapshot(kind);
  await page.locator('button[role="tab"]::-p-text(Template)').click();
  await page.waitForSelector('details[aria-label="Row 1 repeat 1"]');
  await page.$eval('details[aria-label="Row 1 repeat 1"]', element => { element.open = true; });
  const panel = await page.$eval('#card-field-pratyaya-rep', element => element.innerText.replace(/\n\n+/g, '\n').trim());
  await pause(2300);
  const sections = await savedSections(boardId, kind), failures = [];
  const check = (actual, expected, label) => { try { assert.deepEqual(actual, expected, label); } catch (error) { failures.push(error.message); } };
  const target = sections[0].rowRepeats.find(row => row.id === 'rep');
  check(sections[0].values.pratyaya.text, source, 'Copying never changes the source field');
  check(target.values.pratyaya.text, test.expected, 'Destination Pratyaya receives only its pasted text');
  check(panel.replace(/\r/g, ''), test.expected.trim(), 'Sidebar shows the destination value');
  check(target.values.dhatu.text, 'खा खाद्', 'Destination Dhatu is preserved');
  check(target.values.sutra.text, 'कर्तरि शप् ३.१.६८', 'Destination Sutra is preserved');
  check(target.values.sutra.href, 'https://ashtadhyayi.com/sutraani/3/1/68', 'Sutra link remains attached');
  check(sections[0].rowRepeats.find(row => row.id === 'other').values.pratyaya.text, 'ति', 'Other repeat remains unchanged');
  check(after.text.match(/\[/g)?.length, 3, 'Each derivation retains one opening bracket');
  check(after.text.match(/\]/g)?.length, 3, 'Each derivation retains one closing bracket');
  if (test.copy) check(after.fields.filter(field => JSON.stringify(field.identity) === JSON.stringify(['one', '', 'pratyaya'])).map(field => field.text).join(''), source,
    'Pasted fragments do not retain source field identity');
  let afterSidebar, finalSections;
  if (!failures.length) {
    const field = '#card-field-pratyaya-rep';
    await page.focus(field);
    await page.$eval(field, element => {
      const range = document.createRange(); range.selectNodeContents(element);
      const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    });
    await pause(100); await page.keyboard.type('सिद्धम्', { delay: 10 }); await pause(2500);
    afterSidebar = await snapshot(kind); finalSections = await savedSections(boardId, kind);
    check(finalSections[0].values.pratyaya.text, source, 'Later destination edit leaves the source unchanged');
    check(finalSections[0].rowRepeats.find(row => row.id === 'rep').values.pratyaya.text, 'सिद्धम्', 'Sidebar replaces the entire destination field');
    check(afterSidebar.fields.filter(field => JSON.stringify(field.identity) === JSON.stringify(['one', 'rep', 'pratyaya'])).map(field => field.text).join(''), 'सिद्धम्', 'Object reflects the replacement without a stranded pasted suffix');
    check(afterSidebar.text.match(/\[/g)?.length, 3, 'Sidebar edit preserves opening brackets');
    check(afterSidebar.text.match(/\]/g)?.length, 3, 'Sidebar edit preserves closing brackets');
    check(afterSidebar.text.split(source).length - 1, test.authored ? 2 : 1, 'Pasted content is neither duplicated nor left behind by field edits');
    await page.reload({ waitUntil: 'networkidle0' });
    const reloaded = await savedSections(boardId, kind);
    check(reloaded[0].rowRepeats.find(row => row.id === 'rep').values.pratyaya.text, 'सिद्धम्', 'Destination survives save/reload');
    check(reloaded[0].values.pratyaya.text, source, 'Source survives save/reload unchanged');
  }
  results.push({ kind, id: test.id, clipboard, before, after, panel, sections, afterSidebar, finalSections, failures });
  if (failures.length) console.log(JSON.stringify({ kind, id: test.id, source: sections[0].values.pratyaya, target: target.values.pratyaya, panel, failures }));
  else console.log(`PASS ${kind}: ${test.id}`);
}

try {
  await fs.mkdir('.tmp', { recursive: true });
  await page.setViewport({ width: 1600, height: 1100 }); await page.goto(base);
  for (const kind of (process.env.TEMPLATE_SMOKE_KIND ? [process.env.TEMPLATE_SMOKE_KIND] : ['shape', 'table'])) {
    for (const test of cases.filter(test => !process.env.TEMPLATE_SMOKE_CASE || test.id.includes(process.env.TEMPLATE_SMOKE_CASE))) await run(kind, test);
  }
  assert.deepEqual(errors, []);
  assert.ok(results.every(result => !result.failures.length), 'All clipboard cases preserve field ownership and visible content');
} catch (error) {
  await page.screenshot({ path: '.tmp/template-field-copy-paste-failure.png' }).catch(() => {});
  throw error;
} finally {
  await fs.writeFile(`.tmp/template-field-copy-paste-${process.env.TEMPLATE_SMOKE_TAG ?? 'results'}.json`, JSON.stringify({ results, errors }, null, 2));
  await browser.close();
}
