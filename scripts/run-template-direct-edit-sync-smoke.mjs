// Disposable guest boards only. Start the app before running this script.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3106';
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage();
page.setDefaultTimeout(15000);
await page.setRequestInterception(true);
page.on('request', request => {
  const url = request.url();
  if (url.startsWith('data:') || url.startsWith('blob:') || new URL(url).origin === new URL(base).origin) void request.continue();
  else void request.abort('blockedbyclient');
});
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const results = [];
const initial = 'भवति पठति';
const cases = [
  { name: 'insert within field', start: 4, end: 4, text: ' च', expected: initial.slice(0, 4) + ' च' + initial.slice(4) },
  { name: 'replace selected field', start: 0, end: initial.length, text: 'गच्छति लिखति', expected: 'गच्छति लिखति' },
  { name: 'append at field boundary', start: initial.length, end: initial.length, text: ' च', expected: initial + ' च' },
  { name: 'clear field then retype', start: 0, end: initial.length, clearFirst: true, text: 'नवीनं वाक्यम्', expected: 'नवीनं वाक्यम्' },
  { name: 'paste rich text within field', start: 4, end: 4, text: 'नव', html: '<strong>नव</strong>', expected: initial.slice(0, 4) + 'नव' + initial.slice(4) },
  { name: 'paste rich text over field', start: 0, end: initial.length, text: 'पठति गच्छति', html: '<p><strong>पठति गच्छति</strong></p>', expected: 'पठति गच्छति' },
];

async function seed(kind, suffix) {
  const boardId = `guest-direct-template-sync-${kind}-${suffix}`;
  await page.evaluate(async ({ kind, boardId, initial }) => {
    const template = {
      id: 'sync-template', name: 'Direct editing synchronization',
      rows: [{ id: 'r', indent: 0, fields: [{ id: 'group', label: 'Parts', kind: 'multipart', color: '#166534', parts: [
        { id: 'answer', label: 'Answer', kind: 'text', color: '#166534', fontFamily: 'Noto Serif Devanagari', fontSize: 24, bold: true },
        { id: 'last', label: 'Source', kind: 'link', color: '#1d4ed8', fontFamily: 'serif', fontSize: 18, italic: true },
      ] }] }],
      style: { fillColor: '', borderColor: '', textColor: '#111111', fontFamily: '', fontSize: 22, lineSpacing: 1.5, width: 640 },
    };
    const source = { text: ' सूत्रम्', href: 'https://example.com/sutra' };
    const sections = [
      { id: 'one', values: { answer: { text: 'प्रथमं वाक्यम्' }, last: source }, extraRows: ['अतिरिक्तं वाक्यम्'], rowRepeats: [{ id: 'rep', rowId: 'r', newLine: true, values: { answer: { text: initial }, last: source } }] },
      { id: 'two', values: { answer: { text: 'द्वितीयं वाक्यम्' }, last: source }, extraRows: [] },
    ];
    const data = kind === 'shape' ? {
      text: initial, shapeType: 'rectangle', fillColor: '#ffffff', autoSizeMode: 'fixed',
      cardTemplateId: template.id, cardTemplateSnapshot: template, cardSections: sections,
    } : {
      text: initial, table: { columns: [{ id: 'col', name: 'Target' }], rows: [
        { id: 'other', cells: [''], templates: { col: { template, sections: [{ id: 'other-section', values: { answer: { text: 'अन्यस्य कोशस्य' } }, extraRows: [] }], independent: true } } },
        { id: 'blank', cells: ['Plain neighbour'] },
        { id: 'row', cells: [''], templates: { col: { template, sections, independent: true } } },
      ] },
    };
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('manojalam-guest-boards', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('boards', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      tx.objectStore('boards').put({ id: boardId, title: 'Direct template editing smoke', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: {
        nodes: [{ id: 'object', type: kind, position: { x: 60, y: 100 }, style: { width: 640, height: 450 }, data }], edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 },
      } });
    });
    db.close();
  }, { kind, boardId, initial });
  await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: 'networkidle0' });
  return boardId;
}

