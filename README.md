# web-crawler

A simple, polite, config-driven web crawler built on **Node.js v24 built-ins only** —
no npm dependencies. Reads seed URLs from a JSON config and saves downloaded HTML
to a folder alongside a `manifest.json` describing every outcome.

## Quick start

```bash
# 1. Edit crawler.config.json (at minimum, set your seeds)
# 2. Run it
node src/index.js
```

Downloaded pages land in `./downloaded/` as `<hash>.html`, with `manifest.json`
mapping each URL to its file, status, depth, and timestamp.

## Configuration (`crawler.config.json`)

| Field            | Default                  | Meaning                                                        |
| ---------------- | ------------------------ | ------------------------------------------------------------- |
| `seeds`          | _(required)_             | Array of http(s) URLs to start from.                          |
| `outputDir`      | `./downloaded`           | Where HTML + `manifest.json` are written.                     |
| `scope`          | `seeds-only`             | `seeds-only` \| `same-domain` \| `any-domain`.                |
| `maxDepth`       | `0`                      | Link-following depth (ignored for `seeds-only`).              |
| `maxPages`       | `100`                    | Hard cap on URLs enqueued — runaway-crawl safety valve.       |
| `concurrency`    | `4`                      | Max simultaneous in-flight requests.                          |
| `perHostDelayMs` | `1000`                   | Minimum gap between hits to the same host.                    |
| `respectRobots`  | `true`                   | Honor `robots.txt` (Disallow/Allow + Crawl-delay).           |
| `userAgent`      | `SimpleCrawler/1.0 ...`  | Sent on every request, and used for robots matching.         |
| `timeoutMs`      | `15000`                  | Per-request timeout.                                          |
| `retries`        | `2`                      | Retries on network errors / 5xx (not 4xx).                   |

### Scope

- **`seeds-only`** (default): fetch exactly the seed URLs, follow nothing.
- **`same-domain`**: follow links that stay on the seed's host, up to `maxDepth`.
- **`any-domain`**: follow links anywhere, up to `maxDepth` (mind `maxPages`).

## CLI options

Overrides take precedence over the config file:

```bash
node src/index.js --config other.json --out ./run2 \
  --scope same-domain --max-depth 2 --max-pages 500 --concurrency 8
node src/index.js --help
```

## Design

Each concern is an isolated, unit-tested module under `src/`:

- `config.js` — load + validate (crashes on bad config; no silent fallbacks)
- `normalize.js` — canonical URL form for dedupe
- `robots.js` — fetch/parse/cache `robots.txt`
- `frontier.js` — queue, dedupe, depth/`maxPages` limits
- `fetcher.js` — fetch with timeout + bounded retries
- `extractor.js` — pull/resolve/scope-filter links
- `scheduler.js` — global concurrency + per-host rate limiting
- `storage.js` — write HTML files + manifest
- `index.js` — `parseArgs` + `crawl` orchestration

## Tests

```bash
npm test        # or: node --test
```

Pure modules are tested in isolation; `test/integration.test.js` spins up a local
`node:http` server to exercise the full crawl (seeds-only, recursive, and robots).
