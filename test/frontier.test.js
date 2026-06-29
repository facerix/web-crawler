import { test } from "node:test";
import assert from "node:assert/strict";
import { Frontier } from "../src/frontier.js";

test("FIFO order", () => {
  const f = new Frontier({ maxPages: 10, maxDepth: 5 });
  f.add("https://a.com/1", 0);
  f.add("https://a.com/2", 0);
  assert.equal(f.next().url, "https://a.com/1");
  assert.equal(f.next().url, "https://a.com/2");
  assert.equal(f.next(), undefined);
});

test("dedupes already-seen urls", () => {
  const f = new Frontier({ maxPages: 10, maxDepth: 5 });
  assert.equal(f.add("https://a.com/x", 0), true);
  assert.equal(f.add("https://a.com/x", 1), false);
  assert.equal(f.size, 1);
});

test("rejects beyond maxDepth", () => {
  const f = new Frontier({ maxPages: 10, maxDepth: 1 });
  assert.equal(f.add("https://a.com/ok", 1), true);
  assert.equal(f.add("https://a.com/too-deep", 2), false);
});

test("enforces maxPages cap on enqueue", () => {
  const f = new Frontier({ maxPages: 2, maxDepth: 5 });
  assert.equal(f.add("https://a.com/1", 0), true);
  assert.equal(f.add("https://a.com/2", 0), true);
  assert.equal(f.add("https://a.com/3", 0), false);
});

test("carries seedUrl, defaulting to the url itself", () => {
  const f = new Frontier({ maxPages: 10, maxDepth: 5 });
  f.add("https://a.com/seed", 0);
  f.add("https://a.com/child", 1, { seedUrl: "https://a.com/seed" });
  assert.equal(f.next().seedUrl, "https://a.com/seed");
  assert.equal(f.next().seedUrl, "https://a.com/seed");
});
