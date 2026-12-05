import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
const errors = []; page.on('pageerror', e => errors.push(e.message));
page.on('dialog', d => d.accept());
try {
  await page.setViewport({ width: 1500, height: 1000 });
  await page.goto(base);
  await page.evaluate(async () => {
    const table = { columns: [{ id: 'a', name: 'Heading', width: 800 }], rows: [{ id: 'r', cells: ['Body text'], minHeight: 180 }] };
    const nodes = [{ id: 'table', type: 'table', position: { x: 100, y: 150 }, style: { width: 802, height: 300 }, data: { table, tableMinHeight: 300, fontSize: 16 } }];
    const r = indexedDB.open('manojalam-guest-boards', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards', { keyPath: 'id' });
    const db = await new Promise(resolve => { r.onsuccess = () => resolve(r.result); });
    await new Promise(resolve => { const tx = db.transaction('boards', 'readwrite'); tx.oncomplete = resolve; tx.objectStore('boards').put({ id: 'guest-resize-table', title: 'Resize regression', storageMode: 'local', accessRole: 'owner', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), content: { nodes, edges: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } }); }); db.close();
  });
  await page.goto(base+'/app/boards/guest-resize-table', { waitUntil: 'networkidle0' });
  await page.click('[data-id="table"] button[aria-label="Move table"]');
  const bounds = () => page.$eval('[data-id="table"]', e => { const r=e.getBoundingClientRect(); return { width:r.width,height:r.height }; });
  const drag = async (dx,dy) => {
    const handle = await page.$('[data-id="table"] .react-flow__resize-control');
    const b=await handle.boundingBox();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2); await page.mouse.down();
    await page.mouse.move(b.x+b.width/2+dx,b.y+b.height/2+dy,{steps:15}); await page.mouse.up();
    await new Promise(r=>setTimeout(r,500));
  };
  const before=await bounds();
  await drag(-300,-170);
  const small=await bounds();
  assert.ok(small.width < before.width-250, JSON.stringify({before,small}));
  assert.ok(small.height < 145, JSON.stringify(small));
  assert.ok((await page.$eval('[data-id="table"] table',e=>e.textContent)).includes('Body text'));
  await drag(180,120); const grown=await bounds();
  assert.ok(grown.width>small.width+150); assert.ok(grown.height>small.height+90);
  await drag(-180,-120); const again=await bounds();
  assert.ok(Math.abs(again.width-small.width)<3); assert.ok(Math.abs(again.height-small.height)<3);
  await page.click('button[title="Undo (⌘Z)"]');
  await page.waitForFunction(w=>Math.abs(document.querySelector('[data-id="table"]').getBoundingClientRect().width-w)<3,{},grown.width);
  await page.waitForFunction(async () => {
    const r=indexedDB.open('manojalam-guest-boards',1);const db=await new Promise(resolve=>{r.onsuccess=()=>resolve(r.result);});
    const record=await new Promise(resolve=>{const q=db.transaction('boards').objectStore('boards').get('guest-resize-table');q.onsuccess=()=>resolve(q.result);});db.close();
    return record?.content?.nodes?.find(n=>n.id==='table')?.data?.table?.columns?.[0]?.width<750;
  });
  await page.reload({ waitUntil:'networkidle0' });
  const saved=await bounds(); assert.ok(saved.width<750); assert.ok(saved.height<280);
  assert.deepEqual(errors,[]);
  console.log('PASS inward handle resize, row minimum reduction, grow/shrink, content, Undo and saved dimensions');
} catch(error) { await page.screenshot({path:'.tmp/table-resize-failure.png'}); throw error; }
finally { await browser.close(); }
