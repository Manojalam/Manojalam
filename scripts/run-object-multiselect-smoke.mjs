import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page = await browser.newPage(); page.setDefaultTimeout(10000);
const base = process.env.BOARD_TEST_URL ?? 'http://localhost:3095';
try {
 await page.setViewport({width:1800,height:1100}); await page.goto(base);
 await page.evaluate(async()=>{
 const template={id:'clear-test',name:'Clear test',rows:[{id:'r',indent:0,fields:[{id:'group',label:'Parts',kind:'multipart',color:'#ffffff',parts:[{id:'answer',label:'Answer',kind:'sutra',color:'#ffffff'},{id:'last',label:'Last part',kind:'text',color:'#ffffff'}]}]}],style:{fillColor:'',borderColor:'',textColor:'#ffffff',fontSize:22,lineSpacing:1.5,width:400}};
 const sections=[{id:'one',values:{answer:{text:'Open documentation'}},extraRows:['Extra note'],rowRepeats:[{id:'rep',rowId:'r',values:{answer:{text:'Repeated value'}}}]},{id:'two',values:{answer:{text:'Second section'}},extraRows:[]}];
 const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);});
 await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-clear-template',title:'Clear test',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes:[...['object','second','third'].map((id,i)=>({id,type:'shape',position:{x:100+i*400,y:150},style:{width:350,height:300},data:{text:'Open documentation',cardTemplateId:template.id,cardTemplateSnapshot:template,cardSections:sections}})),{id:'table',type:'table',position:{x:100,y:650},style:{width:500,height:180},data:{table:{columns:[{id:'c',name:'Column'}],rows:[{id:'r',cells:['Table text']}]}}}],edges:[],settings:{cardTemplates:[template]},viewport:{x:0,y:0,zoom:1}}});});db.close();
 });
 await page.goto(base+'/app/boards/guest-clear-template',{waitUntil:'networkidle0'});

 const selected=()=>page.$$eval('.react-flow__node.selected',els=>els.map(e=>e.dataset.id).sort());
 const text=id=>'[data-id="'+id+'"] [data-field-instance]';
 const modified=async(key,selector)=>{await page.keyboard.down(key);await page.click(selector);await page.keyboard.up(key);};
 await page.click(text('object'));
 await new Promise(r=>setTimeout(r,400));
 assert.deepEqual(await selected(),['object']);
 await modified('Shift',text('second'));
 assert.deepEqual(await selected(),['object','second']);
 await modified('Shift',text('third'));
 assert.deepEqual(await selected(),['object','second','third']);
 await modified('Shift',text('second'));
 assert.deepEqual(await selected(),['object','third']);
 await modified('Shift','[data-id="table"] [data-row]');
 assert.deepEqual(await selected(),['object','table','third']);
 await modified('Shift','[data-id="table"] [data-row]');
 assert.deepEqual(await selected(),['object','third']);
 await modified('Control',text('second'));
 assert.deepEqual(await selected(),['object','second','third']);
 await page.locator('button[role="tab"]::-p-text(Arrange)').click();
 await page.click('button[title="Align top"]');
 const tops=await page.$$eval('.react-flow__node.selected',els=>els.map(e=>e.getBoundingClientRect().top));
 assert.ok(Math.max(...tops)-Math.min(...tops)<1);
 console.log('PASS: Shift-click template text adds/removes objects, mixes tables, Ctrl-click works, and Arrange applies to the selection');
} finally {await browser.close();}
