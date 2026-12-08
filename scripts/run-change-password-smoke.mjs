// Run the local app with synthetic Supabase configuration, for example:
// NEXT_PUBLIC_SUPABASE_URL=https://password-smoke.supabase.invalid
// NEXT_PUBLIC_SUPABASE_ANON_KEY=password-smoke-public-key
// Every auth request is mocked. The synthetic session is exposed only to browser
// JavaScript, never stored as a real cookie or sent to the app server.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = process.env.BOARD_TEST_URL ?? "http://localhost:3105";
const supabaseUrl = process.env.BOARD_TEST_SUPABASE_URL ?? "https://password-smoke.supabase.invalid";
const cookieName = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
const account = 'section[aria-labelledby="account-settings-heading"]';
const mockError = "Mock password policy rejected this password.";
const testPassword = "Smoke-only-password!12";
const user = {
  id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated",
  email: "password-smoke@example.invalid", email_confirmed_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { full_name: "Password Smoke" }, identities: [],
};
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const expiresAt = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, aud: "authenticated", role: "authenticated", exp: expiresAt })}.synthetic-not-a-valid-signature`,
  refresh_token: "synthetic-refresh-token", token_type: "bearer", expires_in: 3600, expires_at: expiresAt, user,
};
const browser = await puppeteer.launch({
  executablePath: process.env.BOARD_TEST_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const errors = [];
let activePage;

async function newMockPage(signedIn) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  activePage = page;
  page.setDefaultTimeout(15_000);
  await page.setViewport({ width: 1400, height: 1000 });
  page.on("pageerror", error => errors.push(error.message));
  const state = { updates: [], failUpdate: true, unexpectedAuth: [] };
  await page.evaluateOnNewDocument(({ cookieName, cookieValue }) => {
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
    const synthetic = new Map(cookieValue ? [[cookieName, cookieValue]] : []);
    Object.defineProperty(Document.prototype, "cookie", {
      configurable: true,
      get() {
        const real = descriptor.get.call(this);
        return [real, ...[...synthetic].map(([key, value]) => `${key}=${value}`)].filter(Boolean).join("; ");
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
  }, { cookieName, cookieValue: signedIn ? `base64-${encode(session)}` : "" });
  await page.setRequestInterception(true);
  page.on("request", request => {
    void (async () => {
      const url = new URL(request.url());
      const headers = { "access-control-allow-origin": new URL(base).origin,
        "access-control-allow-credentials": "true", "content-type": "application/json",
        "access-control-allow-methods": "GET, PUT, POST, OPTIONS",
        "access-control-allow-headers": request.headers()["access-control-request-headers"] ?? "authorization, apikey, content-type, x-client-info, x-supabase-api-version" };
      const respond = (status, value) => request.respond({ status, headers, body: value === undefined ? "" : JSON.stringify(value) });
      if (url.pathname.startsWith("/auth/v1/")) {
        if (request.method() === "OPTIONS") return respond(204);
        if (url.pathname.endsWith("/user") && request.method() === "GET") {
          return signedIn ? respond(200, user) : respond(401, { message: "No synthetic session" });
        }
        if (url.pathname.endsWith("/user") && request.method() === "PUT") {
          const body = JSON.parse(request.postData() ?? "{}");
          state.updates.push(body);
          return state.failUpdate ? respond(422, { code: "validation_failed", message: mockError }) : respond(200, user);
        }
        state.unexpectedAuth.push(`${request.method()} ${url.pathname}`);
        return respond(400, { message: "Unexpected mocked auth request" });
      }
      if (url.origin === new URL(base).origin) {
        assert.ok(!(request.headers().cookie ?? "").includes(cookieName), "synthetic auth must never reach the app server");
        return request.continue();
      }
      if (url.pathname.startsWith("/rest/v1/")) return respond(200, []);
      if (url.protocol === "data:" || url.protocol === "blob:") return request.continue();
      // No external request, including any unexpected account mutation, can escape.
      return request.abort("blockedbyclient");
    })().catch(error => errors.push(error.message));
  });
  return { page, context, state };
}

async function replaceInput(page, selector, value) {
  await page.click(selector);
  await page.keyboard.down("Control");
  await page.keyboard.press("a");
  await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(value);
  assert.equal(await page.$eval(selector, input => input.value), value);
}

async function fillAndSubmit(page, password, confirm) {
  await replaceInput(page, "#password", password);
  await replaceInput(page, "#confirm", confirm);
  await page.click('form button[type="submit"]');
}

async function waitText(page, text) {
  await page.waitForFunction(text => document.body.innerText.includes(text), {}, text);
}

try {
  mkdirSync(".tmp", { recursive: true });
  const guest = await newMockPage(false);
  await guest.page.goto(`${base}/app/settings`, { waitUntil: "networkidle0" });
  await waitText(guest.page, "Sign in to change your account password.");
  assert.equal(await guest.page.$(`${account} a[href="/auth/update-password"]`), null);
  assert.ok(await guest.page.$(`${account} a[href="/auth/sign-in?next=/app/settings"]`));
  assert.ok(await guest.page.$(`${account} a[href="/auth/reset-password"]`));
  await guest.page.goto(`${base}/auth/update-password`, { waitUntil: "networkidle0" });
  await waitText(guest.page, "Sign in or open the link in your password reset email");
  assert.equal(await guest.page.$('input[type="password"]'), null, "signed-out visitors cannot submit a password update");
  assert.ok(await guest.page.$('a[href="/auth/sign-in?next=/auth/update-password"]'));
  assert.ok(await guest.page.$('a[href="/auth/reset-password"]'));
  assert.equal(guest.state.updates.length, 0);
  await guest.context.close();
  console.log("PASS signed-out Settings offers sign-in and password recovery, no password mutation");

  const signed = await newMockPage(true);
  const { page, state, context } = signed;
  await page.goto(`${base}/app/settings`, { waitUntil: "networkidle0" });
  const change = `${account} a[href="/auth/update-password"]`;
  await page.waitForSelector(change);
  assert.match(await page.$eval(change, link => link.textContent), /Change password/);
  await page.screenshot({ path: ".tmp/change-password-settings-smoke.png" });
  await page.click(change);
  await page.waitForFunction(() => location.pathname === "/auth/update-password");
  await page.waitForSelector("#password");
  console.log("PASS signed-in Settings Change password opens the in-site form");

  await page.goto(`${base}/app/settings`, { waitUntil: "networkidle0" });
  await page.waitForSelector('[aria-label="Account menu for Password Smoke"]');
  await page.click('aside [aria-label="Account menu for Password Smoke"]');
  await page.click('[role="menuitem"][href="/auth/update-password"]');
  await page.waitForFunction(() => location.pathname === "/auth/update-password");
  await page.waitForSelector("#password");
  console.log("PASS account-menu Change password opens the same in-site form");

  await fillAndSubmit(page, "short", "short");
  await waitText(page, "Password must be at least 8 characters.");
  assert.equal(state.updates.length, 0, "short password fails before any auth request");
  await fillAndSubmit(page, testPassword, "Different-password!12");
  await waitText(page, "Passwords do not match.");
  assert.equal(state.updates.length, 0, "mismatched confirmation fails before any auth request");
  console.log("PASS short and mismatched passwords are validated before submission");

  await fillAndSubmit(page, testPassword, testPassword);
  await waitText(page, mockError);
  assert.equal(state.updates.length, 1);
  assert.equal(state.updates[0].password, testPassword);
  assert.equal(await page.$eval('form button[type="submit"]', button => button.disabled), false);
  assert.equal(new URL(page.url()).pathname, "/auth/update-password");
  state.failUpdate = false;
  await page.click('form button[type="submit"]');
  await waitText(page, "Password updated. Redirecting");
  await page.screenshot({ path: ".tmp/change-password-success-smoke.png" });
  await page.waitForFunction(() => location.pathname === "/app/settings");
  await page.waitForSelector(change);
  assert.equal(state.updates.length, 2);
  assert.deepEqual(state.updates[1], state.updates[0]);
  assert.deepEqual(state.unexpectedAuth, []);
  assert.ok((await context.cookies()).every(cookie => !cookie.name.startsWith(cookieName)), "no real auth cookie was created");
  assert.deepEqual(errors, []);
  console.log("PASS mocked service error is shown, retry succeeds and redirects; no real account password was changed");
} catch (error) {
  await activePage?.screenshot({ path: ".tmp/change-password-smoke-failure.png" }).catch(() => {});
  console.error(await activePage?.evaluate(() => ({ url: location.pathname, text: document.body.innerText.slice(0, 1600) })).catch(() => ({})));
  throw error;
} finally {
  await browser.close();
}
