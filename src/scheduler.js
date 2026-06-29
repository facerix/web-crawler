import { delay } from "./util.js";

/**
 * Enforces a minimum gap between requests to the same host, even when many
 * workers run concurrently. Slots are reserved sequentially per host so two
 * workers can't both fire at the same instant.
 */
export class HostRateLimiter {
  constructor() {
    this.nextAllowed = new Map();
  }

  /** Wait until this host may be hit again, reserving the slot. */
  async wait(host, delayMs) {
    const now = Date.now();
    const earliest = this.nextAllowed.get(host) ?? 0;
    const start = Math.max(now, earliest);
    this.nextAllowed.set(host, start + delayMs);
    const waitMs = start - now;
    if (waitMs > 0) await delay(waitMs);
  }
}