async function readBoard(boardId) {
  return page.evaluate(async id => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('manojalam-guest-boards', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const board = await new Promise((resolve, reject) => { const r = db.transaction('boards').objectStore('boards').get(id); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    db.close(); return board;
  }, boardId);
}

async function runCase(kind, test, index) {
  const boardId = await seed(kind, index);
  const host = kind === 'shape' ? '[data-id="object"]' : '[data-id="object"] [data-cell-row="row"]';
  if (kind === 'shape') await page.click(host);
  else {
    await page.focus(`${host} [data-row]`);
    await page.locator('button[role="tab"]::-p-text(Text)').click();
  }
  await page.waitForSelector(`${host} [contenteditable="true"]`);
  // Entering a table cell schedules its initial caret placement on the next
  // animation frame. Select the test range after that real UI focus settles.
  await new Promise(resolve => setTimeout(resolve, 350));
  const before = await readBoard(boardId);
  const expectedSelection = await page.evaluate(({ host, start, end }) => {
    const editor = document.querySelector(`${host} [contenteditable="true"]`);
    editor.focus();
    const key = JSON.stringify(['one', 'rep', 'answer']);
    const mark = Array.from(editor.querySelectorAll('[data-field-instance]')).find(el => el.dataset.fieldInstance === key && !el.parentElement.closest('[data-field-instance]'));
    if (!mark) throw new Error('Repeated Answer field was not rendered');
    const walker = document.createTreeWalker(mark, NodeFilter.SHOW_TEXT);
    const texts = []; while (walker.nextNode()) texts.push(walker.currentNode);
    const point = offset => { for (const text of texts) { if (offset <= text.length) return [text, offset]; offset -= text.length; } throw new Error('Text selection offset exceeds field'); };
    const range = document.createRange(); range.setStart(...point(start)); range.setEnd(...point(end));
    const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    return { from: editor.editor.view.posAtDOM(range.startContainer, range.startOffset), to: editor.editor.view.posAtDOM(range.endContainer, range.endOffset) };
  }, { host, start: test.start, end: test.end });
  await page.waitForFunction(({ host, expected }) => {
    const selection = document.querySelector(`${host} .tiptap`).editor.state.selection;
    return selection.from === expected.from && selection.to === expected.to;
  }, {}, { host, expected: expectedSelection });
  let afterClear;
  if (test.clearFirst && process.env.TEMPLATE_SMOKE_TRACE) await page.evaluate(host => {
    const editor = document.querySelector(`${host} .tiptap`).editor;
    const snapshot = () => ({ html: editor.getHTML(), from: editor.state.selection.from, to: editor.state.selection.to, marks: editor.state.storedMarks?.map(mark => mark.toJSON()) ?? null });
    window.__templateSmokeTrace = [{ kind: 'before deletion', ...snapshot() }];
    editor.on('transaction', ({ transaction }) => {
      const differences = [];
      const diff = (before, after, path = '') => {
        if (differences.length >= 20 || JSON.stringify(before) === JSON.stringify(after)) return;
        if (before && after && typeof before === 'object' && typeof after === 'object') {
          for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) diff(before[key], after[key], `${path}/${key}`);
        } else differences.push({ path, before, after });
      };
      if (transaction.getMeta('preventUpdate')) diff(transaction.before.toJSON(), transaction.doc.toJSON());
      if (window.__templateSmokeTrace.length < 60) window.__templateSmokeTrace.push({ kind: 'transaction', changed: transaction.docChanged, meta: Object.keys(transaction.meta), preventUpdate: transaction.getMeta('preventUpdate'), differences, steps: transaction.steps.map(step => step.toJSON()), ...snapshot() });
    });
  }, host);
  if (test.html) {
    await page.evaluate(({ host, html, text }) => {
      const data = new DataTransfer(); data.setData('text/html', html); data.setData('text/plain', text);
      document.querySelector(`${host} [contenteditable="true"]`).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, { host, html: test.html, text: test.text });
  } else {
    if (test.clearFirst) {
      await page.keyboard.press('Backspace');
      await new Promise(resolve => setTimeout(resolve, 200));
      afterClear = await page.evaluate(host => {
        const selection = window.getSelection();
        const anchor = selection?.anchorNode;
        return {
          html: document.querySelector(`${host} .tiptap`).innerHTML,
          anchorText: anchor?.textContent,
          anchorOffset: selection?.anchorOffset,
          field: (anchor?.nodeType === Node.ELEMENT_NODE ? anchor : anchor?.parentElement)?.closest('[data-field-instance]')?.getAttribute('data-field-instance'),
          trace: window.__templateSmokeTrace,
        };
      }, host);
    }
    await page.keyboard.type(test.text, { delay: 20 });
  }
  await new Promise(resolve => setTimeout(resolve, 250));
  const directHtml = await page.$eval(`${host} .tiptap`, element => element.innerHTML);
  await page.locator('button[role="tab"]::-p-text(Template)').click();
  await page.waitForSelector('select[aria-label="Section to fill"]');
  await page.select('select[aria-label="Section to fill"]', 'one');
  await page.evaluate(() => { const row = document.querySelector('details[aria-label="Row 1 repeat 1"]'); if (row) row.open = true; });
  const field = '#card-field-answer-rep';
  await page.waitForSelector(field);
  const panelText = await page.$eval(field, element => element.textContent);
  const reset = await page.$eval(field, element => [...element.closest('[data-template-input-field]').querySelectorAll('button')].some(button => button.textContent === 'Use template styling'));
  await new Promise(resolve => setTimeout(resolve, 2300));
  const saved = await readBoard(boardId);
  const content = board => kind === 'shape' ? board.content.nodes[0].data.cardSections : board.content.nodes[0].data.table.rows.find(row => row.id === 'row').templates.col.sections;
  const sections = content(saved);
  const value = sections[0].rowRepeats[0].values.answer;
  const failures = [];
  const check = (actual, expected, message) => { try { assert.deepEqual(actual, expected, message); } catch (error) { failures.push(error.message); } };
  const wordsAndLinks = values => Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { text: value.text, href: value.href }]));
  check(panelText, test.expected, 'Sidebar reflects the directly edited repeated field');
  check(value.text, test.expected, 'Saved repeated field reflects direct edit');
  check(reset, false, 'Inherited template defaults do not create a local styling override');
  check(wordsAndLinks(sections[0].values), wordsAndLinks(content(before)[0].values), 'Base row remains unchanged');
  check(wordsAndLinks(sections[1].values), wordsAndLinks(content(before)[1].values), 'Other section remains unchanged');
  check(wordsAndLinks({ last: sections[0].rowRepeats[0].values.last }), wordsAndLinks({ last: content(before)[0].rowRepeats[0].values.last }), 'Adjacent linked field remains unchanged');
  check(sections[0].extraRows, content(before)[0].extraRows, 'Extra text remains unchanged');
  if (kind === 'table') check(saved.content.nodes[0].data.table.rows.slice(0, 2), before.content.nodes[0].data.table.rows.slice(0, 2), 'Other table cells remain unchanged');
  let finalExpected = test.expected;
  if (!failures.length && test.name === 'insert within field') {
    await page.focus(field);
    await page.$eval(field, element => {
      const range = document.createRange(); range.selectNodeContents(element); range.collapse(false);
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    });
    await page.keyboard.type(' पुनः', { delay: 20 });
    finalExpected += ' पुनः';
    const waitForBoth = async expected => page.waitForFunction(({ host, field, expected }) => {
      const key = JSON.stringify(['one', 'rep', 'answer']);
      const text = Array.from(document.querySelectorAll(`${host} [data-field-instance]`)).filter(element => element.dataset.fieldInstance === key && !element.parentElement.closest('[data-field-instance]')).map(element => element.textContent).join('');
      return text === expected && document.querySelector(field)?.textContent === expected;
    }, {}, { host, field, expected });
    await waitForBoth(finalExpected);
    await page.click('button[title^="Undo ("]');
    await waitForBoth(test.expected);
    await page.click('button[title^="Redo ("]');
    await waitForBoth(finalExpected);
    await new Promise(resolve => setTimeout(resolve, 2300));
    const afterFormEdit = content(await readBoard(boardId));
    check(afterFormEdit[0].rowRepeats[0].values.answer.text, finalExpected, 'Sidebar edit and redo persist');
    check(wordsAndLinks({ last: afterFormEdit[0].rowRepeats[0].values.last }), wordsAndLinks({ last: content(before)[0].rowRepeats[0].values.last }), 'Sidebar edit and undo/redo preserve neighboring link');
  }
  if (!failures.length) {
    await page.reload({ waitUntil: 'networkidle0' });
    const rendered = await page.$eval(host, element => element.textContent);
    check(rendered.includes(finalExpected), true, 'Direct and sidebar edits survive reload');
  }
  const result = { kind, test: test.name, panelText, savedValue: value, failures, ...(failures.length ? { directHtml, afterClear } : {}) };
  if (afterClear?.trace) console.log(JSON.stringify({ kind, test: test.name, deletionTrace: afterClear.trace.map(({ html, steps, ...entry }) => ({ ...entry, steps: steps?.map(({ stepType, from, to }) => ({ stepType, from, to })) })) }));
  results.push(result);
  console.log(failures.length ? JSON.stringify(result) : `PASS ${kind}: ${test.name}`);
}

try {
  await page.setViewport({ width: 1600, height: 1100 });
  await page.goto(base);
  if (process.env.PROFILE_LIVE_SYNC === 'off') {
    await page.evaluate(() => localStorage.setItem('vidyamap.settings', JSON.stringify({ liveTemplateSync: false })));
  }
  for (const kind of ['shape', 'table']) for (const [index, test] of cases.entries()) {
    if (process.env.TEMPLATE_SMOKE_KIND && process.env.TEMPLATE_SMOKE_KIND !== kind) continue;
    if (process.env.TEMPLATE_SMOKE_CASE && !test.name.includes(process.env.TEMPLATE_SMOKE_CASE)) continue;
    try { await runCase(kind, test, index); }
    catch (error) { results.push({ kind, test: test.name, failures: [error.stack] }); console.log(JSON.stringify(results.at(-1))); }
  }
  assert.deepEqual(errors, [], 'No uncaught application errors');
  assert.ok(results.length, 'At least one smoke case must run');
  assert.equal(results.filter(result => result.failures.length).length, 0, 'Every direct edit must synchronize its template field');
  console.log(`PASS ${results.length} object/table direct-edit synchronization cases, isolation, inherited styling, and reload`);
} finally {
  await browser.close();
}
