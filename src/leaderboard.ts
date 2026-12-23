import { LEADERBOARD_EVERY_MS, LEADERBOARD_SIZE } from "./constants.js";
import { getPlayers } from "./db.js";

// The Hub's BEST DEPTH boards: the deepest dives this server has judged. One cached list per
// process, read again at most every LEADERBOARD_EVERY_MS.
export interface LeaderRow {
  name: string;
  depth: number;
}

let cache: { at: number; rows: LeaderRow[] } = { at: -Infinity, rows: [] };
let inflight: Promise<LeaderRow[]> | null = null;

// Never throws: without a database, or after a failed read, it keeps the last list.
export function topDepths(now = Date.now()): Promise<LeaderRow[]> {
  if (now - cache.at < LEADERBOARD_EVERY_MS) return Promise.resolve(cache.rows);
  return (inflight ??= read()
    .then((rows) => {
      cache = { at: Date.now(), rows };
      return rows;
    })
    .catch((err) => {
      console.warn("[leaderboard] read failed", err);
      cache.at = Date.now(); // don't hammer a failing database
      return cache.rows;
    })
    .finally(() => (inflight = null)));
}

async function read(): Promise<LeaderRow[]> {
  const players = getPlayers();
  if (!players) return [];
  const docs = await players.find({ record: { $gt: 0 } }, { projection: { username: 1, record: 1 } }).sort({ record: -1 }).limit(LEADERBOARD_SIZE).toArray();
  return docs.map((d) => ({ name: d.username || "Player", depth: d.record }));
}

// Test-only: forget the cached list.
export function __resetLeaderboardForTest(): void {
  cache = { at: -Infinity, rows: [] };
  inflight = null;
}
