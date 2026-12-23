import assert from "assert";
import type { ColyseusTestServer } from "@colyseus/testing";

import type appConfig from "../src/app.config.js";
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
    for (const type of ["save", "fresh", "guest", "ok", "offline", "moved", "board"]) c.onMessage(type, (m: any) => log.push([type, m]));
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

  it("starts a new account from the browser's save, once, and stores every command", async () => {
    const db = fakePlayers();
    __setPlayersForTest(db);
    const me = await join(await room(), { userId: "ann", username: "Ann<b>" });
    await until(() => me.got("fresh").length);
    me.game = new Game({ ...newSave(Date.now(), 9), money: 500 });
    me.c.send("adopt", { save: me.game.save });
    await until(() => me.got("save").length);
    me.play({ do: "weight" });
    me.play({ do: "dive" });
    await until(() => me.got("ok").length === 2);
    assert.strictEqual(me.got("ok")[1].sum, sumOf(me.game.save));
    await until(() => db.docs.get("ann")?.save.seq === 2);
    assert.strictEqual(db.docs.get("ann").save.toughness, 1);
    assert.strictEqual(db.docs.get("ann").username, "Annb");
    me.c.send("adopt", { save: { ...newSave(Date.now(), 1), money: 1e12 } });
    await sleep(60);
    assert.ok(db.docs.get("ann").save.money < 1000, "a second adopt is ignored");
  });

  it("does nothing twice, and corrects a client that is wrong", async () => {
    const db = fakePlayers([saved("bob", { money: 1000 })]);
    __setPlayersForTest(db);
    const me = await join(await room(), { userId: "bob" });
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
    const me = await join(await room(), { userId: "cat" });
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
    const guest = await join(r, { userId: "guest-1", username: "G" });
    await until(() => guest.got("guest").length);
    guest.c.send("adopt", { save: newSave(Date.now(), 1) });
    guest.c.send("do", { seq: 1, at: Date.now(), c: { do: "tick" } });
    await sleep(60);
    assert.strictEqual(db.docs.size, 0);
    // Signs in halfway
    guest.c.send("identify", { userId: "dan", username: "Dan" });
    await until(() => guest.got("fresh").length);
    __setPlayersForTest(null);
    const other = await join(r, { userId: "eve" });
    await until(() => other.got("guest").length);
  });

  it("lets only the newest of two sessions play on", async () => {
    const db = fakePlayers([saved("fay", { money: 1000 })]);
    __setPlayersForTest(db);
    const r = await room();
    const old = await join(r, { userId: "fay" });
    await until(() => old.got("save").length);
    const now = await join(r, { userId: "fay" });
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
    const me = await join(await room(), { userId: "gus" });
    await until(() => me.got("offline").length);
    db.broken = false;
    me.c.send("adopt", { save: newSave(Date.now(), 1) });
    await sleep(60);
    assert.strictEqual(db.docs.get("gus").save.money, 77);
  });

  it("ranks by dives it has judged itself", async () => {
    __setPlayersForTest(fakePlayers([saved("hal", { best: 9999 }, 0), saved("ida", {}, 300), saved("jon", {}, 450)]));
    const me = await join(await room(), { userId: "guest-2" });
    await until(() => me.got("board").length);
    assert.deepStrictEqual(me.got("board")[0].rows, [{ name: "jon", depth: 450 }, { name: "ida", depth: 300 }]);
  });

  it("shows everybody's depth, within reason", async () => {
    const r = await room();
    const me = await join(r, { userId: "guest-3", username: "Kim", pfp: "javascript:alert(1)" });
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
