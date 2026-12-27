/**
 * Deterministic seeded PRNG (Mulberry32) so demo datasets are reproducible.
 */
export class SeededRandom {
  private state: number;

  constructor(seed: number | string = "tableos-demo-seed") {
    if (typeof seed === "number") {
      this.state = seed >>> 0;
    } else {
      let h = 2166136261 >>> 0;
      for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      this.state = h >>> 0;
    }
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  float(min: number, max: number, decimals = 2): number {
    const val = min + this.next() * (max - min);
    return Number(val.toFixed(decimals));
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  pickMany<T>(items: readonly T[], count: number): T[] {
    const pool = [...items];
    const result: T[] = [];
    const target = Math.min(count, pool.length);
    for (let i = 0; i < target; i++) {
      const idx = Math.floor(this.next() * pool.length);
      result.push(pool.splice(idx, 1)[0]);
    }
    return result;
  }

  weightedPick<T>(entries: ReadonlyArray<{ value: T; weight: number }>): T {
    const total = entries.reduce((sum, e) => sum + e.weight, 0);
    let r = this.next() * total;
    for (const entry of entries) {
      r -= entry.weight;
      if (r <= 0) return entry.value;
    }
    return entries[entries.length - 1].value;
  }

  /**
   * Generates a realistic restaurant order timestamp within the last `days` days,
   * weighted toward lunch (12–15h), dinner (19–22h), and weekends.
   */
  restaurantTimestamp(days: number): Date {
    const now = new Date();
    const daysAgo = this.int(0, Math.max(0, days - 1));
    const date = new Date(now);
    date.setDate(now.getDate() - daysAgo);

    const hour = this.weightedPick([
      { value: this.int(8, 11), weight: 12 }, // Breakfast
      { value: this.int(12, 15), weight: 28 }, // Lunch rush
      { value: this.int(16, 18), weight: 14 }, // Tea / snack
      { value: this.int(19, 22), weight: 40 }, // Dinner rush
      { value: 23, weight: 6 }, // Late night
    ]);
    const minute = this.int(0, 59);
    date.setHours(hour, minute, this.int(0, 59), 0);

    if (date.getTime() > now.getTime()) {
      date.setTime(now.getTime() - this.int(5, 90) * 60_000);
    }
    return date;
  }
}
