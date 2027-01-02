import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import worker from "./worker.js";

const origin = "https://charts.rustfs.com";
const readme = readFileSync(new URL("../README.md", import.meta.url));
const index = readFileSync(new URL("../index.yaml", import.meta.url));
const ctx = { waitUntil() {} };
globalThis.caches = { default: { match() {}, put() {} } };
globalThis.fetch = async () => new Response("offline", { status: 503 });

async function requestPage(path, yaml = index) {
  const env = {
    ASSETS: {
      fetch: async ({ pathname }) => new Response(pathname === "/index.yaml" ? yaml : readme),
    },
  };
  const response = await worker.fetch(new Request("https://preview.example" + path), env, ctx);
  assert.equal(response.status, 200);
  return response;
}

async function render(path, yaml) {
  return (await requestPage(path, yaml)).text();
}

test("both HTML routes load the local analytics scripts once in order under CSP", async () => {
  for (const path of ["/", "/index.html"]) {
    const response = await requestPage(path);
    const directives = response.headers.get("Content-Security-Policy").split("; ");
    assert.ok(directives.includes("script-src 'self'"));
    assert.ok(directives.includes("style-src 'self'"));
    assert.ok(directives.includes("connect-src 'self' https://us.i.posthog.com"));

    const html = await response.text();
    assert.deepEqual(html.match(/<script[^>]+posthog[^>]*>/g), [
      '<script defer src="/posthog.js">',
      '<script defer src="/posthog-consent.js">',
    ]);
    assert.match(html, /<link rel="stylesheet" href="\/posthog-consent\.css">/);
  }
});

test("the landing page and its aliases share one canonical and article", async () => {
  for (const path of ["/", "/index.html?utm_source=test"]) {
    const html = await render(path);
    assert.ok(html.includes(`<link rel="canonical" href="${origin}/">`));
    assert.equal(html.match(/<h1>/g).length, 1);
    const article = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
    assert.equal(article.url, origin + "/");
    assert.ok(html.includes(`<h1>${article.headline}</h1>`));
    assert.ok(html.includes(`href="${article.citation}"`));
    assert.match(html, /href="https:\/\/operator\.rustfs\.com\//);
    assert.doesNotMatch(html, /preview\.example|1\.0 Beta|href="\.\.\//);
    assert.match(html, /--version \d+\.\d+\.\d+/);
  }
});

test("use the first stable chart and show its distinct default image", async () => {
  const html = await render("/", `entries:
  rustfs:
    - {version: 2.0.0-rc.1, appVersion: 4.0.0-rc.1}
    - {version: 1.4.2, appVersion: 3.5.6}
    - {version: 1.2.0, appVersion: 3.4.5}
`);
  assert.match(html, /--version 1\.4\.2/);
  assert.match(html, /RustFS server image 3\.5\.6/);
  assert.doesNotMatch(html, /2\.0\.0-rc\.1/);
});

test("no version is invented when the repository index is unavailable", async () => {
  const html = await render("/", "invalid: [");
  assert.match(html, /Check chart and image versions/);
  assert.doesNotMatch(html, /--version \d/);
});

test("Helm index and chart downloads bypass HTML rendering", async () => {
  for (const path of ["/index.yaml", "/rustfs-1.0.0.tgz"]) {
    const request = new Request(origin + path);
    const env = { ASSETS: { fetch: (req) => req } };
    assert.equal(await worker.fetch(request, env, ctx), request);
  }
});
