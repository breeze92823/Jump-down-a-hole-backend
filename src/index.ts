import { listen } from "@colyseus/tools";

import app from "./app.config.js";
import { connectDb } from "./db.js";
import { installRoomReporter } from "./legion-room-reporter.js";
import { flushScores, installPlatform } from "./platform.js";

// Player-progress persistence (src/db.ts) connects before the room accepts
// players; connectDb() itself never throws or hangs (degrades to "no persistence").
await connectDb();

// Listens on PORT (or 2567).
await listen(app);

// Boxity hosting (no-ops locally, without the injected report token): the Open Rooms directory,
// leaderboards, stats, ribbons, video items and live events.
installRoomReporter();
installPlatform();
// A deploy or scale-down sends SIGTERM: send what is queued before the pod goes.
process.once("SIGTERM", () => void flushScores());
