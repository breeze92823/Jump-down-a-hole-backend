import type { Collection } from "mongodb";

import type { PlayerDoc } from "../src/db.js";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(ok: () => unknown, ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("waited too long");
    await sleep(5);
  }
}

// Just what the server calls on the collection, in memory. `broken` makes every call fail.
export function fakePlayers(seed: PlayerDoc[] = []) {
  const docs = new Map<string, any>(seed.map((d) => [d._id, structuredClone(d)]));
  const fits = (d: any, f: any) => Object.entries(f).every(([k, v]: any) => (v && typeof v === "object" && "$gt" in v ? d[k] > v.$gt : d[k] === v));
  const first = (f: any) => [...docs.values()].find((d) => fits(d, f)) ?? null;
  const fake = {
    docs,
    broken: false,
    writes: 0,
    check() {
      if (fake.broken) throw new Error("database is down");
    },
    async findOne(f: any) {
      fake.check();
      return structuredClone(first(f));
    },
    async findOneAndUpdate(f: any, u: any) {
      fake.check();
      const d = first(f);
      if (d) Object.assign(d, structuredClone(u.$set));
      return structuredClone(d);
    },
    async updateOne(f: any, u: any) {
      fake.check();
      const d = first(f);
      if (!d) return { matchedCount: 0 };
      Object.assign(d, structuredClone(u.$set));
      fake.writes++;
      return { matchedCount: 1 };
    },
    async insertOne(d: any) {
      fake.check();
      if (docs.has(d._id)) throw new Error("duplicate key");
      docs.set(d._id, structuredClone(d));
      fake.writes++;
    },
    find(f: any) {
      let rows = [...docs.values()].filter((d) => fits(d, f));
      const cursor = {
        sort: (by: any) => ((rows = rows.sort((a, b) => Object.entries(by).reduce((n, [k, dir]: any) => n || dir * (a[k] - b[k]), 0))), cursor),
        limit: (n: number) => ((rows = rows.slice(0, n)), cursor),
        toArray: async () => structuredClone(rows),
      };
      return cursor;
    },
  };
  return fake as typeof fake & Collection<PlayerDoc>;
}
