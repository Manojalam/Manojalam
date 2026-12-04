import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(12000);
page.on('dialog', dialog => dialog.accept());
const waitCount = async expected => {
  await page.mouse.click(900, 130);
  return page.waitForFunction(async count => {
  const r = indexedDB.open('manojalam-guest-boards', 1);
  const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
  const board = await new Promise(resolve => { const q = db.transaction('boards').objectStore('boards').get('guest-paste-parent'); q.onsuccess = () => resolve(q.result); });
  db.close(); return board?.content.nodes.filter(node => node.type === 'shape').length === count;
}, {}, expected);
};
const select = async id => {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('vidya:fitview', { detail: { nodeIds: ['matrix', 'source', 'child', 'destination'], forceFit: true } })));
  await page.waitForSelector('[data-id="' + id + '"]');
  await new Promise(resolve => setTimeout(resolve, 500));
  await page.click('[data-id="' + id + '"]');
};
const key = async letter => { await page.keyboard.down('Control'); await page.keyboard.press(letter); await page.keyboard.up('Control'); };
try {
  await page.setViewport({ width: 1600, height: 1000 });
  await page.goto(base);
  await page.evaluate(async () => {
    const nodes = ['matrix', 'source', 'child', 'destination'].map((id, i) => ({ id, type: 'shape', position: { x: 80 + i * 220, y: 180 }, style: { width: 200, height: 80 }, data: { text: id, shapeType: 'rectangle', matrixCell: true, matrixRootId: 'matrix', ...(i ? { parentId: i === 2 ? 'source' : 'matrix' } : { layoutMode: 'matrix', matrixCompositionMode: 'oriented' }) } }));
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-paste-parent', title: 'Paste parent', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } }); }); db.close();
  });
  await page.goto(base + '/app/boards/guest-paste-parent', { waitUntil: 'networkidle0' });
  const read = async () => {
    await page.waitForFunction(() => document.body.innerText.includes('Saved on this device'));
    return page.evaluate(async () => {
      const r = indexedDB.open('manojalam-guest-boards', 1); const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
      const content = await new Promise(resolve => { const q = db.transaction('boards').objectStore('boards').get('guest-paste-parent'); q.onsuccess = () => resolve(q.result.content); }); db.close(); return content;
    });
  };
  await select('source'); await key('c');
  await select('destination'); await key('v');
  await page.waitForSelector('[role="dialog"]');
  assert.equal(await page.$eval('[role="dialog"] input[type="radio"]', e => e.checked), true);
  assert.match(await page.$eval('[role="dialog"]', e => e.textContent), /As a child of: destination/);
  await page.locator('[role="dialog"] button::-p-text(With descendants)').click();
  await waitCount(6);
  let content = await read();
  let copied = content.nodes.find(n => n.id !== 'source' && n.data.text === 'source');
  let child = content.nodes.find(n => n.id !== 'child' && n.data.text === 'child');
  assert.equal(copied.data.parentId, 'destination');
  assert.equal(child.data.parentId, copied.id);
  assert.equal(copied.data.matrixRootId, 'matrix');
  assert.equal(child.data.matrixRootId, 'matrix');
  await page.reload({ waitUntil: 'networkidle0' });
  await page.bringToFront();
  content = await read();
  assert.equal(content.nodes.find(n => n.id === copied.id).data.parentId, 'destination');
  console.log('PASS selected parent receives copied branch and keeps descendant hierarchy after reload');

  // Copy fresh after reload, then prove one Undo removes the entire insertion.
  await select('source'); await key('c');
  await select('destination'); await key('v');
  await page.locator('[role="dialog"] button::-p-text(With descendants)').click();
  await waitCount(8);
  await page.mouse.click(900, 130); await key('z');
  await waitCount(6);
  await select('destination'); await key('v');
  await page.locator('[role="dialog"] button::-p-text(Without descendants)').click();
  await waitCount(7);
  content = await read();
  const copies = content.nodes.filter(n => n.id !== 'source' && n.data.text === 'source');
  assert.equal(copies.length, 2);
  assert.ok(copies.every(n => n.data.parentId === 'destination'));
  assert.equal(content.nodes.filter(n => n.data.text === 'child').length, 2);
  await page.mouse.click(900, 130); await key('z');
  await waitCount(6);
  await select('destination'); await key('v');
  await page.locator('[role="dialog"] label::-p-text(Onto board)').click();
  await page.locator('[role="dialog"] button::-p-text(With descendants)').click();
  await waitCount(8);
  content = await read();
  copied = content.nodes.find(n => n.id !== 'source' && n.data.text === 'source' && !n.data.parentId);
  assert.ok(copied, 'explicit onto-board choice remains detached');
  console.log('PASS one-step undo, object-only child paste, and explicit detached branch paste');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('vidya:fitview', { detail: { nodeIds: ['child', 'destination'], forceFit: true } })));
  await page.waitForSelector('[data-id="child"]');
  await new Promise(resolve => setTimeout(resolve, 500));
  await select('child'); await key('c');
  await select('destination'); await key('v');
  await page.waitForSelector('[role="dialog"]');
  assert.match(await page.$eval('[role="dialog"]', e => e.textContent), /Paste copied objects/);
  await page.locator('[role="dialog"] button').filter(e => e.textContent === 'Paste').click();
  await waitCount(9);
  content = await read();
  assert.ok(content.nodes.some(n => n.data.text === 'child' && n.data.parentId === 'destination'));
  console.log('PASS leaf paste into a newly selected parent');
} catch (error) {
  await page.screenshot({ path: '.tmp/paste-parent-failure.png' });
  throw error;
} finally { await browser.close(); }
