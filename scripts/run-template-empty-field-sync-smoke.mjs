// Disposable guest data only. External requests are blocked.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3106';
const browser = await puppeteer.launch({ executablePath: process.env.BOARD_TEST_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 20000 });
const page = await browser.newPage();
browser.on('targetcreated', target => { if (target.type() === 'page' && target !== page.target()) void target.page().then(extra => extra?.close()).catch(() => {}); });
page.setDefaultTimeout(15000);
await page.setRequestInterception(true);
page.on('request', request => {
  const url = request.url();
  if (url.startsWith('data:') || url.startsWith('blob:') || new URL(url).origin === new URL(base).origin) void request.continue();
  else void request.abort('blockedbyclient');
});
const results = [];
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function seed(kind, suffix, twoEmpty, legacy) {
  const boardId = `guest-empty-template-${kind}-${suffix}`;
  await page.evaluate(async ({ kind, boardId, twoEmpty, legacy }) => {
    const parts = [
      { id: 'dhatu', label: 'Dhatu', kind: 'text', bold: true },
      { id: 'dhatubodha', label: 'Dhatubodha', kind: 'text' },
      { id: 'plus', label: 'Plus', kind: 'constant', constantText: ' + ', constantAlways: true },
      { id: 'pratyaya', label: 'Pratyaya', kind: 'text' },
      ...(twoEmpty ? [{ id: 'pratyaya2', label: 'Pratyaya 2', kind: 'text' }] : []),
      { id: 'open', label: 'Open bracket', kind: 'constant', constantText: ' [ ', constantAlways: true },
      { id: 'sutra', label: 'Sutra', kind: 'sutra', color: '#1d4ed8' },
      { id: 'close', label: 'Close bracket', kind: 'constant', constantText: ' ]', constantAlways: true },
    ];
    const template = { id: 'derivation', name: 'Derivation', rows: [{ id: 'r', indent: 0, fields: [{ id: 'parts', label: 'Derivation', kind: 'multipart', parts }] }], style: { fillColor: '', borderColor: '', textColor: '#111111', fontFamily: 'Noto Serif Devanagari', fontSize: 24, lineSpacing: 1.5, width: 760 } };
    const sections = [{ id: 'one', values: { dhatu: { text: 'खा खाद्' }, sutra: { text: 'कर्तरि शप् ३.१.६८', href: 'https://ashtadhyayi.com/sutraani/3/1/68' } }, extraRows: [] }];
    if (legacy) {
      const mark = (id, text, repeatId = '') => `<span data-field-instance='${JSON.stringify(['one', repeatId, id])}' data-field-label='${id}' data-field-owner='card:derivation'>${text}</span>`;
      const row = (repeatId = '', suffix = '') => `${mark('dhatu', repeatId ? 'पठ् पठ' : 'खा खाद्', repeatId)}${mark('plus', ' + ', repeatId)}${suffix}${mark('open', ' [ ', repeatId)}${mark('sutra', '<a href="https://ashtadhyayi.com/sutraani/3/1/68">कर्तरि शप् ३.१.६८</a>', repeatId)}${mark('close', ' ]', repeatId)}`;
      const wrap = content => `<p data-template-row='["one","r"]'>${content}</p>`;
      if (legacy === 'inline') {
        sections[0].rowRepeats = [{ id: 'rep', rowId: 'r', newLine: false, values: { ...sections[0].values, dhatu: { text: 'पठ् पठ' } } }];
        sections[0].editedText = { html: wrap(row() + row('rep', '<strong>ए</strong>')), baseline: wrap(row() + row('rep')) };
      } else sections[0].editedText = { html: wrap(row('', '<strong>ए</strong>')), baseline: wrap(row()) };
    }
    const data = kind === 'shape' ? { text: 'खा खाद्', shapeType: 'rectangle', fillColor: '#ffffff', autoSizeMode: 'fixed', cardTemplateId: template.id, cardTemplateSnapshot: template, cardSections: sections }
      : { text: 'खा खाद्', table: { columns: [{ id: 'col', name: 'Derivation' }], rows: [{ id: 'row', cells: [''], templates: { col: { template, sections, independent: true } } }] } };
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' }); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    await new Promise((resolve, reject) => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.objectStore('boards').put({ id: boardId, title: 'Empty derivation field smoke', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes: [{ id: 'object', type: kind, position: { x: 60, y: 100 }, style: { width: 760, height: 330 }, data }], edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: 1 } } }); });
    db.close();
  }, { kind, boardId, twoEmpty, legacy });
  await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: 'networkidle0' });
  await page.bringToFront();
  return boardId;
}

