import { readFile } from "node:fs/promises";

/** Defaults applied for any field the user omits. */
export const DEFAULTS = {
  outputDir: "./downloaded",
  scope: "seeds-only",
  maxDepth: 0,
  maxPages: 100,
  concurrency: 4,
  perHostDelayMs: 1000,
  respectRobots: true,
  userAgent: "SimpleCrawler/1.0 (+https://github.com/facerix)",
  timeoutMs: 15000,
  retries: 2,
};

export const SCOPES = new Set(["seeds-only", "same-domain", "any-domain"]);

function requireInt(cfg, key, min) {
  const v = cfg[key];
  if (!Number.isInteger(v) || v < min) {
    throw new Error(`config.${key} must be an integer >= ${min} (got ${JSON.stringify(v)})`);
  }
}

/**
 * Validate raw config (a plain object), apply defaults and CLI overrides,
 * and return a fully-resolved config. Throws on anything invalid — we crash
 * rather than crawl with garbage.
 */
export function validateConfig(raw, { overrides = {} } = {}) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("config must be a JSON object");
  }

  // Overrides win over file values, which win over defaults.
  const cfg = { ...DEFAULTS, ...raw, ...stripUndefined(overrides) };

  if (!Array.isArray(cfg.seeds) || cfg.seeds.length === 0) {
    throw new Error("config.seeds must be a non-empty array");
  }
  cfg.seeds = cfg.seeds.map((s, i) => {
    if (typeof s !== "string") {
      throw new Error(`config.seeds[${i}] must be a string`);
    }
    let u;
    try {
      u = new URL(s);
    } catch {
      throw new Error(`config.seeds[${i}] is not a valid URL: ${s}`);
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      throw new Error(`config.seeds[${i}] must be http(s): ${s}`);
    }
    return s;
  });

  if (!SCOPES.has(cfg.scope)) {
    throw new Error(`config.scope must be one of: ${[...SCOPES].join(", ")} (got ${JSON.stringify(cfg.scope)})`);
  }

  requireInt(cfg, "maxDepth", 0);
  requireInt(cfg, "maxPages", 1);
  requireInt(cfg, "concurrency", 1);
  requireInt(cfg, "perHostDelayMs", 0);
  requireInt(cfg, "timeoutMs", 1);
  requireInt(cfg, "retries", 0);

  if (typeof cfg.respectRobots !== "boolean") {
    throw new Error("config.respectRobots must be a boolean");
  }
  if (typeof cfg.userAgent !== "string" || cfg.userAgent.length === 0) {
    throw new Error("config.userAgent must be a non-empty string");
  }
  if (typeof cfg.outputDir !== "string" || cfg.outputDir.length === 0) {
    throw new Error("config.outputDir must be a non-empty string");
  }

  return cfg;
}

function stripUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

/** Read, parse, and validate a config file. Throws on missing/invalid. */
export async function loadConfig(path, { overrides = {} } = {}) {
  const text = await readFile(path, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`invalid JSON in config ${path}: ${err.message}`);
  }
  return validateConfig(parsed, { overrides });
}
