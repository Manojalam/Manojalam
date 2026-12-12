import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import { renderNativePdfPages, requestNativePdfHtml } from "./pdf-page-requests";

async function pdf(width = 300, height = 600) {
  const doc = await PDFDocument.create();
  doc.addPage([width, height]);
  return doc.save();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(res => { resolve = res; });
  return { promise, resolve };
}

async function withFetch(fake: typeof fetch, run: () => Promise<void>) {
  const previous = globalThis.fetch;
  globalThis.fetch = fake;
  try { await run(); } finally { globalThis.fetch = previous; }
}

const pdfResponse = (bytes: Uint8Array) => new Response(new Uint8Array(bytes), { headers: { "content-type": "application/pdf" } });
async function requestText(init?: RequestInit) {
  assert.equal(init?.method, "POST");
  assert.equal(new Headers(init.headers).get("content-type"), "application/gzip");
  assert.ok(init.body instanceof Blob);
  assert.ok(init.body.size <= 4_000_000, "each request keeps the compressed server limit");
  const raw = gunzipSync(Buffer.from(await init.body.arrayBuffer()));
  assert.ok(raw.length <= 40_000_000, "each request keeps the raw server limit");
  return raw.toString("utf8");
}

test("object pages prepare and render sequentially; progress counts completed renders", async () => {
  const first = await pdf(300, 600);
  const second = await pdf(700, 400);
  const firstResponse = deferred<Response>();
  const requestStarted = deferred<void>();
  const events: string[] = [];
  let requests = 0;
  await withFetch(async (url, init) => {
    assert.equal(url, "/api/export-pdf");
    const index = requests++;
    assert.equal(await requestText(init), `<html>object ${index}</html>`);
    events.push(`request:${index}`);
    if (index === 0) { requestStarted.resolve(); return firstResponse.promise; }
    return pdfResponse(second);
  }, async () => {
    const completed = renderNativePdfPages({
      pageCount: 2, title: "Ordered objects",
      preparePage: async index => { events.push(`prepare:${index}`); return `<html>object ${index}</html>`; },
      onProgress: (count, total) => { assert.equal(total, 2); events.push(`complete:${count}`); },
    });
    await requestStarted.promise;
    assert.deepEqual(events, ["prepare:0", "request:0"], "next object and progress wait for native rendering");
    firstResponse.resolve(pdfResponse(first));
    const result = await PDFDocument.load(await completed);
    assert.deepEqual(events, ["prepare:0", "request:0", "complete:1", "prepare:1", "request:1", "complete:2"]);
    assert.equal(result.getTitle(), "Ordered objects");
    assert.deepEqual(result.getPages().map(page => page.getSize()), [{ width: 300, height: 600 }, { width: 700, height: 400 }]);
  });
});

test("combined HTML above the old raw limit succeeds through bounded individual requests", async () => {
  const rendered = await pdf();
  const body = "x".repeat(20_100_000);
  let requests = 0;
  let rawTotal = 0;
  await withFetch(async (_url, init) => {
    const text = await requestText(init);
    assert.equal(text.at(-1), String(requests++));
    rawTotal += Buffer.byteLength(text);
    return pdfResponse(rendered);
  }, async () => {
    const bytes = await renderNativePdfPages({ pageCount: 2, preparePage: async index => body + index });
    assert.ok(rawTotal > 40_000_000);
    assert.equal(requests, 2);
    assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2);
  });
});

test("both existing size limits apply per page before any upload", async () => {
  let requests = 0;
  await withFetch(async () => { requests++; throw new Error("Must not upload"); }, async () => {
    for (const html of ["x".repeat(40_000_001), randomBytes(4_100_000).toString("base64")]) {
      await assert.rejects(renderNativePdfPages({ pageCount: 3, preparePage: async () => html }), /Page 1 of 3: .*too large/);
    }
    assert.equal(requests, 0);
  });
});

test("a failed later page stops preparation and never exposes a partial PDF", async () => {
  const rendered = await pdf();
  const prepared: number[] = [];
  const progress: number[] = [];
  let requests = 0;
  let delivered = false;
  await withFetch(async () => ++requests === 1 ? pdfResponse(rendered) : Response.json({ message: "Renderer unavailable" }, { status: 503 }), async () => {
    await assert.rejects(renderNativePdfPages({
      pageCount: 3,
      preparePage: async index => { prepared.push(index); return "<html/>"; },
      onProgress: count => progress.push(count),
    }).then(bytes => { delivered = true; return bytes; }), /Page 2 of 3: Renderer unavailable/);
    assert.deepEqual(prepared, [0, 1]);
    assert.deepEqual(progress, [1]);
    assert.equal(requests, 2);
    assert.equal(delivered, false);
  });
});

test("preparation failures name the affected page and preserve the original cause", async () => {
  const failure = new Error("Required font could not be embedded");
  await assert.rejects(renderNativePdfPages({ pageCount: 5, preparePage: async () => { throw failure; } }), error => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /Page 1 of 5: Required font/);
    assert.equal(error.cause, failure);
    return true;
  });
});

test("cancellation during upload stops later pages without progress or partial output", async () => {
  const controller = new AbortController();
  const started = deferred<void>();
  const prepared: number[] = [];
  const progress: number[] = [];
  let delivered = false;
  await withFetch(async (_url, init) => {
    assert.equal(init?.signal, controller.signal);
    return new Promise<Response>((_resolve, reject) => {
      controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
      started.resolve();
    });
  }, async () => {
    const pending = renderNativePdfPages({
      pageCount: 3, signal: controller.signal,
      preparePage: async index => { prepared.push(index); return "<html/>"; },
      onProgress: count => progress.push(count),
    }).then(bytes => { delivered = true; return bytes; });
    await started.promise;
    controller.abort();
    await assert.rejects(pending, { name: "AbortError" });
    assert.deepEqual(prepared, [0]);
    assert.deepEqual(progress, []);
    assert.equal(delivered, false);
  });
});

test("cancellation after preparation or before merging cannot produce a download", async () => {
  const rendered = await pdf();
  for (const stage of ["prepare", "render"] as const) {
    const controller = new AbortController();
    let requests = 0;
    await withFetch(async () => { requests++; return pdfResponse(rendered); }, async () => {
      await assert.rejects(renderNativePdfPages({
        pageCount: 1, signal: controller.signal,
        preparePage: async () => { if (stage === "prepare") controller.abort(); return "<html/>"; },
        onProgress: () => controller.abort(),
      }), { name: "AbortError" });
      assert.equal(requests, stage === "prepare" ? 0 : 1);
    });
  }
});

test("continuous export still makes one request and returns the native PDF unchanged", async () => {
  const expected = await pdf();
  let requests = 0;
  await withFetch(async (_url, init) => {
    requests++;
    assert.equal(await requestText(init), "<html>क्षत्रियः ज्ञानम्</html>");
    return pdfResponse(expected);
  }, async () => {
    assert.deepEqual(await requestNativePdfHtml("<html>क्षत्रियः ज्ञानम्</html>"), expected);
    assert.equal(requests, 1);
  });
});
