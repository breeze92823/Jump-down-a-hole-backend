import assert from "assert";

import { LAYERS, WAY, WORLDS } from "../src/rules/balance.js";
import { challengesOf } from "../src/rules/catalog.js";
import { carryShare, dropPay, dropSeconds, missingFor, readiness, restAt, strainAt, toughnessGate, wayFrom } from "../src/rules/economy.js";
import { Game, bankAt, bossTired, bossWaits, challengesDone, farmRate, fromOldSaves, gritOf, hpCap, newSave, readSave, sumOf, wildEggs, type Command, type DiveReport, type Save } from "../src/rules/game.js";

const T = 1_800_000_000_000;
const report = (more: Partial<DiveReport> = {}): DiveReport => ({ fallen: 100, points: 20, tally: { smash: 2, coins: 10, near: 1, perfect: 0, combo: 4, ring: 0, stomp: 0 }, out: false, egg: -1, found: [], hits: 0, ...more });
function fresh(seed = 7) {
  const g = new Game(newSave(T, seed));
  let at = T;
  const run = (c: Command, later = 1000) => g.run(c, (at += later));
  // Jumps, and falls through whatever has no shortcut before the layer it is for.
  const dive = (more: Partial<DiveReport> = {}, seconds = 60) => {
    assert.strictEqual(run({ do: "dive" }), null);
    legs();
    return run({ do: "end", ...report(more) }, seconds * 1000);
  };
  function legs() {
    const none = { smash: 0, coins: 0, near: 0, perfect: 0, combo: 0, ring: 0, stomp: 0 };
    for (let d = g.save.dive!; d.layer < d.to; d = g.save.dive!) assert.strictEqual(run({ do: "leg", ...report({ fallen: LAYERS[d.layer].shaft, tally: none, points: 0 }) }, 200_000), null);
  }
  return { g, s: () => g.save, run, dive, legs, now: () => at };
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
      // Plays the way most will: all weights and some challenges before the last stretch.
      const done = s().toughness >= toughnessGate(layer) && challengesDone(s(), layer) >= 3;
      const feats = { smash: 60, coins: 400, near: 20, perfect: 8, combo: 60, ring: 20, stomp: 12 };
      assert.strictEqual(p.dive({ fallen: LAYERS[layer].shaft * (done ? 1 : 0.95), tally: feats, egg: 0, points: 900 }, 200), null);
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

  it("opens every layer for reaching the bottom alone, but a new world only after its boss", () => {
    const p = fresh();
    const seen: number[] = [];
    p.g.on((e) => e.type === "opened" && seen.push(e.layer));
    const none = { ...report().tally, smash: 0, coins: 0, near: 0, combo: 0 };
    p.dive({ fallen: LAYERS[0].shaft, out: true, tally: none });
    assert.strictEqual(p.s().layer, 0, "knocked out at the bottom is not reaching it");
    for (let layer = 0; layer < 4; layer++) p.dive({ fallen: LAYERS[layer].shaft, tally: none }, 200);
    // Not one weight, not one challenge, and down in the world's last layer.
    assert.deepStrictEqual([p.s().layer, p.s().start, p.s().toughness, seen], [3, 3, 0, [1, 2, 3]]);
    assert.ok(bossWaits(p.s()));
    // It may be left alone to earn first, which opens nothing.
    p.dive({ fallen: LAYERS[3].shaft, tally: none }, 200);
    assert.strictEqual(p.s().layer, 3);
    assert.strictEqual(p.run({ do: "dive", boss: true }), null);
    assert.ok(p.run({ do: "end", ...report({ hits: 3 }) }, 60_000), "the boss is not in the layers above it");
    p.legs();
    assert.strictEqual(p.run({ do: "end", ...report({ fallen: 300, hits: 3, tally: none }) }, 60_000), null);
    assert.deepStrictEqual([p.s().layer, p.s().bosses, p.s().toughness], [4, 1, 0]);
    for (let layer = 0; layer < LAYERS.length; layer++) {
      assert.deepStrictEqual(missingFor(layer, { checkpoint: false, bossBeaten: false }), ["checkpoint", ...(layer % 4 === 3 ? ["boss"] : [])]);
      assert.deepStrictEqual(missingFor(layer, { checkpoint: true, bossBeaten: true }), []);
    }
  });

  it("makes every layer with all its weights a shortcut, and only those", () => {
    for (let layer = 0; layer < LAYERS.length; layer++) {
      const before = layer ? toughnessGate(layer - 1) : 0;
      assert.strictEqual(wayFrom(layer, before), layer, "straight there");
      for (let t = 0; t < before; t++) {
        const from = wayFrom(layer, t);
        const seconds = LAYERS.slice(from, layer).reduce((n, l) => n + l.dive, 0);
        assert.ok(from <= layer && seconds <= WAY.longest);
        if (layer > 1) assert.ok(from < layer, "a missing weight closes it");
        // Everything skipped has its weights, or the way would be too long.
        if (from && readiness(from - 1, t) < 1) assert.ok(seconds + LAYERS[from - 1].dive > WAY.longest);
      }
      assert.ok(dropSeconds(layer) <= WAY.most && dropPay(layer, layer) >= 1);
    }
    assert.strictEqual(wayFrom(1, 0), 1, "Root Hollow never needs weights");
  });

  it("falls the long way layer by layer, pays each, and carries the egg", () => {
    const p = fresh();
    const seen: string[] = [];
    p.g.on((e) => (e.type === "leg" || e.type === "dive") && seen.push(`${e.type}${e.result.layer}`));
    Object.assign(p.s(), { layer: 3, start: 3, clears: LAYERS.map((_, i) => (i < 3 ? 1 : 0)) });
    assert.strictEqual(p.run({ do: "dive" }), null);
    assert.deepStrictEqual([p.s().dive!.layer, p.s().dive!.to, p.s().dive!.passed], [1, 3, 1]);
    const bottom = report({ fallen: LAYERS[1].shaft, egg: 0 });
    const before = structuredClone(p.s());
    for (const bad of [{ fallen: 600 }, { out: true }, { hits: 3 }, { egg: 400 }]) assert.ok(p.run({ do: "leg", ...bottom, ...bad }, 100_000), JSON.stringify(bad));
    assert.ok(new Game(structuredClone(before)).run({ do: "leg", ...bottom }, before.at + 2000), "nobody falls 700 m in 2 s");
    assert.strictEqual(p.run({ do: "leg", ...bottom }, 100_000), null);
    const paid = p.s().money;
    assert.ok(paid > 0);
    assert.deepStrictEqual([p.s().dive!.layer, p.s().dive!.passed, p.s().dives, p.s().bag[0]], [2, 0, 0, null]);
    assert.strictEqual(p.s().dive!.egg!.id.split("-")[0], "e1");
    // It survives a reload, and the server and the browser roll the same next shaft.
    assert.deepStrictEqual(readSave(JSON.parse(JSON.stringify(p.s())), p.now())!.dive, p.s().dive);
    assert.strictEqual(p.run({ do: "leg", ...report({ fallen: LAYERS[2].shaft }) }, 200_000), null);
    assert.ok(p.run({ do: "leg", ...report({ fallen: LAYERS[3].shaft }) }, 200_000), "the last one is ended, not passed");
    assert.strictEqual(p.run({ do: "end", ...report() }, 60_000), null);
    assert.deepStrictEqual([seen, p.s().dives, p.s().layer, p.s().dive], [["leg1", "leg2", "dive3"], 1, 3, null]);
    assert.ok(p.s().money > paid);
    assert.strictEqual(p.s().bag[0]!.id.split("-")[0], "e1");
    // Knocked out: the egg is lost, the Money of the layers passed is not.
    p.run({ do: "dive" });
    p.run({ do: "leg", ...bottom }, 100_000);
    const kept = p.s().money;
    p.run({ do: "end", ...report({ out: true }) }, 60_000);
    assert.ok(p.s().money > kept);
    assert.strictEqual(p.s().bag.filter(Boolean).length, 1);
    // With the weights it is a shortcut again.
    p.s().toughness = toughnessGate(2);
    p.run({ do: "dive" });
    assert.deepStrictEqual([p.s().dive!.layer, p.s().dive!.passed], [3, 3]);
  });

  it("reads a jump saved before there was a long way", () => {
    const old: any = { ...newSave(T, 3), layer: 2, start: 2, dive: { layer: 2, seed: 5, at: T - 1000, boss: false } };
    assert.deepStrictEqual(readSave(old, T)!.dive, { layer: 2, to: 2, passed: 0, seed: 5, at: T - 1000, boss: false, egg: null });
  });

  it("goes on paying for challenges left behind", () => {
    const p = fresh();
    p.dive({ fallen: LAYERS[0].shaft });
    p.run({ do: "start", layer: 0 });
    const wins = p.s().wins;
    p.dive({ fallen: 100, tally: { smash: 60, coins: 400, near: 20, perfect: 0, combo: 60, ring: 20, stomp: 12 } }, 200);
    assert.ok(p.s().challenges[0].some((n, i) => n >= challengesOf(0)[i].goal));
    assert.ok(p.s().wins > wins);
  });

  it("is harder without the recommended weights, in every layer, and as ever with them", () => {
    for (let layer = 1; layer < LAYERS.length; layer++) {
      const [before, all] = [toughnessGate(layer - 1), toughnessGate(layer)];
      assert.strictEqual(readiness(layer, all), 1);
      assert.deepStrictEqual([strainAt(layer, all, 1), restAt(layer, all, 1), carryShare(layer, before)], [1, 1, 1]);
      let last = Infinity;
      for (let t = 0; t <= all; t++) {
        const now = strainAt(layer, t, 1);
        assert.ok(now <= last && (t === all || (now > 1 && restAt(layer, t, 1) === 0)));
        last = now;
        assert.ok(carryShare(layer, t) > 0 && carryShare(layer, t) <= 1);
      }
      // The upper part is no worse than ever for whoever arrives with the weights so far.
      assert.deepStrictEqual([strainAt(layer, before, 0.45), restAt(layer, before, 0.45)], [1, 1]);
    }
    assert.strictEqual(strainAt(0, 0, 1), 1, "Root Hollow is easy for everybody");
  });

  it("helps after failed tries only with the recommended weights", () => {
    const s = { ...newSave(T, 1), layer: 3, start: 3, clears: [1, 1, 1, 1], tries: 9, bossTries: 9 } as Save;
    assert.deepStrictEqual([gritOf(s, 3), gritOf(s, 3, true), bossTired(s)], [0, 0, 0]);
    s.toughness = toughnessGate(3);
    assert.ok(gritOf(s, 3) > 0.3 && gritOf(s, 3, true) > 0.6);
    assert.strictEqual(bossTired(s), 4);
  });

  it("pays less Money to those who skip weights, and Wins and a badge once", () => {
    const paid = (toughness: number) => {
      const p = fresh();
      Object.assign(p.s(), { layer: 2, start: 2, clears: LAYERS.map((_, i) => (i < 2 ? 1 : 0)), toughness });
      let money = 0; // of that layer alone, not of those on the way
      p.g.on((e) => e.type === "dive" && (money = e.result.money));
      p.dive({ fallen: 600 }, 200);
      return money;
    };
    assert.ok(paid(0) < paid(2) && paid(2) < paid(12) && paid(12) === paid(22));
    const p = fresh();
    const dares: boolean[] = [];
    p.g.on((e) => e.type === "dive" && dares.push(e.result.dare));
    p.dive({ fallen: LAYERS[0].shaft });
    p.dive({ fallen: LAYERS[1].shaft });
    assert.deepStrictEqual([dares, p.s().dares], [[false, true], 2]);
    p.run({ do: "start", layer: 1 });
    p.dive({ fallen: LAYERS[1].shaft });
    assert.strictEqual(dares[2], false);
    assert.strictEqual(readSave(JSON.parse(JSON.stringify(p.s())), p.now())!.dares, 2);
  });

  it("lets older saves that wait for weights or challenges go on, with all they own", () => {
    for (const layer of [0, 1, 5]) {
      const old: any = { ...newSave(T, 3), layer, start: layer, clears: LAYERS.map((_, i) => (i <= layer ? 2 : 0)), reach: LAYERS.map((_, i) => (i <= layer ? 1 : 0)), best: 500, money: 77, wins: 9, toughness: 1, hp: 115, dives: 8, bosses: layer > 3 ? 1 : 0 };
      delete old.dares; // from before there were any
      const g = new Game(readSave(JSON.parse(JSON.stringify(old)), T)!);
      assert.strictEqual(g.run({ do: "tick" }, T + 1000), null);
      assert.deepStrictEqual([g.save.layer, g.save.money, g.save.wins, g.save.toughness, g.save.hp, g.save.clears[layer], g.save.dares], [layer + 1, 77, 9, 1, 115, 2, 0]);
    }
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
