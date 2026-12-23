// What one player may tell the others about themselves: their look, and what stands on their
// plot. Cosmetic only (the server's save is what counts), but cut to shape before it is relayed.
import { eggKind, petKind } from "./rules/catalog.js";

const num = (v: unknown, lo: number, hi: number, or = lo) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const id = (v: unknown) => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : "");
const known = (look: (x: any) => unknown, x: unknown): boolean => {
  try {
    return typeof x === "string" && !!look(x);
  } catch {
    return false;
  }
};

export const eggIdOf = (v: unknown): string => (known(eggKind, v) ? (v as string) : "");

// { k: outfit key, e: equipped ids, p: body proportions }
export function cleanLook(raw: any): string {
  if (!raw || typeof raw !== "object") return "";
  const e: Record<string, string> = {};
  for (const [key, v] of Object.entries(raw.e ?? {}).slice(0, 32)) if (/^\w{1,24}$/.test(key) && id(v)) e[key] = v as string;
  const p: Record<string, number> = {};
  for (const [key, v] of Object.entries(raw.p ?? {}).slice(0, 12)) if (/^\w{1,24}$/.test(key) && typeof v === "number" && Number.isFinite(v)) p[key] = num(v, -5, 5);
  const k = typeof raw.k === "string" && /^[\w.~%-]{1,2048}$/.test(raw.k) ? raw.k : "";
  return JSON.stringify({ k, e, p });
}

// { s: 8 stations (egg or null), o: stations open, t: training weights, w: walk, pets: farm }
export function cleanBase(raw: any): string {
  if (!raw || typeof raw !== "object") return "";
  const s = Array.from({ length: 8 }, (_, i) => {
    const c = raw.s?.[i];
    if (!c || !eggIdOf(c.i)) return null;
    return { i: c.i, z: num(c.z, 0, 5, 1), f: num(c.f, 0, 1e14), u: num(c.u, 0, 1e14) };
  });
  const pets = (Array.isArray(raw.pets) ? raw.pets.slice(0, 8) : [])
    .filter((p: any) => p && known(petKind, p.id))
    .map((p: any) => ({ n: num(p.n, 0, 1e9), id: p.id, size: num(p.size, 0.1, 5, 1), stars: Math.floor(num(p.stars, 0, 10)) }));
  return JSON.stringify({ s, o: Math.floor(num(raw.o, 0, 8)), t: Math.floor(num(raw.t, 0, 1e6)), r: num(raw.r, 0, 1e12), pets });
}
