import { loadConfig } from "./config.js";
import { normalizeUrl } from "./normalize.js";
import { Frontier } from "./frontier.js";
import { HostRateLimiter } from "./scheduler.js";
import { RobotsCache } from "./robots.js";
import { fetchPage } from "./fetcher.js";
import { extractLinks, inScope } from "./extractor.js";
import { Storage } from "./storage.js";
import { delay } from "./util.js";

const HELP = `Simple web crawler

Usage: node src/index.js [options]

Options:
  -c, --config <path>     Config file (default: crawler.config.json)
  -o, --out <dir>         Override outputDir
      --scope <scope>     Override scope: seeds-only | same-domain | any-domain
      --max-pages <n>     Override maxPages
      --max-depth <n>     Override maxDepth
      --concurrency <n>   Override concurrency
  -h, --help              Show this help
`;

/** Parse process.argv into { configPath, overrides, help }. */
export function parseArgs(argv) {
  const args = { configPath: "crawler.config.json", overrides: {}, help: false };
  const wantInt = (raw, flag) => {
    const n = Number(raw);
    if (!Number.isInteger(n)) throw new Error(`${flag} expects an integer, got ${JSON.stringify(raw)}`);
    return n;
  };

  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "-c":
      case "--config":
        args.configPath = argv[++i];
        break;
      case "-o":
      case "--out":
        args.overrides.outputDir = argv[++i];
        break;
      case "--scope":
        args.overrides.scope = argv[++i];
        break;
      case "--max-pages":
        args.overrides.maxPages = wantInt(argv[++i], a);
        break;
      case "--max-depth":
        args.overrides.maxDepth = wantInt(argv[++i], a);
        break;
      case "--concurrency":
        args.overrides.concurrency = wantInt(argv[++i], a);
        break;
      case "-h":
      case "--help":
        args.help = true;
        break;
      default:
        throw new Error(`unknown argument: ${a}`);
    }
  }
  return args;
}

/** Run a crawl for a fully-resolved config. Returns summary counts. */
export async function crawl(config, { logger = console } = {}) {
  const storage = new Storage(config.outputDir);
  await storage.init();

  const frontier = new Frontier({ maxPages: config.maxPages, maxDepth: config.maxDepth });
  const limiter = new HostRateLimiter();
  const robots = config.respectRobots
    ? new RobotsCache({ userAgent: config.userAgent, timeoutMs: config.timeoutMs, logger })
    : null;

  for (const seed of config.seeds) {
    const norm = normalizeUrl(seed);
    frontier.add(norm, 0, { seedUrl: norm });
  }

  const counts = { fetched: 0, failed: 0, skipped: 0 };
  let active = 0;

  async function worker() {
    for (;;) {
      const task = frontier.next();
      if (!task) {
        // Other workers may still enqueue links; wait unless everyone is idle.
        if (active > 0) {
          await delay(25);
          continue;
        }
        return;
      }

      active++;
      try {
        await handle(task);
      } finally {
        active--;
      }
    }
  }

  async function handle(task) {
    const u = new URL(task.url);
    const now = () => new Date().toISOString();

    if (robots && !(await robots.isAllowed(task.url))) {
      storage.addOutcome({ url: task.url, depth: task.depth, status: null, note: "blocked by robots.txt", fetchedAt: now() });
      counts.skipped++;
      logger.log?.(`SKIP (robots) ${task.url}`);
      return;
    }

    let delayMs = config.perHostDelayMs;
    if (robots) {
      const cd = await robots.crawlDelay(u.origin);
      if (cd != null) delayMs = Math.max(delayMs, cd * 1000);
    }
    await limiter.wait(u.hostname, delayMs);

    try {
      const res = await fetchPage(task.url, {
        userAgent: config.userAgent,
        timeoutMs: config.timeoutMs,
        retries: config.retries,
      });
      const record = { url: task.url, depth: task.depth, status: res.status, contentType: res.contentType, fetchedAt: now() };

      if (!res.ok) {
        storage.addOutcome({ ...record, note: `HTTP ${res.status}` });
        counts.failed++;
        logger.log?.(`FAIL ${res.status} ${task.url}`);
        return;
      }
      if (!res.contentType.includes("text/html")) {
        storage.addOutcome({ ...record, note: "skipped: non-HTML" });
        counts.skipped++;
        logger.log?.(`SKIP (non-HTML ${res.contentType}) ${task.url}`);
        return;
      }

      const file = await storage.savePage(record, res.body);
      counts.fetched++;
      logger.log?.(`OK   ${res.status} ${task.url} -> ${file}`);

      if (config.scope !== "seeds-only" && task.depth < config.maxDepth) {
        for (const link of extractLinks(res.body, res.finalUrl)) {
          if (inScope(link, task.seedUrl, config.scope)) {
            frontier.add(link, task.depth + 1, { seedUrl: task.seedUrl });
          }
        }
      }
    } catch (err) {
      storage.addOutcome({ url: task.url, depth: task.depth, status: null, note: err.message, fetchedAt: now() });
      counts.failed++;
      logger.log?.(`FAIL ${task.url}: ${err.message}`);
    }
  }

  const workers = Array.from({ length: config.concurrency }, () => worker());
  await Promise.all(workers);
  await storage.writeManifest();

  return { ...counts, total: storage.manifest.length, outputDir: storage.dir };
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(HELP);
    return 0;
  }

  const config = await loadConfig(args.configPath, { overrides: args.overrides });
  console.log(`Crawling ${config.seeds.length} seed(s), scope=${config.scope}, maxPages=${config.maxPages}`);

  const summary = await crawl(config);
  console.log(
    `\nDone: ${summary.fetched} fetched, ${summary.failed} failed, ${summary.skipped} skipped ` +
    `(${summary.total} total). Output in ${summary.outputDir} (see manifest.json).`,
  );
  return 0;
}

// Run only when invoked directly, not when imported by tests.
if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv)
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    });
}
