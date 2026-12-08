// Start the app with synthetic configuration before running this isolated test:
// NEXT_PUBLIC_SUPABASE_URL=https://save-smoke.supabase.invalid
// NEXT_PUBLIC_SUPABASE_ANON_KEY=save-smoke-public-key
// Every external request is intercepted. Synthetic auth exists only in browser
// JavaScript; it is never stored as an actual cookie or sent to the app server.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3105";
const supabaseUrl = process.env.BOARD_TEST_SUPABASE_URL ?? "https://save-smoke.supabase.invalid";
const cookieName = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
const boardId = "00000000-0000-4000-8000-000000000101";
const copyId = "00000000-0000-4000-8000-000000000102";
const userId = "00000000-0000-4000-8000-000000000001";
const r1 = "2026-12-01T10:00:00.000Z";
const r2 = "2026-12-01T11:00:00.000Z";
const user = {
  id: userId, aud: "authenticated", role: "authenticated", email: "save-smoke@example.invalid",
  email_confirmed_at: r1, created_at: r1, updated_at: r1,
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { full_name: "Save Smoke" }, identities: [],
};
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const expiresAt = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: userId, aud: "authenticated", role: "authenticated", exp: expiresAt })}.synthetic-not-a-valid-signature`,
  refresh_token: "synthetic-refresh-token", token_type: "bearer", expires_in: 3600, expires_at: expiresAt, user,
};
const node = (id, text, y) => ({
  id, type: "shape", position: { x: 180, y }, style: { width: 300, height: 100 },
  data: { shapeType: "rounded", text, richText: `<p>${text}</p>`, color: "#e0f2fe", fontSize: 20 },
});
const content = local => ({
  version: 4,
  nodes: local ? [node("shared", "Local unsynced work", 120), node("local-only", "Keep this local object", 270)]
    : [node("shared", "Cloud revision R2", 120), node("cloud-only", "Remote collaborator object", 270)],
  edges: [], relationships: [], relationshipFans: [], layers: [], settings: {},
  viewport: { x: 0, y: 0, zoom: 1 },
});
const cloudRow = updatedAt => ({
  id: boardId, user_id: userId, title: "Cloud saved board", description: null,
  content: content(false), thumbnail_url: null, created_at: r1, updated_at: updatedAt,
});
const draft = {
  id: boardId, userId, title: "Local unsynced draft", accessRole: "owner", storageMode: "supabase",
  content: content(true), description: null, thumbnailUrl: null, createdAt: r1, updatedAt: r1,
};
const backupKey = `${userId}:${boardId}`;
const titleSelector = '[aria-label="Board title"]';
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
let activePage;
const errors = [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function newMockPage(updatedAt = r2) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  activePage = page;
  page.setDefaultTimeout(20_000);
  await page.setViewport({ width: 1440, height: 1000 });
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", dialog => dialog.accept());
  const state = { rows: new Map([[boardId, cloudRow(updatedAt)]]), saves: [], inserts: [], unexpected: [], sequence: 0 };
  await page.evaluateOnNewDocument(({ cookieName, cookieValue }) => {
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
    const synthetic = new Map([[cookieName, cookieValue]]);
    Object.defineProperty(Document.prototype, "cookie", {
      configurable: true,
      get() {
        return [descriptor.get.call(this), ...[...synthetic].map(([key, value]) => `${key}=${value}`)].filter(Boolean).join("; ");
      },
      set(value) {
        const assignment = value.split(";", 1)[0];
        const index = assignment.indexOf("=");
        const name = assignment.slice(0, index).trim();
        if (name === cookieName || name.startsWith(`${cookieName}.`)) {
          if (/max-age=0(?:;|$)/i.test(value) || !assignment.slice(index + 1)) synthetic.delete(name);
          else synthetic.set(name, assignment.slice(index + 1));
          return;
        }
        descriptor.set.call(this, value);
      },
    });
    const blobs = new Map();
    const createObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = blob => { const url = createObjectURL(blob); blobs.set(url, blob); return url; };
    const click = HTMLAnchorElement.prototype.click;
    window.__saveSmokeDownloads = [];
    HTMLAnchorElement.prototype.click = function (...args) {
      const blob = blobs.get(this.href);
      if (this.download && blob) {
        void blob.text().then(text => window.__saveSmokeDownloads.push({ filename: this.download, text }));
        return;
      }
      return click.apply(this, args);
    };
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
        if (url.pathname === "/auth/v1/user" && request.method() === "GET") return respond(200, user);
        if (url.pathname === "/rest/v1/boards" && request.method() === "GET") {
          const id = url.searchParams.get("id")?.replace(/^eq\./, "");
          return respond(200, id ? state.rows.get(id) ?? null : [...state.rows.values()]);
        }
        if (url.pathname === "/rest/v1/boards" && request.method() === "POST") {
          const payload = JSON.parse(request.postData());
          state.inserts.push(payload);
          const row = { ...cloudRow(r2), ...payload, id: copyId };
          state.rows.set(copyId, row);
          return respond(201, row);
        }
        if (url.pathname === "/rest/v1/rpc/save_board_parts" && request.method() === "POST") {
          const body = JSON.parse(request.postData());
          state.saves.push(body);
          const row = state.rows.get(body.target_board_id);
          if (!row || row.updated_at !== body.expected_updated_at) {
            return respond(409, { code: "PT409", message: "The cloud board has a newer revision. Your local recovery copy is preserved." });
          }
          const existing = new Map(row.content.nodes.map(item => [item.id, item]));
          for (const part of body.changed_parts) {
            const before = existing.get(part.id) ?? {};
            existing.set(part.id, {
              ...before, ...part.body, ...part.layout,
              data: { ...before.data, ...part.body?.data, ...part.layout?.data },
            });
          }
          const updated_at = new Date(Date.parse(r2) + (++state.sequence * 1000)).toISOString();
          state.rows.set(row.id, { ...row, ...body.board_fields, updated_at,
            content: { ...body.board_metadata, nodes: body.node_order.map(id => existing.get(id)) } });
          return respond(200, { updated_at });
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
  return { page, context, state };
}

async function seedRecovery(page, baseUpdatedAt) {
  await page.goto(`${base}/auth/update-password`, { waitUntil: "networkidle0" });
  await page.evaluate(async ({ backupKey, draft, baseUpdatedAt }) => {
    const request = indexedDB.open("manojalam-board-recovery", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("backups", { keyPath: "id" });
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("backups", "readwrite");
      tx.oncomplete = resolve; tx.onabort = () => reject(tx.error);
      tx.objectStore("backups").put({ id: backupKey, board: draft, pending: true,
        revision: "synthetic-pending-revision", savedAt: new Date().toISOString(),
        ...(baseUpdatedAt !== undefined ? { baseUpdatedAt } : {}),
      });
    });
    db.close();
  }, { backupKey, draft, baseUpdatedAt });
}

async function readBackup(page) {
  return page.evaluate(async key => {
    const request = indexedDB.open("manojalam-board-recovery", 1);
    const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const result = await new Promise((resolve, reject) => {
      const read = db.transaction("backups").objectStore("backups").get(key);
      read.onsuccess = () => resolve(read.result); read.onerror = () => reject(read.error);
    });
    db.close(); return result;
  }, backupKey);
}

async function openBoard(page) {
  await page.goto(`${base}/app/boards/${boardId}`, { waitUntil: "networkidle0" });
  await page.waitForSelector(titleSelector);
}

async function expectLocal(page, title = draft.title) {
  await page.waitForFunction(({ selector, title }) => document.querySelector(selector)?.value === title, {}, { selector: titleSelector, title });
  await page.waitForSelector('.react-flow__node[data-id="local-only"]');
  assert.equal(await page.$('.react-flow__node[data-id="cloud-only"]'), null, "cloud content must not replace the local draft");
  assert.match(await page.$eval('.react-flow__node[data-id="shared"]', element => element.textContent), /Local unsynced work/);
}

async function expectConflict(page) {
  await page.waitForSelector('button::-p-text(Save as separate board)');
  await page.waitForSelector('button::-p-text(Download cloud version)');
  assert.equal(await page.$('button::-p-text(Retry save)'), null, "a known conflict cannot offer an unsafe retry");
}

async function editTitle(page, title) {
  await page.click(titleSelector);
  await page.keyboard.down("Control"); await page.keyboard.press("a"); await page.keyboard.up("Control");
  await page.keyboard.type(title);
  await page.keyboard.press("Tab");
}

async function assertLocalBackup(page, title, expectedBase) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const backup = await readBackup(page);
    if (backup?.board.title === title && backup.pending) {
      assert.equal(backup.baseUpdatedAt, expectedBase, "edits must retain their original cloud base");
      return backup;
    }
    await delay(100);
  }
  assert.fail("the latest local edits were not preserved in recovery storage");
}

try {
  mkdirSync(".tmp", { recursive: true });
  const mismatch = await newMockPage(r2);
  const { page, state, context } = mismatch;
  const original = structuredClone(state.rows.get(boardId));
  await seedRecovery(page, r1);
  await openBoard(page);
  await expectLocal(page);
  await expectConflict(page);
  await editTitle(page, "Local draft after conflict");
  await assertLocalBackup(page, "Local draft after conflict", r1);
  // Covers both the autosave timer and an explicit save request while blocked.
  await page.evaluate(() => window.dispatchEvent(new Event("vidya:retry-save")));
  await delay(1800);
  assert.equal(state.saves.length, 0, "a newer cloud revision must never be used as the local draft's new save base");
  await page.click('button::-p-text(Download cloud version)');
  await page.waitForFunction(() => window.__saveSmokeDownloads.length === 1);
  const downloaded = JSON.parse(await page.evaluate(() => window.__saveSmokeDownloads[0].text));
  const downloadedBoard = downloaded.board ?? downloaded;
  assert.equal(downloadedBoard.id, boardId);
  assert.equal(downloadedBoard.updatedAt, r2);
  assert.deepEqual(downloadedBoard.content.nodes.map(item => item.id), ["shared", "cloud-only"]);
  await expectLocal(page, "Local draft after conflict");
  await expectConflict(page);
  await page.reload({ waitUntil: "networkidle0" });
  await expectLocal(page, "Local draft after conflict");
  await expectConflict(page);
  assert.equal(state.saves.length, 0, "reload must preserve the conflict block");
  await page.screenshot({ path: ".tmp/cloud-save-conflict-smoke.png" });
  await page.click('button::-p-text(Save as separate board)');
  await page.waitForSelector(`a[href="/app/boards/${copyId}"]`);
  await expectLocal(page, "Local draft after conflict");
  await expectConflict(page);
  assert.equal(new URL(page.url()).pathname, `/app/boards/${boardId}`, "copy creation must leave the local draft open");
  assert.equal((await readBackup(page)).pending, true, "copy creation must not acknowledge the original draft");
  await delay(1500);
  assert.equal(state.inserts.length, 1);
  assert.ok(state.saves.length > 0, "the separate copy must be persisted");
  assert.ok(state.saves.every(save => save.target_board_id === copyId), "the original board must never be mutated");
  assert.deepEqual(state.rows.get(boardId), original);
  assert.deepEqual(state.rows.get(copyId).content.nodes.map(item => item.id), ["shared", "local-only"]);
  await page.goto(`${base}/app/boards/${copyId}`, { waitUntil: "networkidle0" });
  await expectLocal(page, "Local draft after conflict (Recovered copy)");
  assert.equal(await page.$('button::-p-text(Save as separate board)'), null, "new board must leave conflict mode");
  assert.deepEqual(state.unexpected, []);
  assert.ok((await context.cookies()).every(cookie => !cookie.name.startsWith(cookieName)));
  await context.close();
  console.log("PASS newer-cloud recovery preserves edits across reload; cloud download is read-only; separate copy keeps all local objects and leaves original unchanged");

  const legacy = await newMockPage(r1);
  await seedRecovery(legacy.page, undefined);
  await openBoard(legacy.page);
  await expectLocal(legacy.page);
  await expectConflict(legacy.page);
  await editTitle(legacy.page, "Legacy recovery still local");
  await assertLocalBackup(legacy.page, "Legacy recovery still local", null);
  await delay(1800);
  assert.equal(legacy.state.saves.length, 0, "a legacy recovery with unknown base cannot overwrite the cloud");
  await legacy.context.close();
  console.log("PASS legacy recovery with no recorded base stays local and blocked");

  const matching = await newMockPage(r1);
  await seedRecovery(matching.page, r1);
  await openBoard(matching.page);
  await expectLocal(matching.page);
  await matching.page.waitForSelector('button::-p-text(Retry save)');
  assert.equal(await matching.page.$('button::-p-text(Save as separate board)'), null);
  await matching.page.click('button::-p-text(Retry save)');
  await matching.page.waitForFunction(() => ![...document.querySelectorAll('[role="alert"]')].some(element => element.textContent.includes("Save failed")));
  await delay(500);
  assert.ok(matching.state.saves.length >= 1);
  assert.equal(matching.state.saves[0].expected_updated_at, r1);
  assert.equal(matching.state.rows.get(boardId).title, draft.title);
  assert.deepEqual(matching.state.rows.get(boardId).content.nodes.map(item => item.id), ["shared", "local-only"]);
  assert.equal((await readBackup(matching.page)).pending, false);
  await matching.context.close();
  console.log("PASS pending recovery on the matching cloud base can retry and acknowledges the saved backup");

  const live = await newMockPage(r1);
  await openBoard(live.page);
  await live.page.waitForSelector('.react-flow__node[data-id="cloud-only"]');
  live.state.rows.set(boardId, cloudRow(r2));
  await editTitle(live.page, "Live local change before PT409");
  await expectConflict(live.page);
  assert.equal(live.state.saves.length, 1, "PT409 must not be retried automatically");
  assert.equal(live.state.saves[0].expected_updated_at, r1);
  await editTitle(live.page, "Live local change after PT409");
  await assertLocalBackup(live.page, "Live local change after PT409", r1);
  await live.page.evaluate(() => window.dispatchEvent(new Event("vidya:retry-save")));
  await delay(1800);
  assert.equal(live.state.saves.length, 1, "edits and explicit saves remain blocked after PT409");
  assert.equal(live.state.rows.get(boardId).title, "Cloud saved board");
  await live.context.close();
  console.log("PASS live PT409 pauses cloud saves while later edits continue to reach local recovery storage");
  assert.deepEqual(errors, []);
} catch (error) {
  await activePage?.screenshot({ path: ".tmp/cloud-save-conflict-failure.png" }).catch(() => {});
  console.error(await activePage?.evaluate(() => ({ url: location.pathname, text: document.body.innerText.slice(0, 2000) })).catch(() => ({})));
  throw error;
} finally {
  await browser.close();
}
