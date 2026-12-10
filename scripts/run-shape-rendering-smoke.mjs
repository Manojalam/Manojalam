// Run against a dev server configured with the synthetic Supabase URL/key below.
// Auth and cloud responses are intercepted; this never opens a real user board.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3105";
const supabaseUrl = "https://save-smoke.supabase.invalid";
const cookieName = "sb-save-smoke-auth-token";
const boardId = "00000000-0000-4000-8000-000000000191";
const userId = "00000000-0000-4000-8000-000000000001";
const date = "2026-12-10T10:00:00.000Z";
const user = { id: userId, aud: "authenticated", role: "authenticated", email: "render-smoke@example.invalid",
  email_confirmed_at: date, created_at: date, updated_at: date,
  app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [] };
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const expiresAt = Math.floor(Date.now() / 1000) + 3600;
const session = { access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: userId, aud: "authenticated", role: "authenticated", exp: expiresAt })}.synthetic-not-valid`,
  refresh_token: "synthetic-refresh", token_type: "bearer", expires_in: 3600, expires_at: expiresAt, user };
const nodes = Array.from({ length: 20 }, (_, index) => ({ id: `shape-${index}`, type: "shape",
  position: { x: 70 + (index % 4) * 165, y: 130 + Math.floor(index / 4) * 90 },
  style: { width: 150, height: 65 }, data: { shapeType: "rounded", text: `Shape ${index}`,
    richText: `<p>Shape ${index}</p>`, color: "#e0f2fe", fontSize: 18 } }));
nodes.push({ id: "chart", type: "shape", position: { x: 780, y: 180 }, style: { width: 220, height: 220 },
  data: { shapeType: "circle", color: "#dbeafe", radialChart: { enabled: true, centerText: "Center", centerRadius: 22,
    rings: [{ id: "ring-1", segmentCount: 3, segments: [{ id: "a", text: "A" }, { id: "b", text: "B" }, { id: "c", text: "C" }] }] } } });
const row = { id: boardId, user_id: userId, title: "Rendering smoke", description: null, thumbnail_url: null,
  created_at: date, updated_at: date, content: { version: 4, nodes, edges: [], relationships: [], relationshipFans: [],
    layers: [], settings: {}, viewport: { x: 0, y: 0, zoom: 1 } } };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const errors = [];
const saves = [];
const browser = await puppeteer.launch({ executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(25_000);
await page.setViewport({ width: 1440, height: 1000 });
page.on("pageerror", error => errors.push(error.message));
await page.evaluateOnNewDocument(({ cookieName, cookieValue }) => {
  const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
  const synthetic = new Map([[cookieName, cookieValue]]);
  Object.defineProperty(Document.prototype, "cookie", { configurable: true,
    get() { return [descriptor.get.call(this), ...[...synthetic].map(([key, value]) => `${key}=${value}`)].filter(Boolean).join("; "); },
    set(value) {
      const assignment = value.split(";", 1)[0]; const index = assignment.indexOf("="); const key = assignment.slice(0, index).trim();
      if (key === cookieName || key.startsWith(`${cookieName}.`)) {
        if (/max-age=0(?:;|$)/i.test(value)) synthetic.delete(key); else synthetic.set(key, assignment.slice(index + 1));
      } else descriptor.set.call(this, value);
    },
  });
  // React's normal DevTools commit API measures actual component work without
  // adding instrumentation to application components or changing their props.
  const previous = new Map();
  window.__renderSmoke = { counts: {}, commits: 0, names: [] };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(),
    inject(renderer) { const id = this.renderers.size + 1; this.renderers.set(id, renderer); return id; },
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {},
    onCommitFiberRoot(_renderer, root) {
      const metrics = window.__renderSmoke; metrics.commits++;
      const visit = fiber => {
        if (!fiber) return;
        const name = fiber.type?.displayName ?? fiber.type?.name;
        if (name === "ShapeNodeComponent" || name === "RichTextEditor") {
          const id = fiber.memoizedProps?.id ?? fiber.memoizedProps?.nodeId ?? "unknown";
          const key = `${name}:${id}`;
          if (previous.get(key) !== fiber && (fiber.flags & 1)) metrics.counts[key] = (metrics.counts[key] ?? 0) + 1;
          previous.set(key, fiber);
        }
        visit(fiber.child); visit(fiber.sibling);
      };
      visit(root.current);
    },
  };
}, { cookieName, cookieValue: `base64-${encode(session)}` });
await page.setRequestInterception(true);
page.on("request", request => {
  void (async () => {
    const url = new URL(request.url());
    const headers = { "access-control-allow-origin": new URL(base).origin, "access-control-allow-credentials": "true",
      "content-type": "application/json", "access-control-allow-methods": "GET, POST, PATCH, OPTIONS",
      "access-control-allow-headers": request.headers()["access-control-request-headers"] ?? "authorization, apikey, content-type, prefer, x-client-info, x-supabase-api-version" };
    const respond = (status, value) => request.respond({ status, headers, body: value === undefined ? "" : JSON.stringify(value) });
    if (url.origin === supabaseUrl) {
      if (request.method() === "OPTIONS") return respond(204);
      if (url.pathname === "/auth/v1/user") return respond(200, user);
      if (url.pathname === "/rest/v1/boards" && request.method() === "GET") return respond(200, url.searchParams.has("id") ? row : [row]);
      if (url.pathname === "/rest/v1/rpc/save_board_parts") { saves.push(JSON.parse(request.postData())); return respond(200, { updated_at: date }); }
      if (url.pathname.startsWith("/rest/v1/") && request.method() === "GET") return respond(200, []);
      return respond(400, { message: "Unexpected synthetic request" });
    }
    if (url.origin === new URL(base).origin) {
      assert.ok(!(request.headers().cookie ?? "").includes(cookieName));
      return request.continue();
    }
    if (url.protocol === "data:" || url.protocol === "blob:") return request.continue();
    return request.abort("blockedbyclient");
  })().catch(error => { errors.push(error.message); void request.abort().catch(() => {}); });
});

const reset = () => page.evaluate(() => { window.__renderSmoke.counts = {}; window.__renderSmoke.commits = 0; });
const metrics = () => page.evaluate(() => structuredClone(window.__renderSmoke));
const count = (data, prefix) => Object.entries(data.counts).filter(([key]) => key.startsWith(prefix)).reduce((sum, [, value]) => sum + value, 0);
const result = {};
try {
  await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: "networkidle0" });
  await page.waitForSelector('.react-flow__node[data-id="shape-19"] .ProseMirror');
  await page.evaluate(() => document.fonts.ready);
  await delay(1500);
  result.initial = await metrics();
  console.log("Captured initial renders.");
  assert.ok(count(result.initial, "ShapeNodeComponent:") >= 20, "the commit hook observes shape renders");
  assert.ok(count(result.initial, "RichTextEditor:") >= 20, "the commit hook observes text renders");
  await reset();
  await page.mouse.move(1050, 700);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(1090, 740, { steps: 8 });
  await page.mouse.up({ button: "middle" });
  await delay(400);
  result.pan = await metrics();
  await reset();
  await page.click('[aria-label="Zoom in"]');
  await delay(500);
  result.zoom = await metrics();
  await reset();
  await page.click('.react-flow__node[data-id="shape-0"]');
  await delay(400);
  result.selection = await metrics();
  await reset();
  await page.$eval('.react-flow__node[data-id="shape-0"] [data-shape-label-content]', element => {
    element.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  });
  await page.waitForSelector('.react-flow__node[data-id="shape-0"] .ProseMirror[contenteditable="true"]');
  await delay(500);
  result.textEditing = await metrics();
  assert.ok(count(result.textEditing, "RichTextEditor:shape-0") > 0, "entering editing actually renders the selected editor");
  await reset();
  await page.$eval('button', () => {
    const textTab = [...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Text");
    if (!textTab) throw new Error("Text properties tab not found");
    textTab.click();
  });
  await delay(400);
  result.textToolbar = await metrics();
  console.log("Captured navigation and selection renders.");
  await page.keyboard.press("Escape");
  await page.mouse.click(1040, 750);
  await delay(300);
  // Zoom below 100% before opening the radial text editor. Its screen-space
  // size must still track zoom changes while editing is active.
  await page.click('[aria-label="Zoom out"]');
  await page.click('[aria-label="Zoom out"]');
  await page.click('[aria-label="Zoom out"]');
  await delay(500);
  await page.$eval('.react-flow__node[data-id="chart"]', element => element.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await page.waitForSelector('.react-flow__node[data-id="chart"].selected');
  await page.click('.react-flow__node[data-id="chart"] circle.nodrag');
  await page.waitForSelector('textarea[aria-label="Edit chart center text"]');
  const editorStyle = () => page.$eval('textarea[aria-label="Edit chart center text"]', element => ({ fontSize: parseFloat(element.style.fontSize), width: parseFloat(element.style.width), value: element.value }));
  const before = await editorStyle();
  await page.mouse.move(1040, 700);
  await page.keyboard.down("Control");
  await page.mouse.wheel({ deltaY: 240 });
  await page.keyboard.up("Control");
  await delay(500);
  const after = await editorStyle();
  result.chartEditor = { before, after };
  assert.ok(after.fontSize > before.fontSize, "active chart text editor scales as the viewport zooms out");
  assert.ok(after.width > before.width, "active chart editor width follows live zoom");
  assert.equal(after.value, "Center");
  assert.equal(saves.length, 0, "viewing, selecting and entering text editing must not save content");
  await page.keyboard.press("Escape");
  await page.$eval('.react-flow__node[data-id="shape-0"]', element => element.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  const resizeHandle = await page.waitForSelector('.react-flow__node[data-id="shape-0"] .react-flow__resize-control.handle.bottom.right');
  const handleBox = await resizeHandle.boundingBox();
  const shapeWidth = () => page.$eval('.react-flow__node[data-id="shape-0"]', element => element.getBoundingClientRect().width);
  const originalWidth = await shapeWidth();
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox.x + handleBox.width / 2 + 50, handleBox.y + handleBox.height / 2 + 20, { steps: 6 });
  await delay(200);
  const liveWidth = await shapeWidth();
  assert.ok(liveWidth > originalWidth + 20, "shape resizing updates live before pointer release");
  await page.mouse.up();
  result.resize = { originalWidth, liveWidth, finalWidth: await shapeWidth() };
  assert.deepEqual(errors, []);
  const baseline = process.env.SHAPE_RENDER_BASELINE === "1";
  if (baseline) {
    assert.ok(count(result.pan, "ShapeNodeComponent:shape-") > 0);
    assert.ok(count(result.zoom, "ShapeNodeComponent:shape-") > 0);
  } else {
    assert.equal(count(result.pan, "ShapeNodeComponent:shape-"), 0, "panning does not rerender ordinary shapes");
    assert.equal(count(result.zoom, "ShapeNodeComponent:shape-"), 0, "zooming does not rerender ordinary shapes");
    for (const phase of ["selection", "textEditing", "textToolbar"]) {
      const unrelated = Object.entries(result[phase].counts).filter(([key]) => key.startsWith("RichTextEditor:") && key !== "RichTextEditor:shape-0");
      assert.deepEqual(unrelated, [], `${phase} does not rerender unrelated text editors`);
    }
  }
  mkdirSync(".tmp", { recursive: true });
  writeFileSync(`.tmp/shape-rendering-${baseline ? "before" : "after"}.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(Object.fromEntries(Object.entries(result).map(([phase, data]) => [phase, data.counts ? { shapeRenders: count(data, "ShapeNodeComponent:"), textRenders: count(data, "RichTextEditor:"), commits: data.commits } : data])), null, 2));
  console.log("Shape rendering smoke passed.");
} catch (error) {
  mkdirSync(".tmp", { recursive: true });
  writeFileSync(".tmp/shape-rendering-failure.json", JSON.stringify({ result, errors, saves }, null, 2));
  await page.screenshot({ path: ".tmp/shape-rendering-failure.png" }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
