import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";
import ts from "typescript";

const { window } = parseHTML("<!doctype html><html><body><div id='root'></div></body></html>");
globalThis.window = window;
globalThis.document = window.document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import("react");
const { createRoot } = await import("react-dom/client");

let nextFrame = 0;
const frames = new Map();
globalThis.requestAnimationFrame = callback => {
  const id = ++nextFrame;
  frames.set(id, callback);
  return id;
};
globalThis.cancelAnimationFrame = id => { frames.delete(id); };
const flushFrames = async () => React.act(async () => {
  const current = [...frames];
  frames.clear();
  for (const [, callback] of current) callback(0);
});

// Run the actual production callbacks and their cleanup in React StrictMode.
// Only the surrounding editor/UI and DOM measurement are replaced: no copied
// scheduling implementation can accidentally pass after the real code regresses.
const source = ts.createSourceFile("RichTextEditor.tsx",
  readFileSync("src/components/canvas/RichTextEditor.tsx", "utf8"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = source.statements.find(statement =>
  ts.isFunctionDeclaration(statement) && statement.name?.text === "RichTextEditor");
assert.ok(component?.body, "production RichTextEditor must be available");
const declaration = name => {
  const statement = component.body.statements.find(candidate => ts.isVariableStatement(candidate)
    && candidate.declarationList.declarations.some(item => ts.isIdentifier(item.name) && item.name.text === name));
  assert.ok(statement, `production ${name} callback must be available`);
  return statement.getText(source);
};
const cleanup = component.body.statements.find(statement => ts.isExpressionStatement(statement)
  && ts.isCallExpression(statement.expression)
  && statement.expression.expression.getText(source) === "useEffect"
  && statement.getText(source).includes("cancelAnimationFrame(contentReportFrameRef.current)"));
assert.ok(cleanup, "production measurement cleanup must be available");
const callbacks = [declaration("reportContentSize"), declaration("scheduleContentReport"), cleanup.getText(source)];
const code = ts.transpileModule(`
  const { useRef, useCallback, useEffect, useLayoutEffect } = React;
  return function MeasurementHarness({ editor, report, expose, reasons }) {
    const contentReportFrameRef = useRef(0);
    const scheduledReportReasonRef = useRef("layout");
    const onContentSizeChangeRef = useRef(report);
    const measurementWidthRef = useRef(480);
    const measurementFontSizeRef = useRef(24);
    const measurementKeyRef = useRef("initial");
    const lastReportedContentSizeRef = useRef(null);
    ${callbacks.join("\n")}
    useLayoutEffect(() => expose({
      schedule: reason => scheduleContentReport(editor, reason),
      report: reason => reportContentSize(editor, reason),
      resize: width => { measurementWidthRef.current = width; },
      font: size => { measurementFontSizeRef.current = size; measurementKeyRef.current = "font-" + size; },
    }), [editor, expose, reportContentSize, scheduleContentReport]);
    useEffect(() => { for (const reason of reasons) scheduleContentReport(editor, reason); }, [editor, reasons, scheduleContentReport]);
    return null;
  }
`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
let measurementCalls = 0;
const Harness = new Function("React", "measureRichTextElement", code)(React, (_element, options) => {
  measurementCalls++;
  return { width: options.maxWidth, height: options.fontSize * 2, naturalWidth: 600, naturalHeight: options.fontSize * 2, lineCount: 2, lineHeight: options.fontSize };
});
const editor = { isDestroyed: false, view: { dom: document.createElement("div") } };
const reports = [];
let api;
const expose = value => { api = value; };
const report = (size, reason) => reports.push({ size, reason });
const root = createRoot(document.getElementById("root"));
let mounted = true;
try {
  await React.act(async () => root.render(React.createElement(React.StrictMode, null,
    React.createElement(Harness, { editor, expose, report, reasons: ["layout", "input", "format", "fit", "layout"] }))));
  assert.equal(frames.size, 1, "StrictMode cleanup/replay must leave one live measurement, not a canceled frame token");
  await flushFrames();
  assert.equal(measurementCalls, 1, "passive/input/format/fit requests share one DOM measurement");
  assert.equal(reports[0].reason, "fit", "coalescing must retain the highest-priority size operation");

  api.schedule("input");
  api.schedule("layout");
  api.report("blur");
  assert.equal(frames.size, 0, "synchronous blur consumes the pending input measurement");
  assert.equal(measurementCalls, 2);
  assert.equal(reports.at(-1).reason, "blur", "unchanged geometry still receives its final blur report");
  await flushFrames();
  assert.equal(measurementCalls, 2, "a canceled input report cannot measure again after blur");

  api.schedule("layout");
  api.resize(300);
  api.font(30);
  api.schedule("format");
  await flushFrames();
  assert.equal(measurementCalls, 3);
  assert.equal(reports.at(-1).size.width, 300, "a queued measurement reads the latest width");
  assert.equal(reports.at(-1).size.height, 60, "a queued measurement reads the latest authored font size");
  assert.equal(reports.at(-1).reason, "format");
  api.schedule("layout");
  await flushFrames();
  assert.equal(measurementCalls, 4);
  assert.equal(reports.length, 3, "unchanged passive measurements do not update board state");

  editor.isDestroyed = true;
  api.schedule("input");
  await flushFrames();
  assert.equal(measurementCalls, 4, "destroyed editors must never be measured");
  editor.isDestroyed = false;
  api.schedule("input");
  await React.act(async () => root.unmount());
  mounted = false;
  assert.equal(frames.size, 0, "unmount cancels outstanding work");
  console.log("PASS: real text-measurement callbacks survive StrictMode replay, coalesce events, preserve priorities/latest font and width, flush blur once, and cancel destroyed/unmounted editors.");
} finally {
  if (mounted) await React.act(async () => root.unmount());
}
