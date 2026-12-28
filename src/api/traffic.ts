import { Problem } from "../messages/model.js";

// One bucket per source or registered key. Never evict a live bucket to admit
// another identity. These process limits supplement the durable intent quotas.
export class Traffic {
  private readonly buckets = new Map<
    string,
    { start: number; used: number; active: number }
  >();
  constructor(
    private readonly size: number,
    private readonly rate: number,
    private readonly concurrent: number,
  ) {}
  charge(id: string, extra: number) {
    const bucket = this.buckets.get(id);
    if (!bucket?.active || bucket.used + extra > this.rate)
      throw new Problem(429, "throttled", undefined, 1);
    bucket.used += extra;
  }
  acquire(id: string, now = performance.now()) {
    let b = this.buckets.get(id);
    if (!b) {
      if (this.buckets.size >= this.size) {
        for (const [key, item] of this.buckets)
          if (!item.active && now - item.start >= 1000)
            this.buckets.delete(key);
      }
      if (this.buckets.size >= this.size)
        throw new Problem(429, "throttled", undefined, 1);
      b = { start: now, used: 0, active: 0 };
      this.buckets.set(id, b);
    }
    if (now - b.start >= 1000) {
      b.start = now;
      b.used = 0;
    }
    if (b.active >= this.concurrent || b.used >= this.rate)
      throw new Problem(429, "throttled", undefined, 1);
    b.used++;
    b.active++;
    return () => {
      b.active--;
    };
  }
}
