// Copied from the game (src/hole/economy.ts) by `npm run sync-rules`. Do not edit here.
import { CONTENT, DARE, DIVE, EGGS, FARM, HOLE_END, LAYERS, LINES, SHARE, TOUGHNESS, WAY, WINS, WORLDS } from './balance.js'
import type { Line } from './balance.js'

// The rules behind balance.ts. Pure: no three.js, DOM, physics or clock, so the
// game, the simulation and later the server all run the same formulas.
// `layer` is always an index into LAYERS (0..23).

export const LINE_IDS = Object.keys(LINES) as Line[]
export type Levels = Record<Line, number>
export type DiveKind = keyof typeof DIVE.kind

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

// --- Depth ---------------------------------------------------------------------
export const layerEnd = (layer: number): number => LAYERS[layer + 1]?.from ?? HOLE_END
// HUD metres for a physical distance fallen below the layer's checkpoint.
export const shownDepth = (layer: number, fallen: number): number => {
  const { from, shaft } = LAYERS[layer]
  return from + (layerEnd(layer) - from) * clamp01(fallen / shaft)
}
export const isWorldEnd = (layer: number): boolean => LAYERS[layer + 1]?.world !== LAYERS[layer].world
export const isWorldStart = (layer: number): boolean => layer === 0 || isWorldEnd(layer - 1)

// --- Upgrades --------------------------------------------------------------------
// Total Strength + Armour levels recommended for reaching this layer's bottom.
export const toughnessGate = (layer: number): number => {
  let n = 0
  for (let i = 0; i <= layer; i++) n += LAYERS[i].toughness
  return n
}
// Two significant digits, so prices read well.
export function niceNumber(n: number): number {
  if (n < 100) return Math.max(1, Math.round(n / 5) * 5)
  const unit = 10 ** (Math.floor(Math.log10(n)) - 1)
  return Math.round(n / unit) * unit
}
// Price of the next Strength or Armour level for a player who owns `owned`.
export function toughnessPrice(owned: number): number {
  let layer = 0
  let index = owned
  while (layer < LAYERS.length - 1 && index >= LAYERS[layer].toughness) index -= LAYERS[layer++].toughness
  const { income, price, toughness } = LAYERS[layer]
  const [first, last] = TOUGHNESS.priceRamp
  return niceNumber(income * price * lerp(first, last, toughness > 1 ? clamp01(index / (toughness - 1)) : 0.5))
}
// Levels on sale while `layer` is the deepest one open.
export const toughnessCap = (layer: number): number => Math.min(toughnessGate(LAYERS.length - 1), toughnessGate(layer) + TOUGHNESS.ahead)
export const maxHp = (toughness: number): number => Math.round(TOUGHNESS.startHp * TOUGHNESS.hpPerLevel ** toughness)

// Levels of a line on sale once `layer` is open.
export const lineCap = (line: Line, layer: number): number => Math.max(0, layer + 2 - LINES[line].fromLayer)
export function linePrice(line: Line, owned: number): number {
  const layer = LAYERS[Math.min(LAYERS.length - 1, owned + LINES[line].fromLayer - 1)]
  return niceNumber(layer.income * layer.price * LINES[line].price)
}

// --- Income ------------------------------------------------------------------------
// 1 = every line at the level a player has when the layer opens.
export function incomeFactor(layer: number, levels: Levels): number {
  let f = 1
  for (const id of LINE_IDS) if (LINES[id].income) f *= (1 + LINES[id].income) ** (levels[id] - lineCap(id, layer - 1))
  return f
}
export interface DiveResult {
  kind: DiveKind
  reach: number // 0..1 of the shaft
  combo: number // 0..1, how well the combo was played
  knockedOut: boolean
  bounty?: boolean
}
export function divePay(layer: number, levels: Levels, dive: DiveResult): number {
  const loot = LAYERS[layer].income * incomeFactor(layer, levels) * DIVE.kind[dive.kind] * (DIVE.payFloor * clamp01(dive.reach / DIVE.floorAt) + (1 - DIVE.payFloor) * clamp01(dive.reach)) * (1 + DIVE.comboBonus * clamp01(dive.combo)) * (dive.bounty ? 1 + DIVE.bounty : 1)
  return Math.round(loot * (dive.knockedOut ? Math.max(0.4, DIVE.knockoutKeeps) : 1))
}

// Money per second of one pet: `slot` is its rarity slot in its layer, `size` its egg's.
export const petRate = (layer: number, slot: number, size: number): number => (LAYERS[layer].income / (LAYERS[layer].dive + DIVE.resultSeconds)) * FARM.earns[slot] * Math.max(1, FARM.early.times * FARM.early.fades ** layer) * size
export const farmFactor = (farmLevel: number): number => 1 + FARM.perLevel * farmLevel
// What the collector holds when full.
export const farmStore = (rate: number): number => rate * FARM.storeMinutes * 60

// --- Deeper than the weights are good for -----------------------------------------------
// How much of what a layer recommends is there: 1 = all of it, 0 = only what the layers
// above asked for, below 0 = not even that.
export const readiness = (layer: number, toughness: number): number =>
  isFree(layer) ? 1 : Math.min(1, (toughness - (layer ? toughnessGate(layer - 1) : 0)) / LAYERS[layer].toughness)
