import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { unstable_doesMiddlewareMatch } = require("next/experimental/testing/server");
const exported = {};
new Function("require", "exports", ts.transpileModule(
  readFileSync("src/middleware.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText)(require, exported);

const matches = url => unstable_doesMiddlewareMatch({
  config: exported.config,
  nextConfig: {},
  url,
});

test("app-owned public fonts bypass session refresh, including versioned requests", () => {
  for (const path of [
    "/fonts/shobhika/Shobhika-Regular.otf",
    "/fonts/shobhika/Shobhika-Bold.otf",
    "/fonts/shobhika/Shobhika-Regular.otf?v=2",
    "/fonts/another-family/font.woff2",
  ]) {
    assert.equal(matches(path), false, `${path} must not depend on authentication`);
  }
});

test("app/auth/API routes retain session refresh, even with font-looking names", () => {
  for (const path of [
    "/", "/boards", "/board/example", "/settings",
    "/auth/sign-in", "/auth/callback", "/auth/update-password",
    "/api/export-pdf", "/api/export-asset",
    "/api/fonts/private.otf", "/boards/private.woff2",
    "/auth/session.ttf", "/account/fonts/private.otf",
    "/fonts-admin", "/fonts", "/fonts.otf",
  ]) {
    assert.equal(matches(path), true, `${path} must retain middleware coverage`);
  }
});

test("existing static asset exclusions remain intact", () => {
  for (const path of [
    "/_next/static/chunks/app.js", "/_next/image?url=%2Flogo.png&w=128&q=75",
    "/favicon.ico", "/images/logo.svg", "/images/photo.png",
  ]) {
    assert.equal(matches(path), false, `${path} must remain excluded`);
  }
});
