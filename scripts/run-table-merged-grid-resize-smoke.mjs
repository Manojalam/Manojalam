import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3096';
const errors=[]; page.on('pageerror', e=>errors.push(e.message)); page.on('dialog',d=>d.accept());
const node='[data-id="table"]';
const handle=(axis,id)=>`${node} [data-grid-resize="${axis}"][data-track-id="${id}"][data-grid-edge]`;
const size=(axis,id)=>page.evaluate((axis,id)=>{const e=document.querySelector(`[data-id="table"] ${axis==='column'?'col[data-grid-column':'tr[data-grid-row'}="${id}"]`);return axis==='column'?e.offsetWidth:e.offsetHeight;},axis,id);
const pause=()=>new Promise(r=>setTimeout(r,350));
async function drag(axis,id,delta) { const b=await (await page.$(handle(axis,id))).boundingBox(); await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+(axis==='column'?delta:0),b.y+b.height/2+(axis==='row'?delta:0),{steps:12});await page.mouse.up();await pause(); }
try {
 await page.setViewport({width:1500,height:1000});await page.goto(base);
 await page.evaluate(async()=>{
  const table={columns:[{id:'a',name:'Merged heading',width:220},{id:'b',name:'',width:300}],rows:[{id:'r1',cells:['Merged label','Short text'],minHeight:100},{id:'r2',cells:['','Another row'],minHeight:100}],merges:[{rowIds:['$table-header'],columnIds:['a','b']},{rowIds:['r1','r2'],columnIds:['a']}]};
  const nodes=[{id:'table',type:'table',position:{x:150,y:180},style:{width:522,height:260},data:{table,fontSize:16}}];
  const r=indexedDB.open('manojalam-guest-boards',1);r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});const db=await new Promise(resolve=>{r.onsuccess=()=>resolve(r.result)});
  await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-grid-sizing',title:'Grid resizing',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes,edges:[],settings:{},viewport:{x:0,y:0,zoom:1}}});});db.close();
 });
 await page.goto(base+'/app/boards/guest-grid-sizing',{waitUntil:'networkidle0'});
 await page.click(node+' button[aria-label="Move table"]');await page.waitForSelector(handle('column','a'));
 const a=await size('column','a'),b=await size('column','b');
 await drag('column','a',80); assert.ok(await size('column','a')>a+70);assert.ok(Math.abs(await size('column','b')-b)<3,'other column stays fixed');
 await page.click('button[title="Undo (⌘Z)"]');await pause();assert.ok(Math.abs(await size('column','a')-a)<3,'one undo restores whole drag');
 await page.click(handle('column','b'),{count:2});await pause();assert.ok(await size('column','b')<b-50,'double click fits content with merged heading: '+JSON.stringify({before:b,after:await size('column','b')}));
 const r1=await size('row','r1'),r2=await size('row','r2');
 await drag('row','r1',75);assert.ok(await size('row','r1')>r1+65);assert.ok(Math.abs(await size('row','r2')-r2)<3,'other row stays fixed');
 await drag('row','r1',-40);assert.ok(await size('row','r1')<r1+45,'row shrinks');
 await page.click(handle('row','r1'),{count:2});await pause();assert.ok(await size('row','r1')<r1-20,'double click fits row');
 await drag('row','$table-header',60);const header=await size('row','$table-header');assert.ok(header>80);await page.click(handle('row','$table-header'),{count:2});await pause();assert.ok(await size('row','$table-header')<header-40);
 assert.equal(await page.$eval(node+' th[colspan="2"]',e=>e.colSpan),2);assert.equal(await page.$eval(node+' td[rowspan="2"]',e=>e.rowSpan),2);
 assert.ok((await page.$eval(node+' table',e=>e.textContent)).includes('Another row'));
 await page.waitForFunction(async()=>{const r=indexedDB.open('manojalam-guest-boards',1);const db=await new Promise(resolve=>{r.onsuccess=()=>resolve(r.result)});const saved=await new Promise(resolve=>{const q=db.transaction('boards').objectStore('boards').get('guest-grid-sizing');q.onsuccess=()=>resolve(q.result)});db.close();const t=saved?.content?.nodes[0]?.data.table;return t?.columns[1].width<250 && (t?.rows[0].minHeight ?? 0)<70;});
 const fitted=await size('row','r1');await page.reload({waitUntil:'networkidle0'});assert.ok(Math.abs(await size('row','r1')-fitted)<3,'row fit persists');assert.ok(await size('column','b')<250);
 assert.deepEqual(errors,[]);console.log('PASS merged headings, column drag/fit, row drag/shrink/fit, header fit, preserved merges/content, Undo and persistence');
} catch(e){await page.screenshot({path:'.tmp/grid-resize-failure.png'});throw e;} finally{await browser.close();}
