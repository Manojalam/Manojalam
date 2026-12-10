// Run against a local app configured with:
// NEXT_PUBLIC_SUPABASE_URL=https://save-smoke.supabase.invalid
// NEXT_PUBLIC_SUPABASE_ANON_KEY=save-smoke-public-key
// All cloud requests and auth are synthetic. No account or server data is used.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3105";
const supabaseUrl = process.env.BOARD_TEST_SUPABASE_URL ?? "https://save-smoke.supabase.invalid";
const cookieName = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
const userId = "00000000-0000-4000-8000-000000000001";
const sourceId = "00000000-0000-4000-8000-000000000101";
const folderId = "00000000-0000-4000-8000-000000000201";
const revision = "2026-12-01T10:00:00.000Z";
const sourceTitle = "Duplication source";
const copyTitle = `${sourceTitle} (Copy)`;
const duplicateButton = `[aria-label="Duplicate ${sourceTitle}"]`;
const user = {
  id: userId, aud: "authenticated", role: "authenticated", email: "duplicate-smoke@example.invalid",
  email_confirmed_at: revision, created_at: revision, updated_at: revision,
  app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { full_name: "Duplicate Smoke" }, identities: [],
};
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const expiresAt = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: userId, aud: "authenticated", role: "authenticated", exp: expiresAt })}.synthetic-not-a-valid-signature`,
  refresh_token: "synthetic-refresh-token", token_type: "bearer", expires_in: 3600, expires_at: expiresAt, user,
};
const sourceContent = {
  version: 4,
  nodes: [
    { id: "parent", type: "shape", position: { x: 80, y: 100 }, style: { width: 240, height: 120 }, data: { text: "Parent text", richText: "<p>Parent text</p>", shapeType: "rounded", color: "#fce7f3", fontSize: 24, childOrder: ["child"] } },
    { id: "child", type: "shape", position: { x: 400, y: 100 }, style: { width: 260, height: 80 }, data: { text: "Child meaning", richText: "<p>Child meaning</p>", shapeType: "rounded", color: "#dbeafe", fontSize: 18, parentId: "parent", childOrder: [] } },
  ],
  edges: [{ id: "parent-child", source: "parent", target: "child", type: "smoothstep" }],
  relationships: [], relationshipFans: [], layers: [], settings: { defaultFontSize: 24, background: "dots" },
  viewport: { x: 12, y: 24, zoom: 0.8 },
};
const sourceRow = () => ({
  id: sourceId, user_id: userId, title: sourceTitle, description: "Authored source stays unchanged",
  content: structuredClone(sourceContent), thumbnail_url: null, created_at: revision, updated_at: revision,
});
const errors = [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitUntil(predicate, message) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (predicate()) return;
    await delay(100);
  }
  assert.fail(message);
}
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true,
});
let activePage;

async function newMockPage({ pauseInsert = false, insertError = null, saveFailures = 0 } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  activePage = page;
  page.setDefaultTimeout(20_000);
  await page.setViewport({ width: 1440, height: 1000 });
  page.on("pageerror", error => errors.push(error.message));
  const state = {
    rows: new Map([[sourceId, sourceRow()]]), assignments: new Map([[sourceId, folderId]]),
    inserts: [], saves: [], events: [], unexpected: [], authRequests: 0, insertError, saveFailures, sequence: 0, releaseInsert: () => {},
  };
  const insertGate = pauseInsert ? new Promise(resolve => { state.releaseInsert = resolve; }) : Promise.resolve();
  await page.evaluateOnNewDocument(({ cookieName, cookieValue }) => {
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
    const synthetic = new Map([[cookieName, cookieValue]]);
    Object.defineProperty(Document.prototype, "cookie", {
      configurable: true,
      get() { return [descriptor.get.call(this), ...[...synthetic].map(([key, value]) => `${key}=${value}`)].filter(Boolean).join("; "); },
      set(value) {
        const assignment = value.split(";", 1)[0], index = assignment.indexOf("="), name = assignment.slice(0, index).trim();
        if (name === cookieName || name.startsWith(`${cookieName}.`)) {
          if (/max-age=0(?:;|$)/i.test(value) || !assignment.slice(index + 1)) synthetic.delete(name);
          else synthetic.set(name, assignment.slice(index + 1));
          return;
        }
        descriptor.set.call(this, value);
      },
    });
  }, { cookieName, cookieValue: `base64-${encode(session)}` });
  await page.setRequestInterception(true);
  page.on("request", request => {
    void (async () => {
      const url = new URL(request.url());
      const headers = {
        "access-control-allow-origin": new URL(base).origin, "access-control-allow-credentials": "true",
        "content-type": "application/json", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "access-control-allow-headers": request.headers()["access-control-request-headers"] ?? "authorization, apikey, content-type, prefer, x-client-info, x-supabase-api-version",
      };
      const respond = (status, value) => request.respond({ status, headers, body: value === undefined ? "" : JSON.stringify(value) });
      if (url.pathname.startsWith("/auth/v1/") || url.pathname.startsWith("/rest/v1/")) {
        if (request.method() === "OPTIONS") return respond(204);
        if (url.pathname === "/auth/v1/user" && request.method() === "GET") {
          state.authRequests++;
          await delay(200); // Account menus, board list and folders mount together.
          return respond(200, user);
        }
        if (url.pathname === "/rest/v1/boards" && request.method() === "GET") {
          const id = url.searchParams.get("id")?.replace(/^eq\./, "");
          state.events.push({ type: "read", id });
          return respond(200, id ? state.rows.get(id) ?? null : [...state.rows.values()]);
        }
        if (url.pathname === "/rest/v1/boards" && request.method() === "POST") {
          const payload = JSON.parse(request.postData());
          const prefer = request.headers().prefer ?? "";
          state.inserts.push({ payload, prefer });
          state.events.push({ type: "insert", id: payload.id });
          await insertGate;
          if (state.insertError) return respond(403, state.insertError);
          // The collaboration SELECT policy cannot see the owner membership
          // until the insert's AFTER trigger finishes. A separate GET can.
          if (/return=representation/i.test(prefer)) return respond(403, { code: "42501", message: "new row violates row-level security policy for table boards" });
          assert.match(payload.id ?? "", /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "creation must choose its board ID before inserting");
          if (state.rows.has(payload.id)) return respond(409, { code: "23505", message: "Board already exists" });
          state.rows.set(payload.id, { ...sourceRow(), ...payload, description: null, created_at: revision, updated_at: revision });
          return respond(201);
        }
        if (url.pathname === "/rest/v1/rpc/save_board_parts" && request.method() === "POST") {
          const body = JSON.parse(request.postData());
          state.saves.push(body);
          state.events.push({ type: "save", id: body.target_board_id });
          if (state.saveFailures-- > 0) return respond(400, { code: "P0001", message: "Synthetic copy content failure" });
          const row = state.rows.get(body.target_board_id);
          if (!row || row.updated_at !== body.expected_updated_at) return respond(409, { code: "PT409", message: "Unexpected stale copy revision" });
          const nodes = new Map(row.content.nodes.map(node => [node.id, node]));
          for (const part of body.changed_parts) {
            const before = nodes.get(part.id) ?? {};
            nodes.set(part.id, { ...before, ...part.body, ...part.layout, data: { ...before.data, ...part.body?.data, ...part.layout?.data } });
          }
          const updated_at = new Date(Date.parse(revision) + (++state.sequence * 1000)).toISOString();
          state.rows.set(row.id, { ...row, ...body.board_fields, updated_at, content: { ...body.board_metadata, nodes: body.node_order.map(id => nodes.get(id)) } });
          return respond(200, { updated_at });
        }
        if (url.pathname === "/rest/v1/board_folders" && request.method() === "GET") return respond(200, [{ id: folderId, user_id: userId, name: "Sanskrit study", parent_id: null }]);
        if (url.pathname === "/rest/v1/board_folder_assignments" && request.method() === "GET") return respond(200, [...state.assignments].map(([board_id, folder_id]) => ({ board_id, folder_id })));
        if (url.pathname === "/rest/v1/board_folder_assignments" && request.method() === "POST") {
          const payload = JSON.parse(request.postData());
          state.assignments.set(payload.board_id, payload.folder_id);
          return respond(201);
        }
        if (url.pathname.startsWith("/rest/v1/") && request.method() === "GET") return respond(200, []);
        state.unexpected.push(`${request.method()} ${url.pathname}`);
        return respond(400, { message: "Unexpected mocked request" });
      }
      if (url.origin === new URL(base).origin) {
        assert.ok(!(request.headers().cookie ?? "").includes(cookieName), "synthetic auth must not reach the app server");
        return request.continue();
      }
      if (url.protocol === "data:" || url.protocol === "blob:") return request.continue();
      return request.abort("blockedbyclient");
    })().catch(error => { errors.push(error.message); void request.abort().catch(() => {}); });
  });
  await page.goto(`${base}/app/boards`, { waitUntil: "networkidle0" });
  await page.waitForSelector(duplicateButton);
  await page.waitForFunction(selector => document.querySelector(selector)?.value === "00000000-0000-4000-8000-000000000201", {}, `[aria-label="Folder for ${sourceTitle}"]`);
  assert.equal(state.authRequests, 1, "initial board listing shares one account verification across all mounted consumers");
  return { page, context, state };
}

async function expectCopy(page, state, id) {
  await page.waitForSelector(`a[href="/app/boards/${id}"]`);
  await page.waitForFunction(({ label, folder }) => document.querySelector(`[aria-label="${label}"]`)?.value === folder, {}, { label: `Folder for ${copyTitle}`, folder: folderId });
  assert.equal(state.rows.get(id).title, copyTitle);
  assert.deepEqual(state.rows.get(id).content.nodes.map(node => ({ id: node.id, text: node.data.text, richText: node.data.richText, color: node.data.color, position: node.position, style: node.style })), sourceContent.nodes.map(node => ({ id: node.id, text: node.data.text, richText: node.data.richText, color: node.data.color, position: node.position, style: node.style })));
  assert.deepEqual(state.rows.get(id).content.edges, sourceContent.edges);
  assert.deepEqual(state.rows.get(id).content.viewport, sourceContent.viewport);
  assert.deepEqual(state.rows.get(sourceId), sourceRow(), "duplicating must leave source data unchanged");
  assert.deepEqual(state.unexpected, []);
}

try {
  mkdirSync(".tmp", { recursive: true });
  const normal = await newMockPage({ pauseInsert: true });
  await normal.page.$eval(duplicateButton, button => { button.click(); button.click(); });
  await waitUntil(() => normal.state.inserts.length > 0, "duplicate did not start");
  await normal.page.waitForSelector(`${duplicateButton}[disabled][aria-busy="true"]`);
  assert.match(await normal.page.$eval('[role="status"]', element => element.textContent), /Duplicating/);
  await delay(200);
  assert.equal(normal.state.inserts.length, 1, "a double click must create only one destination");
  normal.state.releaseInsert();
  const copyId = normal.state.inserts[0].payload.id;
  await expectCopy(normal.page, normal.state, copyId);
  assert.ok(!normal.state.inserts[0].prefer.includes("return=representation"));
  const insertIndex = normal.state.events.findIndex(event => event.type === "insert" && event.id === copyId);
  const readIndex = normal.state.events.findIndex((event, index) => index > insertIndex && event.type === "read" && event.id === copyId);
  const saveIndex = normal.state.events.findIndex(event => event.type === "save" && event.id === copyId);
  assert.ok(insertIndex >= 0 && readIndex > insertIndex && saveIndex > readIndex, "creation reads the committed row before filling the copy");
  await normal.context.close();
  console.log("PASS minimal insert with explicit ID, separate read, complete folder copy, and synchronous double-click protection");

  const denied = await newMockPage({ insertError: { code: "42501", message: "Synthetic duplication permission denied" } });
  await denied.page.click(duplicateButton);
  await denied.page.waitForFunction(() => document.body.innerText.includes("Synthetic duplication permission denied") && document.body.innerText.includes("42501"));
  await denied.page.waitForSelector(`${duplicateButton}:not([disabled])`);
  assert.equal(denied.state.rows.size, 1);
  assert.equal(denied.state.saves.length, 0);
  assert.deepEqual(denied.state.unexpected, []);
  await denied.context.close();
  console.log("PASS raw server error message and code are visible; duplication becomes available again");

  const retry = await newMockPage({ saveFailures: 1 });
  await retry.page.click(duplicateButton);
  await retry.page.waitForFunction(() => document.body.innerText.includes("Synthetic copy content failure") && document.body.innerText.includes("P0001"));
  await retry.page.waitForSelector(`${duplicateButton}:not([disabled])`);
  assert.equal(retry.state.inserts.length, 1);
  assert.equal(retry.state.saves.length, 1);
  const retryCopyId = retry.state.inserts[0].payload.id;
  await retry.page.click(duplicateButton);
  await expectCopy(retry.page, retry.state, retryCopyId);
  assert.equal(retry.state.inserts.length, 1, "retry must finish the existing destination rather than create an empty extra copy");
  assert.equal(retry.state.saves.length, 2);
  assert.ok(retry.state.saves.every(save => save.target_board_id === retryCopyId));
  assert.equal(retry.state.rows.size, 2);
  await retry.context.close();
  console.log("PASS retry after content-save failure completes the same destination and preserves source and folder");
  assert.deepEqual(errors, []);
} catch (error) {
  await activePage?.screenshot({ path: ".tmp/board-duplication-failure.png" }).catch(() => {});
  console.error(await activePage?.evaluate(() => ({ url: location.pathname, text: document.body.innerText.slice(0, 2200) })).catch(() => ({})));
  throw error;
} finally {
  await browser.close();
}
