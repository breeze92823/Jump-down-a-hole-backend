import { schema, t, type SchemaType } from "@colyseus/schema";

// The live roster: who is in the room and how deep. Durable progress lives in Mongo (src/db.ts).
export const PlayerState = schema(
  {
    username: t.string().default(""), // client-reported Bloxity name, only cut to length
    pfp: t.string().default(""), // Bloxity profile picture URL, "" = none
    depth: t.float32().default(-1), // m, while diving; -1 = in the Hub
  },
  "PlayerState",
);
export type PlayerState = SchemaType<typeof PlayerState>;

export const WorldState = schema(
  {
    players: t.map(PlayerState), // keyed by sessionId
  },
  "WorldState",
);
export type WorldState = SchemaType<typeof WorldState>;
