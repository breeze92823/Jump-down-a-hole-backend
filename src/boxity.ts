// Calls from this server to the Boxity platform (https://docs.bloxity.io): who a player is (their
// game token, verified), whether a rewarded ad really played, and reports made with the hosting
// report token. URLs come from the environment Boxity hosting injects. Nothing here throws.
import { GAME_SLUG } from "./constants.js";

export const boxity = {
  apiUrl: () => (process.env.BLOXITY_API_URL || "https://api.bloxity.io").replace(/\/$/, ""),
  gameId: () => process.env.BLOXITY_GAME_ID || GAME_SLUG,
  reportToken: () => process.env.BLOXITY_REPORT_TOKEN || "",
};

// The platform's key for a player on leaderboards, stats, badges.
export const legionId = (accountId: string) => `legion_${accountId.replace(/#m.*$/, "")}`;

export type VerifiedUser = { id: string; username: string; pfp: string };
export type AdReward = { valid: boolean; userId: string | null; placement: string };

let fetcher: typeof fetch = (...args) => fetch(...args);
let rewardOverride: ((token: string) => Promise<AdReward>) | null = null;

const str = (v: unknown, max = 512) => (typeof v === "string" ? v.slice(0, max) : "");

// Only the returned user._id is ever an account id; a client-sent id is never used.
// Outside production, "dev:<name>" signs in as <name> (local server and tests).
export async function verifyGameToken(token: string): Promise<VerifiedUser | null> {
  if (process.env.NODE_ENV !== "production" && token.startsWith("dev:")) return { id: token.slice(4, 68), username: "", pfp: "" };
  try {
    const res = await fetcher(`${boxity.apiUrl()}/v1/auth/game-token/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ gameSlug: GAME_SLUG }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const u = ((await res.json()) as { user?: Record<string, unknown> })?.user;
    const id = str(u?._id, 128);
    return id ? { id, username: str(u?.displayName, 64) || str(u?.username, 64), pfp: str(u?.pfp) } : null;
  } catch (err) {
    console.warn("[boxity] token verify failed", (err as Error)?.message ?? err);
    return null;
  }
}

// Each reward token verifies once, for this game, within 5 minutes of the ad.
export async function verifyAdReward(rewardToken: unknown): Promise<AdReward> {
  const none: AdReward = { valid: false, userId: null, placement: "" };
  if (typeof rewardToken !== "string" || !rewardToken || rewardToken.length > 4096) return none;
  if (rewardOverride) return rewardOverride(rewardToken);
  try {
    const res = await fetcher(`${boxity.apiUrl()}/v1/ads/reward/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ gameSlug: GAME_SLUG, rewardToken }),
      signal: AbortSignal.timeout(6000),
    });
    const v = (await res.json()) as Partial<AdReward>;
    return { valid: v?.valid === true, userId: typeof v?.userId === "string" ? v.userId : null, placement: str(v?.placement, 64) };
  } catch (err) {
    console.warn("[boxity] ad reward verify failed", (err as Error)?.message ?? err);
    return none;
  }
}

// POST with the report token. Null when not deployed by Boxity or the call failed.
export async function report<T = unknown>(path: string, body: unknown): Promise<T | null> {
  const token = boxity.reportToken();
  if (!token) return null;
  try {
    const res = await fetcher(`${boxity.apiUrl()}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.warn("[boxity] report refused", path, res.status, (await res.text()).slice(0, 300));
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    console.warn("[boxity] report failed", path, (err as Error)?.message ?? err);
    return null;
  }
}

export async function read<T = unknown>(path: string): Promise<T | null> {
  try {
    const res = await fetcher(`${boxity.apiUrl()}${path}`, { signal: AbortSignal.timeout(8000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

// Test-only.
export function __setAdRewardForTest(f: ((token: string) => Promise<AdReward>) | null): void {
  rewardOverride = f;
}
