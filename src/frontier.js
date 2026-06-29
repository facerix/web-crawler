/**
 * The crawl queue: FIFO with dedupe and hard caps on depth and total pages.
 * `maxPages` bounds how many URLs we ever enqueue, which is the runaway-crawl
 * safety valve for any-domain scope.
 */
export class Frontier {
  constructor({ maxPages, maxDepth }) {
    this.maxPages = maxPages;
    this.maxDepth = maxDepth;
    this.queue = [];
    this.seen = new Set();
    this.enqueued = 0;
  }

  /**
   * Add a URL at the given depth. Returns true if it was newly enqueued.
   * Each task carries the seed it descends from, for scope checks.
   */
  add(url, depth, { seedUrl } = {}) {
    if (this.seen.has(url)) return false;
    if (depth > this.maxDepth) return false;
    if (this.enqueued >= this.maxPages) return false;
    this.seen.add(url);
    this.queue.push({ url, depth, seedUrl: seedUrl ?? url });
    this.enqueued++;
    return true;
  }

  next() {
    return this.queue.shift();
  }

  get size() {
    return this.queue.length;
  }
}
