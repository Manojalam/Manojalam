const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const assert = require('node:assert/strict');
const { webpack } = require('next/dist/compiled/webpack/webpack');
const puppeteer = require('puppeteer-core');
const dir = path.resolve('.tmp/gap-number-browser');
fs.mkdirSync(dir, { recursive: true });
for (const [source, name] of [['src/components/ui/input.tsx','input'],['src/components/canvas/ExactNumberField.tsx','number']]) {
  let code = fs.readFileSync(source,'utf8').replace('"@/components/ui/input"','"./input.js"').replace('import { cn } from "@/lib/utils";', 'const cn = (...values: unknown[]) => values.filter(Boolean).join(" ");');
  fs.writeFileSync(path.join(dir,name+'.js'), ts.transpileModule(code,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText);
}
fs.writeFileSync(path.join(dir,'entry.js'), `import React from 'react';import {createRoot} from 'react-dom/client';import {ExactNumberField} from './number.js';function App(){const [v,set]=React.useState(28);const [optional,setOptional]=React.useState(20);return React.createElement('div',null,React.createElement(ExactNumberField,{label:'spacing',allowClear:false,value:v,min:0,onCommit:set}),React.createElement(ExactNumberField,{label:'optional',value:optional,min:8,max:100,onCommit:setOptional}),React.createElement('output',null,JSON.stringify({v,optional})));}createRoot(document.getElementById('root')).render(React.createElement(App));`);
(async()=>{
 await new Promise((resolve,reject)=>webpack({mode:'development',entry:path.join(dir,'entry.js'),output:{path:dir,filename:'bundle.js'},devtool:false},(err,stats)=>err||stats.hasErrors()?reject(err||stats.toString()):resolve()));
 const browser=await puppeteer.launch({executablePath:process.env.BOARD_TEST_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const page=await browser.newPage(); await page.setContent('<div id="root"></div>');await page.addScriptTag({path:path.join(dir,'bundle.js')});
  const edit=async(selector,value)=>{await page.click(selector);await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');await page.keyboard.type(value);};
  const state=()=>page.$eval('output',el=>JSON.parse(el.textContent));
  await page.waitForSelector('input');
  await edit('[aria-label=spacing]','2');await page.keyboard.press('Tab');assert.equal((await state()).v,2);
  await edit('[aria-label=spacing]','1.5');assert.equal((await state()).v,2);await page.keyboard.press('Tab');assert.equal((await state()).v,1.5);
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'optional');
  await edit('[aria-label=spacing]','1.375');await page.keyboard.press('Enter');assert.equal((await state()).v,1.375);
  assert.equal(await page.$eval('[aria-label=spacing]', el=>el.value),'1.375');
  await edit('[aria-label=spacing]','3');await page.keyboard.press('Escape');assert.equal((await state()).v,1.375);
  await edit('[aria-label=spacing]','');await page.keyboard.press('Backspace');await page.keyboard.press('Tab');assert.equal((await state()).v,1.375);
  await edit('[aria-label=optional]','');await page.keyboard.press('Backspace');await page.keyboard.press('Tab');assert.equal((await state()).optional,undefined);
  await edit('[aria-label=optional]','25.5');await page.keyboard.press('Enter');assert.equal((await state()).optional,25.5);
  await edit('[aria-label=spacing]','120.5');await page.keyboard.press('Enter');assert.equal((await state()).v,120.5);
  await edit('[aria-label=spacing]','0');await page.keyboard.press('Tab');assert.equal((await state()).v,0);
  console.log('PASS: decimal re-entry, Tab/Enter commit, Escape restore, required blank restore, optional inheritance, full decimal precision, unrestricted gap sizes and zero gap.');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
