const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { webpack } = require('next/dist/compiled/webpack/webpack');
const puppeteer = require('puppeteer-core');
const directory = path.resolve('.tmp/direct-field-sync-tests');
fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(path.join(directory, 'loader.cjs'), `const ts=require(${JSON.stringify(require.resolve('typescript'))});module.exports=source=>ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText;`);
fs.writeFileSync(path.join(directory, 'entry.js'), `
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle } from '@tiptap/extension-text-style';
import { FieldLabel } from '@/lib/canvas/field-label';
import { useCanvasStore } from '@/store/canvas-store';
import { newHomeworkTemplate, renderCardSections } from '@/lib/canvas/card-templates';
window.setup = () => {
 const template = newHomeworkTemplate('test');
 template.rows[1].fields.unshift({id:'prefix',label:'Prefix',kind:'constant',constantText:'-> ',constantAlways:true});
 template.rows[1].fields.push({id:'open',label:'Open',kind:'constant',constantText:' [ ',constantAlways:true},{id:'sutra',label:'Sutra',kind:'text'});
 const sections=[{id:'section',values:{question:{text:'Heading'},answer:{text:'Original'},sutra:{text:'Rule'}},extraRows:[],rowRepeats:[{id:'repeat',rowId:template.rows[1].id,values:{answer:{text:'Repeated'},sutra:{text:'Rule2'}}}]}];
 const html=renderCardSections(template,sections).richText;
 const data={cardTemplateId:template.id,cardSections:sections,richText:html};
 useCanvasStore.setState({nodes:[{id:'object',type:'shape',position:{x:0,y:0},data},{id:'other',type:'shape',position:{x:500,y:0},data:structuredClone(data)}],settings:{cardTemplates:[template]},layers:[]});
 const editor=new Editor({element:document.querySelector('#editor'),extensions:[StarterKit,TextStyle.extend({priority:1001}),FieldLabel],content:html,onUpdate:({editor})=>useCanvasStore.getState().updateNodeData('object',{richText:editor.getHTML()})});
 window.editor=editor;window.store=useCanvasStore;
 window.selectText=(text)=>{let from;editor.state.doc.descendants((node,pos)=>{if(node.isText&&node.text===text)from=pos});if(from===undefined)throw Error('Missing '+text);editor.commands.setTextSelection({from,to:from+text.length});editor.commands.focus();};
 window.values=()=>useCanvasStore.getState().nodes[0].data.cardSections[0];
};
`);
(async () => {
 await new Promise((resolve,reject)=>webpack({mode:'development',entry:path.join(directory,'entry.js'),output:{path:directory,filename:'bundle.js'},resolve:{extensions:['.js','.ts','.tsx'],alias:{'@':path.resolve('src')}},module:{rules:[{test:/\.tsx?$/,exclude:/node_modules/,use:path.join(directory,'loader.cjs')}]},plugins:[new webpack.DefinePlugin({'process.env.NEXT_PUBLIC_SUPABASE_URL':'""','process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':'""'})],devtool:false},(error,stats)=>error||stats.hasErrors()?reject(error||stats.toString()):resolve()));
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const page=await browser.newPage();
  await page.setContent('<div id="editor"></div>');
  await page.evaluate(()=>window.process={env:{}});
  await page.addScriptTag({path:path.join(directory,'bundle.js')});
  await page.evaluate(()=>{window.setup();window.selectText('Original');});
  await page.keyboard.press('Backspace');
  await page.keyboard.type('Changed');
  assert.equal(await page.evaluate(()=>window.values().values.answer.text),'Changed');
  await page.evaluate(()=>window.selectText('Repeated'));
  await page.keyboard.press('Delete');
  await page.keyboard.type('New repeat');
  assert.equal(await page.evaluate(()=>window.values().rowRepeats[0].values.answer.text),'New repeat');
  assert.equal(await page.evaluate(()=>window.values().values.answer.text),'Changed');
  // Editing a character in place still synchronizes without affecting the next field.
  await page.evaluate(()=>{window.selectText('Changed');const from=window.editor.state.selection.from;window.editor.commands.setTextSelection({from:from+2,to:from+3});});
  await page.keyboard.type('X');
  assert.equal(await page.evaluate(()=>window.values().values.answer.text),'ChXnged');
  // Deleting the last character with a collapsed cursor retains the empty field identity.
  await page.evaluate(()=>{window.selectText('ChXnged');window.editor.commands.insertContent('Q');});
  await page.keyboard.press('Backspace');
  assert.equal(await page.evaluate(()=>window.values().values.answer.text),'');
  await page.keyboard.type('Restored');
  assert.equal(await page.evaluate(()=>window.values().values.answer.text),'Restored');
  // Forward deletion of a Sanskrit grapheme must also leave the following bracket alone.
  await page.evaluate(()=>{window.selectText('Restored');window.editor.commands.insertContent('कृ');window.editor.commands.setTextSelection(window.editor.state.selection.from-2);});
  await page.keyboard.press('Delete');
  assert.equal(await page.evaluate(()=>window.values().values.answer.text),'');
  assert.equal(await page.evaluate(()=>window.values().values.sutra.text),'Rule');
  assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('#editor [data-field-label="open"]')).map(el=>el.textContent).join('|')),' [ | [ ');
  await page.evaluate(()=>window.editor.commands.undo());
  assert.equal(await page.evaluate(()=>window.editor.getText().includes(' [ Rule')),true);
  await page.evaluate(()=>window.editor.commands.redo());
  assert.equal(await page.evaluate(()=>window.values().values.answer.text),'');
  // Input methods keep control of their own replacement/deletion ranges.
  await page.evaluate(()=>{window.editor.commands.insertContent('Q');const event=new InputEvent('beforeinput',{inputType:'deleteContentBackward',bubbles:true,cancelable:true});window.editor.view.dom.dispatchEvent(event);if(event.defaultPrevented)throw Error('Native input was intercepted');});
  assert.equal(await page.evaluate(()=>window.values().values.answer.text),'Q');
  await page.keyboard.press('Backspace');
  assert.equal(await page.evaluate(()=>window.values().values.answer.text),'');
  assert.equal(await page.evaluate(()=>window.store.getState().nodes[1].data.cardSections[0].values.answer.text),'Original');
  assert.equal(await page.evaluate(()=>window.store.getState().settings.cardTemplates[0].rows[1].fields[0].constantText),'-> ');
  // A selection spanning multiple fields must not preserve one arbitrary field's identity.
  await page.evaluate(()=>{window.editor.commands.selectAll();window.editor.commands.deleteSelection();});
  assert.equal(await page.evaluate(()=>!!window.editor.state.storedMarks?.some(mark=>mark.attrs.fieldInstance)),false);
  console.log('PASS: field erase/retype, repeated rows, adjacent brackets, backward/forward grapheme deletion, undo/redo, beforeinput, multi-field deletion, and isolated object/template values');
 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
