const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const assert = require('node:assert/strict');
const { webpack } = require('next/dist/compiled/webpack/webpack');
const puppeteer = require('puppeteer-core');
const dir = path.resolve('.tmp/one-time-gap-browser');
fs.mkdirSync(dir, { recursive: true });
for (const [source, name] of [['src/components/ui/input.tsx','input'],['src/components/ui/button.tsx','button'],['src/components/canvas/SelectionGapControls.tsx','controls']]) {
 let code = fs.readFileSync(source,'utf8').replace('"@/components/ui/input"','"./input.js"').replace('"@/components/ui/button"','"./button.js"').replace('import { cn } from "@/lib/utils";', 'const cn = (...values: unknown[]) => values.filter(Boolean).join(" ");');
 fs.writeFileSync(path.join(dir,name+'.js'), ts.transpileModule(code,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText);
}
fs.writeFileSync(path.join(dir,'entry.js'), `import React from 'react';import {createRoot} from 'react-dom/client';import {SelectionGapControls} from './controls.js';function App(){const [calls,set]=React.useState([]);const [count,add]=React.useState(2);return React.createElement('div',null,React.createElement(SelectionGapControls,{horizontal:28,vertical:40,onApply:(axis,gap)=>set(old=>[...old,{axis,gap}])}),React.createElement('button',{id:'create',onClick:()=>add(count+1)},'Create object'),React.createElement('output',null,JSON.stringify({calls,count})));}createRoot(document.getElementById('root')).render(React.createElement(App));`);
(async()=>{
 await new Promise((resolve,reject)=>webpack({mode:'development',entry:path.join(dir,'entry.js'),output:{path:dir,filename:'bundle.js'},devtool:false},(err,stats)=>err||stats.hasErrors()?reject(err||stats.toString()):resolve()));
 const browser=await puppeteer.launch({executablePath:process.env.BOARD_TEST_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const page=await browser.newPage(); await page.setContent('<div id="root"></div>');await page.addScriptTag({path:path.join(dir,'bundle.js')});
  const x='[aria-label="Horizontal gap between objects"]',y='[aria-label="Vertical gap between objects"]';
  await page.waitForSelector(x);
  const edit=async(selector,value)=>{await page.click(selector);await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');await page.keyboard.type(value);};
  const state=()=>page.$eval('output',el=>JSON.parse(el.textContent));
  await edit(x,'120.5');await page.keyboard.press('Tab');assert.deepEqual((await state()).calls,[]);
  await page.click('#create');assert.equal((await state()).count,3);assert.deepEqual((await state()).calls,[]);
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Apply horizontal gap').click());
  assert.deepEqual((await state()).calls,[{axis:'x',gap:120.5}]);
  await page.click('#create');assert.equal((await state()).calls.length,1);
  await edit(y,'12.375');await page.keyboard.press('Enter');assert.deepEqual((await state()).calls[1],{axis:'y',gap:12.375});
  await edit(x,'99');await page.keyboard.press('Escape');await page.click('#create');assert.equal((await state()).calls.length,2);
  await edit(x,'');await page.keyboard.press('Backspace');await page.keyboard.press('Enter');assert.equal((await state()).calls.length,2);
  console.log('PASS: decimal keyboard drafts; Tab/blur and unrelated creation update never apply; explicit axis-only Apply/Enter; no automatic reapplication; Escape and empty input.');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
