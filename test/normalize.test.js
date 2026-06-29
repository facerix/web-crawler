import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeUrl } from "../src/normalize.js";

test("strips fragments", () => {
  assert.equal(normalizeUrl("https://a.com/p#section"), "https://a.com/p");
});

test("lowercases host but not path", () => {
  assert.equal(normalizeUrl("https://EXAMPLE.com/Path"), "https://example.com/Path");
});

test("drops default ports, keeps non-default", () => {
  assert.equal(normalizeUrl("http://a.com:80/"), "http://a.com/");
  assert.equal(normalizeUrl("https://a.com:443/"), "https://a.com/");
  assert.equal(normalizeUrl("http://a.com:8080/"), "http://a.com:8080/");
});

test("resolves relative against base", () => {
  assert.equal(normalizeUrl("/x", "https://a.com/dir/page"), "https://a.com/x");
  assert.equal(normalizeUrl("y", "https://a.com/dir/page"), "https://a.com/dir/y");
});

test("bare origin becomes /", () => {
  assert.equal(normalizeUrl("https://a.com"), "https://a.com/");
});

test("keeps query string", () => {
  assert.equal(normalizeUrl("https://a.com/s?q=1&p=2"), "https://a.com/s?q=1&p=2");
});

test("throws on garbage", () => {
  assert.throws(() => normalizeUrl("not a url"));
});