// Share of the shaft down to which resting heals and nothing hurts more than usual.
export function safeReach(layer: number, toughness: number): number {
  const ready = readiness(layer, toughness)
  if (ready >= 1) return Infinity
  return Math.max(DARE.least, ready > 0 ? DARE.safe + DARE.more * ready : DARE.safe * (1 + ready))
}
// 0 = as safe as anywhere .. 1 = deep down with none of the layer's weights (more without the last one's).
export const perilAt = (layer: number, toughness: number, reach: number): number => Math.sqrt(1 - readiness(layer, toughness)) * clamp01((reach - safeReach(layer, toughness)) / DARE.fade)
// x on all damage at `reach`.
export const strainAt = (layer: number, toughness: number, reach: number): number => 1 + DARE.strain * perilAt(layer, toughness, reach)
// x on the healing of a rest at `reach`.
export const restAt = (layer: number, toughness: number, reach: number): number => clamp01(1 - (reach - safeReach(layer, toughness)) / DARE.fade)
// Share of a layer's Money someone can carry. Whoever skips weights earns per minute what their
// own depth pays, or a little less: going ahead must not make the old weights cheap.
export function carryShare(layer: number, toughness: number): number {
  if (layer === 0 || isFree(layer - 1)) return 1
  let own = 0
  let index = toughness
  while (own < layer && index >= LAYERS[own].toughness) index -= LAYERS[own++].toughness
  if (own >= layer) return 1
  const { income, toughness: levels, dive } = LAYERS[own]
  const longer = (LAYERS[layer].dive + DIVE.resultSeconds) / (dive + DIVE.resultSeconds)
  return Math.min(1, (DARE.carry * longer * income * (LAYERS[own + 1].income / income) ** (index / levels)) / LAYERS[layer].income)
}

// --- The way down -------------------------------------------------------------------------
// The first layer that has to be fallen through in full on a jump for `layer`: the first one
// whose weights are missing, or `layer` itself. All above it are the shortcut.
export function wayFrom(layer: number, toughness: number): number {
  let missing = 0
  while (missing < layer && readiness(missing, toughness) >= 1) missing++
  let from = layer
  for (let seconds = 0; from > missing && (seconds += LAYERS[from - 1].dive) <= WAY.longest; ) from--
  return from
}
// How long the drop past `passed` layers takes.
export const dropSeconds = (passed: number): number => Math.min(WAY.most, passed * WAY.each)
// x on the pay of the layer after it: the drop pays by the second (WAY.pays), so
// falling past the old layers never slows a player down.
export const dropPay = (layer: number, passed: number): number => 1 + (WAY.pays * dropSeconds(passed)) / (LAYERS[layer].dive + DIVE.resultSeconds)

// --- Opening a layer -----------------------------------------------------------------
// Reaching the bottom is enough, everywhere. Only a world's boss has to be beaten on top.
export const isFree = (layer: number): boolean => layer < CONTENT.freeLayers
export interface GateState {
  checkpoint: boolean // reached the end of the current layer
  bossBeaten: boolean
}
export type GateNeed = 'checkpoint' | 'boss'
// What still keeps the layer after `layer` closed.
export function missingFor(layer: number, s: GateState): GateNeed[] {
  const need: GateNeed[] = []
  if (!s.checkpoint) need.push('checkpoint')
  if (isWorldEnd(layer) && !s.bossBeaten) need.push('boss')
  return need
}

// --- Content per layer ------------------------------------------------------------------
export interface LayerContent {
  hunts: number // boss sightings and tool trials
  explores: number // dives into the secret rooms
  eggs: number
  care: number // rounds of pet care
  trainSeconds: number // at the gym per toughness level
}
export const layerMinutes = (layer: number): number => (LAYERS[layer + 1]?.opensAt ?? 48 * 60) - LAYERS[layer].opensAt
// How much of each thing a layer holds, from SHARE and the layer's length.
export function layerContent(layer: number): LayerContent {
  const { dive, toughness, world } = LAYERS[layer]
  const seconds = layerMinutes(layer) * 60
  const run = dive * 0.9 + DIVE.resultSeconds
  const boss = isWorldEnd(layer) ? WORLDS[world - 1].boss.seconds * 2.7 : 0
  const pets = seconds * SHARE.pets
  const eggs = Math.max(1, Math.round((pets * 0.6) / EGGS.handleSeconds))
  return {
    hunts: Math.max(0, Math.round((seconds * SHARE.boss - boss) / run)),
    explores: Math.max(1, Math.round((seconds * SHARE.secrets) / run)),
    eggs,
    care: Math.max(0, Math.round((pets - eggs * EGGS.handleSeconds) / EGGS.careSeconds)),
    trainSeconds: Math.round((seconds * SHARE.gym * 0.8) / toughness),
  }
}

// --- Eggs ----------------------------------------------------------------------------
export const eggPrice = (layer: number): number => niceNumber(LAYERS[layer].income * EGGS.price)
// Which of the layer's three eggs lies at `reach` (0..1 of the shaft).
export function eggTier(reach: number, roll: number): number {
  for (let i = EGGS.from.length - 1; i > 0; i--) if (reach >= EGGS.from[i] && roll < EGGS.chance[i]) return i
  return 0
}
export const eggSize = (reach: number, roll: number): number => Math.round((EGGS.size.least + EGGS.size.spread * roll + EGGS.size.deep * clamp01(reach)) * 100) / 100
export function eggOdds(tier: number, luck: number): number[] {
  const odds = [...EGGS.odds[tier]]
  for (const i of [2, 3]) {
    const more = odds[i] * EGGS.luck * luck
    odds[i] += more
    odds[0] -= Math.min(more, odds[0])
  }
  return odds
}
// Rarity slot 0..3 for a roll of 0..1. `dry` = hatches in this layer since the rarest pet.
export function hatchSlot(roll: number, dry: number, tier: number, luck: number): number {
  if (dry >= EGGS.pity - 1) return 3
  const odds = eggOdds(tier, luck)
  let sum = 0
  for (let i = 0; i < 3; i++) if (roll < (sum += odds[i])) return i
  return 3
}

export const winsFor = (layer: number, what: keyof typeof WINS): number => WINS[what] * LAYERS[layer].world
