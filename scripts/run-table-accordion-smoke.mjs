// Exercise the real Table tab with a local, disposable board in a temporary profile.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";
import { openTableGroup, tableAction } from "./table-properties.mjs";

const base = process.env.BOARD_TEST_URL ?? "http://127.0.0.1:3281";
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
page.setDefaultTimeout(12000);
page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => void dialog.accept());
const board = "guest-table-accordion";
const tool = "#properties-table-tools";
const cell = (r,c) => `[data-id=practice] [data-cell-row="${r}"][data-cell-column="${c}"]`;
const pick = (r,c) => page.click(cell(r,c));
const tab = group => openTableGroup(page, group);
const action = (group, name) => tableAction(page, group, name);
const count = selector => page.$$eval(selector, elements => elements.length);
const tableFill = () => page.$eval("[data-id=practice] table", el => getComputedStyle(el.parentElement).backgroundColor);
const transparent = "rgba(0, 0, 0, 0)";
async function checkClearFill() {
  await page.locator('[data-id=practice] [aria-label="Move table"]').click();
  await page.locator('#properties-tab-style').click();
  const clear = '#properties-style [aria-label="Clear fill color"]';
  await page.waitForSelector(clear, {visible:true});
  const original = await tableFill();
  assert.equal(original, "rgb(37, 39, 48)");
  await page.click(clear);
  assert.equal(await tableFill(), transparent, "Clear must not restore the automatic blue background");
  await page.click('button[title="Undo (⌘Z)"]');
  assert.equal(await tableFill(), original);
  await page.click('button[title="Redo (⌘⇧Z)"]');
  assert.equal(await tableFill(), transparent);
}
async function checkGroup(name) {
  await page.waitForSelector(`${tool} [data-table-group=${name}] .property-heading[aria-expanded=true]`, { visible: true });
  assert.equal(await count(tool + " .property-heading[aria-expanded=true]"), 1);
  const overflow = await page.$eval(tool, el => el.scrollWidth - el.clientWidth);
  assert.ok(overflow <= 1, name + " exceeds the sidebar by " + overflow);
  if (process.env.TABLE_PREVIEW) {
    await page.screenshot({path: ".tmp/table-tab-" + (page.viewport().width < 500 ? "phone-" : "") + name + ".png", clip: await (await page.$("#board-properties")).boundingBox(), captureBeyondViewport: false});
  }
}
const hasText = (selector, text) => page.waitForFunction((selector,text) => document.querySelector(selector)?.textContent.includes(text), {}, selector,text);
const addBand = async (actionName, selector, text) => {
  await action("whole", actionName);
  await page.waitForSelector(selector + " [contenteditable=true]:focus", {visible:true});
  await page.keyboard.sendCharacter(text);
  await hasText(selector, text);
  await page.keyboard.press("Escape");
};
async function checkFitAllRows() {
  const grid = "[data-id=practice] table";
  const setSize = async (label, value) => {
    const input = tool + ` input[aria-label="${label}"]`;
    await page.focus(input);
    await page.keyboard.down("Control");
    await page.keyboard.press("a");
    await page.keyboard.up("Control");
    await page.keyboard.type(String(value));
    assert.equal(await page.$eval(input, el => el.valueAsNumber), value);
    await page.keyboard.press("Enter");
  };
  for (const [selector, height] of [["thead tr:first-child", 110], ["tfoot tr", 100]]) {
    await page.click(grid + " " + selector + " [data-row]");
    await tab("row");
    await setSize("Row minimum height", height);
    await page.waitForFunction((selector, height) => document.querySelector(selector).style.height === height + "px",
      {}, grid + " " + selector, height);
  }
  await tab("whole");
  await setSize("Selected item height", 680);
  await page.waitForFunction(grid => document.querySelector(grid).offsetHeight >= 670, {}, grid);
  const snapshot = () => page.$eval(grid, table => ({
    height: table.style.height,
    minimums: Array.from(table.rows, row => row.style.height),
    widths: Array.from(table.querySelectorAll("col"), col => col.offsetWidth),
    cells: Array.from(table.querySelectorAll("[data-cell-row]"), el => [el.textContent, el.rowSpan, el.colSpan]),
  }));
  const before = await snapshot();
  assert.ok(before.height && before.minimums.length === 6 && before.minimums.every(Boolean));
  const fitted = {...before, height:"", minimums:before.minimums.map(() => "")};
  const verifyFit = async () => {
    await page.waitForFunction(grid => {
      const table = document.querySelector(grid);
      return !table.style.height && table.offsetHeight < 670 && Array.from(table.rows).every(row => !row.style.height);
    }, {}, grid);
    assert.deepEqual(await snapshot(), fitted);
  };
  await action("whole","Fit all rows");
  await verifyFit();
  await page.click('button[title="Undo (⌘Z)"]');
  await page.waitForFunction((grid, height) => document.querySelector(grid).style.height === height, {}, grid, before.height);
  assert.deepEqual(await snapshot(), before);
  await page.click('button[title="Redo (⌘⇧Z)"]');
  await verifyFit();
  console.log("PASS fit all rows, merged heading and footer, column widths, template answers and single-step undo/redo");
}
try {
  mkdirSync(".tmp", {recursive:true});
  await page.setViewport({width:1560,height:960});
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.evaluate(async id => {
    const card = {
      id:"practice-card", name:"Prakriya", style:{fontSize:17, lineSpacing:1.5, width:220, textColor:"#6385ff", fillColor:"", borderColor:""},
      rows:[{id:"line",indent:0,fields:[{id:"answer",label:"Result",kind:"text",color:"#6385ff"}]}],
    };
    const table = {
      showRowLabels:true, labelHeader:"पुरुषः", headerMinHeight:80,
      columns:["एकवचनम्","द्विवचनम्","बहुवचनम्"].map((name,i) => ({id:"c"+i, name, width:180})),
      rows:[
        {id:"a", label:"प्रथमपुरुषः", cells:["","पठतः","पठन्ति"], templates:{c0:{template:card,independent:true,sections:[{id:"one",values:{answer:{text:"पठति"}},extraRows:[]}]}}},
        {id:"b", label:"मध्यमपुरुषः", cells:["पठसि","पठथः","पठथ"]},
        {id:"c", label:"उत्तमपुरुषः", cells:["पठामि","पठावः","पठामः"]},
      ],
    };
    table.rows.forEach((row, i) => { row.minHeight = 85 + i * 5; });
    const now = new Date().toISOString();
    const db = await new Promise((resolve,reject) => {
      const req = indexedDB.open("manojalam-guest-boards",1);
      req.onupgradeneeded = () => req.result.createObjectStore("boards",{keyPath:"id"});
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise((resolve,reject) => {
      const tx = db.transaction("boards","readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      tx.objectStore("boards").add({id,title:"Table properties", storageMode:"local",accessRole:"owner",createdAt:now, updatedAt:now,
        content:{nodes:[{id:"practice",type:"table",position:{x:100,y:135},style:{width:760,height:190},data:{
          table, fillColor:"#252730", fillOpacity:1, layoutAutoFill:false,
          layoutVisualStyle:{rootId:"practice",fillColor:"#29344f",borderColor:"#667085",textColor:"#ffffff"},
        }}],
        edges:[], settings:{cardTemplates:[card]},viewport:{x:0,y:0,zoom:1}}});
    });
    db.close();
  },board);
  await page.goto(base+"/app/boards/"+board,{waitUntil:"networkidle0"});
  await checkClearFill();
  await pick("b","c1");
  await tab("cell");
  await checkGroup("cell");
  assert.equal(await count(tool+" [data-table-group]"),5);
  assert.ok(await page.$(tool+' [aria-label="Cell B2"]'));
  await pick("b","$row-label");
  await checkGroup("row");
  assert.equal(await count("[data-table-target=row]"),4);
  await pick("$table-header","c1");
  await checkGroup("column");
  assert.equal(await count("[data-table-target=column]"),4);
  console.log("PASS cell and header clicks open one matching section and highlight the target");
  await pick("a","c0");
  await action("cell","Copy cell");
  await pick("c","c2");
  await action("cell","Paste here");
  await pick("b","c1");
  await hasText(cell("c","c2"),"पठति");
  await page.click('button[title="Undo (⌘Z)"]');
  await hasText(cell("c","c2"),"पठामः");
  await pick("b","c1");
  await action("cell","Select range");
  await pick("c","c2");
  await page.waitForSelector(tool+' [aria-label="4 cells"]');
  assert.equal(await count("[data-cell-selected=true]"),4);
  await action("cell","Merge cells");
  await page.waitForSelector(cell("b","c1")+'[colspan="2"][rowspan="2"]');
  await action("cell","Split cells");
  await hasText(cell("c","c2"),"पठामः");
  console.log("PASS copy and paste a filled template, Undo, select range and merge/split");
  await tab("whole");
  await checkGroup("whole");
  const width = () => page.$eval("[data-id=practice] table", table => table.offsetWidth);
  const originalWidth = await width();
  await action("whole","Fit all columns");
  await page.waitForFunction(old => document.querySelector("[data-id=practice] table").offsetWidth < old,{},originalWidth);
  await page.click('button[title="Undo (⌘Z)"]');
  await page.waitForFunction(old => document.querySelector("[data-id=practice] table").offsetWidth === old,{},originalWidth);
  await addBand("Add heading","thead tr:first-child","अभ्यासः");
  await addBand("Add footer","tfoot tr","समाप्तम्");
  await checkFitAllRows();
  await pick("b","c1");
  await action("column","Insert column left");
  await page.waitForSelector('tfoot [colspan="5"]');
  assert.equal(await page.$eval(cell("b","c1"),e=>e.cellIndex),3);
  await action("column","Insert column right");
  await page.waitForSelector('thead [colspan="6"]');
  assert.equal(await page.$eval(cell("b","c1"),e=>e.cellIndex),4);
  await tab("whole");
  await page.click(tool+' [aria-label="Column headers"]');
  await page.click(tool+' [aria-label="Row labels"]');
  await page.waitForSelector('tfoot [colspan="5"]');
  await hasText("thead","अभ्यासः");
  await hasText("tfoot","समाप्तम्");
  assert.equal(await count('thead [data-grid-row="$table-header"]'),0);
  await tab("danger");
  await checkGroup("danger");
  await action("danger","Clear table contents");
  await page.waitForSelector("[data-table-confirm]");
  await hasText(cell("b","c1"),"पठथः");
  await action("danger","Cancel");
  await page.waitForFunction(()=>document.body.innerText.includes("Saved on this device"));
  await page.reload({waitUntil:"networkidle0"});
  await pick("b","c1");
  assert.equal(await tableFill(), transparent);
  console.log("PASS transparent table fill overrides layout color through Undo, Redo and reload");
  await tab("whole");
  assert.equal(await count('thead [data-grid-row="$table-header"]'),0);
  await page.click(tool+' [aria-label="Column headers"]');
  await page.click(tool+' [aria-label="Row labels"]');
  await hasText(cell("$table-header","c1"),"द्विवचनम्");
  await hasText(cell("b","$row-label"),"मध्यमपुरुषः");
  await hasText("thead","अभ्यासः");
  await hasText("tfoot","समाप्तम्");
  await page.waitForSelector('tfoot [colspan="6"]');
  await page.setViewport({width:390,height:844});
  await page.waitForFunction(()=>document.querySelector("#board-properties").clientWidth>330);
  await page.waitForSelector(tool+' [aria-label="Cell D2"]');
  for (const group of ["cell","row","column","whole","danger"]) {
    await tab(group);
    await checkGroup(group);
  }
  assert.deepEqual(errors,[]);
  console.log("PASS headings, footers, inserts on both sides, cancel, visibility after reload and phone width");
} catch (error) {
  await page.screenshot({path:".tmp/table-accordion-failure.png"}).catch(()=>{});
  console.error("Panel",await page.$eval(tool,el=>el.innerText).catch(()=>"absent"));
  throw error;
} finally {
  await browser.close();
}
