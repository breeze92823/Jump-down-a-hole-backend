// npm run dev:memory -- the real server with a database in memory, to try sign-in and
// saving locally. Everything is gone when it stops.
import { listen } from "@colyseus/tools";

import app from "../src/app.config.js";
import { __setPlayersForTest } from "../src/db.js";
import { fakePlayers } from "./fakePlayers.js";

const db = fakePlayers();
__setPlayersForTest(db);
listen(app);

function show(): void {
  const lines = [];
  for (const d of db.docs.values()) lines.push(d._id + ": seq " + d.save.seq + ", $" + d.save.money + ", record " + d.record);
  console.log("[memory]", lines.join(" | ") || "empty");
}
setInterval(show, 10_000);
