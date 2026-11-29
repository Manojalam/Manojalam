import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import puppeteer from 'puppeteer-core';
const result=spawnSync(process.execPath,['node_modules/typescript/bin/tsc','--outDir','.tmp/sutra-backfill-test','--module','commonjs','--moduleResolution','node','--target','ES2022','--skipLibCheck','src/lib/sanskrit/migrate-sutra-links.ts'],{stdio:'inherit'});
assert.equal(result.status,0);
const source=readFileSync('.tmp/sutra-backfill-test/migrate-sutra-links.js','utf8');
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
 const page=await browser.newPage();
 const results=await page.evaluate(source=>{
  const exports={};new Function('exports',source)(exports);
  const href='https://ashtadhyayi.com/sutraani/3/4/89';
  const old='३.४.८९ मेर्निः', label='मेर्निः ३.४.८९';
  const richText=`<p><a href="${href}" target="_blank"><b>३.४.</b><i>८९ </i><span style="color: red">मेर्निः</span></a></p>`;
  const input={nodes:[{data:{text:old,richText,cardSections:[{values:{rule:{text:old,href}},rowRepeats:[{values:{rule:{text:old,richText}}}]}],table:{rows:[{cells:[old],templates:{c:{sections:[{values:{rule:{text:old,href,richText:'<strong>'+old+'</strong>'}}}]}}}]}}}],other:{text:'Custom title',href},wrong:{text:old,href:'https://example.com'},unrelated:'३.४.८९ मेर्निः'};
  const before=JSON.stringify(input);const migrated=exports.migrateSutraLinks(input);
  const data=migrated.content.nodes[0].data;
  const doc=new DOMParser().parseFromString(data.richText,'text/html');
  const second=exports.migrateSutraLinks(migrated.content);
  return {changed:migrated.changed,unchangedInput:JSON.stringify(input)===before,text:data.text,rich:doc.body.textContent,href:doc.querySelector('a').getAttribute('href'),bold:doc.querySelector('b').textContent,color:doc.querySelector('span').style.color,repeat:data.cardSections[0].rowRepeats[0].values.rule.text,cell:data.table.rows[0].cells[0],inline:data.table.rows[0].templates.c.sections[0].values.rule.richText,wrong:migrated.content.wrong.text,custom:migrated.content.other.text,unrelated:migrated.content.unrelated,idempotent:!second.changed&&second.content===migrated.content,label};
 },source);
 assert.equal(results.changed,true);assert.equal(results.unchangedInput,true);
 for(const key of ['text','rich','repeat','cell']) assert.equal(results[key],results.label);
 assert.equal(results.href,'https://ashtadhyayi.com/sutraani/3/4/89');assert.equal(results.bold,'३.४.');assert.equal(results.color,'red');
 assert.ok(results.inline.includes('मेर्निः'));assert.ok(results.inline.includes('<strong>'));
 assert.equal(results.wrong,'३.४.८९ मेर्निः');assert.equal(results.custom,'Custom title');assert.equal(results.unrelated,'३.४.८९ मेर्निः');assert.equal(results.idempotent,true);
 console.log('PASS: existing links, template repeats, cells, inline formatting, unchanged destinations, immutable and idempotent migration');
}finally{await browser.close();}
