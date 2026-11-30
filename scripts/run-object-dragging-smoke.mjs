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


 const positions=()=>page.$$eval('.react-flow__node',els=>Object.fromEntries(els.map(e=>[e.dataset.id,{x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y}])));
 const drag=async(selector,dx,dy)=>{const box=await page.$eval(selector,e=>{const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}});await page.mouse.move(box.x,box.y);await page.mouse.down();await page.mouse.move(box.x+dx,box.y+dy,{steps:12});await page.mouse.up();await new Promise(r=>setTimeout(r,300));};
 await page.click('[data-id="object"] [data-field-instance]');
 await page.waitForSelector('[data-id="object"] [data-object-move-handle]');
 const first=await positions();
 await drag('[data-id="object"] [data-object-move-handle]',60,50);
 const single=await positions();assert.ok(single.object.x-first.object.x>40);assert.ok(single.object.y-first.object.y>30);
 await page.keyboard.down('Shift');await page.click('[data-id="second"] [data-field-instance]');await page.keyboard.up('Shift');
 await page.waitForSelector('[data-id="second"] [data-selection-drag-surface]');
 const before=await positions();
 await drag('[data-id="second"] [data-selection-drag-surface]',50,60);
 const after=await positions();
 assert.ok(after.second.x-before.second.x>30);
 assert.ok(Math.abs((after.second.x-before.second.x)-(after.object.x-before.object.x))<1);
 assert.ok(Math.abs((after.second.y-before.second.y)-(after.object.y-before.object.y))<1);
 assert.deepEqual(after.third,before.third);
 await page.keyboard.down('Shift');await page.click('[data-id="table"] [data-row]');await page.keyboard.up('Shift');
 const mixedBefore=await positions();
 await drag('[data-id="table"] [data-selection-drag-surface]',45,-40);
 const mixedAfter=await positions();
 assert.ok(mixedAfter.table.x-mixedBefore.table.x>25);
 for(const id of ['object','second'])assert.ok(Math.abs((mixedAfter.table.x-mixedBefore.table.x)-(mixedAfter[id].x-mixedBefore[id].x))<1);
 assert.equal(await page.$$eval('.react-flow__node.selected',els=>els.length),3);
 await page.keyboard.down('Control');await page.keyboard.press('z');await page.keyboard.up('Control');
 await new Promise(r=>setTimeout(r,300));
 const undone=await positions();
 for(const id of ['object','second','table']){assert.ok(Math.abs(undone[id].x-mixedBefore[id].x)<1);assert.ok(Math.abs(undone[id].y-mixedBefore[id].y)<1);}
 console.log('PASS: single template drag handle; dragging selected text bodies moves the group; mixed tables and shapes move together without moving unselected objects');
}finally{await browser.close();}
