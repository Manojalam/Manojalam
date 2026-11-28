import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page = await browser.newPage(); page.setDefaultTimeout(10000);
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3095';
try {
 await page.setViewport({width:1500,height:1000}); await page.goto(base);
 await page.evaluate(async()=>{
 const template={id:'clear-test',name:'Clear test',rows:[{id:'r',indent:0,fields:[{id:'group',label:'Parts',kind:'multipart',color:'#ffffff',parts:[{id:'answer',label:'Answer',kind:'sutra',color:'#ffffff'},{id:'last',label:'Last part',kind:'text',color:'#ffffff'}]}]}],style:{fillColor:'',borderColor:'',textColor:'#ffffff',fontSize:22,lineSpacing:1.5,width:400}};
 const sections=[{id:'one',values:{answer:{text:'Open documentation'}},extraRows:['Extra note'],rowRepeats:[{id:'rep',rowId:'r',values:{answer:{text:'Repeated value'}}}]},{id:'two',values:{answer:{text:'Second section'}},extraRows:[]}];
 const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);});
 await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-clear-template',title:'Clear test',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes:[{id:'object',type:'shape',position:{x:150,y:150},style:{width:400,height:300},data:{text:'Open documentation',href:'https://example.com/docs',cardTemplateId:template.id,cardTemplateSnapshot:template,cardSections:sections}}],edges:[],settings:{cardTemplates:[template]},viewport:{x:0,y:0,zoom:1}}});});db.close();
 });
 await page.goto(base+'/app/boards/guest-clear-template',{waitUntil:'networkidle0'});

 await page.click('[data-id="object"]');
 await page.waitForSelector('[data-card-fill-panel]');
 await page.locator('button::-p-text(New text object)').click();
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node').length===2);
 await page.waitForFunction(()=>document.querySelectorAll('[data-card-fill-panel] details[aria-label="Row 1 repeat 1"]').length===0);
 assert.equal(await page.$eval('[aria-label="Keep this template open"]',e=>e.getAttribute('aria-pressed')),'false');
 await page.click('[data-id="object"]');
 await page.waitForSelector('[data-card-fill-panel] details[aria-label="Row 1 repeat 1"]');
 assert.ok(await page.$('[data-card-fill-panel] details[aria-label="Row 1 repeat 1"]'));
 await page.click('[aria-label="Keep this template open"]');
 const other=await page.evaluate(()=>Array.from(document.querySelectorAll('.react-flow__node')).find(e=>e.dataset.id!=='object').dataset.id);
 await page.click('[data-id="'+other+'"]');
 assert.equal(await page.$eval('[aria-label="Keep this template open"]',e=>e.getAttribute('aria-pressed')),'true');
 assert.ok(await page.$('[data-card-fill-panel] details[aria-label="Row 1 repeat 1"]'));
 await page.click('[aria-label="Keep this template open"]');
 await page.waitForFunction(()=>!document.querySelector('[data-card-fill-panel] details[aria-label="Row 1 repeat 1"]'));
 await page.click('[data-id="object"]');
 await page.waitForSelector('[data-card-fill-panel] details[aria-label="Row 1 repeat 1"]');
 console.log('PASS: creating an object does not pin it; selection restores original repeats; explicit pin and unpin work');
} finally {await browser.close();}
