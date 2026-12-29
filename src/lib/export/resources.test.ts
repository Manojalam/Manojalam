import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseHTML } from "linkedom";
import { ExportError } from "./errors";
import { createExportFontCache, embedDomExportAssets, validateFetchedExportAsset } from "./resources";

const pngBytes = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const jpegBytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);
const woff2Bytes = Uint8Array.from([0x77, 0x4f, 0x46, 0x32]);
const htmlBytes = new TextEncoder().encode("<!doctype html><html><body>not an asset</body></html>");

test("accepts recognizable image bytes and supplies a renderable MIME for binary responses", () => {
  assert.equal(validateFetchedExportAsset("image/png", pngBytes, "image"), "image/png");
  assert.equal(
    validateFetchedExportAsset("application/octet-stream", pngBytes, "style"),
    "image/png"
  );
});

test("rejects HTML and mismatched image bytes even when the response claims to be an image", () => {
  assert.throws(
    () => validateFetchedExportAsset("image/png", htmlBytes, "image"),
    /recognizable image bytes/i
  );
  assert.throws(
    () => validateFetchedExportAsset("image/png", jpegBytes, "image"),
    /declared image\/png but contained image\/jpeg/i
  );
  assert.throws(
    () => validateFetchedExportAsset("text/html", pngBytes, "image"),
    /image MIME type/i
  );
});

test("requires both a supported font MIME and a recognizable font signature", () => {
  assert.equal(validateFetchedExportAsset("font/woff2", woff2Bytes, "font"), "font/woff2");
  assert.equal(
    validateFetchedExportAsset("application/octet-stream", woff2Bytes, "font"),
    "font/woff2"
  );
  assert.throws(
    () => validateFetchedExportAsset("font/woff2", htmlBytes, "font"),
    /recognizable font bytes/i
  );
  assert.throws(
    () => validateFetchedExportAsset("text/html", woff2Bytes, "font"),
    /font MIME type/i
  );
});

test("accepts an SVG root but rejects HTML that merely contains an SVG element", () => {
  const svg = new TextEncoder().encode("<?xml version=\"1.0\"?><svg xmlns=\"http://www.w3.org/2000/svg\"/>");
  const htmlWithSvg = new TextEncoder().encode("<html><body><svg></svg></body></html>");
  assert.equal(validateFetchedExportAsset("image/svg+xml", svg, "image"), "image/svg+xml");
  assert.throws(
    () => validateFetchedExportAsset("image/svg+xml", htmlWithSvg, "image"),
    /recognizable image bytes/i
  );
});

const fontUrl = "https://board.example/fonts/shobhika/Shobhika-Regular.otf";
const shobhika = readFileSync("public/fonts/shobhika/Shobhika-Regular.otf");
const fontResponse = () => new Response(shobhika, { headers: { "content-type": "font/otf" } });

async function withFontDom(
  fetcher: typeof fetch,
  run: (root: Element) => Promise<void>,
  url = fontUrl,
) {
  const { window, document } = parseHTML('<!doctype html><html><head></head><body><p style="font-family:Shobhika,serif">व्याकरणम्</p></body></html>');
  const style = document.createElement("style");
  style.textContent = `@font-face{font-family:Shobhika;src:url("${url}") format("opentype");font-weight:400}`;
  document.head.append(style);
  Object.defineProperties(document, {
    baseURI: { value: "https://board.example/app/board/test" },
    styleSheets: { value: [style.sheet] },
  });
  // LinkeDOM exposes indexed CSS properties but omits the browser's item API.
  const stylePrototype = Object.getPrototypeOf(document.body.style);
  const previousItem = Object.getOwnPropertyDescriptor(stylePrototype, "item");
  Object.defineProperty(stylePrototype, "item", { configurable: true, value(this: CSSStyleDeclaration, index: number) { return this[index] ?? ""; } });
  class TestFileReader {
    result: string | null = null;
    error: Error | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then(bytes => {
        this.result = `data:${blob.type};base64,${Buffer.from(bytes).toString("base64")}`;
        this.onload?.();
      }).catch(error => { this.error = error; this.onerror?.(); });
    }
  }
  const globals: Record<string, unknown> = {
    window: { location: { origin: "https://board.example" } }, document,
    Element: window.Element, HTMLElement: window.HTMLElement, SVGElement: window.SVGElement,
    HTMLImageElement: window.HTMLImageElement, CSSRule: { FONT_FACE_RULE: 5, IMPORT_RULE: 3 },
    FileReader: TestFileReader, fetch: fetcher,
  };
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  try { await run(document.body as unknown as Element); }
  finally {
    if (previousItem) Object.defineProperty(stylePrototype, "item", previousItem); else Reflect.deleteProperty(stylePrototype, "item");
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
    }
  }
}

