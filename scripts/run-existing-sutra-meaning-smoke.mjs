import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage();page.setDefaultTimeout(20000);page.on('dialog',d=>d.accept());const errors=[];page.on('pageerror',e=>errors.push(e.message));
page.on('console', message => { if (message.text().includes('Invalid content')) errors.push(message.text()); });
const base=process.env.BOARD_TEST_URL??'http://localhost:3096';
const cell=r=>`[data-id="table"] [data-row="${r}"][data-column="a"]`;
const key=async k=>{await page.keyboard.down('Control');await page.keyboard.press(k);await page.keyboard.up('Control');};
const panel='[data-existing-sutra-meanings]';
const open=async(index)=>{await page.locator('button::-p-text(Add/edit sūtrārtha for existing sūtras)').click();if(index!==undefined)await page.click(`${panel} [aria-label="Existing sūtras"] button:nth-child(${index+1})`);await page.waitForSelector('textarea[aria-label="Existing sūtrārtha"]');};
const fill=async text=>{await page.focus('textarea[aria-label="Existing sūtrārtha"]');await key('a');await page.keyboard.type(text);};
const save=async()=>{await page.locator('button::-p-text(Save sūtrārtha)').click();await page.waitForFunction(()=>document.querySelector('[data-existing-sutra-meanings] [role="status"]')?.textContent.includes('updated'));};
try{
 await page.setViewport({width:1500,height:1100});await page.goto(base);
 await page.evaluate(async()=>{
  const text='वा गमः १.२.१३', link=`<a href="https://ashtadhyayi.com/sutraani/1/2/13">${text}</a>`;
  const nodes=[{id:'table',type:'table',position:{x:100,y:100},style:{width:600,height:300},data:{fontSize:20,table:{columns:[{id:'a',name:'Sutras',width:600}],rows:[{id:'r1',cells:[text+', '+text],richCells:{a:`<p>${link}, ${link}</p>`}},{id:'r2',cells:['इतश्च ३.४.१००']}]}}}];
  nodes.push({id:'shape',type:'shape',position:{x:100,y:600},style:{width:400,height:100},data:{text:'वा गमः १.२.१३',shapeType:'rectangle',fontSize:20}});
  const r=indexedDB.open('manojalam-guest-boards',1);r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});const db=await new Promise(resolve=>{r.onsuccess=()=>resolve(r.result)});
  await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-existing-meanings',title:'Existing meanings',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes,edges:[],settings:{},viewport:{x:0,y:0,zoom:1}}});});db.close();
 });
 await page.goto(base+'/app/boards/guest-existing-meanings',{waitUntil:'networkidle0'});await page.click(cell('r1'));await page.locator('[role="tab"]::-p-text(Sūtra lookup)').click();
 await page.select('[aria-label="After inserting a sūtra"]','across');
 await open(1);await fill('First meaning');await save();
 assert.equal(await page.$$eval(cell('r1')+' a',a=>a.length),2);assert.ok(await page.$eval(cell('r1'),e=>e.textContent.includes('First meaning')));
 assert.ok(!(await page.$eval(cell('r2'),e=>e.textContent)).includes('First meaning'),'editing does not advance');
 await open(1);assert.equal(await page.$eval('textarea[aria-label="Existing sūtrārtha"]',e=>e.value),'First meaning');
 await fill('Updated meaning');await page.click('[aria-label="Existing meaning beside"]');await page.focus('[aria-label="Existing meaning size percent"]');await key('a');await page.keyboard.type('70');await page.keyboard.press('Tab');await save();
 const edited=await page.$eval(cell('r1'),e=>{const m=e.querySelector('[data-sutra-meaning]');return {text:e.textContent,ratio:parseFloat(getComputedStyle(m).fontSize)/parseFloat(getComputedStyle(e.querySelector('a')).fontSize),prefix:m.previousSibling.textContent};});
 assert.ok(!edited.text.includes('First meaning'));assert.equal(edited.prefix,' — ');assert.ok(Math.abs(edited.ratio-.7)<.02);assert.equal(await page.$$eval(cell('r1')+' a',a=>a.length),2);
 await open(1);await page.locator('button::-p-text(Remove sūtrārtha)').click();await page.waitForFunction(()=>document.querySelector('[data-existing-sutra-meanings] [role="status"]')?.textContent.includes('removed'));assert.ok(!(await page.$eval(cell('r1'),e=>e.textContent)).includes('Updated meaning'));
 await page.click('button[title="Undo (⌘Z)"]');await page.waitForFunction(()=>document.querySelector('[data-id="table"] [data-row="r1"][data-column="a"]')?.textContent.includes('Updated meaning'));
 await page.click(cell('r2'));await open();await page.locator('button::-p-text(Use source meaning)').click();await page.waitForFunction(()=>document.querySelector('textarea[aria-label="Existing sūtrārtha"]')?.value.includes('ङित्-लकाराणाम्'));await save();assert.ok((await page.$eval(cell('r2'),e=>e.textContent)).includes('ङित्-लकाराणाम्'));assert.equal((await page.$eval(cell('r2'),e=>e.textContent)).split('इतश्च').length-1,1);
 await page.waitForFunction(()=>document.body.innerText.includes('Saved on this device'));await page.reload({waitUntil:'networkidle0'});await page.click(cell('r2'));await page.locator('[role="tab"]::-p-text(Sūtra lookup)').click();await open();assert.ok((await page.$eval('textarea[aria-label="Existing sūtrārtha"]',e=>e.value)).includes('ङित्-लकाराणाम्'));
 await page.click('[data-id="shape"]');await page.locator('[role="tab"]::-p-text(Sūtra lookup)').click();await open();await fill('Object meaning');await save();assert.ok((await page.$eval('[data-id="shape"]',e=>e.textContent)).includes('Object meaning'));
 assert.deepEqual(errors,[]);console.log('PASS exact repeated occurrence, edit/replace/remove without duplicate sutras, size/placement, Undo, numbered plain text, source meaning, object editing and persistence');
}catch(e){await page.screenshot({path:'.tmp/existing-meaning-failure.png'});throw e;}finally{await browser.close();}
