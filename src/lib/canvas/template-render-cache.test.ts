import assert from "node:assert/strict";
import test from "node:test";
import { TemplateRenderCache } from "./template-render-cache";

test("equivalent cloned cells reuse rendering, without exposing cached results to mutation", () => {
  const cache = new TemplateRenderCache();
  const source = { template: { color: "blue" }, sections: [{ value: "भवति" }] };
  let renders = 0;
  const render = () => { renders++; return { richText: "<p>भवति</p>", text: "भवति" }; };
  cache.render(JSON.stringify(source), null, render).text = "mutated";
  assert.equal(cache.render(JSON.stringify(structuredClone(source)), null, render).text, "भवति");
  assert.equal(renders, 1);
  source.sections[0].value = "भवतः";
  cache.render(JSON.stringify(source), null, render);
  source.template.color = "red";
  cache.render(JSON.stringify(source), null, render);
  assert.equal(renders, 3, "text and formatting changes must render again");
});

test("render cache evicts least recently used entries and limits retained characters", () => {
  const cache = new TemplateRenderCache(2, 30);
  const calls: string[] = [];
  const get = (key: string, text = key) => cache.render(key, null, () => { calls.push(key); return { richText: text, text }; });
  get("a"); get("b"); get("a"); get("c"); get("a"); get("b");
  assert.deepEqual(calls, ["a", "b", "c", "b"]);
  get("large", "123456789012"); // 29 characters including its key
  get("large", "123456789012");
  get("b");
  assert.deepEqual(calls.slice(-2), ["large", "b"]);
  get("oversized", "x".repeat(30)); get("oversized", "x".repeat(30));
  assert.deepEqual(calls.slice(-2), ["oversized", "oversized"]);
});

test("switching HTML parsing environments invalidates cached output", () => {
  const cache = new TemplateRenderCache();
  const browserParser = {};
  let renders = 0;
  const render = () => ({ richText: String(++renders), text: "" });
  assert.equal(cache.render("same", null, render).richText, "1");
  assert.equal(cache.render("same", browserParser, render).richText, "2");
  assert.equal(cache.render("same", browserParser, render).richText, "2");
});
