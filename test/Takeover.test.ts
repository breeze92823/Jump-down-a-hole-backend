import assert from "assert";
import type { ColyseusTestServer } from "@colyseus/testing";

import type appConfig from "../src/app.config.js";
import { __setPlayersForTest } from "../src/db.js";
import { WorldState } from "../src/rooms/schema/WorldState.js";
import { newSave } from "../src/rules/game.js";
import { fakePlayers, sleep, until } from "./fakePlayers.js";
import { testServer } from "./server.js";

describe("taking over after a dropped line", () => {
  let colyseus: ColyseusTestServer<typeof appConfig>;
  before(async () => (colyseus = await testServer()));
  beforeEach(async () => await colyseus.cleanup());
  afterEach(() => __setPlayersForTest(null));

  it("tells the older session, also when it had reconnected", async () => {
    __setPlayersForTest(fakePlayers([{ _id: "zoe", username: "zoe", save: newSave(Date.now() - 1000, 5), record: 0, session: "", updatedAt: new Date() }]));
    const room = await colyseus.createRoom<WorldState>("world", {});
    const listen = (c: any) => {
      const got: string[] = [];
      for (const type of ["save", "fresh", "guest", "ok", "offline", "moved", "board"]) c.onMessage(type, () => got.push(type));
      c.onDrop?.(() => got.push("drop"));
      c.onReconnect?.(() => got.push("reconnect"));
      c.onLeave((code: number) => got.push(`leave ${code}`));
      return got;
    };
    const a: any = await colyseus.connectTo(room, {});
    const got = listen(a);
    a.reconnection.minUptime = 0;
    a.send("identify", { token: "dev:zoe" });
    await until(() => got.includes("save"));
    a.connection.close();
    await until(() => got.includes("reconnect"), 5000);
    a.send("do", { seq: 1, at: Date.now(), c: { do: "free" } });
    await until(() => got.includes("ok"));
    const b: any = await colyseus.connectTo(room, {});
    const gotB = listen(b);
    b.send("identify", { token: "dev:zoe" });
    await until(() => gotB.includes("save"));
    await sleep(300);
    console.log("      older:", got.join(", "), "| newer:", gotB.join(", "));
    assert.ok(got.includes("moved"), "the older one was not told");
    assert.ok(!gotB.includes("moved"), "the newer one was thrown out");
  });
});
