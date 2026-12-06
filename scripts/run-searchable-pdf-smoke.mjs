import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
  executablePath: process.env.PDF_CHROMIUM_EXECUTABLE_PATH ?? process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1100, height: 800, deviceScaleFactor: 2 });
  await page.setContent('<!doctype html><style>div,p,svg{font:90px serif!important;transform:scale(3)!important}body{margin:31px}</style><p>Host UI must not leak</p>');
  const helper = ts.transpileModule(readFileSync("src/lib/export/pdf-dom-text.ts", "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  await page.addScriptTag({ content: `(()=>{const exports={};${helper};window.collectSvgPdfSourceText=exports.collectSvgPdfSourceText;})();` });
  const font = readFileSync("public/fonts/shobhika/Shobhika-Regular.otf").toString("base64");
  const result = await page.evaluate(async font => {
    const phrase = "क्षत्रियः";
    const wrapped = "स्वरितज्ञातिक्रियाफलसम्प्रसारणविधिः";
    const face = new FontFace("PdfSmoke", `url(data:font/otf;base64,${font})`);
    await face.load(); document.fonts.add(face);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d"); context.font = "24px PdfSmoke";
    const expectedWidth = context.measureText(phrase).width * 1.25;
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="650" viewBox="0 0 500 650">
      <title>Ignored SVG title</title><desc>Ignored SVG description</desc>
      <foreignObject x="0" y="0" width="500" height="650"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:500px;height:650px;font:16px monospace;color:black;overflow:hidden">
        <style>@font-face{font-family:PdfSmoke;src:url(data:font/otf;base64,${font})}</style>
        <div data-export-generated-header="true" style="position:absolute;left:10px;top:0px;font:16px monospace">Header overlay</div>
        <div style="transform:translate(-50px,-30px) scale(1.25);transform-origin:0 0">
          <div style="position:absolute;left:80px;top:60px;font:24px PdfSmoke;line-height:32px;white-space:nowrap">${phrase}</div>
        </div>
        <div aria-hidden="true" style="position:absolute;left:10px;top:120px;font:16px monospace">Repeated header</div>
        <div style="position:absolute;left:10px;top:155px;opacity:0"><span>Invisible ancestor</span></div>
        <div style="position:absolute;left:10px;top:155px;display:none">Hidden display</div>
        <div style="position:absolute;left:10px;top:155px;visibility:hidden">Hidden visibility</div>
        <div style="position:absolute;left:10px;top:155px;color:transparent">Transparent text</div>
        <div data-export-ui="true" style="position:absolute;left:10px;top:155px">Editor UI</div>
        <div class="react-flow__controls" style="position:absolute;left:10px;top:155px">Zoom controls</div>
        <div style="position:absolute;left:10px;top:195px;width:90px;height:28px;overflow:hidden;font:16px monospace">
          <span>KEEP</span><span style="position:absolute;left:100px">Outside clip</span>
        </div>
        <div style="position:absolute;left:10px;top:230px;width:50px;height:28px;overflow:hidden;font:16px monospace">abcdefghijklmnop</div>
        <div style="position:absolute;left:10px;top:280px;width:80px;font:24px PdfSmoke;line-height:34px;overflow-wrap:anywhere">${wrapped}</div>
        <div style="position:absolute;left:550px;top:0px">Outside image</div>
        <div style="position:absolute;left:180px;top:280px;font:16px monospace"><span>One </span><span>two</span><span> three</span></div>
      </div></foreignObject>
      <text x="250" y="600" font-size="20" fill="black">Native SVG</text>
    </svg>`;
    const svg = new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
    const before = svg.outerHTML;
    const hostBefore = document.body.innerHTML;
    const words = await window.collectSvgPdfSourceText(svg, 500, 650);
    const unchanged = before === svg.outerHTML && hostBefore === document.body.innerHTML;
    const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
    const cropped = parsed.documentElement;
    cropped.querySelector('div[aria-hidden="true"]').remove();
    const scopedWords = await window.collectSvgPdfSourceText(cropped, 500, 650);
    const aborted = new AbortController(); aborted.abort();
    let abortName;
    try { await window.collectSvgPdfSourceText(svg, 500, 650, aborted.signal); } catch (error) { abortName = error.name; }
    const many = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="5000"><foreignObject width="500" height="5000"><div xmlns="http://www.w3.org/1999/xhtml" style="width:500px;font:16px monospace">' + "word ".repeat(4000) + '</div></foreignObject></svg>', "image/svg+xml").documentElement;
    const mid = new AbortController(); setTimeout(() => mid.abort(), 0);
    let midAbortName;
    try { await window.collectSvgPdfSourceText(many, 500, 5000, mid.signal); } catch (error) { midAbortName = error.name; }
    const broken = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><foreignObject width="100" height="100"><div xmlns="http://www.w3.org/1999/xhtml"><style>@font-face{font-family:BrokenPdfFont;src:url(data:font/woff2;base64,AAAA)}</style><p style="font:20px BrokenPdfFont">Missing font</p></div></foreignObject></svg>', "image/svg+xml").documentElement;
    let fontError;
    try { await window.collectSvgPdfSourceText(broken, 100, 100); } catch (error) { fontError = error.message; }
    return { words, scopedWords, unchanged, expectedWidth, phrase, wrapped, abortName, midAbortName, fontError, frames: document.querySelectorAll("[data-pdf-text-measurement]").length };
  }, font);
  assert.ok(result.unchanged, "measurement must leave source SVG and live page unchanged");
  assert.equal(result.frames, 0, "measurement iframes are removed on success and abort");
  assert.equal(result.abortName, "AbortError");
  assert.equal(result.midAbortName, "AbortError");
  assert.match(result.fontError, /font could not be loaded/i, "font failures reject and clean up the measurement frame");
  const text = result.words.map(word => word.text).join("");
  for (const absent of ["Ignored", "Invisible", "Hidden", "Transparent", "Editor", "Zoom", "Outside", "Host UI"]) assert.ok(!text.includes(absent), absent);
  assert.ok(text.includes("Header overlay"));
  assert.ok(text.includes("Repeated header"), "visible aria-hidden Matrix text remains searchable");
  assert.ok(!result.scopedWords.map(word => word.text).join("").includes("Repeated header"), "only text present in prepared export scope is collected");
  assert.ok(text.includes("Native SVG"));
  assert.ok(text.includes("One two three"), "whitespace across text nodes survives");
  const word = result.words.find(word => word.text === result.phrase);
  assert.ok(word);
  assert.ok(Math.abs(word.x - 50) < 1, "transformed crop is measured in export-local coordinates");
  assert.ok(word.y >= 30 && word.y < 55, "font ascenders stay aligned with the transformed line");
  assert.ok(Math.abs(word.width - result.expectedWidth) < 1, "embedded font is loaded before measurement");
  const clipped = result.words.filter(word => word.y >= 225 && word.y < 270);
  assert.ok(clipped.length && clipped.every(word => word.x >= 10 && word.x + word.width <= 60.1));
  assert.ok(!clipped.map(word => word.text).join("").includes("mnop"), "fully clipped characters are excluded");
  const wrappedWords = result.words.filter(word => /[\u0900-\u097f]/u.test(word.text) && word.y > 275);
  assert.ok(wrappedWords.length > 1, "wrapped Indic word uses multiple local fragments");
  assert.equal(wrappedWords.map(word => word.text).join(""), result.wrapped);
  assert.ok(wrappedWords.every(word => word.height < 45 && word.width <= 82));
  assert.ok(result.words.every(word => word.x >= 0 && word.y >= 0 && word.x + word.width <= 500.1 && word.y + word.height <= 650.1));
  console.log("PASS: isolated PDF text collector; embedded font and crop coordinates; wrapped Indic graphemes; headers, scope, whitespace, hidden/clipped text; source immutability and abort cleanup.");
} finally {
  await browser.close();
}
