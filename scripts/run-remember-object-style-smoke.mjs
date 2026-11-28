import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage();
const base=process.env.BOARD_TEST_URL??'http://localhost:3096';
try {
 await page.setViewport({width:1500,height:1000});await page.goto(base);
 await page.evaluate(async()=>{
  const req=indexedDB.open('manojalam-guest-boards',1);req.onupgradeneeded=()=>req.result.createObjectStore('boards',{keyPath:'id'});
  const db=await new Promise(resolve=>req.onsuccess=()=>resolve(req.result));
  await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-shape-tool',title:'Shapes',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes:[{id:'styled',type:'shape',position:{x:100,y:150},style:{width:200,height:100},data:{text:'Keep this content separate',shapeType:'rectangle',fillColor:'#ffccaa',fillOpacity:0.7,borderColor:'#117733',borderWidth:4,borderStyle:'dashed',fontFamily:'Georgia',fontSize:29,fontWeight:'bold',textColor:'#112244',textAlign:'right',textVerticalAlign:'bottom',textPadding:18,surfaceEffect:'raised'}}],edges:[],settings:{},viewport:{x:0,y:0,zoom:1}}});});db.close();
 });
 await page.goto(base+'/app/boards/guest-shape-tool',{waitUntil:'networkidle0'});
 await page.click('[data-id="styled"]');
 await page.click('button[aria-label="Choose shape"]');await page.click('button[aria-label="Diamond"]');
 assert.equal(await page.$eval('button[aria-label="Draw Diamond"]',e=>e.getAttribute('aria-pressed')),'true');
 await page.mouse.click(700,300);await page.waitForSelector('.react-flow__node-shape');
 await page.keyboard.press('Escape');
 await page.click('button[aria-label="Draw Diamond"]');
 assert.equal(await page.$('button[aria-label="Diamond"]'),null);
 await page.mouse.click(700,700);
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node-shape').length===3);
 await new Promise(r=>setTimeout(r,2300));
 const types=await page.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onsuccess=()=>resolve(r.result)});const board=await new Promise(resolve=>{const r=db.transaction('boards').objectStore('boards').get('guest-shape-tool');r.onsuccess=()=>resolve(r.result)});db.close();return board.content.nodes.filter(n=>n.id!=="styled").map(n=>n.data)});
 for(const data of types){assert.equal(data.shapeType,'diamond');assert.equal(data.text,'');assert.equal(data.fillColor,'#ffccaa');assert.equal(data.borderColor,'#117733');assert.equal(data.borderWidth,4);assert.equal(data.borderStyle,'dashed');assert.equal(data.fontSize,29);assert.equal(data.fontFamily,'Georgia');assert.equal(data.textAlign,'right');assert.equal(data.textVerticalAlign,'bottom');assert.equal(data.surfaceEffect,'raised');}
 await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('button[aria-label="Draw Diamond"]');
 await page.click('button[aria-label="Choose shape"]');await page.waitForSelector('button[aria-label="Diamond"]');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('manojalam-object-style:shape')).fillColor),'#ffccaa');
 console.log('PASS: new shapes reuse selected appearance and typography, keep chosen shape and empty content, and persist preference');
} finally {await browser.close();}

