import { MongoClient, type Collection } from "mongodb";

import type { Save } from "./rules/game.js";

// Bloxity Legion hosting injects MONGODB_URI per game+channel -- an isolated database with
// scoped credentials. A local `npm start` normally has no Mongo reachable, so a missing or
// unreachable URI must degrade to "no persistence" rather than crash the room.
export interface PlayerDoc {
  _id: string; // Bloxity user id (guests are never stored)
  username: string; // display name as of the last write
  save: Save; // the whole game, see rules/game.ts
  record: number; // m, deepest dive this server has judged itself: what the leaderboard shows
  videos?: number; // videos watched toward the next video item
  session: string; // the one connection that may write; a newer one takes over
  updatedAt: Date;
}

let client: MongoClient | null = null;
let players: Collection<PlayerDoc> | null = null;

export async function connectDb(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn("[db] MONGODB_URI not set -- player progress will not persist");
    return;
  }
  try {
    client = new MongoClient(uri);
    await client.connect();
    // No dbName passed to .db() -- the injected URI already points at this game+channel's database.
    players = client.db().collection<PlayerDoc>("divers");
    console.log("[db] connected to MongoDB");
    players.createIndex({ record: -1 }).catch((err) => console.warn("[db] index failed", err));
  } catch (err) {
    console.warn("[db] connect failed -- player progress will not persist:", err);
    client = null;
    players = null;
  }
}

// Null whenever Mongo is unset/unreachable -- every caller must treat that as "skip persistence".
export function getPlayers(): Collection<PlayerDoc> | null {
  return players;
}

// Test-only seam: exercise the save/load logic against an in-memory fake collection.
export function __setPlayersForTest(fake: Collection<PlayerDoc> | null): void {
  players = fake;
}