function assertExactFont(css: string) {
  const data = /url\("data:font\/otf;base64,([^"\)]+)"\)/.exec(css);
  assert.ok(data, "the authored font is embedded, not replaced with a fallback");
  assert.deepEqual(Buffer.from(data[1], "base64"), shobhika);
}

test("concurrent and later PDF pages fetch and encode each font once per export", async t => {
  let requests = 0;
  await withFontDom(async () => {
    requests += 1;
    return fontResponse();
  }, async root => {
    const encode = t.mock.method(FileReader.prototype, "readAsDataURL");
    const fontCache = createExportFontCache();
    const page = (cache = fontCache, signal?: AbortSignal) => embedDomExportAssets(root.cloneNode(true) as Element, {
      fontCache: cache, strictFontEmbedding: true, signal,
    });
    const pages = await Promise.all([page(), page()]);
    pages.push(await page());
    for (const result of pages) {
      assert.equal(result.embeddedFontCount, 1);
      assert.equal(result.proxiedRemoteAssetCount, 0);
      assertExactFont(result.fontFaceCss);
    }
    await assert.rejects(page(fontCache, AbortSignal.abort()),
      (error: unknown) => error instanceof ExportError && error.code === "ABORTED");
    assert.equal(requests, 1);
    assert.equal(encode.mock.callCount(), 1);
    await page(createExportFontCache());
    assert.equal(requests, 2);
    assert.equal(encode.mock.callCount(), 2);
  });
});

test("a failed same-origin font fetch retries once with cache reload and embeds the same bytes", async () => {
  const requests: RequestInit[] = [];
  await withFontDom(async (url, init) => {
    assert.equal(url, fontUrl);
    requests.push(init ?? {});
    if (requests.length === 1) throw new TypeError("Failed to fetch");
    return fontResponse();
  }, async root => {
    const result = await embedDomExportAssets(root, { strictFontEmbedding: true });
    assert.equal(requests.length, 2);
    assert.equal(requests[0].cache, undefined);
    assert.equal(requests[1].cache, "reload");
    assert.equal(requests[1].credentials, "same-origin");
    assert.equal(result.embeddedFontCount, 1);
    assert.deepEqual(result.warnings, []);
    assertExactFont(result.fontFaceCss);
    assert.equal(root.querySelector("p")?.getAttribute("data-export-font-fallback"), null);
  });
});

test("persistent direct font failure uses the safe proxy after exactly one reload attempt", async () => {
  const urls: string[] = [];
  await withFontDom(async (url, init) => {
    urls.push(String(url));
    if (url === fontUrl) throw new TypeError("Failed to fetch");
    assert.equal(url, "/api/export-asset");
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), { url: fontUrl, kind: "font" });
    return fontResponse();
  }, async root => {
    const fontCache = createExportFontCache();
    for (const page of [root, root.cloneNode(true) as Element]) {
      const result = await embedDomExportAssets(page, { strictFontEmbedding: true, fontCache });
      assert.equal(result.proxiedRemoteAssetCount, 1);
      assertExactFont(result.fontFaceCss);
    }
    assert.deepEqual(urls, [fontUrl, fontUrl, "/api/export-asset"]);
  });
});

test("permanent font failures stop after bounded attempts and report sanitized causes", async () => {
  const signedUrl = `${fontUrl}?token=private-value#private-fragment`;
  let count = 0;
  await withFontDom(async url => {
    count += 1;
    if (url === signedUrl) throw new TypeError(`Network unavailable for ${signedUrl}\n${"x".repeat(1000)}`);
    return new Response(JSON.stringify({ message: `Denied ${signedUrl} ${"y".repeat(1000)}` }), { status: 502, headers: { "content-type": "application/json" } });
  }, async root => {
    await assert.rejects(embedDomExportAssets(root, { strictFontEmbedding: true }), (error: unknown) => {
      assert.ok(error instanceof ExportError);
      assert.equal(error.code, "ASSET_EMBED_FAILED");
      assert.match(error.message, /Network unavailable/);
      assert.match(error.message, /proxy returned HTTP 502/i);
      assert.ok(error.message.length < 900);
      assert.doesNotMatch(JSON.stringify(error.toJSON()), /private-value|private-fragment|token=/);
      return true;
    });
    assert.equal(count, 3);
    assert.equal(root.querySelector("p")?.style.fontFamily, "Shobhika,serif");
  }, signedUrl);
});

