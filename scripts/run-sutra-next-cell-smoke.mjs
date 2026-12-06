import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(15000);
page.on('dialog', dialog => dialog.accept());
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const lookup = 'section[aria-label="Sūtra lookup"]';
const input = lookup + ' input[role="combobox"]';
const key = async letter => { await page.keyboard.down('Control'); await page.keyboard.press(letter); await page.keyboard.up('Control'); };
try {
  await page.setViewport({ width: 1500, height: 1000 });
  await page.goto(base);
  await page.evaluate(async () => {
    const nodes = [
      { id: 'empty', type: 'shape', position: { x: 100, y: 100 }, style: { width: 260, height: 180 }, data: { text: '', shapeType: 'rectangle' } },
      { id: 'matrix', type: 'shape', position: { x: 100, y: 420 }, style: { width: 260, height: 100 }, data: { text: 'Parent', layoutMode: 'matrix', matrixCompositionMode: 'oriented', matrixRootId: 'matrix', childOrder: ['empty-matrix', 'next-matrix'], matrixChildFlow: 'row' } },
      { id: 'empty-matrix', type: 'shape', position: { x: 100, y: 550 }, style: { width: 260, height: 100 }, data: { text: '', matrixCell: true, parentId: 'matrix', matrixRootId: 'matrix' } },
      { id: 'next-matrix', type: 'shape', position: { x: 380, y: 550 }, style: { width: 260, height: 100 }, data: { text: '', matrixCell: true, parentId: 'matrix', matrixRootId: 'matrix' } },
      { id: 'table', type: 'table', position: { x: 550, y: 100 }, style: { width: 500, height: 180 }, data: { table: { columns: [{ id: 'c1', name: 'One' }, { id: 'c2', name: 'Two' }], rows: [{ id: 'r1', cells: ['', ''] }, { id: 'r2', cells: ['', ''] }] } } },
    ];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-next-sutra', title: 'Visible lookup', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 0.75 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-next-sutra', { waitUntil: 'networkidle0' });
  const open = async selector => {
    await page.click(selector, {offset:{x:3,y:3}});
    await page.locator('[role="tab"]::-p-text(Sūtra lookup)').click();
    await page.waitForSelector(input);
    await page.focus(input);
    const rect = await page.$eval(input, e => ({ top: e.getBoundingClientRect().top, bottom: e.getBoundingClientRect().bottom, viewportHeight: window.innerHeight }));
    assert.ok(rect.top >= 0 && rect.bottom <= rect.viewportHeight, 'lookup remains visible in the inspector');
  };
  const insert = async selector => {
    assert.equal(await page.$eval(input, e => e === document.activeElement), true, 'lookup retains focus before next query');
    await page.keyboard.type('3.4.100');
    await page.waitForSelector(lookup + ' [role="option"]');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await page.waitForSelector(selector + ' a[href*="ashtadhyayi.com"]');
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal(await page.$eval(input, e => e === document.activeElement), true, 'lookup retains focus after editor activation');
  };
  const cell = (r,c) => '[data-id="table"] [role="group"][data-row="'+r+'"][data-column="'+c+'"]';
  await open(cell('r1','c1'));
  await page.click(lookup + ' input[type="checkbox"]');
  await page.waitForFunction(() => document.querySelector('section[aria-label="Sūtra lookup"] [role="status"]')?.textContent.includes('Siddhānta Kaumudī — first line'));
  await page.select(lookup+' select', 'stay');
  await page.focus(input);
  await page.keyboard.type('1.2.13');
  await page.waitForSelector(lookup+' [role="option"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector(cell('r1','c1')+' a[href$="/1/2/13"]');
  assert.equal(await page.$eval(cell('r1','c1')+' [data-sutra-meaning]', e => e.textContent), 'गमः परौ झलादी लिङ्सिचौ वा कितौ स्तः ।');

  assert.ok(await page.$(cell('r1','c1')+' a[href$="/1/2/13"]'), 'reported sutra retains its source link');
  assert.equal(await page.$eval(input, e => e === document.activeElement), true, 'fallback meaning keeps lookup focus');
  console.log('PASS 1.2.13 inserts exactly the first Siddhānta Kaumudī line');
  assert.equal(await page.$eval('[aria-label="Meaning below"]', e => e.getAttribute('aria-pressed')), 'true');
  assert.equal(await page.$eval('[aria-label="Meaning text size percent"]', e => e.value), '80');
  await page.locator('button::-p-text(Write my own)').click();
  await page.focus(input); await page.keyboard.type('1.2.13'); await page.keyboard.press('Enter');
  await page.waitForSelector('textarea[aria-label="Your sūtrārtha"]');
  await page.focus('textarea[aria-label="Your sūtrārtha"]');await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');await page.keyboard.type('My short meaning');
  await page.click('[aria-label="Meaning beside"]');
  await page.focus('[aria-label="Meaning text size percent"]'); await key('a'); await page.keyboard.type('70'); await page.keyboard.press('Tab');
  await page.locator('button::-p-text(Insert sūtra and meaning)').click();
  await page.waitForFunction(() => document.querySelector('[data-id="table"] [data-row="r1"][data-column="c1"]')?.textContent.includes('My short meaning'));
  const meaningStyle = await page.$eval(cell('r1','c1'), e => {
    const span = [...e.querySelectorAll('span')].find(s => s.textContent === 'My short meaning');
    const link = [...e.querySelectorAll('a')].at(-1);
    return { ratio: parseFloat(getComputedStyle(span).fontSize) / parseFloat(getComputedStyle(link).fontSize), preceding: span.previousSibling.textContent };
  });
  assert.ok(Math.abs(meaningStyle.ratio - 0.7) < 0.02, JSON.stringify(meaningStyle));
  assert.equal(meaningStyle.preceding, ' — ');
  assert.equal(await page.$eval(cell('r1','c1'), e => [...e.querySelectorAll('[data-sutra-meaning]')].find(span => span.textContent === 'My short meaning').nextSibling === null), true, 'meaning ends without an extra line break');
  await page.click('[aria-label="Meaning below"]');
  await page.focus(input); await page.keyboard.type('1.2.13'); await page.keyboard.press('Enter');
  await page.waitForSelector('textarea[aria-label="Your sūtrārtha"]');
  assert.equal(await page.$eval('textarea[aria-label="Your sūtrārtha"]', e => e.value), 'My short meaning');
  await page.focus('textarea[aria-label="Your sūtrārtha"]'); await key('a'); await page.keyboard.type('Meaning below');
  await page.locator('button::-p-text(Insert sūtra and meaning)').click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-id="table"] span')].some(s => s.textContent === 'Meaning below' && s.previousSibling?.nodeName === 'BR'));
  await page.locator('button::-p-text(Source meaning)').click();
  console.log('PASS custom meaning, remembered draft, below/beside placement and smaller font');
  await page.focus(input);
  await page.select(lookup+' select', 'across');
  await insert(cell('r1','c1'));
  await insert(cell('r1','c2'));
  await insert(cell('r2','c1'));
  await insert(cell('r2','c2'));
  assert.equal(await page.$eval(input, e => e === document.activeElement), true);
  const newRow = await page.$$eval('[data-id="table"] [role="group"][data-column="c1"]', cells => cells.map(e => e.dataset.row).find(id => id !== 'r1' && id !== 'r2' && !id.startsWith('$')));
  assert.ok(newRow, 'a new row is created after the last cell');
  await insert(cell(newRow,'c1'));
  for (const target of [cell('r1','c1'), cell('r1','c2'), cell('r2','c1'), cell('r2','c2'), cell(newRow,'c1')]) {
    assert.ok((await page.$eval(target, e => e.textContent)).includes('ङितो लस्य परस्मैपदमिकारान्तं यत्तस्य लोपः स्यात् ।'), 'meaning stays in the same cell before advancing');
  }
  await page.click(lookup + ' input[type="checkbox"]');
  console.log('PASS across traversal, new row creation and uninterrupted lookup focus');
  await open(cell('r1','c1'));
  await page.select(lookup+' select', 'down');
  await insert(cell('r1','c1'));
  await page.focus(input); await page.keyboard.type('3.4.101');
  await page.waitForSelector(lookup+' [role="option"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector(cell('r2','c1')+' a[href$="/3/4/101"]');
  console.log('PASS down traversal');
  await open(cell(newRow,'c1'));
  await insert(cell(newRow,'c1'));
  const addedBelow = await page.$$eval('[data-id="table"] [role="group"][data-column="c1"]', cells => cells.map(e => e.dataset.row).filter(id => !id.startsWith('$')));
  assert.equal(addedBelow.length, 4, 'down adds a row instead of moving to the next column');
  await insert(cell(addedBelow.at(-1),'c1'));
  await page.click(cell('r1','c1'), { count: 2, offset:{x:3,y:3} });
  await page.waitForFunction(() => document.activeElement?.classList.contains('ProseMirror'));
  console.log('PASS automatic downward rows and direct cell editing');
  await open('[data-id="empty-matrix"]');
  await page.select(lookup+' select', 'across');
  await insert('[data-id="empty-matrix"]');
  await insert('[data-id="next-matrix"]');
  console.log('PASS Matrix sibling advance');
  await page.setRequestInterception(true);
  page.on('request', request => request.url().endsWith('/sanskrit/siddhanta-kaumudi-openings.json')
    ? request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { '3.4.100': 'Unwanted old source meaning' }, sources: { '3.4.100': 'kashika-first-sentence' } }) }) : request.continue());
  await page.click(lookup + ' input[type="checkbox"]');
  await page.waitForFunction(() => document.querySelector('section[aria-label="Sūtra lookup"] [role="status"]')?.textContent.includes('Siddhānta Kaumudī — first line'));
  await page.focus(input);
  await insert('[data-id="next-matrix"]');
  assert.ok((await page.$eval(lookup+' [role="status"]', e => e.textContent)).includes('without a meaning'), 'missing sources insert the sutra and explain the omission');
  assert.ok(!(await page.$eval('[data-id="next-matrix"]', e => e.textContent)).includes('Unwanted old source meaning'), 'cached Kāśikā data is not inserted as Siddhānta Kaumudī');
  console.log('PASS absent meanings do not block insertion');
  await page.waitForFunction(() => document.body.innerText.includes('Saved on this device'));
  await page.reload({ waitUntil: 'networkidle0' });
  await open(cell('r1','c1'));
  assert.equal(await page.$eval('[aria-label="Meaning text size percent"]', e => e.value), '70');
  assert.ok((await page.$eval(cell('r1','c1'), e => e.textContent)).includes('My short meaning'), 'source loading and reload preserve previously inserted custom text');
  assert.ok(await page.$eval(cell('r1','c1'), e => [...e.querySelectorAll('span')].some(s => s.textContent === 'Meaning below' && !!s.style.fontSize)), 'meaning formatting persists');
  await page.locator('button::-p-text(Write my own)').click();
  await page.focus(input); await page.keyboard.type('1.2.13'); await page.keyboard.press('Enter');
  await page.waitForSelector('textarea[aria-label="Your sūtrārtha"]');
  assert.equal(await page.$eval('textarea[aria-label="Your sūtrārtha"]', e => e.value), 'Meaning below');
  console.log('PASS custom meaning and sizing survive reopening');
  assert.deepEqual(errors, []);
} catch (error) { await page.screenshot({ path: ".tmp/custom-meaning-failure.png" }); throw error; } finally { await browser.close(); }
