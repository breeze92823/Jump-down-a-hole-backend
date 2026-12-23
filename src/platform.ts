// What this server tells Boxity about its players: leaderboards, profile stats, game ribbons,
// video items and live events. All numbers come from saves this server holds itself. Everything
// is a no-op without BLOXITY_REPORT_TOKEN (local runs, tests).
import { boxity, legionId, read, report } from "./boxity.js";
import { GAME_SLUG } from "./constants.js";
import type { Save } from "./rules/game.js";

const hosted = (what: string) => `/v1/${what}/hosted/${encodeURIComponent(boxity.gameId())}`;

// The client declares the same boards (frontend src/config.js LEADERBOARDS).
export const BOARDS = [
  { id: "depth", label: "Best Depth", order: "desc", mode: "best", format: "number", reset: "none" },
  { id: "hatched", label: "Pets Hatched", order: "desc", mode: "best", format: "number", reset: "none" },
] as const;

const STATS = [
  { key: "best_depth", label: "Best Depth", type: "number", sortOrder: 1 },
  { key: "wins", label: "Wins", type: "number", sortOrder: 2 },
  { key: "pets_hatched", label: "Pets Hatched", type: "number", sortOrder: 3 },
] as const;

// Keys are permanent once declared.
export const BADGES: { key: string; name: string; description: string; icon: string; rarity: string; has(s: Save, record: number): boolean }[] = [
  { key: "first-jump", name: "First Jump", description: "Finish your first dive.", icon: "🕳️", rarity: "common", has: (s) => s.dives > 0 },
  { key: "first-hatch", name: "New Friend", description: "Hatch your first pet.", icon: "🥚", rarity: "common", has: (s) => s.petCount > 0 },
  { key: "depth-500", name: "Deep Diver", description: "Dive 500 m.", icon: "⛏️", rarity: "uncommon", has: (_s, r) => r >= 500 },
  { key: "first-boss", name: "Boss Breaker", description: "Beat a world's boss.", icon: "👑", rarity: "rare", has: (s) => s.bosses > 0 },
  { key: "world-3", name: "Far Below", description: "Open the third world.", icon: "🌋", rarity: "epic", has: (s) => s.layer >= 8 },
  { key: "the-end", name: "The End", description: "Reach the bottom of the Hole.", icon: "🌌", rarity: "legendary", has: (s) => s.over },
];

// --- Leaderboards + stats ----------------------------------------------------------------
type Totals = { depth: number; wins: number; hatched: number };
const pending = new Map<string, Totals>();
const sent = new Map<string, string>();

export function trackPlayer(accountId: string, save: Save, record: number): void {
  const t: Totals = { depth: Math.floor(record), wins: Math.floor(save.wins), hatched: Math.floor(save.petCount) };
  const id = legionId(accountId);
  if (sent.get(id) === JSON.stringify(t)) pending.delete(id);
  else pending.set(id, t);
}

export async function flushScores(): Promise<void> {
  if (!boxity.reportToken() || !pending.size) return;
  const rows = [...pending].slice(0, 100);
  for (const [id, t] of rows) {
    pending.delete(id);
    sent.set(id, JSON.stringify(t));
  }
  const scores = rows.flatMap(([userId, t]) => [
    ...(t.depth > 0 ? [{ board: "depth", userId, score: t.depth }] : []),
    ...(t.hatched > 0 ? [{ board: "hatched", userId, score: t.hatched }] : []),
  ]);
  if (scores.length) await report(hosted("leaderboards") + "/report", { boards: BOARDS, scores });
  await report(`/v1/games/${encodeURIComponent(boxity.gameId())}/stats`, {
    definitions: STATS,
    players: rows.map(([userId, t]) => ({ userId, values: { best_depth: t.depth, wins: t.wins, pets_hatched: t.hatched } })),
  });
}

// --- Ribbons ------------------------------------------------------------------------------
const owned = new Map<string, Set<string>>();

export async function loadBadges(accountId: string): Promise<void> {
  const userId = legionId(accountId);
  const res = await report<{ owned?: Record<string, unknown> }>(hosted("game-badges") + "/owned", { userIds: [userId] });
  const list = res?.owned?.[userId] ?? res?.owned?.[accountId];
  owned.set(userId, new Set(Array.isArray(list) ? list.map(String) : []));
}

