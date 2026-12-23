export const ROOM_MAX_CLIENTS = 50; // read by .github/workflows/deploy.yml

// Longest accepted strings.
export const NAME_MAX = 32;
export const PFP_MAX_LEN = 512; // profile picture URL (Bloxity `pfp`), relayed for the depth bar

// Colyseus drops the whole connection for a message above this. The largest is `adopt`: a whole save.
export const MAX_PAYLOAD_BYTES = 64 * 1024;

// How long a dropped connection (WiFi blip, backgrounded tab) may reconnect with the same session.
export const RECONNECT_SECONDS = 20;

// The connection was closed because the account plays somewhere else now (client src/hub/net.ts).
export const MOVED_CODE = 4100;

// Commands one player may send: a short burst (a queue from an offline spell), then this many per second.
export const COMMAND_BURST = 400;
export const COMMANDS_PER_SECOND = 12;
// A player's clock may run ahead of the server's by this much.
export const CLOCK_SLACK_MS = 2000;
// Small things (a lift, passing time) are written at most this often; everything else at once.
export const LAZY_SAVE_MS = 5000;

export const LEADERBOARD_SIZE = 6; // rows on the Hub's boards
export const LEADERBOARD_EVERY_MS = 60 * 1000;

// The client's per-browser id for players who are not signed in to Bloxity. Guests are never stored.
export const GUEST_ID_PREFIX = "guest-";
