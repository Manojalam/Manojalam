import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page = await browser.newPage(); page.setDefaultTimeout(10000); page.on("dialog", dialog=>dialog.accept());
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3095';
try {
 await page.setViewport({width:1500,height:1000}); await page.goto(base);
 await page.evaluate(async()=>{
 const template={id:'clear-test',name:'Clear test',rows:[{id:'r',indent:0,fields:[{id:'word',label:'Word',kind:'text',color:'#ffffff'},{id:'answer',label:'Answer',kind:'sutra',color:'#ffffff'}]}],style:{fillColor:'',borderColor:'',textColor:'#ffffff',fontSize:22,lineSpacing:1.5,width:400}};
 const sections=[{id:'one',values:{word:{text:'भवति'},answer:{text:'Open documentation',href:'https://example.com/docs'}},extraRows:['Extra note'],rowRepeats:[{id:'rep',rowId:'r',values:{answer:{text:'Repeated value'}}}]},{id:'two',values:{answer:{text:'Second section'}},extraRows:[]}];
 const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);});
 await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-clear-template',title:'Clear test',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes:[{id:'object',type:'shape',position:{x:150,y:150},style:{width:400,height:300},data:{text:'Open documentation',href:'https://example.com/docs',cardTemplateId:template.id,cardTemplateSnapshot:template,cardSections:sections}}],edges:[],settings:{cardTemplates:[template]},viewport:{x:0,y:0,zoom:1}}});});await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;const request=tx.objectStore('boards').get('guest-clear-template');request.onsuccess=()=>{const b=request.result;b.id='guest-find-table';b.content.nodes=[{id:'object',type:'table',position:{x:100,y:100},data:{table:{columns:[{id:'col',name:'Column'}],rows:[{id:'ordinary',cells:['Regular text']},{id:'row',cells:['Cell text'],templates:{col:{template,sections,independent:true}}}]}}}];tx.objectStore('boards').put(b);};});db.close();
 });

 const find = async (expected) => {
   await page.keyboard.down("Control");
   await page.keyboard.press("f");
   await page.keyboard.up("Control");
   await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Search board");
   assert.equal(await page.$eval('[aria-label="Search scope"]', el => el.value), expected);
   await page.keyboard.press("Escape");
   await page.waitForSelector('[role="search"]', { hidden: true });
 };
 await page.goto(base + '/app/boards/guest-clear-template', { waitUntil: 'domcontentloaded' });
 const word = '[data-id="object"] [data-field-label="word"]';
 await page.locator(word).click();
 await page.waitForSelector('[data-inline-template] textarea[aria-label="Word"]');
 await find('selection');
 await page.locator(word).click();
 await page.keyboard.press("Tab");
 await page.waitForSelector('[data-inline-template-popup] [role="combobox"]');
 await find('selection');
 await page.goto(base + '/app/boards/guest-find-table', { waitUntil: 'domcontentloaded' });
 await page.locator('[data-cell-row="ordinary"]').click();
 await page.waitForSelector('[data-cell-row="ordinary"] [contenteditable=true]');
 await find('cells');
 await page.locator(word).click();
 await page.waitForSelector('[data-cell-row="row"] [data-inline-template] textarea[aria-label="Word"]');
 await find('cells');
 await page.locator('[data-cell-row="row"] textarea[data-table-input]').click();
 await find('cells');
 console.log('PASS: Ctrl+F from object, inline template field, sūtra lookup, ordinary cell and extra table text across two boards');
} finally {await browser.close();}
