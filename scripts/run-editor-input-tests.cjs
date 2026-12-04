const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { webpack } = require('next/dist/compiled/webpack/webpack');
const puppeteer = require('puppeteer-core');
const directory = path.resolve('.tmp/editor-input-tests');
fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(path.join(directory, 'loader.cjs'), `const ts=require(${JSON.stringify(require.resolve('typescript'))});module.exports=source=>ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText;`);
fs.writeFileSync(path.join(directory, 'entry.js'), `
import React from 'react';import {createRoot} from 'react-dom/client';import {RichTextEditor} from '@/components/canvas/RichTextEditor';import {TemplateValueEditor} from '@/components/canvas/TemplateValueEditor';import {useCanvasStore} from '@/store/canvas-store';import {newHomeworkTemplate,renderCardSections} from '@/lib/canvas/card-templates';
const template=newHomeworkTemplate('test');const sections=[{id:'section',values:{question:{text:'१८.१भि'}},extraRows:[]}];const data={cardTemplateId:'test',cardSections:sections,richText:renderCardSections(template,sections).richText};useCanvasStore.setState({nodes:[{id:'object',type:'shape',position:{x:0,y:0},data}],settings:{...useCanvasStore.getState().settings,customTextColors:[],customHighlightColors:[],customColors:[],cardTemplates:[template]},layers:[]});window.store=useCanvasStore;
function App(){const node=useCanvasStore(s=>s.nodes[0]);return React.createElement(React.Fragment,null,React.createElement(RichTextEditor,{nodeId:'object',initialContent:node.data.richText,editable:true,onChange:html=>useCanvasStore.getState().updateNodeData('object',{richText:html})}),React.createElement(TemplateValueEditor,{id:'form',label:'Form',value:node.data.cardSections[0].values.question,disabled:false,onChange:value=>{const sections=structuredClone(node.data.cardSections);sections[0].values.question={...sections[0].values.question,...value};useCanvasStore.getState().updateCardSections('object',sections,false);}}));}createRoot(document.getElementById('editor')).render(React.createElement(App));
`);
(async () => {
 await new Promise((resolve,reject)=>webpack({mode:'development',entry:path.join(directory,'entry.js'),output:{path:directory,filename:'bundle.js'},resolve:{extensions:['.js','.ts','.tsx'],alias:{'@':path.resolve('src')}},module:{rules:[{test:/\.tsx?$/,exclude:/node_modules/,use:path.join(directory,'loader.cjs')}]},plugins:[new webpack.DefinePlugin({'process.env.NEXT_PUBLIC_SUPABASE_URL':'""','process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':'""'})],devtool:false},(error,stats)=>error||stats.hasErrors()?reject(error||stats.toString()):resolve()));
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const page=await browser.newPage();
  await page.setContent('<div id="editor"></div>');
  await page.evaluate(()=>window.process={env:{}});
  await page.addScriptTag({path:path.join(directory,'bundle.js')});


  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.waitForSelector('.tiptap');
  const place=async(selector,text,from,to=from)=>page.evaluate(({selector,text,from,to})=>{const el=document.querySelector(selector);const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let node;while(walker.nextNode()){if(walker.currentNode.textContent.includes(text)){node=walker.currentNode;break}}if(!node)throw Error('Missing text '+text);el.focus();const range=document.createRange();range.setStart(node,from);range.setEnd(node,to);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);},{selector,text,from,to});
  const value=()=>page.evaluate(()=>window.store.getState().nodes[0].data.cardSections[0].values.question.text);
  const settled=async text=>{return page.waitForFunction(expected=>Array.from(document.querySelectorAll('.tiptap')).every(el=>el.textContent===expected),{timeout:5000},text);};
  await place('.tiptap','१८.१भि',4);
  await page.keyboard.press('Space');await settled('१८.१ भि');assert.equal(await value(),'१८.१ भि');
  await page.keyboard.press('Space');await settled('१८.१  भि');
  await page.keyboard.press('ArrowRight');await page.keyboard.press('Space');await settled('१८.१  भि ');
  // Panel editing and a persisted snapshot round trip retain literal spacing.
  await place('#form','१८.१  भि ',4);await page.keyboard.press('Space');await settled('१८.१   भि ');
  await page.evaluate(()=>{const store=window.store;store.setState({nodes:JSON.parse(JSON.stringify(store.getState().nodes))});});
  await settled('१८.१   भि ');
  // Compare Indic Backspace to the browser's own editing behavior, not a custom
  // grapheme policy. In Chrome the first Backspace can remove only the vowel sign.
  await page.evaluate(()=>{const el=document.createElement('div');el.id='native';el.contentEditable='true';el.textContent='कृ';document.body.append(el);});
  await place('#native','कृ',2);await page.keyboard.press('Backspace');
  const native=await page.$eval('#native',el=>el.textContent);
  await page.evaluate(()=>{const store=window.store;const sections=structuredClone(store.getState().nodes[0].data.cardSections);sections[0].values.question={text:'कृ'};delete sections[0].editedText;store.getState().updateCardSections('object',sections,false);});
  await settled('कृ');await place('.tiptap','कृ',2);await page.keyboard.press('Backspace');await settled(native);assert.equal(await value(),native);
  // Native IME commit including a space must not be replaced by a stale panel echo.
  const client=await page.createCDPSession();
  await place('.tiptap',native,0,native.length);
  await client.send('Input.imeSetComposition',{text:'भि',selectionStart:2,selectionEnd:2});
  await client.send('Input.insertText',{text:'भि '});
  await settled('भि ');assert.equal(await value(),'भि ');assert.deepEqual(errors,[]);
  console.log('PASS: actual object editor + Template panel: number/word spaces, repeated spaces, panel edits, persisted reload, browser-native Indic Backspace, and IME commit with space');
 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});




