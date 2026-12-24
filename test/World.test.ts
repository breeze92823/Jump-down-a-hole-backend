import assert from "assert";
import type { ColyseusTestServer } from "@colyseus/testing";

import type appConfig from "../src/app.config.js";
import { __setAdRewardForTest } from "../src/boxity.js";
import { __setPlayersForTest, type PlayerDoc } from "../src/db.js";
import { __resetLeaderboardForTest } from "../src/leaderboard.js";
import { WorldState } from "../src/rooms/schema/WorldState.js";
import { Game, newSave, sumOf, type Command, type Save } from "../src/rules/game.js";
import { fakePlayers, sleep, until } from "./fakePlayers.js";
import { testServer } from "./server.js";

const saved = (id: string, more: Partial<Save> = {}, record = 0): PlayerDoc => ({ _id: id, username: id, save: { ...newSave(Date.now() - 1000, 5), ...more }, record, session: "", updatedAt: new Date() });

describe("world room", () => {
  let colyseus: ColyseusTestServer<typeof appConfig>;
  before(async () => (colyseus = await testServer()));
  beforeEach(async () => {
    await colyseus.cleanup();
    __resetLeaderboardForTest();
  });
  afterEach(() => __setPlayersForTest(null));

  const room = () => colyseus.createRoom<WorldState>("world", {});
  // A client that plays like the real one: runs a command itself, then sends it.
  async function join(r: any, options: object) {
    const c = await colyseus.connectTo(r, {});
    const log: [string, any][] = [];
    for (const type of ["save", "guest", "ok", "offline", "moved", "board", "adOk", "video", "events"]) c.onMessage(type, (m: any) => log.push([type, m]));
    const got = (type: string) => log.filter(([t]) => t === type).map(([, m]) => m);
    c.send("identify", options);
    const me = {
      c, log, got, game: null as Game | null,
      send(cmd: Command, seq?: number, at = Date.now()): void {
        seq ??= me.game!.save.seq;
        c.send("do", { seq, at, c: cmd });
      },
      play(cmd: Command): void {
        const at = Date.now();
        assert.strictEqual(me.game!.run(cmd, at), null);
        me.send(cmd, me.game!.save.seq, at);
      },
    };
    return me;
  }

  it("starts a new account from nothing and stores every command", async () => {
    const db = fakePlayers();
    __setPlayersForTest(db);
    const me = await join(await room(), { token: "dev:ann", username: "Ann<b>" });
    await until(() => me.got("save").length);
    me.game = new Game(me.got("save")[0].save);
    assert.strictEqual(me.game.save.money, 0);
    me.play({ do: "dive" });
    await until(() => me.got("ok").length === 1);
    assert.strictEqual(me.got("ok")[0].sum, sumOf(me.game.save));
    await until(() => db.docs.get("ann")?.save.seq === 1);
    assert.strictEqual(db.docs.get("ann").username, "Annb");
  });

  it("goes on with a long way down after a reload, layer by layer", async () => {
    const dive = { layer: 1, to: 2, passed: 1, seed: 5, at: Date.now() - 120_000, boss: false, egg: null };
    const db = fakePlayers([saved("lon", { layer: 2, start: 2, dive })]);
    __setPlayersForTest(db);
    const me = await join(await room(), { token: "dev:lon" });
    await until(() => me.got("save").length);
    me.game = new Game(me.got("save")[0].save);
    const report = { fallen: 700, points: 5, tally: { smash: 0, coins: 0, near: 0, perfect: 0, combo: 0, ring: 0, stomp: 0 }, out: false, egg: 0, found: [], hits: 0 };
    me.play({ do: "leg", ...report });
    me.play({ do: "end", ...report, fallen: 10, egg: -1 });
    await until(() => me.got("ok").length === 2);
    assert.strictEqual(me.got("ok")[1].sum, sumOf(me.game.save));
    await until(() => db.docs.get("lon")?.save.dives === 1);
    const { money, dive: now, bag } = db.docs.get("lon").save;
    assert.ok(money > 0 && now === null && bag[0]);
  });

  it("never takes an id from the client, and stores nothing for a bad token", async () => {
    const db = fakePlayers([saved("vic", { money: 5 })]);
    __setPlayersForTest(db);
    const r = await room();
    const me = await join(r, { userId: "vic" });
    await until(() => me.got("guest").length);
    assert.strictEqual(me.got("save").length, 0);
  });

  it("pays a rewarded ad only after verifying it", async () => {
    const db = fakePlayers([saved("ray")]);
    __setPlayersForTest(db);
    __setAdRewardForTest(async (token) => ({ valid: token === "good", userId: "ray", placement: "free-money" }));
    const me = await join(await room(), { token: "dev:ray" });
    await until(() => me.got("save").length);
    me.game = new Game(me.got("save")[0].save);
    me.send({ do: "bonus" }, 1);
    await until(() => me.got("save").length === 2);
    assert.strictEqual(me.got("save")[1].why, "no-ad");
    me.c.send("ad", { token: "bad" });
    me.c.send("ad", { token: "good" });
    await until(() => me.got("adOk").length === 1);
    me.play({ do: "bonus" });
    await until(() => db.docs.get("ray").save.money > 0);
    __setAdRewardForTest(null);
  });

  it("gives six players a plot each, and relays what they look like", async () => {
    const r = await room();
    const all = [];
    for (let i = 0; i < 6; i++) all.push(await join(r, { username: `P${i}` }));
    const players = (r.state as WorldState).players;
    await until(() => players.size === 6);
    assert.deepStrictEqual([...players.values()].map((p) => p.plot).sort(), [0, 1, 2, 3, 4, 5]);
    await assert.rejects(colyseus.sdk.joinById(r.roomId));
    const me = all[0];
    me.c.send("look", { k: "o1", e: { hatId: "12", bad: {} }, p: { height: 1.2 } });
    me.c.send("base", { s: [{ i: "nonsense" }, { i: "e0-0", z: 1, f: 1798000000000, u: 1798000060000 }], o: 2, t: 3, r: 1, pets: [{ n: 1, id: "nonsense" }] });
    me.c.send("move", { x: 1, y: 0, z: 2, yaw: 1, speed: 8, vy: 0, flags: 1, layer: 0, egg: "<x>", emote: "000000000000000000000e01" });
    const p = players.get(me.c.sessionId)!;
    await until(() => p.look && p.base && p.z === 2);
    assert.deepStrictEqual(JSON.parse(p.look), { k: "o1", e: { hatId: "12" }, p: { height: 1.2 } });
    assert.deepStrictEqual(JSON.parse(p.base).pets, []);
    assert.strictEqual(JSON.parse(p.base).s[1].u, 1798000060000, "egg timers are times in ms");
    assert.strictEqual(p.egg, "");
    assert.strictEqual(p.emote, "000000000000000000000e01");
    // A place freed is a plot free again.
    await all[2].c.leave();
    await until(() => players.size === 5);
    await join(r, {});
    await until(() => players.size === 6);
    assert.deepStrictEqual([...players.values()].map((q) => q.plot).sort(), [0, 1, 2, 3, 4, 5]);
  });

  it("does nothing twice, and corrects a client that is wrong", async () => {
    const db = fakePlayers([saved("bob", { money: 1000 })]);
    __setPlayersForTest(db);
    const me = await join(await room(), { token: "dev:bob" });
    await until(() => me.got("save").length);
    me.game = new Game(me.got("save")[0].save);
    me.play({ do: "weight" });
    me.send({ do: "weight" }); // same number again
    await until(() => me.got("ok").length === 2);
    assert.strictEqual(db.docs.get("bob").save.toughness, 1);
    const { money } = me.game.save;
    // Skips ahead, asks for the impossible, sends rubbish
    me.send({ do: "weight" }, 99);
    me.send({ do: "item", i: 17 }, 2);
    me.send({ do: "end", fallen: 500 } as any, 2);
    me.c.send("do", "junk");
    me.c.send("do", { seq: 2, c: { do: "__proto__" } });
    await until(() => me.got("save").length === 6);
    assert.deepStrictEqual(me.got("save").slice(1).map((m: any) => m.why), ["gap", "locked", "no-dive", "bad", "unknown"]);
    assert.strictEqual(me.got("save")[5].save.money, money);
  });

  it("does not let a clock run ahead", async () => {
    __setPlayersForTest(fakePlayers([saved("cat")]));
    const me = await join(await room(), { token: "dev:cat" });
    await until(() => me.got("save").length);
    me.send({ do: "free" }, 1, Date.now() + 1e9);
    me.send({ do: "free" }, 2, Date.now() + 2e9);
    await until(() => me.got("save").length === 2);
    assert.strictEqual(me.got("save")[1].why, "too-early");
  });

  it("keeps guests and servers without a database out of the books", async () => {
    const db = fakePlayers();
    __setPlayersForTest(db);
    const r = await room();
    const guest = await join(r, { username: "G" });
    await until(() => guest.got("guest").length);
    guest.c.send("do", { seq: 1, at: Date.now(), c: { do: "tick" } });
    await sleep(60);
    assert.strictEqual(db.docs.size, 0);
    // Signs in halfway
    guest.c.send("identify", { token: "dev:dan", username: "Dan" });
    await until(() => guest.got("save").length);
    __setPlayersForTest(null);
    const other = await join(r, { token: "dev:eve" });
    await until(() => other.got("guest").length);
  });

  it("lets only the newest of two sessions play on", async () => {
    const db = fakePlayers([saved("fay", { money: 1000 })]);
    __setPlayersForTest(db);
    const r = await room();
    const old = await join(r, { token: "dev:fay" });
    await until(() => old.got("save").length);
    const now = await join(r, { token: "dev:fay" });
    await until(() => now.got("save").length && old.got("moved").length);
    now.game = new Game(now.got("save")[0].save);
    now.play({ do: "weight" });
    await until(() => db.docs.get("fay").save.toughness === 1);
    // Taken over on another server: this one stops writing.
    db.docs.get("fay").session = "elsewhere";
    now.play({ do: "free" });
    await until(() => now.got("moved").length);
    assert.strictEqual(db.docs.get("fay").save.seq, 1);
  });

  it("never replaces a save it could not read", async () => {
    const db = fakePlayers([saved("gus", { money: 77 })]);
    db.broken = true;
    __setPlayersForTest(db);
    const me = await join(await room(), { token: "dev:gus" });
    await until(() => me.got("offline").length);
    db.broken = false;
    me.c.send("do", { seq: 1, at: Date.now(), c: { do: "tick" } });
    await sleep(60);
    assert.strictEqual(db.docs.get("gus").save.money, 77);
  });

  it("ranks by dives it has judged itself", async () => {
    __setPlayersForTest(fakePlayers([saved("hal", { best: 9999 }, 0), saved("ida", {}, 300), saved("jon", {}, 450)]));
    const me = await join(await room(), {});
    await until(() => me.got("board").length);
    assert.deepStrictEqual(me.got("board")[0].rows, [{ name: "jon", depth: 450 }, { name: "ida", depth: 300 }]);
  });

  it("shows everybody's depth, within reason", async () => {
    const r = await room();
    const me = await join(r, { username: "Kim", pfp: "javascript:alert(1)" });
    me.c.send("depth", { m: 120 });
    await until(() => (r.state as WorldState).players.get(me.c.sessionId)?.depth === 120);
    const p = (r.state as WorldState).players.get(me.c.sessionId)!;
    assert.strictEqual(p.pfp, "");
    assert.strictEqual(p.username, "Kim");
    me.c.send("depth", { m: NaN });
    me.c.send("depth", { m: -40 });
    await until(() => p.depth === -1);
  });
});
