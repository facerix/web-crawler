import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crawl } from "../src/index.js";
import { validateConfig } from "../src/config.js";

const silent = { log() {}, warn() {}, error() {} };

/** Spin up a throwaway HTTP server serving a tiny linked site. */
function startSite(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

function html(body) {
  return { code: 200, type: "text/html", body };
}

test("seeds-only crawl downloads exactly the seeds", async () => {
  const { server, base } = await startSite((req, res) => {
    const routes = {
      "/": html(`<a href="/a">a</a><a href="/b">b</a>`),
      "/a": html("page a"),
      "/robots.txt": { code: 404, type: "text/plain", body: "" },
    };
    const r = routes[req.url] ?? { code: 404, type: "text/plain", body: "nope" };
    res.writeHead(r.code, { "content-type": r.type });
    res.end(r.body);
  });

  try {
    const dir = await mkdtemp(join(tmpdir(), "crawl-int-"));
    const cfg = validateConfig({
      seeds: [`${base}/`],
      outputDir: dir,
      scope: "seeds-only",
      perHostDelayMs: 0,
      concurrency: 2,
    });
    const summary = await crawl(cfg, { logger: silent });

    assert.equal(summary.fetched, 1); // only the seed, no link-following
    const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
    assert.equal(manifest.length, 1);
    assert.equal(manifest[0].url, `${base}/`);
    // one html file + manifest
    const files = await readdir(dir);
    assert.equal(files.filter((f) => f.endsWith(".html")).length, 1);
  } finally {
    server.close();
  }
});

test("same-domain recursive crawl follows links up to maxDepth", async () => {
  const { server, base } = await startSite((req, res) => {
    const routes = {
      "/": html(`<a href="/a">a</a><a href="https://external.example/x">ext</a>`),
      "/a": html(`<a href="/b">b</a>`),
      "/b": html("leaf"),
      "/robots.txt": { code: 404, type: "text/plain", body: "" },
    };
    const r = routes[req.url] ?? { code: 404, type: "text/plain", body: "nope" };
    res.writeHead(r.code, { "content-type": r.type });
    res.end(r.body);
  });

  try {
    const dir = await mkdtemp(join(tmpdir(), "crawl-int-"));
    const cfg = validateConfig({
      seeds: [`${base}/`],
      outputDir: dir,
      scope: "same-domain",
      maxDepth: 1,
      perHostDelayMs: 0,
      concurrency: 2,
    });
    const summary = await crawl(cfg, { logger: silent });

    // depth 0: /, depth 1: /a  — /b is depth 2 (beyond maxDepth), external skipped
    assert.equal(summary.fetched, 2);
    const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
    const urls = manifest.map((m) => m.url).sort();
    assert.deepEqual(urls, [`${base}/`, `${base}/a`]);
  } finally {
    server.close();
  }
});

test("robots.txt disallow is respected", async () => {
  const { server, base } = await startSite((req, res) => {
    const routes = {
      "/robots.txt": { code: 200, type: "text/plain", body: "User-agent: *\nDisallow: /secret" },
      "/": html(`<a href="/secret">s</a><a href="/ok">o</a>`),
      "/ok": html("fine"),
      "/secret": html("should not fetch"),
    };
    const r = routes[req.url] ?? { code: 404, type: "text/plain", body: "nope" };
    res.writeHead(r.code, { "content-type": r.type });
    res.end(r.body);
  });

  try {
    const dir = await mkdtemp(join(tmpdir(), "crawl-int-"));
    const cfg = validateConfig({
      seeds: [`${base}/`],
      outputDir: dir,
      scope: "same-domain",
      maxDepth: 1,
      perHostDelayMs: 0,
      respectRobots: true,
    });
    const summary = await crawl(cfg, { logger: silent });

    const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
    const blocked = manifest.find((m) => m.url === `${base}/secret`);
    assert.ok(blocked, "/secret should appear in manifest");
    assert.equal(blocked.note, "blocked by robots.txt");
    assert.equal(blocked.file, null);
    assert.ok(summary.skipped >= 1);
  } finally {
    server.close();
  }
});
