import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { openTableGroup } from './table-properties.mjs';
const base=process.env.BOARD_TEST_URL??'http://localhost:3093';
const browser=await puppeteer.launch({executablePath:process.env.BOARD_TEST_BROWSER??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage();page.on('dialog',d=>d.accept());const errors=[];page.on('pageerror',e=>errors.push(e.message));
const tab=async label=>{const handle=await page.waitForFunction(label=>[...document.querySelectorAll('[data-properties-header] [role="tab"]')].find(el=>el.textContent===label),{},label);await handle.asElement().click()};
const templateCell='[data-id="table"] [data-row="one"][data-column="B"]';
const richCell='[data-id="table"] [data-row="one"][data-column="A"]';
try{
 await page.setViewport({width:1600,height:950});await page.goto(base);
 await page.evaluate(async()=>{
  const template={id:'t',name:'Prakriya',style:{fontSize:22,lineSpacing:1.5,width:400,textColor:'#333333',fillColor:'',borderColor:''},rows:[{id:'form',indent:0,collapsible:true,fields:[{id:'form',label:'Form',kind:'text',color:'#be185d'}]},{id:'steps',indent:0,collapseParentId:'form',fields:[{id:'steps',label:'Steps',kind:'text',color:'#2563eb'}]}]};
  const card={template,independent:true,sections:[{id:'first',values:{form:{text:'भवति',richText:'<strong>भवति</strong>'},steps:{text:'भू + तिप्'}},extraRows:[]}]};
  const table={columns:['A','B','C'].map(id=>({id,name:id})),rows:[{id:'one',cells:['भवति','b1','c1'],richCells:{A:'<p><strong>भवति</strong></p>'},templates:{B:card}},{id:'two',cells:['a2','b2','c2']}]};
  const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onupgradeneeded=()=>r.result.createObjectStore('boards',{keyPath:'id'});r.onsuccess=()=>resolve(r.result)});
  await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-convert',title:'Table conversion',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes:[{id:'table',type:'table',position:{x:80,y:200},style:{width:900,height:240},data:{table}}],edges:[],settings:{cardTemplates:[template]},viewport:{x:0,y:0,zoom:1}}})});db.close();
 });

 await page.goto(base+'/app/boards/guest-convert',{waitUntil:'networkidle0'});
 await page.click(templateCell);
 await page.waitForSelector(templateCell+' [data-inline-template] textarea',{visible:true});
 await tab('Template');
 await page.waitForSelector('#properties-template',{visible:true});
 const layout=await page.evaluate(()=>{
   const header=document.querySelector('[data-properties-header]').getBoundingClientRect();
   const content=document.querySelector('#properties-template').getBoundingClientRect();
   return {header:header.height,content:content.height,bottom:content.bottom,viewport:innerHeight};
 });
 assert.ok(layout.content>550,JSON.stringify(layout));assert.ok(layout.bottom<=layout.viewport+1);
 assert.equal(await page.$$eval('#board-properties [role="tablist"]',els=>els.length),1);
 assert.equal(await page.$$eval('#board-properties [aria-label="Object properties tabs"]',els=>els.filter(el=>el.getBoundingClientRect().height).length),0);
 await page.screenshot({path:'.tmp/properties-template-tabs.png'});
 assert.deepEqual(await page.$$eval('[data-properties-header] [role=tab]',els=>els.map(el=>el.textContent)),['Style','Text','Template','Sūtra lookup','Table','Arrange','Actions']);
 await tab('Table');await openTableGroup(page,'whole');
 await page.waitForSelector('#board-properties [aria-label="Selected item width"]',{visible:true});
 await page.waitForSelector('#properties-table-tools [aria-label="Table tools"]',{visible:true});
 assert.ok(await page.$eval('#properties-table-tools',el=>el.getBoundingClientRect().height>100));
 assert.ok(await page.$eval('#properties-table-tools',el=>el.scrollWidth<=el.clientWidth+1),'Table controls fit the sidebar');
 assert.equal(await page.$$eval('.react-flow__node [aria-label="Table tools"]',els=>els.length),0,'Table controls leave the canvas');
 await tab('Style');assert.equal(await page.$eval('#properties-table-tools',el=>el.getBoundingClientRect().height),0);
 assert.equal(await page.$$eval('#board-properties h3',els=>els.filter(el=>el.getBoundingClientRect().height&&el.textContent==='table').length),0);
 await tab('Template');
 // Template fields use inline inputs. Select formatted text in the adjacent rich-text cell.
 await page.click(richCell);
 await page.waitForSelector(richCell+' .ProseMirror[contenteditable=true]');
 await page.$eval(richCell+' .ProseMirror',editor=>{
  editor.focus();const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);let text;while(text=walker.nextNode())if(text.textContent.includes('भवति'))break;
  const range=document.createRange();range.selectNodeContents(text);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);document.dispatchEvent(new Event('selectionchange'));
 });
 await tab('Text');await page.waitForSelector('#board-properties [title="Underline"]');await page.click('#board-properties [title="Underline"]');
 assert.equal(await page.evaluate(()=>getSelection().toString()),'भवति');

 const toolbar='#board-properties [data-universal-text-tools="editor-toolbar"]';
 assert.deepEqual(await page.$$eval(toolbar+' > section > h3',els=>els.map(el=>el.textContent)),['Character style','Lists','Alignment & spacing','Font & size','Text color & highlight','Formatting, symbols & links']);
 const fits=async()=>{
  const geometry=await page.evaluate(()=>{
   const sidebar=document.querySelector('#board-properties').getBoundingClientRect();
   return [...document.querySelectorAll('#board-properties [data-text-option-panel]')].filter(el=>el.getBoundingClientRect().width).map(el=>{const b=el.getBoundingClientRect();return {position:getComputedStyle(el).position,left:b.left-sidebar.left,right:sidebar.right-b.right,overflow:el.scrollWidth-el.clientWidth}});
  });
  assert.ok(geometry.length);for(const g of geometry){assert.equal(g.position,'static');assert.ok(g.left>=0&&g.right>=0&&g.overflow<=1,JSON.stringify(g));}
 };
 await page.click(toolbar+' [aria-label="Font family"]');await fits();
 await page.click(toolbar+' [aria-label="Font size presets"]');await fits();
 await page.click(toolbar+' [aria-label="Text color"]');await fits();
 assert.equal(await page.evaluate(()=>getSelection().toString()),'भवति');
 await page.setViewport({width:900,height:750});await fits();
 await page.screenshot({path:'.tmp/sidebar-text-colour.png'});
 await page.click(toolbar+' [data-app-color-picker] button[aria-pressed]');
 assert.equal(await page.evaluate(()=>getSelection().toString()),'भवति');
 await page.click(toolbar+' [aria-label="Highlight color"]');await fits();
 await page.click(toolbar+' [aria-label="Highlight color"]');
 await page.click(toolbar+' [aria-label="Add link"]');
 await page.waitForSelector('#board-properties form[aria-label="Add link"]');await fits();
 assert.equal(await page.$('[role="dialog"]'),null);
 await page.locator('#board-properties input[inputmode="url"]').fill('https://example.com');
 await page.click('#board-properties form button[type="submit"]');
 await page.waitForSelector(richCell+' a[href^="https://example.com"]');
 assert.deepEqual(errors,[]);console.log('PASS labelled icons, inline font/size/colour/highlight/link panels, narrow sidebar bounds and preserved Sanskrit selection');
}catch(e){await page.screenshot({path:'.tmp/sidebar-text-tools-failure.png'}).catch(()=>{});throw e}finally{await browser.close()}
