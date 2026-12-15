import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { openTableGroup } from './table-properties.mjs';
const base=process.env.BOARD_TEST_URL??'http://localhost:3093';
const browser=await puppeteer.launch({executablePath:process.env.BOARD_TEST_BROWSER??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage();page.on('dialog',d=>d.accept());const errors=[];page.on('pageerror',e=>errors.push(e.message));
const tab = async label => {
  const button = await page.waitForFunction(label => [...document.querySelectorAll('[data-properties-header] [role="tab"]')].find(el => el.textContent === label), {}, label);
  await button.asElement().click();
  await page.waitForFunction(label => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent === label, {}, label);
  const overflow = await page.$eval('#board-properties [role=tabpanel]', panel => panel.scrollWidth - panel.clientWidth);
  assert.ok(overflow <= 1, label + ' overflows by ' + overflow + 'px');
};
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
 assert.equal(await page.$('[data-properties-header] [aria-label="Add child"]'),null);
 // Keyboard navigation must not also trigger the canvas creation shortcuts.
 await page.focus('#properties-tab-template');
 await page.keyboard.press('ArrowLeft');
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'properties-tab-text');
 await page.keyboard.press('Home');
 await page.keyboard.press('Tab');
 assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Fill');
 await page.keyboard.press('Enter');
 assert.equal(await page.$eval('[aria-label="Fill"]',el=>el.getAttribute('aria-expanded')),'false');
 await page.keyboard.press('Space');
 await page.waitForSelector('[aria-label="Choose fill color"]',{visible:true});
 assert.equal(await page.$$eval('.react-flow__node',els=>els.length),1,'Inspector keys must not create objects');
 await tab('Actions');
 assert.ok(await page.$('[aria-label="Duplicate"]'));
 await tab('Sūtra lookup');
 assert.ok(await page.$('section[aria-label="Sūtra lookup"]'));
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
 await tab('Template');assert.ok(await page.$eval('#properties-template',el=>el.getBoundingClientRect().height>550));
 await page.evaluate(async()=>{
  const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onsuccess=()=>resolve(r.result)});
  await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;tx.objectStore('boards').put({id:'guest-matrix-tabs',title:'Matrix',storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes:[{id:'matrix',type:'shape',position:{x:100,y:200},style:{width:400,height:200},data:{text:'Matrix',layoutMode:'matrix'}}],edges:[],settings:{},viewport:{x:0,y:0,zoom:1}}})});db.close();
 });
 await page.goto(base+'/app/boards/guest-matrix-tabs',{waitUntil:'networkidle0'});
 await page.$eval('.react-flow__node',el=>el.click());await page.click('[aria-label="Object properties"]');
 assert.equal(await page.$$eval('[data-properties-header] [role=tab]',els=>els.some(el=>['Size','Structure','Data'].includes(el.textContent))),false);
 await tab('Matrix');assert.match(await page.$eval('#board-properties',el=>el.innerText),/Matrix table/i);
 await tab('Style');
 await page.click('[aria-label="Choose fill color"]');
 await page.waitForSelector('[aria-label="Color wheel families, light to dark"]',{visible:true});
 await tab('Shape');
 await tab('Template');
 await page.click('#properties-template summary::-p-text(From other boards)');
 await page.waitForSelector('#properties-template [aria-label="Templates from all boards"]');
 await page.setViewport({width:900,height:750});
 const compact=await page.$eval('#properties-template',el=>el.getBoundingClientRect().height);assert.ok(compact>500,String(compact));
 await page.setViewport({width:390,height:844});
 await page.waitForFunction(()=>document.querySelector('#board-properties').getBoundingClientRect().height < 550);
 for(const label of ['Style','Matrix','Text','Shape','Arrange','Actions']) await tab(label);
 assert.ok(await page.$eval('#board-properties [role=tabpanel]',el=>el.clientHeight>260));
 await page.setViewport({width:1600,height:950});
 await page.evaluate(async()=>{
  const db=await new Promise(resolve=>{const r=indexedDB.open('manojalam-guest-boards',1);r.onsuccess=()=>resolve(r.result)});
  await new Promise(resolve=>{const tx=db.transaction('boards','readwrite');tx.oncomplete=resolve;
   for(const mode of ['list','mindMap','topDown','radial']) tx.objectStore('boards').put({id:'guest-context-'+mode,title:mode,storageMode:'local',accessRole:'owner',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),content:{nodes:[{id:'root',type:'shape',position:{x:100,y:180},data:{text:'Root',layoutMode:mode},style:{width:240,height:90}},{id:'child',type:'mindmap',position:{x:430,y:180},data:{text:'Child'},style:{width:240,height:90}}],edges:[{id:'e',source:'root',target:'child'}],settings:{},viewport:{x:0,y:0,zoom:1}}});
  });db.close();
 });
 for(const [mode,label] of [['list','List'],['mindMap','Mind map'],['topDown','Tree'],['radial','Radial']]) {
  await page.goto(base+'/app/boards/guest-context-'+mode,{waitUntil:'networkidle0'});
  await page.$eval('.react-flow__node[data-id="child"]',el=>el.click());await page.click('[aria-label="Object properties"]');
  await tab(label);
  assert.ok(await page.$('#board-properties [aria-label="Child order"]'),label+' inherited child context');
  await tab('Arrange');assert.ok(await page.$('#board-properties [aria-label="Object position x"]'));
  await tab('Actions');
  assert.ok(await page.$('#board-properties [aria-label="Edit & share"]'));
 }
 assert.deepEqual(errors,[]);console.log('PASS fixed shared tabs, full-height template, table-specific tools and retained inline selection');
}catch(e){await page.screenshot({path:'.tmp/properties-tabs-failure.png'}).catch(()=>{});throw e}finally{await browser.close()}
