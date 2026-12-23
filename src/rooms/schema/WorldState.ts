import { schema, t, type SchemaType } from "@colyseus/schema";

// The live roster: everyone in the room, their plot, look and position, for the others to see.
// Durable progress lives in Mongo (src/db.ts).
export const PlayerState = schema(
  {
    username: t.string().default(""), // verified Bloxity name, else what a guest calls themself
    pfp: t.string().default(""),
    uid: t.string().default(""), // verified account id ("" = guest), for chat bubbles
    plot: t.uint8().default(0), // 0..5, one each
    depth: t.float32().default(-1), // m, while diving; -1 = in the Hub
    look: t.string().default(""), // see roster.ts cleanLook
    base: t.string().default(""), // see roster.ts cleanBase
    // Position in the player's own frame (their plot = the +Z one).
    x: t.float32().default(0),
    y: t.float32().default(0),
    z: t.float32().default(0),
    yaw: t.float32().default(0),
    speed: t.float32().default(0),
    vy: t.float32().default(0),
    flags: t.uint8().default(0), // 1 grounded, 2 training, 4 diving, 8 knocked out, 16 egg in hand, 32 placed
    layer: t.uint8().default(0), // the shaft they are in
    egg: t.string().default(""), // in the hand or on the back
    emote: t.string().default(""),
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
