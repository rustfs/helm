import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const scripts = ["posthog.js", "posthog-consent.js"].map(name =>
  readFileSync(new URL("../" + name, import.meta.url), "utf8")
);

function visit(url) {
  const location = new URL(url);
  const window = { location, crypto: { randomUUID }, addEventListener() {} };
  const sent = [];
  const storage = new Map();
  const buttons = [];
  const document = {
    documentElement: { lang: "en" },
    body: { append() {} },
    cookie: "",
    addEventListener() {},
    createElement(tag) {
      const element = {
        append() {}, setAttribute() {}, focus() {},
        addEventListener(type, listener) { this[type] = listener; },
      };
      if (tag === "button") buttons.push(element);
      return element;
    },
  };
  runInNewContext(scripts.join("\n"), {
    window, location, document,
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    setTimeout() {}, clearTimeout() {},
    async fetch(_, options) { sent.push(JSON.parse(options.body)); },
  });
  return { window, document, sent, buttons };
}

test("the canonical Helm host and its HTTPS aliases wait for site consent", () => {
  for (const host of ["charts", "chart", "helm", "www.chart", "www.charts"]) {
    const origin = "https://" + host + ".rustfs.com";
    const { window, document, buttons, sent } = visit(origin + "/index.html?private=1#private");
    assert.ok(window.RustFSAnalytics, origin);
    assert.equal(document.cookie, "");
    assert.equal(sent.length, 0);
    const [settings, reject, accept] = buttons;
    accept.click();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].event, "$pageview");
    assert.equal(sent[0].properties.$current_url, origin + "/");
    const copy = () => window.RustFSAnalytics.track("install_command_copy", { install_method: "helm" });
    copy();
    assert.equal(sent[1].event, "install_command_copy");
    assert.equal(sent[1].properties.install_method, "helm");
    settings.click();
    reject.click();
    copy();
    assert.equal(sent.length, 2);
  }
});

test("preview, lookalike, and plain HTTP hosts never initialize analytics", () => {
  for (const url of ["https://preview.charts.rustfs.com", "https://helm.rustfs.com.example",
    "https://www.helm.rustfs.com", "http://chart.rustfs.com", "http://localhost:8787"]) {
    const { window, buttons, sent } = visit(url);
    assert.equal(window.RustFSPostHog, undefined, url);
    assert.equal(buttons.length, 0);
    assert.equal(sent.length, 0);
  }
});
