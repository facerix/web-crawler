import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Storage, fileNameFor, MAX_SLUG_LEN } from "../src/storage.js";

test("fileNameFor is deterministic and url-specific", () => {
  assert.equal(fileNameFor("https://a.com/x"), fileNameFor("https://a.com/x"));
  assert.notEqual(fileNameFor("https://a.com/x"), fileNameFor("https://a.com/y"));
});

test("fileNameFor is human-readable (host + path), with a hash suffix", () => {
  const f = fileNameFor("https://mfm.warhammer-community.com/en/");
  assert.equal(f.replace(/-[0-9a-f]{8}\.html$/, ""), "mfm.warhammer-community.com-en");
  assert.match(f, /-[0-9a-f]{8}\.html$/);
});

test("fileNameFor for a root url is host + hash", () => {
  assert.match(fileNameFor("https://a.com/"), /^a\.com-[0-9a-f]{8}\.html$/);
});

test("fileNameFor is filesystem-safe (no slashes, spaces, traversal)", () => {
  const f = fileNameFor("https://a.com/some path/page.html?q=x y");
  assert.ok(!f.includes("/"), "no slashes");
  assert.ok(!f.includes(" "), "no spaces");
  assert.ok(!f.includes(".."), "no traversal");
  assert.match(f, /-[0-9a-f]{8}\.html$/);
});

test("query strings disambiguate otherwise-identical paths", () => {
  // Same readable slug, but the hash (from the full URL) keeps them distinct.
  assert.notEqual(fileNameFor("https://a.com/p?page=1"), fileNameFor("https://a.com/p?page=2"));
});

test("very long paths are truncated but stay unique", () => {
  const long = "https://a.com/" + "segment/".repeat(60);
  const f = fileNameFor(long);
  assert.ok(f.length <= MAX_SLUG_LEN + "-".length + 8 + ".html".length);
  assert.notEqual(f, fileNameFor(long + "x"));
});

test("savePage writes file and records manifest entry", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crawler-"));
  const s = new Storage(dir);
  await s.init();

  const file = await s.savePage(
    { url: "https://a.com/", depth: 0, status: 200, contentType: "text/html", fetchedAt: "t" },
    "<html>hi</html>",
  );
  assert.equal(await readFile(join(dir, file), "utf8"), "<html>hi</html>");
  assert.equal(s.manifest[0].file, file);
  assert.equal(s.manifest[0].url, "https://a.com/");
});

test("addOutcome records non-file outcomes", () => {
  const s = new Storage("/unused");
  s.addOutcome({ url: "https://a.com/x", depth: 0, status: 404, note: "HTTP 404" });
  assert.equal(s.manifest[0].file, null);
  assert.equal(s.manifest[0].note, "HTTP 404");
});

test("writeManifest emits valid JSON of all outcomes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "crawler-"));
  const s = new Storage(dir);
  await s.init();
  await s.savePage({ url: "https://a.com/", depth: 0, status: 200, contentType: "text/html", fetchedAt: "t" }, "x");
  s.addOutcome({ url: "https://a.com/missing", depth: 0, status: 404, note: "HTTP 404" });
  await s.writeManifest();

  const files = await readdir(dir);
  assert.ok(files.includes("manifest.json"));
  const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
  assert.equal(manifest.length, 2);
});
