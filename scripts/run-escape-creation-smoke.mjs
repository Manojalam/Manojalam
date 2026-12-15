import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser=await puppeteer.launch({executablePath:process.env.BOARD_TEST_BROWSER??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage();page.setDefaultTimeout(20000);page.on('dialog',d=>d.accept());const errors=[];page.on('pageerror',e=>errors.push(e.message));
page.on('console', message => { if (message.text().includes('Invalid content')) errors.push(message.text()); });
const base=process.env.BOARD_TEST_URL??'http://localhost:3096';
const cell=r=>`[data-id="table"] [data-row="${r}"][data-column="a"]`;
try{
 await page.setViewport({width:1500,height:1100});await page.goto(base);
 await page.evaluate(async()=>{
  const text='वा गमः १.२.१३', link=`<a href="https://ashtadhyayi.com/sutraani/1/2/13">${text}</a>`;
  const nodes=[{id:'table',type:'table',position:{x:100,y:100},style:{width:600,height:300},data:{fontSize:20,table:{columns:[{id:'a',name:'Sutras',width:600}],rows:[{id:'r1',cells:[text+', '+text],richCells:{a:`<p>${link}, ${link}</p>`}},{id:'r2',cells:['इतश्च ३.४.१००']}]}}}];
  nodes.push({id:'shape',type:'shape',position:{x:100,y:600},style:{width:400,height:100},data:{text:'वा गमः १.२.१३',shapeType:'rectangle',fontSize:20}});
  const r=indexedDB.open('manojalam-guest-boards',1);r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});const db=await new Promise(resolve=>{r.onsuccess=()=>resolve(r.result)});
  await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-existing-meanings',title:'Existing meanings',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes,edges:[],settings:{},viewport:{x:0,y:0,zoom:1}}});});db.close();
 });

 await page.goto(base+'/app/boards/guest-existing-meanings',{waitUntil:'networkidle0'});
 const selected=()=>page.$$eval('.react-flow__node.selected',nodes=>nodes.map(n=>n.dataset.id));
 const count=()=>page.$$eval('.react-flow__node',nodes=>nodes.length);
 const initial=await count();
 await page.click('[data-id="shape"]',{count:2});
 await page.waitForSelector('[data-id="shape"] [contenteditable="true"]');
 await page.keyboard.type(' added');await page.keyboard.press('Escape');
 assert.deepEqual(await selected(),['shape']);
 assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('contenteditable')),null);
 assert.equal(await page.$('[data-properties-header] :is([aria-label="Add child"],[aria-label="Add sibling"])'),null);
 await page.keyboard.press('Tab');await page.waitForFunction(n=>document.querySelectorAll('.react-flow__node').length===n+1,{},initial);
 const child=(await selected())[0];
 await page.keyboard.press('Escape');await page.keyboard.press('Enter');
 await page.waitForFunction(n=>document.querySelectorAll('.react-flow__node').length===n+2,{},initial);
 assert.notEqual((await selected())[0],child);
 await page.locator('[data-properties-header] [role="tab"]::-p-text(Actions)').click();
 for(const action of ['Add child','Add sibling']){
  await page.waitForSelector(`#properties-data button[aria-label="${action}"]`,{visible:true});
 }
 await page.click(cell('r1'),{offset:{x:3,y:3}});await page.waitForSelector(cell('r1')+' [contenteditable="true"]');
 await page.locator('[role="tab"]::-p-text(Text)').click();
 await page.click(cell('r1')+' .tiptap',{offset:{x:3,y:3}});
 await page.keyboard.press('Escape');assert.deepEqual(await selected(),['table']);
 assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('contenteditable')),null);
 await page.keyboard.press('Tab');await page.waitForFunction(n=>document.querySelectorAll('.react-flow__node').length===n+3,{},initial);
 assert.deepEqual(errors,[]);console.log('PASS Escape retains object selection, Tab and Enter create child and sibling, creation controls appear in Actions, table Text-tab Escape');
}finally{await browser.close();}