async function readBoard(id) {
  return page.evaluate(async id => { const db = await new Promise((resolve, reject) => { const r = indexedDB.open('manojalam-guest-boards', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); const board = await new Promise((resolve, reject) => { const r = db.transaction('boards').objectStore('boards').get(id); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); db.close(); return board; }, id);
}
const sectionsOf = (board, kind) => kind === 'shape' ? board.content.nodes[0].data.cardSections : board.content.nodes[0].data.table.rows[0].templates.col.sections;
const host = kind => kind === 'shape' ? '[data-id="object"]' : '[data-id="object"] [data-cell-row="row"]';

async function activate(kind) {
  const selector = host(kind);
  await page.$eval('[data-id="object"]', el => el.click());
  if (kind === 'table') await page.$eval(`${selector} [data-row]`, el => el.focus());
  await page.$eval(`${selector} ${kind === 'shape' ? '.tiptap' : '[data-row]'}`, el => el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })));
  await page.waitForSelector(`${selector} [contenteditable="true"]`);
  await pause(350); // The initial editor autofocus must settle before setting the intended caret.
}

async function selectField(kind, repeatId, field, where) {
  await page.evaluate(({ selector, repeatId, field, where }) => {
    const editor = document.querySelector(`${selector} [contenteditable="true"]`);
    editor.focus();
    const key = JSON.stringify(['one', repeatId, field]);
    const span = Array.from(editor.querySelectorAll('[data-field-instance]')).find(el => el.dataset.fieldInstance === key && !el.parentElement.closest('[data-field-instance]'));
    if (!span) throw new Error(`Missing field ${key}`);
    const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT); const texts = []; while (walker.nextNode()) texts.push(walker.currentNode);
    const range = document.createRange();
    if (where === 'all') { range.setStart(texts[0], 0); range.setEnd(texts.at(-1), texts.at(-1).length); }
    else { const text = where === 'start' ? texts[0] : texts.at(-1); range.setStart(text, where === 'start' ? 0 : text.length); range.collapse(true); }
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); document.dispatchEvent(new Event('selectionchange'));
  }, { selector: host(kind), repeatId, field, where });
  await pause(80);
  return snapshot(kind);
}

async function snapshot(kind) {
  return page.evaluate(selector => {
    const dom = document.querySelector(`${selector} .tiptap`); const editor = dom.editor; const selection = editor.state.selection;
    return { text: dom.textContent, html: editor.getHTML(), selection: { from: selection.from, to: selection.to, marks: selection.$from.marks().map(mark => mark.toJSON()), storedMarks: editor.state.storedMarks?.map(mark => mark.toJSON()) ?? null }, fields: Array.from(dom.querySelectorAll('[data-field-instance]')).filter(el => !el.parentElement.closest('[data-field-instance]')).map(el => ({ key: JSON.parse(el.dataset.fieldInstance), text: el.textContent })) };
  }, host(kind));
}

async function showPanel(kind, repeatId) {
  await page.locator('button[role="tab"]::-p-text(Template)').click();
  const detail = repeatId ? 'details[aria-label="Row 1 repeat 1"]' : 'details[aria-label="Row 1"]';
  await page.waitForSelector(detail);
  await page.$eval(detail, el => { el.open = true; });
  const field = `#card-field-pratyaya${repeatId ? `-${repeatId}` : ''}`;
  await page.waitForSelector(field);
  return page.$eval(field, el => el.textContent);
}

async function selectVisibleSuffix(kind, repeatId) {
  await page.evaluate(({ selector, repeatId }) => {
    const editor = document.querySelector(`${selector} [contenteditable="true"]`);
    editor.focus();
    const span = Array.from(editor.querySelectorAll('[data-field-instance]')).find(el => el.dataset.fieldInstance === JSON.stringify(['one', repeatId, 'dhatu']));
    const paragraph = span.closest('p');
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode; const at = text.textContent.indexOf('ए');
      if (at < 0) continue;
      const range = document.createRange(); range.setStart(text, at); range.setEnd(text, at + 1);
      const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); document.dispatchEvent(new Event('selectionchange')); return;
    }
    throw new Error('Visible suffix was not found in the intended row');
  }, { selector: host(kind), repeatId });
  await pause(100);
}

