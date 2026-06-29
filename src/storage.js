import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

// Cap the readable portion so we stay well under filesystem name limits.
export const MAX_SLUG_LEN = 100;

function decodeSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s; // malformed %-encoding — keep the raw segment
  }
}

/** Build a readable, filesystem-safe slug from a URL's host + path. */
function slugify(url) {
  const u = new URL(url);
  const host = u.hostname.toLowerCase().replace(/[^a-z0-9.-]/g, "-");
  const segments = u.pathname
    .split("/")
    .filter(Boolean)
    .map((s) => decodeSafe(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""))
    .filter(Boolean);

  let slug = [host, ...segments].join("-").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  if (slug.length > MAX_SLUG_LEN) {
    slug = slug.slice(0, MAX_SLUG_LEN).replace(/-+$/g, "");
  }
  return slug || "index";
}

/**
 * Human-readable, deterministic, collision-resistant, traversal-safe filename.
 *
 * The readable slug (host + path) makes the output folder browsable; the short
 * hash suffix is derived from the *full* URL — including query string — so two
 * distinct URLs never map to the same file and silently overwrite each other.
 */
export function fileNameFor(url) {
  const suffix = createHash("sha256").update(url).digest("hex").slice(0, 8);
  return `${slugify(url)}-${suffix}.html`;
}

/**
 * Writes downloaded pages to a directory and accumulates a manifest mapping
 * every URL (saved, failed, or skipped) to its outcome.
 */
export class Storage {
  constructor(outputDir) {
    this.dir = resolve(outputDir);
    this.manifest = [];
  }

  /** Ensure the output directory exists (throws if it can't be created). */
  async init() {
    await mkdir(this.dir, { recursive: true });
  }

  /** Save page body to disk and record it. Returns the filename written. */
  async savePage(record, body) {
    const file = fileNameFor(record.url);
    await writeFile(join(this.dir, file), body);
    this.manifest.push({ ...record, file });
    return file;
  }

  /** Record a URL that produced no file (failure, robots block, non-HTML). */
  addOutcome(record) {
    this.manifest.push({ ...record, file: null });
  }

  async writeManifest() {
    await writeFile(
      join(this.dir, "manifest.json"),
      JSON.stringify(this.manifest, null, 2),
    );
  }
}