export function awardBadges(accountId: string, save: Save, record: number): void {
  if (!boxity.reportToken()) return;
  const userId = legionId(accountId);
  const have = owned.get(userId);
  if (!have) return;
  const awards = BADGES.filter((b) => !have.has(b.key) && b.has(save, record)).map((b) => ({ userId, key: b.key }));
  if (!awards.length) return;
  for (const a of awards) have.add(a.key);
  void report(hosted("game-badges") + "/award", { awards });
}

// --- Video items (watch N videos for a reward; counts are the admin's) ----------------------
export const VIDEO_ITEM = "cash-crate";
const VIDEO_ITEMS = [{ id: VIDEO_ITEM, name: "Cash Crate", description: "A big crate of money for your farm.", videos: 3, kind: "repeatable", best: true }];
let videos = VIDEO_ITEMS[0].videos;
export const videosNeeded = () => videos;

async function readVideoConfig(): Promise<void> {
  const res = await read<{ config?: { items?: { id?: string; videos?: number }[] } }>(`/v1/video-rewards/${GAME_SLUG}`);
  const n = res?.config?.items?.find((i) => i.id === VIDEO_ITEM)?.videos;
  if (typeof n === "number" && n >= 1) videos = Math.min(20, Math.floor(n));
}

// --- Live events: what the Boxity dashboard may turn up for a while ------------------------
const KNOBS = [
  { key: "move_speed", kind: "multiplier", group: "rules", role: "moveSpeed", label: "Hub walk speed", describe: "How fast players run around the Hub.", min: 1, max: 1.6, step: 0.1, default: 1 },
  { key: "jump_power", kind: "multiplier", group: "rules", role: "jumpPower", label: "Hub jump power", describe: "How high players jump in the Hub.", min: 1, max: 1.6, step: 0.1, default: 1 },
];
export type LiveEvents = { knobs: Record<string, number>; events: { name: string; emoji: string }[] };
export let live: LiveEvents = { knobs: {}, events: [] };

async function pollEvents(onChange: () => void): Promise<void> {
  if (!boxity.reportToken()) return;
  try {
    const res = await fetch(`${boxity.apiUrl()}${hosted("game-events")}/active?gameSlug=${GAME_SLUG}`, {
      headers: { authorization: `Bearer ${boxity.reportToken()}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return;
    const body = (await res.json()) as { knobs?: Record<string, unknown>; events?: { name?: unknown; emoji?: unknown }[] };
    const knobs: Record<string, number> = {};
    for (const k of KNOBS) {
      const v = Number(body.knobs?.[k.key]);
      if (Number.isFinite(v)) knobs[k.key] = Math.min(k.max, Math.max(k.min, v));
    }
    const next: LiveEvents = { knobs, events: (body.events ?? []).map((e) => ({ name: String(e.name ?? "").slice(0, 60), emoji: String(e.emoji ?? "").slice(0, 8) })) };
    if (JSON.stringify(next) === JSON.stringify(live)) return;
    live = next;
    onChange();
  } catch {
    // Keep the last good answer.
  }
}

// --- Start-up -------------------------------------------------------------------------------
const eventListeners = new Set<() => void>();
export function onLiveEvents(fn: () => void): () => void {
  eventListeners.add(fn);
  return () => eventListeners.delete(fn);
}

export function installPlatform(): void {
  if (!boxity.reportToken()) return;
  const changed = () => eventListeners.forEach((f) => f());
  const declare = async () => {
    const ok = await Promise.all([
      report(hosted("leaderboards") + "/report", { boards: BOARDS, scores: [] }),
      report(hosted("game-badges") + "/declare", { gameSlug: GAME_SLUG, badges: BADGES.map(({ has: _has, ...b }) => b) }),
      report(hosted("video-rewards") + "/declare", { gameSlug: GAME_SLUG, revive: false, items: VIDEO_ITEMS }),
      report(hosted("game-events") + "/declare", { gameSlug: GAME_SLUG, knobs: KNOBS }),
    ]);
    if (ok.slice(1).some((r) => r === null)) setTimeout(declare, 30_000).unref();
  };
  void declare();
  void readVideoConfig();
  void pollEvents(changed);
  for (const t of [setInterval(() => void flushScores(), 15_000), setInterval(() => void readVideoConfig(), 60_000), setInterval(() => void pollEvents(changed), 30_000)]) t.unref();
  console.log("[boxity] leaderboards, stats, ribbons, video items and live events are on");
}
