import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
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
 await page.evaluate(()=>{window.openedLinks=[];window.open=(href)=>{window.openedLinks.push(href);return null;};});
 const link=cell('r1')+' a';
 await page.click(link);
 assert.equal(await page.evaluate(()=>window.openedLinks.length),1,'ordinary link click opens the source');
 assert.equal(await page.evaluate(()=>window.openedLinks[0]),'https://ashtadhyayi.com/sutraani/1/2/13');
 await page.click(cell('r1'),{offset:{x:3,y:3}});
 await page.waitForSelector(cell('r1')+' [contenteditable="true"]');
 await page.click(link);
 assert.equal(await page.evaluate(()=>window.openedLinks.length),1,'editing click places caret without navigation');
 await page.keyboard.down('Control');await page.click(link);await page.keyboard.up('Control');
 assert.equal(await page.evaluate(()=>window.openedLinks.length),2,'Ctrl-click opens while editing');
 assert.deepEqual(errors,[]);console.log('PASS normal table sutra click opens source; editing preserves caret and Ctrl-click opens source');
}finally{await browser.close();}
