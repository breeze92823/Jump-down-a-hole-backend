import assert from "assert";

import { LAYERS, WORLDS } from "../src/rules/balance.js";
import { challengesOf } from "../src/rules/catalog.js";
import { toughnessGate } from "../src/rules/economy.js";
import { Game, bankAt, farmRate, fromOldSaves, hpCap, newSave, readSave, sumOf, wildEggs, type Command, type DiveReport } from "../src/rules/game.js";

const T = 1_800_000_000_000;
const report = (more: Partial<DiveReport> = {}): DiveReport => ({ fallen: 100, points: 20, tally: { smash: 2, coins: 10, near: 1, perfect: 0, combo: 4, ring: 0, stomp: 0 }, out: false, egg: -1, found: [], hits: 0, ...more });
function fresh(seed = 7) {
  const g = new Game(newSave(T, seed));
  let at = T;
  const run = (c: Command, later = 1000) => g.run(c, (at += later));
  const dive = (more: Partial<DiveReport> = {}, seconds = 60) => {
    assert.strictEqual(run({ do: "dive" }), null);
    return run({ do: "end", ...report(more) }, seconds * 1000);
  };
  return { g, s: () => g.save, run, dive, now: () => at };
}

describe("rules", () => {
  it("gives the same result everywhere for the same commands", () => {
    const [a, b] = [fresh(), fresh()];
    for (const p of [a, b]) {
      p.dive({ egg: 0, fallen: 200 });
      p.run({ do: "place", slot: 0, station: 0 });
      p.run({ do: "hatch", station: 0 }, 60_000);
      p.run({ do: "rep" });
      p.run({ do: "collect" }, 30_000);
    }
    assert.deepStrictEqual(a.s(), b.s());
    assert.strictEqual(sumOf(a.s()), sumOf(b.s()));
    assert.strictEqual(a.s().pets.length, 1);
    assert.ok(a.s().money > 0);
  });

  it("refuses what cannot be, and changes nothing", () => {
    const p = fresh();
    const before = structuredClone(p.s());
    const no: Command[] = [{ do: "weight" }, { do: "line", id: "magnet" }, { do: "line", id: "nothing" as any }, { do: "item", i: 0 }, { do: "tool", world: 0 }, { do: "start", layer: 3 }, { do: "place", slot: 0, station: 0 }, { do: "place", slot: 0, station: 7 }, { do: "hatch", station: 0 }, { do: "merge", id: "p0-0", stars: 0 }, { do: "team", n: 9 }, { do: "send", n: 9 }, { do: "back", n: 9 }, { do: "again" }, { do: "egg" }, { do: "dive", boss: true }, { do: "end", ...report() }, { do: "cheat" } as any];
    for (const c of no) assert.ok(p.run(c), `${c.do} was allowed`);
    assert.deepStrictEqual(p.s(), before);
  });

  it("refuses impossible dives", () => {
    const p = fresh();
    const bad: [Partial<DiveReport>, number][] = [[{ fallen: 450 }, 2], [{ fallen: 9999 }, 60], [{ fallen: NaN }, 60], [{ points: 1e9 }, 60], [{ tally: { ...report().tally, coins: 1e6 } }, 20], [{ tally: { ...report().tally, smash: -5 } }, 20], [{ egg: 400 }, 60], [{ egg: wildEggs(0, 1).length + 50 }, 60], [{ found: ["23.0"] }, 60], [{ found: ["x"] }, 60], [{ hits: 3 }, 60]];
    for (const [r, seconds] of bad) assert.ok(p.dive(r, seconds), JSON.stringify(r));
    assert.strictEqual(p.s().money, 0);
    // An egg further down than the player went
    const seed = p.s().dive!.seed;
    const deep = wildEggs(0, seed).findIndex((e) => e.slot > 8);
    assert.strictEqual(p.run({ do: "end", ...report({ fallen: 100, egg: deep }) }), "bad-egg");
  });

  it("pays a dive once, keeps the egg only when it comes home", () => {
    const p = fresh();
    assert.strictEqual(p.dive({ egg: 0 }), null);
    assert.ok(p.s().bag[0]);
    assert.strictEqual(p.run({ do: "end", ...report() }), "no-dive");
    p.dive({ egg: 0, out: true });
    assert.strictEqual(p.s().bag.filter(Boolean).length, 1);
    assert.strictEqual(p.s().tries, 1);
  });

  it("holds the free money and lifting to their pace", () => {
    const p = fresh();
    assert.strictEqual(p.run({ do: "free" }), null);
    assert.strictEqual(p.run({ do: "free" }, 60_000), "too-early");
    assert.strictEqual(p.run({ do: "free" }, 600_000), null);
    assert.strictEqual(p.run({ do: "rep" }), null);
    assert.strictEqual(p.run({ do: "rep" }, 100), "too-fast");
    for (let i = 0; i < 100; i++) p.run({ do: "rep" });
    assert.strictEqual(p.s().hp, hpCap(0));
  });

  it("fills the collector and stops", () => {
    const p = fresh();
    p.dive({ egg: 0 });
    p.run({ do: "place", slot: 0, station: 0 });
    p.run({ do: "hatch", station: 0 }, 60_000);
    const rate = farmRate(p.s());
    assert.ok(rate > 0);
    assert.ok(Math.abs(bankAt(p.s(), p.now() + 60_000) - rate * 60) < 1e-6);
    assert.ok(bankAt(p.s(), p.now() + 1e9) <= rate * 601);
  });

  it("can be played from the first metre to the ending", () => {
    const p = fresh();
    const s = p.s;
    const seen: string[] = [];
    p.g.on((e) => (e.type === "opened" || e.type === "ending") && seen.push(e.type));
    let steps = 0;
    while (!s().over && steps++ < 30_000) {
      const layer = s().layer;
      p.run({ do: "weight" });
      for (const id of ["lootValue", "magnet", "combo", "farm", "petPower"] as const) if (s().toughness >= toughnessGate(layer) - 2) p.run({ do: "line", id });
      p.run({ do: "tool", world: Math.floor(layer / 4) });
      for (let i = 0; i < 18; i++) p.run({ do: "item", i });
      if (p.run({ do: "dive", boss: true }) === null) {
        assert.strictEqual(p.run({ do: "end", ...report({ fallen: 300, hits: 3 }) }, 60_000), null);
        continue;
      }
      const feats = { smash: 60, coins: 400, near: 20, perfect: 8, combo: 60, ring: 20, stomp: 12 };
      assert.strictEqual(p.dive({ fallen: LAYERS[layer].shaft, tally: feats, egg: 0, points: 900 }, 200), null);
      for (let i = 0; i < 8; i++) p.run({ do: "place", slot: i, station: i });
      for (let i = 0; i < 8; i++) p.run({ do: "hatch", station: i }, 20_000);
      p.run({ do: "collect" });
    }
    assert.ok(s().over, `stuck in ${LAYERS[s().layer].name}`);
    assert.strictEqual(seen.length, 24);
    assert.strictEqual(s().bosses, WORLDS.length);
    assert.strictEqual(s().tools, 63);
    assert.ok(readSave(JSON.parse(JSON.stringify(s())), p.now()));
    assert.strictEqual(p.run({ do: "again" }), null);
    assert.strictEqual(s().layer, 0);
    assert.strictEqual(s().again, 1);
    assert.ok(s().pets.length > 0);
  });

  it("reads back what it wrote, and survives nonsense", () => {
    const p = fresh();
    p.dive({ egg: 0, found: ["0.3"] });
    p.run({ do: "place", slot: 0, station: 0 });
    const copy = readSave(JSON.parse(JSON.stringify(p.s())), p.now());
    assert.deepStrictEqual(copy, p.s());
    for (const junk of [null, 5, "x", [], {}, { v: 2 }]) assert.strictEqual(readSave(junk, T), null);
    const wild = readSave({ v: 1, money: "1e99", hp: 1e15, layer: 99, toughness: 1e9, pets: [{ n: 1, id: "p9-9" }, null], bag: 7, lines: { magnet: 1e9 }, challenges: [[1e9]], found: ["0.0", "0.0", "99.1", {}], dive: { layer: 50 }, tools: -1 }, T)!;
    assert.strictEqual(wild.money, 0);
    assert.strictEqual(wild.hp, hpCap(wild.toughness));
    assert.deepStrictEqual(wild.pets, []);
    assert.deepStrictEqual(wild.found, ["0.0"]);
    assert.strictEqual(wild.challenges[0][0], challengesOf(0)[0].goal);
    assert.strictEqual(wild.dive, null);
  });

  it("carries over the browser saves from before the server", () => {
    const s = fromOldSaves({ maxHp: 130, money: 164, weight: 1, best: 419, dives: 9, goal: 5, found: ["heart", "moth"], lines: { magnet: 1 } }, { hotbar: [{ id: "amber", size: 1.2 }, null], stations: [{ egg: "forest", size: 0.9, left: 3 }], pets: [{ id: "owl", size: 1.4 }], bank: 12 }, T, 3)!;
    assert.strictEqual(s.money, 164);
    assert.strictEqual(s.best, 419);
    assert.strictEqual(s.lines.magnet, 1);
    assert.deepStrictEqual(s.found, ["0.3", "0.5"]);
    assert.deepStrictEqual(s.bag.slice(0, 2).map((e) => e?.id), ["e0-1", "e0-0"]);
    assert.strictEqual(s.pets[0].id, "p0-3");
    assert.strictEqual(fromOldSaves(null, null, T, 3), null);
  });
});
