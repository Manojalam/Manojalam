import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page = await browser.newPage(); page.setDefaultTimeout(10000);
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3095';
try {
 await page.setViewport({width:1500,height:1000}); await page.goto(base);
 await page.evaluate(async()=>{
 localStorage.setItem('vidyamap.settings', JSON.stringify({liveTemplateSync:false}));
 const template={id:'clear-test',name:'Clear test',rows:[{id:'r',indent:0,fields:[{id:'group',label:'Parts',kind:'multipart',color:'#ffffff',parts:[{id:'answer',label:'Answer',kind:'sutra',color:'#ffffff'},{id:'last',label:'Last part',kind:'text',color:'#ffffff'}]}]}],style:{fillColor:'',borderColor:'',textColor:'#ffffff',fontSize:22,lineSpacing:1.5,width:400}};
 const sections=[{id:'one',values:{answer:{text:'Open documentation'}},extraRows:['Extra note'],rowRepeats:Array.from({length:120},(_,i)=>({id:'rep'+i,rowId:'r',newLine:true,values:{answer:{text:'Repeated value '+i}}}))},{id:'two',values:{answer:{text:'Second section'}},extraRows:[]}];
 const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);});
 await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-clear-template',title:'Clear test',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes:[{id:'object',type:'shape',position:{x:150,y:150},style:{width:400,height:300},data:{text:'Open documentation',href:'https://example.com/docs',cardTemplateId:template.id,cardTemplateSnapshot:template,cardSections:sections}}],edges:[],settings:{cardTemplates:[template]},viewport:{x:0,y:0,zoom:1}}});});db.close();
 });
 await page.goto(base+'/app/boards/guest-clear-template',{waitUntil:'networkidle0'});

 await page.click('[data-id="object"]');
 await page.locator('button[role="tab"]::-p-text(Template)').click();
 await page.waitForSelector('details[aria-label="Row 1"]');
 const selectRepeat=id=>page.evaluate(repeat=>{
  const mark=[...document.querySelectorAll('[data-id="object"] [data-field-instance]')].find(e=>JSON.parse(e.dataset.fieldInstance)[1]===repeat);
  const text=document.createTreeWalker(mark,NodeFilter.SHOW_TEXT).nextNode();
  window.getSelection().collapse(text,1);
 },id);
 // Start at a known canvas field, edit two different panel rows, then return
 // directly to this same field without passing through another canvas row.
 await selectRepeat('rep4');
 await page.waitForFunction(()=>document.querySelector('details[aria-label="Row 1 repeat 5"]')?.open);
 await selectRepeat('rep2');
 await page.waitForFunction(()=>document.querySelector('details[aria-label="Row 1 repeat 3"]')?.open);
 await page.evaluate(()=>document.querySelectorAll('#properties-template details[name][open] > summary').forEach(el=>el.click()));
 await page.waitForFunction(()=>document.querySelectorAll('#properties-template [contenteditable=true]').length===0);
 await page.click('details[aria-label="Row 1"] > summary');
 await page.waitForSelector('details[aria-label="Row 1"] [contenteditable=true]');
 assert.equal(await page.$$eval('#properties-template [contenteditable=true]',e=>e.length),2);

 await page.click('details[aria-label="Row 1 repeat 1"] > summary');
 await page.waitForFunction(()=>document.querySelector('details[aria-label="Row 1 repeat 1"]')?.open && !document.querySelector('details[aria-label="Row 1"]')?.open);
 await page.waitForFunction(()=>document.querySelectorAll('#properties-template [contenteditable=true]').length===2);
 const link = 'details[aria-label="Row 1 repeat 1"] input[aria-label="Answer link"]';
 const url = 'https://example.com/answer';
 await page.waitForSelector(link,{visible:true});
 await page.focus(link);
 await page.keyboard.sendCharacter(url);
 assert.equal(await page.$eval(link, element=>element.value), url);
 await page.click('details[aria-label="My row 1"] > summary');
 await page.waitForFunction(()=>document.querySelector('details[aria-label="My row 1"]')?.open && !document.querySelector('details[aria-label="Row 1 repeat 1"]')?.open);
 await page.waitForFunction(url=>[...document.querySelectorAll('[data-id="object"] a')].some(a=>a.href===url && a.textContent.includes('Repeated value 0')),{},url);
 const extra = 'textarea[aria-label="My row 1"]';
 await page.waitForSelector(extra,{visible:true});
 await page.focus(extra);
 await page.keyboard.press('End');
 await page.keyboard.sendCharacter(' परीक्षणम्');
 assert.equal(await page.$eval(extra,element=>element.value),'Extra note परीक्षणम्');
 await page.waitForFunction(()=>document.querySelector('[data-id="object"]').textContent.includes('Extra note परीक्षणम्'));
 // Canvas caret navigation must also replace the currently open inspector row.
 await page.$eval(extra, element=>element.blur());
 await selectRepeat('rep2');
 await page.waitForFunction(()=>document.querySelector('details[aria-label="Row 1 repeat 3"]')?.open && !document.querySelector('details[aria-label="My row 1"]')?.open);
 assert.equal(await page.$$eval('#properties-template details[name][open]',els=>els.length),1);
 console.log('PASS: with live sync off a typed link survives a row switch and the extra row syncs after a pause');
 console.log('PASS: opening regular, repeated, extra and canvas-targeted rows collapses the previous row and unmounts inactive editors');
} finally {await browser.close();}
