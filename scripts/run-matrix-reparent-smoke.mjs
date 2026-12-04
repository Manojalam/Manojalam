import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage(); page.on("pageerror",e=>console.log("PAGE ERROR",e.message)); page.on("console",m=>{if(m.type()==="error")console.log(m.text())});
const base=process.env.BOARD_TEST_URL??'http://localhost:3095';
const id='guest-matrix-reparent';
try{
 await page.setViewport({width:1600,height:1000});await page.goto(base);
 await page.evaluate(async id=>{
 const nodes=[['root',null],['a','root'],['b','root'],['child','a'],['leaf','child']].map(([id,parentId],i)=>({id,type:'shape',position:{x:80+i*210,y:200},style:{width:180,height:100},data:{text:id,shapeType:'rectangle',...(parentId?{parentId,matrixRootId:'root'}:{layoutMode:'matrix'})}}));
 nodes.push(...['plain1','plain2'].map((id,i)=>({id,type:'shape',position:{x:100+i*250,y:700},style:{width:180,height:100},data:{text:id,shapeType:'rectangle'}})));
 const edges=nodes.filter(n=>n.data.parentId).map(n=>({id:'e-'+n.id,source:n.data.parentId,target:n.id,data:{hiddenInMatrix:true}}));
 const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});r.onsuccess=()=>resolve(r.result)});
 await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id,title:'Matrix reparent regression',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes,edges,settings:{},viewport:{x:0,y:0,zoom:1}}})});db.close();
 },id);
 await page.goto(base+'/app/boards/'+id,{waitUntil:'networkidle0'});
 const read=()=>page.evaluate(async id=>{const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onsuccess=()=>resolve(r.result)});return await new Promise(resolve=>{const r=db.transaction('boards').objectStore('boards').get(id);r.onsuccess=()=>{resolve(r.result.content);db.close()}})},id);
 const until=async check=>{for(let i=0;i<40;i++){const board=await read();if(check(board))return board;await new Promise(r=>setTimeout(r,250));}throw Error('Saved board did not match expectation')};
 const dragTo=async(source,target)=>{
 await page.waitForSelector(`[data-id="${source}"]`); await page.click(`[data-id="${source}"]`);
 const handle=`[data-id="${source}"] [data-object-move-handle]`;
 await page.waitForSelector(handle);
 const start=await page.$eval(handle,e=>{const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}});
 const end=await page.$eval(`[data-id="${target}"]`,e=>{const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}});
 await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:20});await page.mouse.up();
 };
 await dragTo('child','b');
 let board=await until(b=>b.nodes.find(n=>n.id==='child').data.parentId==='b');
 assert.equal(board.nodes.find(n=>n.id==='leaf').data.parentId,'child');
 assert.equal(board.edges.find(e=>e.target==='child').source,'b');
 await page.mouse.click(1200,850);await page.keyboard.down('Control');await page.keyboard.press('z');await page.keyboard.up('Control');
 await until(b=>b.nodes.find(n=>n.id==='child').data.parentId==='a');
 await dragTo('plain1','plain2');
 await new Promise(r=>setTimeout(r,1600));board=await read();
 assert.ok(!board.nodes.find(n=>n.id==='plain1').data.parentId);
 assert.ok(!board.edges.some(e=>e.target==='plain1'));
 console.log('PASS: real Matrix child drag reparents, branch remains intact, undo restores parent, plain overlap does not link');
}catch(error){console.log(await page.url(),await page.evaluate(()=>document.body.innerText.slice(0,2500)));throw error;}finally{await browser.close()}