async function run(kind, test) {
  console.log(`CHECK ${kind}: ${test.id}`);
  const boardId = await seed(kind, test.id, test.twoEmpty, test.legacy);
  await activate(kind);
  let repeatId = test.legacy === 'inline' ? 'rep' : '';
  if (test.copy) {
    await selectField(kind, '', 'dhatu', 'all');
    await page.keyboard.type('पठ् पठ');
    await pause(180);
    await showPanel(kind, '');
    await page.$eval('details[aria-label="Row 1"]', el => [...el.querySelectorAll('button')].find(button => button.textContent === 'Repeat after').click());
    await page.waitForFunction(selector => Array.from(document.querySelectorAll(`${selector} [data-field-instance]`)).some(el => JSON.parse(el.dataset.fieldInstance)[1]), {}, host(kind));
    repeatId = await page.$eval(`${host(kind)} [data-field-instance]`, () => { const spans = document.querySelectorAll('[data-id="object"] [data-field-instance]'); return Array.from(spans).map(el => JSON.parse(el.dataset.fieldInstance)[1]).find(Boolean); });
    await activate(kind);
  }
  const before = await selectField(kind, repeatId, test.beforeBracket ? 'open' : 'plus', test.beforeBracket ? 'start' : 'end');
  const detail = repeatId ? 'details[aria-label="Row 1 repeat 1"]' : 'details[aria-label="Row 1"]';
  if (test.typeHere) {
    await showPanel(kind, repeatId);
    await page.click(`${detail} button[aria-label="Type on object in Pratyaya"]`);
    await page.waitForFunction(selector => document.activeElement?.closest(selector), {}, host(kind));
  }
  if (!test.legacy) {
    if (test.paste) await page.evaluate(selector => { const data = new DataTransfer(); data.setData('text/plain', 'ए'); data.setData('text/html', '<strong>ए</strong>'); document.querySelector(`${selector} [contenteditable="true"]`).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, host(kind));
    else await page.keyboard.type('ए');
  }
  await pause(250);
  const afterFirstInput = await snapshot(kind);
  if (test.assign) {
    await selectVisibleSuffix(kind, repeatId);
    await page.locator('button[role="tab"]::-p-text(Template)').click();
    await page.waitForFunction(selector => document.querySelector(selector)?.open, {}, detail);
    if (process.env.TEMPLATE_SMOKE_TRACE) console.log(JSON.stringify({ stage: 'before assignment', kind, test: test.id, repeatId, snapshot: await snapshot(kind) }));
    await page.click(`${detail} button[aria-label="Use selected text for Pratyaya"]`);
    await pause(120);
    if (process.env.TEMPLATE_SMOKE_TRACE) console.log(JSON.stringify({ stage: 'after assignment click', kind, test: test.id, snapshot: await snapshot(kind), ui: await page.evaluate(() => ({ focus: document.activeElement?.outerHTML.slice(0, 500), toasts: Array.from(document.querySelectorAll('[data-sonner-toast]')).map(el => el.textContent) })) }));
    await page.waitForFunction(selector => document.activeElement?.closest(selector), {}, host(kind));
    // Collapse the assigned selection before continuing to type.
    await page.keyboard.press('ArrowRight');
  } else if (test.recognize) {
    await showPanel(kind, repeatId);
    await page.locator('button::-p-text(Recognize object text)').click();
    if (process.env.TEMPLATE_SMOKE_TRACE) {
      await pause(2300);
      const diagnostic = { kind, test: test.id, stage: 'after recognize, before reactivation', snapshot: await snapshot(kind), panel: await page.$eval('#card-field-pratyaya', el => el.textContent), saved: await readBoard(boardId) };
      await fs.writeFile(`.tmp/template-recognize-${kind}-diagnostic.json`, JSON.stringify(diagnostic, null, 2));
      console.log(JSON.stringify({ stage: diagnostic.stage, panel: diagnostic.panel, fields: diagnostic.snapshot.fields, savedSections: sectionsOf(diagnostic.saved, kind) }));
    }
    await activate(kind);
    await selectField(kind, repeatId, 'pratyaya', 'end');
  }
  // A second input catches stale constant identity after the first automatic recovery.
  await page.keyboard.type('त्', { delay: 20 });
  await pause(250);
  const after = await snapshot(kind);
  const panelText = await showPanel(kind, repeatId);
  await pause(2300);
  const savedSections = sectionsOf(await readBoard(boardId), kind);
  const target = repeatId ? savedSections[0].rowRepeats.find(row => row.id === repeatId) : savedSections[0];
  const expected = 'एत्';
  const failures = [];
  const check = (actual, expected, label) => { try { assert.deepEqual(actual, expected, label); } catch (error) { failures.push(error.message); } };
  check(target.values.pratyaya?.text, expected, 'Saved target field contains both inputs');
  check(panelText, expected, 'Template panel contains both inputs');
  check(target.values.pratyaya2?.text ?? '', '', 'Second optional suffix remains untouched');
  check(target.values.dhatubodha?.text ?? '', '', 'Optional meaning remains untouched');
  check(target.values.dhatu.text, test.copy || test.legacy === 'inline' ? 'पठ् पठ' : 'खा खाद्', 'Root value is preserved');
  check(target.values.sutra.text, 'कर्तरि शप् ३.१.६८', 'Sutra is preserved');
  check(target.values.sutra.href, 'https://ashtadhyayi.com/sutraani/3/1/68', 'Sutra link is preserved');
  check(after.text.split(expected).length - 1, 1, 'Assignment does not duplicate visible text');
  if (repeatId) check(savedSections[0].values.pratyaya?.text ?? '', '', 'Original row suffix remains empty');
  if (!failures.length) {
    await page.reload({ waitUntil: 'networkidle0' });
    const reloaded = await page.$eval(host(kind), el => el.textContent);
    check(reloaded.split(expected).length - 1, 1, 'One correctly assigned suffix survives reload');
    const reloadedSections = sectionsOf(await readBoard(boardId), kind);
    check((repeatId ? reloadedSections[0].rowRepeats.find(row => row.id === repeatId) : reloadedSections[0]).values.pratyaya.text, expected, 'Saved field identity survives reload');
  }
  const failure = failures.length > 0;
  const result = { kind, test: test.id, twoEmpty: test.twoEmpty, repeatId, before, afterFirstInput, after, panelText, savedSections, failure, failures };
  results.push(result);
  console.log(failure ? JSON.stringify({ kind, test: test.id, repeatId, beforeMarks: before.selection, afterFields: after.fields, panelText, savedValues: target.values, failure, failures }) : `PASS ${kind}: ${test.id} (field identity, next input, isolated values, save/reload)`);
}

try {
  await page.setViewport({ width: 1600, height: 1100 }); await page.goto(base);
  const cases = [
    { id: 'unique-type-after-plus', twoEmpty: false },
    { id: 'unique-paste-before-bracket', twoEmpty: false, beforeBracket: true, paste: true },
    { id: 'ambiguous-select-and-assign', twoEmpty: true, assign: true },
    { id: 'ambiguous-type-here', twoEmpty: true, typeHere: true },
    { id: 'copied-row-select-and-assign', twoEmpty: true, copy: true, assign: true },
    { id: 'legacy-ambiguous-select-and-assign', twoEmpty: true, legacy: true, assign: true },
    { id: 'legacy-inline-repeat-select-and-assign', twoEmpty: true, legacy: 'inline', assign: true },
    { id: 'legacy-unique-recognize', twoEmpty: false, legacy: true, recognize: true },
  ];
  casesLoop: for (const kind of ['shape', 'table']) for (const test of cases) {
    if (process.env.TEMPLATE_SMOKE_KIND && process.env.TEMPLATE_SMOKE_KIND !== kind) continue;
    if (process.env.TEMPLATE_SMOKE_CASE && !test.id.includes(process.env.TEMPLATE_SMOKE_CASE)) continue;
    if (process.env.TEMPLATE_SMOKE_SKIP_LEGACY && test.legacy) continue;
    try { await run(kind, test); } catch (error) {
      const state = await page.evaluate(() => ({ text: document.body.innerText.slice(-7000), editors: Array.from(document.querySelectorAll('[data-id="object"] .tiptap')).map(el => ({ html: el.innerHTML, editable: el.contentEditable })) })).catch(error => ({ error: error.message }));
      const result = { kind, test: test.id, failure: true, error: error.stack, state }; results.push(result); console.log(JSON.stringify(result));
      if (state.error) break casesLoop;
    }
  }
  await fs.mkdir('.tmp', { recursive: true });
  await fs.writeFile(`.tmp/template-empty-field-sync-${process.env.TEMPLATE_SMOKE_TAG ?? 'current'}-${process.env.TEMPLATE_SMOKE_KIND ?? 'all'}-${process.env.TEMPLATE_SMOKE_CASE ?? 'all'}-results.json`, JSON.stringify({ results, errors }, null, 2));
  assert.deepEqual(errors, [], 'No uncaught application errors');
  assert.equal(results.filter(result => result.failure).length, 0, 'Empty field direct edits must synchronize');
  console.log(`PASS ${results.length} empty-field synchronization cases, including continued typing, isolated values, and saved reload`);
} finally { await browser.close(); }
