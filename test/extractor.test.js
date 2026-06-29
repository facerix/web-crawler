import { test } from "node:test";
import assert from "node:assert/strict";
import { extractLinks, inScope } from "../src/extractor.js";

const base = "https://a.com/dir/page";

test("extracts and resolves absolute + relative links", () => {
  const html = `
    <a href="https://b.com/x">abs</a>
    <a href="/root">root-rel</a>
    <a href='rel'>doc-rel</a>
    <a href=bare>bare</a>
  `;
  const links = extractLinks(html, base);
  assert.ok(links.includes("https://b.com/x"));
  assert.ok(links.includes("https://a.com/root"));
  assert.ok(links.includes("https://a.com/dir/rel"));
  assert.ok(links.includes("https://a.com/dir/bare"));
});

test("dedupes including fragment variants", () => {
  const html = `<a href="/x">1</a><a href="/x#a">2</a><a href="/x">3</a>`;
  const links = extractLinks(html, base);
  assert.deepEqual(links, ["https://a.com/x"]);
});

test("skips non-navigational schemes", () => {
  const html = `
    <a href="mailto:x@y.com">m</a>
    <a href="tel:123">t</a>
    <a href="javascript:void(0)">j</a>
    <a href="#top">f</a>
  `;
  assert.deepEqual(extractLinks(html, base), []);
});

test("does not throw on odd hrefs; empty hrefs are dropped", () => {
  // An href with no valid scheme is resolved leniently as a relative path
  // (standard URL behavior) — we don't crash on it. Empty hrefs are dropped.
  const html = `<a href="">empty</a><a href="   ">blank</a><a href="/ok">ok</a>`;
  assert.deepEqual(extractLinks(html, base), ["https://a.com/ok"]);
});

test("inScope respects scope rules", () => {
  const seed = "https://a.com/";
  assert.equal(inScope("https://a.com/p", seed, "seeds-only"), false);
  assert.equal(inScope("https://a.com/p", seed, "same-domain"), true);
  assert.equal(inScope("https://b.com/p", seed, "same-domain"), false);
  assert.equal(inScope("https://b.com/p", seed, "any-domain"), true);
});