test("cancellation during either direct attempt prevents all further requests", async () => {
  for (const abortAttempt of [1, 2]) {
    const controller = new AbortController();
    let count = 0;
    await withFontDom(async (_url, init) => {
      count += 1;
      assert.equal(init?.signal, controller.signal);
      if (count === abortAttempt) controller.abort();
      throw new TypeError("Fetch stopped");
    }, async root => {
      await assert.rejects(embedDomExportAssets(root, { strictFontEmbedding: true, signal: controller.signal }),
        (error: unknown) => error instanceof ExportError && error.code === "ABORTED");
      assert.equal(count, abortAttempt);
    });
  }
});

test("HTML and invalid font bytes are never cached or embedded as fonts", async () => {
  for (const invalid of [
    () => new Response(htmlBytes, { headers: { "content-type": "text/html" } }),
    () => new Response(htmlBytes, { headers: { "content-type": "font/otf" } }),
  ]) {
    let count = 0;
    await withFontDom(async () => { count += 1; return count <= 3 ? invalid() : fontResponse(); }, async root => {
      const options = { strictFontEmbedding: true, fontCache: createExportFontCache() };
      await assert.rejects(embedDomExportAssets(root, options), /font MIME|recognizable font bytes/i);
      assert.equal(count, 3);
      assertExactFont((await embedDomExportAssets(root, options)).fontFaceCss);
      assert.equal(count, 4);
    });
  }
});

test("a stale HTML font response is replaced by validated bytes and only that result is reused", async () => {
  let count = 0;
  await withFontDom(async () => {
    count += 1;
    return count === 1 ? new Response(htmlBytes, { headers: { "content-type": "text/html" } }) : fontResponse();
  }, async root => {
    document.styleSheets[0].insertRule(`@font-face{font-family:Shobhika;src:url("${fontUrl}");font-display:block}`, 1);
    const result = await embedDomExportAssets(root, { strictFontEmbedding: true });
    assert.equal(count, 2, "the second face reuses the validated successful request");
    assert.equal(result.embeddedFontCount, 1);
    assert.equal(result.fontFaceCss.match(/data:font\/otf;base64,/g)?.length, 2);
    assertExactFont(result.fontFaceCss);
    assert.doesNotMatch(result.fontFaceCss, /data:text\/html/);
  });
});

test("same-origin image and blob font failures do not use the new font recovery requests", async () => {
  for (const kind of ["image", "blob-font"] as const) {
    let count = 0;
    await withFontDom(async () => { count += 1; throw new TypeError("Unavailable"); }, async root => {
      if (kind === "image") {
        const image = document.createElement("img");
        image.src = "https://board.example/image.png";
        root.append(image);
      }
      await assert.rejects(embedDomExportAssets(root, { strictFontEmbedding: true }), (error: unknown) =>
        error instanceof ExportError && error.originalError?.message === "Unavailable");
      assert.equal(count, 1);
    }, kind === "blob-font" ? "blob:https://board.example/font-id" : fontUrl);
  }
});

test("remote fonts retain one direct attempt then proxy without the local reload retry", async () => {
  const remoteUrl = "https://fonts.example/shobhika.otf";
  const requests: Array<{ url: string; cache?: RequestCache }> = [];
  await withFontDom(async (url, init) => {
    requests.push({ url: String(url), cache: init?.cache });
    if (url === remoteUrl) throw new TypeError("CORS blocked");
    return fontResponse();
  }, async root => {
    const result = await embedDomExportAssets(root, { strictFontEmbedding: true });
    assert.deepEqual(requests, [{ url: remoteUrl, cache: undefined }, { url: "/api/export-asset", cache: undefined }]);
    assertExactFont(result.fontFaceCss);
  }, remoteUrl);
});
