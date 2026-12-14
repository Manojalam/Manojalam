// Production-build diagnostic. Disposable guest data; no external requests.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3106';
const repeats = Number(process.env.PROFILE_TEMPLATE_REPEATS ?? 100);
const liveSync = process.env.PROFILE_LIVE_SYNC;
assert.ok(liveSync === undefined || ['on', 'off'].includes(liveSync), 'PROFILE_LIVE_SYNC must be on or off');
const tag = process.env.PROFILE_TAG ?? (liveSync ? `sync-${liveSync}` : 'baseline');
const folder = `.tmp/template-typing-${tag}-${repeats}`;
mkdirSync(folder, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.BOARD_TEST_BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 120000 });
const page = await browser.newPage();
page.setDefaultTimeout(60000);
await page.setViewport({ width: 1920, height: 1100 });
await page.setRequestInterception(true);
page.on('request', request => {
  const url = new URL(request.url());
  void (url.origin === new URL(base).origin || ['blob:', 'data:'].includes(url.protocol) ? request.continue() : request.abort('blockedbyclient'));
});
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.evaluateOnNewDocument(() => {
  window.__templateTyping = { start: performance.now(), longTasks: [], paints: [], frames: [] };
  new PerformanceObserver(list => { for (const entry of list.getEntries()) if (entry.startTime >= window.__templateTyping.start) window.__templateTyping.longTasks.push(entry.duration); }).observe({ type: 'longtask' });
  document.addEventListener('beforeinput', () => {
    const data = window.__templateTyping, start = performance.now();
    requestAnimationFrame(() => requestAnimationFrame(() => { if (data === window.__templateTyping) data.paints.push(performance.now() - start); }));
  }, true);
  const frame = now => { const data = window.__templateTyping; if (data.previous !== undefined) data.frames.push(now - data.previous); data.previous = now; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
});
const cdp = await page.createCDPSession();
await cdp.send('Performance.enable');
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const round = value => Math.round(value * 100) / 100;
const percentile = (values, q) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * q))] ?? 0;
const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(item => [item.name, item.value]));
const results = { repeats, liveSync, errors, phases: {} };
const sourceFiles = new Map();
function summarize(profile) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const parents = new Map(); profile.nodes.forEach(node => node.children?.forEach(child => parents.set(child, node.id)));
  const totals = new Map();
  for (const [index, sample] of (profile.samples ?? []).entries()) {
    const ms = (profile.timeDeltas[index] ?? 0) / 1000;
    const seen = new Set();
    for (let id = sample; id; id = parents.get(id)) {
      const frame = nodes.get(id).callFrame;
      const key = `${frame.url}:${frame.lineNumber}:${frame.columnNumber}:${frame.functionName}`;
      const total = totals.get(key) ?? { ...frame, selfMs: 0, inclusiveMs: 0 };
      if (id === sample) total.selfMs += ms;
      if (!seen.has(key)) total.inclusiveMs += ms;
      seen.add(key); totals.set(key, total);
    }
  }
  return [...totals.values()].filter(item => !['(root)', '(idle)', '(program)'].includes(item.functionName)).map(item => {
    let source = '';
    if (item.url.includes('/_next/static/chunks/')) {
      const name = item.url.split('/').at(-1).split('?')[0];
      if (!sourceFiles.has(name)) sourceFiles.set(name, existsSync(`.next/static/chunks/${name}`) ? readFileSync(`.next/static/chunks/${name}`, 'utf8').split('\n') : []);
      source = sourceFiles.get(name)[item.lineNumber]?.slice(Math.max(0, item.columnNumber - 20), item.columnNumber + 260) ?? '';
    }
    return { ...item, selfMs: round(item.selfMs), inclusiveMs: round(item.inclusiveMs), source };
  }).sort((a, b) => b.inclusiveMs - a.inclusiveMs).slice(0, 100);
}
async function phase(name, action) {
  await page.evaluate(() => { window.__templateTyping = { start: performance.now(), longTasks: [], paints: [], frames: [] }; });
  const before = await metrics(); await cdp.send('Profiler.start');
  const start = performance.now();
  const actionResult = await action();
  await pause(350);
  const profile = (await cdp.send('Profiler.stop')).profile;
  const after = await metrics(); const data = await page.evaluate(() => window.__templateTyping);
  const summary = { wallMs: round(performance.now() - start), scriptMs: round(1000 * (after.ScriptDuration - before.ScriptDuration)), layoutMs: round(1000 * (after.LayoutDuration - before.LayoutDuration)), styleMs: round(1000 * (after.RecalcStyleDuration - before.RecalcStyleDuration)), taskMs: round(1000 * (after.TaskDuration - before.TaskDuration)), longTasks: data.longTasks.length, maxTaskMs: round(Math.max(0, ...data.longTasks)), p50InputToPaintMs: round(percentile(data.paints, .5)), p95InputToPaintMs: round(percentile(data.paints, .95)), maxFrameMs: round(Math.max(0, ...data.frames)), domNodes: after.Nodes, heapMB: round(after.JSHeapUsedSize / 1024 / 1024) };
  results.phases[name] = { summary, actionResult, raw: data, cpu: summarize(profile) };
  writeFileSync(`${folder}/${name}.cpuprofile`, JSON.stringify(profile));
  writeFileSync(`${folder}/results.json`, JSON.stringify(results, null, 2));
  console.log(name, JSON.stringify(summary));
}
const boardId = 'guest-heavy-template-performance';
const host = '[data-id="table"] [data-cell-row="row0"][data-cell-column="col0"]';
const neighbor = '[data-id="table"] [data-cell-row="row0"][data-cell-column="col1"]';
const typedText = ' परीक्षणम्';
const fieldText = (selector = host) => page.$eval(selector, cell => [...cell.querySelectorAll('[data-field-instance]')].filter(element => element.dataset.fieldInstance === JSON.stringify(['section-one', 'repeat0', 'meaning']) && !element.parentElement.closest('[data-field-instance]')).map(element => element.textContent).join(''));
async function checkLiveSwitch(configure = false) {
  const selector = '#properties-template [role="switch"][aria-label="Live template sync"], #properties-template [role="switch"][data-profile-sync]';
  await page.waitForFunction(() => {
    const panel = document.querySelector('#properties-template');
    if (!panel) return false;
    const label = [...panel.querySelectorAll('label')].find(item => item.textContent.trim() === 'Live template sync');
    const control = panel.querySelector('[role="switch"][aria-label="Live template sync"]') ?? label?.control;
    if (!control?.checkVisibility() || control.getAttribute('role') !== 'switch') return false;
    control.dataset.profileSync = 'true';
    return true;
  }, { timeout: 10000 });
  const waitForState = enabled => page.waitForFunction((selector, enabled) =>
    document.querySelector(selector)?.getAttribute('aria-checked') === String(enabled)
      && JSON.parse(localStorage.getItem('vidyamap.settings') || '{}').liveTemplateSync === enabled,
  { timeout: 10000 }, selector, enabled);
  if (configure) {
    assert.equal(await page.$eval(selector, element => element.getAttribute('aria-checked')), 'true', 'Live sync defaults to on');
    await page.click(selector);
    if (liveSync === 'on') {
      await waitForState(false);
      await page.click(selector);
    }
  }
  await waitForState(liveSync === 'on');
}
const editorSnapshot = () => page.$eval(host, cell => {
  const editor = cell.querySelector('.tiptap').editor;
  const selection = getSelection();
  const anchor = selection.anchorNode?.nodeType === Node.ELEMENT_NODE ? selection.anchorNode : selection.anchorNode?.parentElement;
  return { from: editor.state.selection.from, to: editor.state.selection.to, storedMarks: editor.state.storedMarks?.map(mark => mark.toJSON()), cursorMarks: editor.state.selection.$from.marks().map(mark => mark.toJSON()), domField: anchor?.closest('[data-field-instance]')?.dataset.fieldInstance, domOffset: selection.anchorOffset, activeField: document.activeElement?.id, activeCell: document.activeElement?.closest('[data-cell-row]')?.dataset.cellRow, typedFields: [...cell.querySelectorAll('[data-field-instance]')].filter(element => !element.parentElement.closest('[data-field-instance]') && element.textContent.includes('परीक्षणम्')).map(element => ({ key: element.dataset.fieldInstance, text: element.textContent })) };
});
async function focusCanvas() {
  await page.$eval(`${host} [data-row]`, element => element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitForSelector(`${host} .tiptap[contenteditable="true"]`);
  // Entering a cell schedules its initial focus. Place our measured cursor only
  // after that finishes so the benchmark does not accidentally type at the end.
  await pause(300);
  await page.$eval(`${host} .tiptap`, editor => {
    editor.focus();
    const key = JSON.stringify(['section-one', 'repeat0', 'meaning']);
    const mark = [...editor.querySelectorAll('[data-field-instance]')].find(element => element.dataset.fieldInstance === key && !element.parentElement.closest('[data-field-instance]'));
    const walker = document.createTreeWalker(mark, NodeFilter.SHOW_TEXT);
    let last;
    while (walker.nextNode()) last = walker.currentNode;
    if (!last) throw new Error('Measured field has no text');
    const range = document.createRange(); range.setStart(last, last.length); range.collapse(true);
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.waitForFunction(host => document.querySelector(`${host} .tiptap`).editor.state.selection.$from.marks().some(mark => mark.attrs.fieldInstance === JSON.stringify(['section-one', 'repeat0', 'meaning'])), { timeout: 5000 }, host);
}
async function type() {
  const inputMs = [];
  for (const character of typedText) {
    const start = performance.now();
    await page.keyboard.sendCharacter(character);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    inputMs.push(round(performance.now() - start));
    await pause(30);
  }
  return { inputMs, p50KeyToPaintMs: round(percentile(inputMs, .5)), p95KeyToPaintMs: round(percentile(inputMs, .95)) };
}
try {
  await page.goto(`${base}/auth/update-password`, { waitUntil: 'networkidle0' });
  results.fixture = await page.evaluate(async ({ boardId, repeats }) => {
    const template = { id: 'heavy-template', name: 'Sanskrit derivation', rows: [{ id: 'row', indent: 0, fields: [
      { id: 'sutra', label: 'Sūtra', kind: 'sutra', color: '#14532d', fontSize: 26, bold: true },
      { id: 'meaning', label: 'Sūtrārtha', kind: 'multiline', color: '#111827', fontSize: 22 },
      { id: 'example', label: 'Example', kind: 'text', color: '#7c2d12', fontSize: 22 },
      { id: 'note', label: 'Note', kind: 'text', color: '#1e3a8a', fontSize: 20 },
    ] }], style: { fillColor: '', borderColor: '', textColor: '#111827', fontFamily: 'Noto Serif Devanagari', fontSize: 22, lineSpacing: 1.5, width: 650 } };
    const values = i => ({ sutra: { text: `भूवादयो धातवः १.३.१ । ${i} `, href: 'https://example.com/sutra/1.3.1' }, meaning: { text: 'भू इत्येवमादयः शब्दाः क्रियावचना धातुसंज्ञा भवन्ति । सर्वधातुके आर्धधातुके च प्रत्यये परे अङ्गस्य गुणादेशः भवति । ' }, example: { text: 'भू + तिप् → भवति । गम् + शप् → गच्छति । ' }, note: { text: 'उदाहरणे प्रकृतिप्रत्ययविभागः प्रदर्श्यते । ' } });
    const sections = count => [{ id: 'section-one', values: values(0), extraRows: ['सूत्रार्थस्य विस्तृतं विवरणम् ।'], rowRepeats: Array.from({ length: count }, (_, i) => ({ id: `repeat${i}`, rowId: 'row', newLine: true, values: values(i + 1) })) }, { id: 'section-two', values: values(999), extraRows: [] }];
    const table = { columns: [{ id: 'col0', name: 'Derivation' }, { id: 'col1', name: 'Related derivation' }], rows: Array.from({ length: 6 }, (_, row) => ({ id: `row${row}`, cells: ['', ''], templates: Object.fromEntries([0, 1].map(col => [`col${col}`, { template, sections: sections(row === 0 && col === 0 ? repeats : 3), independent: true }])) })) };
    const content = { nodes: [{ id: 'table', type: 'table', position: { x: 30, y: 80 }, style: { width: 1350, height: 650 }, data: { table, text: 'Sanskrit derivations', fontFamily: 'Noto Serif Devanagari', fontSize: 22 } }], edges: [], settings: { cardTemplates: [template] }, viewport: { x: 0, y: 0, zoom: .75 } };
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('manojalam-guest-boards', 1); request.onupgradeneeded = () => request.result.createObjectStore('boards', { keyPath: 'id' }); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.objectStore('boards').put({ id: boardId, title: 'Heavy template typing fixture', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content }); });
    db.close(); return { cells: 12, targetRepeats: repeats, jsonBytes: new TextEncoder().encode(JSON.stringify(content)).length };
  }, { boardId, repeats });
  await phase('load', async () => {
    await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: 'networkidle0', timeout: 120000 });
    await page.waitForSelector(`${host} [data-field-instance]`);
    await page.evaluate(() => document.fonts.ready);
  });
  results.mounted = await page.$eval(host, cell => {
    const fields = [...cell.querySelectorAll('[data-field-instance]')].filter(element => !element.parentElement.closest('[data-field-instance]'));
    const identities = fields.map(element => JSON.parse(element.dataset.fieldInstance));
    return { fields: fields.length, repeats: new Set(identities.filter(key => key[0] === 'section-one' && key[1]).map(key => key[1])).size, paragraphs: cell.querySelectorAll('p').length, characters: cell.textContent.length, domElements: cell.querySelectorAll('*').length };
  });
  assert.equal(results.mounted.repeats, repeats, 'The requested repeated rows are actually mounted in the target cell');
  assert.equal(results.mounted.fields, (repeats + 2) * 4, 'Every field in both target sections is mounted');
  console.log('mounted', JSON.stringify(results.mounted));
  await pause(1500);
  await page.focus(`${host} [data-row]`);
  await page.locator('button[role="tab"]::-p-text(Template)').click();
  await page.waitForSelector('details[aria-label="Row 1"]');
  if (liveSync) await checkLiveSwitch(true);
  await page.evaluate(() => { document.querySelector('details[aria-label="Row 1 repeat 1"]').open = true; });
  await focusCanvas();
  // Double-clicking may reveal the Text tab. Keep the cursor on the canvas
  // while measuring the actual, visible template form.
  await page.locator('button[role="tab"]::-p-text(Template)').click();
  await page.waitForSelector('#card-field-meaning-repeat0', { visible: true, timeout: 6000 });
  await pause(600);
  let expectedText = await fieldText();
  await page.screenshot({ path: `${folder}/fixture.png` });
  results.selectionBeforeTyping = await editorSnapshot();
  assert.equal(results.selectionBeforeTyping.domField, JSON.stringify(['section-one', 'repeat0', 'meaning']), 'The browser cursor stays in the measured repeated field');
  assert.ok(results.selectionBeforeTyping.cursorMarks.some(mark => mark.attrs.fieldInstance === JSON.stringify(['section-one', 'repeat0', 'meaning'])), 'The editor cursor stays in the measured repeated field');
  await phase('canvas-template-panel-open', type);
  results.selectionAfterTyping = await editorSnapshot();
  console.log('typing selection', JSON.stringify({ before: results.selectionBeforeTyping, after: results.selectionAfterTyping }));
  expectedText += typedText;
  assert.equal(await fieldText(), expectedText, 'Direct typing changes the intended repeated field');
  if (liveSync) {
    await page.waitForFunction(text => document.querySelector('#card-field-meaning-repeat0')?.textContent === text,
      { timeout: 10000 }, expectedText);
    results.canvasIdleSync = true;
  }
  await page.locator('button[role="tab"]::-p-text(Text)').click();
  await focusCanvas();
  await page.click('[aria-label="Close editing panel"]');
  await focusCanvas();
  await pause(600);
  await phase('canvas-panel-closed', type);
  expectedText += typedText;
  assert.equal(await fieldText(), expectedText, 'Closed-panel typing changes the same repeated field');
  // Selecting the table cell restores its form without touching any other cell.
  await page.click('[aria-label="Object properties"]');
  await page.focus(`${host} [data-row]`);
  await page.locator('button[role="tab"]::-p-text(Template)').click();
  await page.evaluate(() => { document.querySelector('details[aria-label="Row 1 repeat 1"]').open = true; });
  await page.waitForSelector('#card-field-meaning-repeat0');
  await page.$eval('#card-field-meaning-repeat0', editor => { editor.focus(); const range = document.createRange(); range.selectNodeContents(editor); range.collapse(false); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); });
  await pause(600);
  await phase('sidebar-field-typing', type);
  expectedText += typedText;
  if (liveSync) {
    await page.waitForFunction((host, text) => {
      const fields = [...document.querySelectorAll(`${host} [data-field-instance]`)];
      return fields.filter(element => element.dataset.fieldInstance === JSON.stringify(['section-one', 'repeat0', 'meaning'])
        && !element.parentElement.closest('[data-field-instance]')).map(element => element.textContent).join('') === text;
    }, { timeout: 10000 }, host, expectedText);
    results.sidebarIdleSync = true;
  }
  assert.equal(await fieldText(), expectedText, 'Sidebar typing updates the same canvas field');
  if (process.env.PROFILE_VERIFY_PREVIEW === '1') {
    const preview = 'details[data-profile-preview]';
    await page.evaluate(() => {
      const details = [...document.querySelectorAll('details')].find(element => element.querySelector(':scope > summary')?.textContent.trim() === 'Preview text' && element.checkVisibility());
      if (!details) throw new Error('Visible template preview control was not found');
      details.dataset.profilePreview = 'true';
    });
    assert.equal(await page.$$eval(`${preview} .tiptap`, editors => editors.length), 0, 'Closed preview does not mount an editor');
    await page.click(`${preview} > summary`);
    await page.waitForFunction(selector => document.querySelector(`${selector} .tiptap`)?.textContent.includes('परीक्षणम्'), {}, preview);
    await page.click(`${preview} > summary`);
    await page.waitForFunction(selector => !document.querySelector(`${selector} .tiptap`), {}, preview);
    results.preview = { latestTextShown: true, closedEditorUnmounted: true };
  }
  let neighborText;
  if (liveSync) {
    neighborText = await fieldText(neighbor);
    await focusCanvas();
    // Switch directly after the input, without waiting for the idle timer.
    const suffix = ' क्ष';
    await page.keyboard.sendCharacter(suffix);
    await page.focus(`${neighbor} [data-row]`);
    expectedText += suffix;
    assert.ok(await page.$eval(neighbor, cell => cell.contains(document.activeElement)), 'Focus moved to the adjacent cell');
    assert.equal(await fieldText(), expectedText, 'The last input stays with the cell being left');
    assert.equal(await fieldText(neighbor), neighborText, 'Switching cells does not move the edit to the neighboring cell');
    results.immediateCellSwitch = true;
  }
  await page.waitForFunction(async ({ boardId, expectedText, neighborText }) => {
    const db = await new Promise(resolve => { const request = indexedDB.open('manojalam-guest-boards', 1); request.onsuccess = () => resolve(request.result); });
    const board = await new Promise(resolve => { const request = db.transaction('boards').objectStore('boards').get(boardId); request.onsuccess = () => resolve(request.result); });
    db.close();
    const cells = board.content.nodes[0].data.table.rows[0].templates;
    return cells.col0.sections[0].rowRepeats[0].values.meaning.text === expectedText
      && (neighborText === undefined || cells.col1.sections[0].rowRepeats[0].values.meaning.text === neighborText);
  }, { polling: 250 }, { boardId, expectedText, neighborText });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector(`${host} [data-field-instance]`);
  assert.equal(await fieldText(), expectedText, 'All profiled typing survives save and reload');
  if (liveSync) {
    assert.equal(await fieldText(neighbor), neighborText, 'Adjacent cell remains intact after reload');
    await page.focus(`${host} [data-row]`);
    await page.locator('button[role="tab"]::-p-text(Template)').click();
    await checkLiveSwitch();
    results.switchPersisted = true;
  }
  results.saveReload = true;
  assert.deepEqual(errors, []);
  console.log(`Profiles saved to ${folder}`);
} catch (error) {
  console.error('Last editable selection', await editorSnapshot().catch(() => null));
  console.error('Last field', await page.evaluate(() => document.querySelector('#card-field-meaning-repeat0')?.textContent));
  results.failure = String(error); console.error(error); process.exitCode = 1;
  await page.screenshot({ path: `${folder}/failure.png` }).catch(() => {});
} finally {
  writeFileSync(`${folder}/results.json`, JSON.stringify(results, null, 2));
  await browser.close();
}
