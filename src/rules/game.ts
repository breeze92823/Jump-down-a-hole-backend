// Copied from the game (src/hole/game.ts) by `npm run sync-rules`. Do not edit here.
import { AD_REWARD, CONTENT, DARE, DIVE, EGGS, FARM, LAYERS, PET_RULES, TOUGHNESS, WINS_SHOP, WORLDS } from './balance.js'
import type { Line } from './balance.js'
import { HELP_TEXT, RIG_HELP, challengesOf, discoveriesIn, eggId, eggKind, isEgg, isLevel, isPet, petKind, slotsOf } from './catalog.js'
import type { EggId, Feat, Help, PetId, Tally } from './catalog.js'
import { LINE_IDS, carryShare, divePay, dropPay, eggPrice, eggSize, eggTier, farmFactor, farmStore, hatchSlot, isFree, isWorldEnd, layerContent, layerEnd, lineCap, linePrice, missingFor, niceNumber, petRate, readiness, shownDepth, toughnessCap, toughnessGate, toughnessPrice, wayFrom, winsFor } from './economy.js'
import type { GateNeed, Levels } from './economy.js'
import { speedOf } from './fall.js'

// The whole game as rules: one save, and the commands that change it. Pure: no
// clock, DOM, network or chance of its own. The time comes with every command
// and the dice are in the save, so the player's browser and the server, given
// the same commands, always end with the same save. The server runs its own copy
// and has the last word (backend src/rooms/WorldRoom.ts).

export interface Egg {
  id: EggId
  size: number // 1 = 100%
}
export interface Pet {
  n: number // its own number
  id: PetId
  size: number
  stars: number // merged that often
}
export interface Incubation extends Egg {
  from: number // ms
  until: number
}
export interface Trip {
  n: number // the pet
  until: number // ms
  layer: number
}
// A jump under way. The long way down (economy.ts wayFrom) goes through several layers.
export interface Falling {
  layer: number // where the player is now
  to: number // the layer the jump is for
  passed: number // layers the shortcut drops past before this one; 0 after the first
  seed: number
  at: number // ms, when this layer began
  boss: boolean // waits in `to`
  egg: Egg | null // carried down from a layer above
}
export interface Save {
  v: 1
  seq: number // commands done so far; a repeated one is recognised by it
  rng: number
  at: number // ms, time of the last command
  money: number
  wins: number
  toughness: number // training weights bought
  hp: number // trained max health
  lines: Levels
  layer: number // deepest layer open
  start: number // the layer chosen to jump for
  best: number // m
  reach: number[] // best share of each layer
  clears: number[] // times each layer's end was reached
  challenges: number[][]
  dives: number
  tries: number // knock-outs in a row
  bosses: number // worlds whose boss is beaten
  bossTries: number
  dares: number // layers with a Daredevil badge, one bit each
  found: string[]
  tools: number // worlds whose tool is owned, one bit each
  tool: number // in the hand, -1 = none
  shop: number // bits, WINS_SHOP
  bag: (Egg | null)[]
  stations: (Incubation | null)[]
  pets: Pet[]
  team: number[] // pet numbers
  trips: Trip[]
  petCount: number
  dry: number // hatches since the rarest pet
  bank: number
  free: number // ms, when the free money can be taken again
  goal: number
  trained: number
  rep: number // ms of the last lift
  next: number // seed of the next shaft, so it can be built before the jump
  dive: Falling | null
  over: boolean // the ending was seen
  again: number // times the whole Hole was started anew
  guest: boolean // part of it was played without the server
}

export const BAG = 9
export const STATION_COUNT = 8
export const PET_ROOM = 48
const WEIGHT_AHEAD = 2 // levels of health to train before the first weight is bought
const REP_MS = 480 // no one lifts faster
const FREE_MS = 10 * 60_000
const TRIP_MS = 30 * 60_000
const AWAY_MS = 90_000 // without a word for this long = away: pets earn at the offline rate

export type Goal = 'first-dive' | 'train' | 'buy' | 'train-more' | 'dive-deeper' | 'free'
export const GOALS: Goal[] = ['first-dive', 'train', 'buy', 'train-more', 'dive-deeper', 'free']
export const TRAIN_GOAL: Partial<Record<Goal, number>> = { train: 8, 'train-more': 6 }

export type Command =
  | { do: 'tick' }
  | { do: 'start'; layer: number }
  | { do: 'dive'; boss?: boolean }
  | ({ do: 'leg' } & DiveReport) // through a layer's bottom, and on into the next
  | ({ do: 'end' } & DiveReport)
  | { do: 'rep' }
  | { do: 'weight' }
  | { do: 'line'; id: Line }
  | { do: 'place'; slot: number; station: number }
  | { do: 'hatch'; station: number }
  | { do: 'collect' }
  | { do: 'free' }
  | { do: 'bonus'; crate?: boolean } // a rewarded ad was watched; the server only takes it after verifying one
  | { do: 'egg' }
  | { do: 'item'; i: number }
  | { do: 'tool'; world: number } // buys it, or takes it in the hand
  | { do: 'merge'; id: PetId; stars: number }
  | { do: 'team'; n: number } // in or out
  | { do: 'send'; n: number }
  | { do: 'back'; n: number }
  | { do: 'again' }

export interface DiveReport {
  fallen: number // m of real shaft
  points: number // combo points
  tally: Record<Tally | 'stomp', number>
  out: boolean // knocked out
  egg: number // which of this layer's eggs came along, -1 = none (or still the one from above)
  found: string[]
  hits: number // on the boss
}
export interface DiveOutcome {
  layer: number
  boss: boolean
  depth: number
  money: number
  wins: number
  out: boolean
  cleared: boolean
  best: boolean
  egg: Egg | null
  lost: Egg | null
  full: boolean // no room in the bag
  found: string[] // new ones
  challenges: number[] // finished by this dive
  beaten: boolean // the boss
  hits: number // on the boss
  dare: boolean // a new Daredevil badge
}

export type GameEvent =
  | { type: 'bag' }
  | { type: 'money' }
  | { type: 'rep'; hp: number }
  | { type: 'weight' }
  | { type: 'line'; id: Line }
  | { type: 'goal' }
  | { type: 'leg'; result: DiveOutcome }
  | { type: 'dive'; result: DiveOutcome }
  | { type: 'opened'; layer: number }
  | { type: 'placed'; station: number; egg: Egg }
  | { type: 'hatched'; station: number; egg: Egg; pet: Pet; isNew: boolean }
  | { type: 'pets' }
  | { type: 'left'; pet: Pet; gift: number }
  | { type: 'merged'; pet: Pet }
  | { type: 'collected'; amount: number }
  | { type: 'free'; amount: number }
  | { type: 'item'; i: number }
  | { type: 'tool'; world: number; bought: boolean }
  | { type: 'trip'; n: number; egg: Egg | null }
  | { type: 'start' }
  | { type: 'ending' }
  | { type: 'loaded' }

// --- Small rules everybody may ask -----------------------------------------------------
export const ITEM = Object.fromEntries(WINS_SHOP.map((it, i) => [it.name, i]))
const has = (bits: number, i: number): boolean => ((bits >>> i) & 1) === 1
export const owns = (s: Save, name: string): boolean => WINS_SHOP.some((it, i) => it.name.startsWith(name) && has(s.shop, i))
const ownedCount = (s: Save, start: string): number => WINS_SHOP.reduce((n, it, i) => n + (it.name.startsWith(start) && has(s.shop, i) ? 1 : 0), 0)
export const ownsTool = (s: Save, world: number): boolean => has(s.tools, world)
export const stationsOpen = (s: Save): number => 2 + ownedCount(s, 'Hatching station')
export const teamSlots = (s: Save): number => Math.min(PET_RULES.maxSlots, PET_RULES.startSlots + ownedCount(s, 'Pet slot'))
export const tripSlots = (s: Save): number => 1 + ownedCount(s, 'Expedition slot')

export const hpCap = (toughness: number): number => Math.round(TOUGHNESS.startHp * TOUGHNESS.hpPerLevel ** (toughness + WEIGHT_AHEAD))
const layerOfLevel = (toughness: number): number => {
  let layer = 0
  while (layer < LAYERS.length - 1 && toughness > toughnessGate(layer)) layer++
  return layer
}
const lifts = Array.from(LAYERS, (_, i) => Math.min(36, Math.max(7, Math.round(layerContent(i).trainSeconds / 1.1))))
// Health per lift with this weight.
export const repHp = (toughness: number): number => Math.max(1, Math.round((hpCap(toughness) - hpCap(toughness - 1)) / lifts[layerOfLevel(toughness)]))
export const weightLbs = (toughness: number): number => (toughness < 20 ? 10 + toughness * 5 : niceNumber(110 * 1.022 ** (toughness - 20)))

// How well someone with this much health stands up to a layer: 1 = a newcomer in the
// first one, 2.2 = trained all it asks for. The deeper ones are longer, with more
// landings, so they start higher. Damage is divided by it. Checked by the test bot
// (sim/browser/bot.js survey): about half way on arriving, the bottom when trained.
export function guard(layer: number, hp: number): number {
  const levels = Math.log(hp / TOUGHNESS.startHp) / Math.log(TOUGHNESS.hpPerLevel)
  const before = layer ? toughnessGate(layer - 1) : 0
  return Math.max(0.35, (layer >= 8 ? 1.5 : layer ? 1.15 : 1) + ((layer ? 1.7 : 1.2) * (levels - before)) / (LAYERS[layer].toughness + WEIGHT_AHEAD))
}

export const isReady = (s: Save, layer: number): boolean => readiness(layer, s.toughness) >= 1
// How tired the boss is, 0..4.
export const bossTired = (s: Save): number => (isReady(s, s.layer) ? Math.min(CONTENT.bossTries - 1, s.bossTries) : 0)

// Share of all damage that failed tries take away on the next dive. Only for those who
// have the weights: going deeper without them is a matter of skill, not of patience.
export function gritOf(s: Save, layer: number, boss = false): number {
  const most = DIVE.gritTries - 1
  if (isFree(layer) && !s.clears[layer]) return Math.min(s.dives, most) * DIVE.firstGrit
  if (!isReady(s, layer)) return 0
  if (boss) return Math.min(s.bossTries, most) * DIVE.gritPerTry * 2
  return Math.min(s.tries, most) * DIVE.gritPerTry
}

export const petIncome = (p: Pet): number => petRate(petKind(p.id).layer, petKind(p.id).slot, p.size) * (1 + 0.25 * p.stars)
// What it pays its owner: pets from deeper than the weights are good for hold some back.
// Starting anew keeps the pets and all they earn.
export const petPays = (s: Save, p: Pet): number => petIncome(p) * (s.again ? 1 : carryShare(petKind(p.id).layer, s.toughness) ** FARM.carry)
export const farmPets = (s: Save): Pet[] => s.pets.filter((p) => !s.trips.some((t) => t.n === p.n)).sort((a, b) => petPays(s, b) - petPays(s, a) || a.n - b.n).slice(0, FARM.pets)
export const farmRate = (s: Save): number => farmPets(s).reduce((n, p) => n + petPays(s, p), 0) * farmFactor(s.lines.farm)
export function bankAt(s: Save, at: number): number {
  const rate = farmRate(s)
  const store = farmStore(rate)
  if (s.bank >= store) return s.bank
  const gone = Math.max(0, at - s.at)
  const seconds = (gone > AWAY_MS ? gone * FARM.offlineRate : gone) / 1000
  return Math.min(store, s.bank + rate * seconds)
}
export const freeMoney = (s: Save): number => niceNumber(LAYERS[s.layer].income * 0.6 * carryShare(s.layer, s.toughness))
export const teamHelp = (s: Save, help: Help): number => {
  let sum = 0
  for (const n of s.team) {
    const p = s.pets.find((q) => q.n === n)
    if (p && RIG_HELP[petKind(p.id).rig] === help) sum += helpOf(s, p)
  }
  return sum
}
export const helpOf = (s: Save, p: Pet): number => 0.012 * (petKind(p.id).slot + 1) * (1 + 0.35 * p.stars) * (1 + 0.04 * s.lines.petPower)
export const helpText = (s: Save, p: Pet): string => `+${(helpOf(s, p) * 100).toFixed(1)}% ${HELP_TEXT[RIG_HELP[petKind(p.id).rig]]}`
export const lootFactor = (s: Save): number => (1 + teamHelp(s, 'coins')) * (1 + 0.25 * s.again)

export const challengeDone = (s: Save, layer: number, i: number): boolean => (s.challenges[layer]?.[i] ?? 0) >= challengesOf(layer)[i].goal
export const challengesDone = (s: Save, layer: number): number => challengesOf(layer).reduce((n, _, i) => n + (challengeDone(s, layer, i) ? 1 : 0), 0)
export const missing = (s: Save): GateNeed[] => missingFor(s.layer, { checkpoint: s.clears[s.layer] > 0, bossBeaten: s.bosses >= LAYERS[s.layer].world })
// The boss of the world waits once its last layer's bottom was reached.
export const bossWaits = (s: Save): boolean => {
  const need = missing(s)
  return need.length === 1 && need[0] === 'boss'
}
export const masteryOf = (s: Save, layer: number): number => Math.min(CONTENT.masteryLevels, Math.max(0, Math.floor((s.clears[layer] - 1) / 2)))
export const finished = (s: Save): boolean => s.bosses >= WORLDS.length
export const itemOnSale = (s: Save, i: number): boolean => !has(s.shop, i) && s.layer + 1 >= WINS_SHOP[i].fromLayer
// On sale from the second layer of its world on.
export const toolOnSale = (s: Save, world: number): boolean => s.layer >= world * 4 + 1

export function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface WildSeed {
  slot: number // section of the shaft it lies in
  tier: number
  size: number
}
// The eggs that lie in a shaft. Same seed, same eggs, for the player and the server.
export function wildEggs(layer: number, seed: number): WildSeed[] {
  const rand = mulberry(seed ^ 0x5eed)
  const slots = slotsOf(layer)
  const every = layer ? 0.45 : 0.8 // long shafts hold enough as it is
  const out: WildSeed[] = []
  for (let slot = 0; slot < slots; slot++) {
    const n = isLevel(layer, slot) ? 2 : slot === 0 || rand() < every ? 1 : 0
    const reach = (slot + 0.5) / slots
    for (let i = 0; i < n; i++) out.push({ slot, tier: eggTier(reach, rand()), size: eggSize(reach, rand()) })
  }
  return out
}

export function newSave(at: number, seed: number): Save {
  return {
    v: 1, seq: 0, rng: seed >>> 0, at, money: 0, wins: 0, toughness: 0, hp: TOUGHNESS.startHp, lines: Object.fromEntries(LINE_IDS.map((id) => [id, 0])) as Levels,
    layer: 0, start: 0, best: 0, reach: LAYERS.map(() => 0), clears: LAYERS.map(() => 0), challenges: LAYERS.map(() => []), dives: 0, tries: 0, bosses: 0, bossTries: 0, dares: 0, found: [],
    tools: 0, tool: -1, shop: 0, bag: Array.from({ length: BAG }, () => null), stations: Array.from({ length: STATION_COUNT }, () => null), pets: [], team: [], trips: [], petCount: 0, dry: 0,
    bank: 0, free: at, goal: 0, trained: 0, rep: 0, next: seed % 2 ** 31, dive: null, over: false, again: 0, guest: false,
  }
}

// --- The game ------------------------------------------------------------------------------
export class Game {
  private listeners: ((e: GameEvent) => void)[] = []
  private queue: GameEvent[] = []
  constructor(public save: Save) {}

  on(fn: (e: GameEvent) => void): void {
    this.listeners.push(fn)
  }
  private emit(e: GameEvent): void {
    this.queue.push(e)
  }
  replace(save: Save): void {
    this.save = save
    this.tell({ type: 'loaded' })
  }
  private tell(e: GameEvent): void {
    for (const fn of this.listeners) fn(e)
  }

  private roll(): number {
    const s = this.save
    s.rng = (s.rng + 0x6d2b79f5) >>> 0
    let t = s.rng
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  // Does one command. null = done, otherwise why not, and nothing has changed.
  run(c: Command, at: number): string | null {
    const s = this.save
    at = Math.max(s.at, Math.floor(at))
    this.queue.length = 0
    const no = this.act(c, at)
    if (no) return no
    s.seq++
    this.advance()
    // Listeners may start the next command, so they hear about this one last.
    for (const e of this.queue.splice(0)) this.tell(e)
    return null
  }

  private act(c: Command, at: number): string | null {
    const s = this.save
    // Everything that costs something checks first and changes after.
    const settle = (): void => {
      s.bank = bankAt(s, at)
      s.at = at
    }
    const pay = (price: number): void => {
      settle()
      s.money -= price
    }
    switch (c.do) {
      case 'tick':
        settle()
        return null
      case 'start':
        if (!whole(c.layer, 0, s.layer)) return 'locked'
        settle()
        s.start = c.layer
        this.emit({ type: 'start' })
        return null
      case 'dive': {
        const boss = c.boss === true
        if (boss && (!bossWaits(s) || s.start !== s.layer)) return 'locked'
        settle()
        const from = wayFrom(s.start, s.toughness)
        s.dive = { layer: from, to: s.start, passed: from, seed: s.next, at, boss, egg: null }
        s.next = Math.floor(this.roll() * 2 ** 31)
        return null
      }
      case 'leg': {
        if (!s.dive || s.dive.layer >= s.dive.to) return 'no-dive'
        const bad = this.checkDive(c, at)
        if (bad) return bad
        if (c.out === true || c.fallen < LAYERS[s.dive.layer].shaft) return 'not-there'
        settle()
        this.passLayer(c, at)
        return null
      }
      case 'end': {
        if (!s.dive) return 'no-dive'
        const bad = this.checkDive(c, at)
        if (bad) return bad
        settle()
        this.endDive(c)
        return null
      }
      case 'rep': {
        if (at - s.rep < REP_MS) return 'too-fast'
        settle()
        s.rep = at
        const hp = Math.max(0, Math.min(repHp(s.toughness), hpCap(s.toughness) - s.hp))
        s.hp += hp
        const goal = GOALS[s.goal]
        const target = TRAIN_GOAL[goal]
        if (target) {
          s.trained = Math.min(target, s.trained + 1)
          if (s.trained >= target || hp === 0) this.goal(goal)
        }
        this.emit({ type: 'rep', hp })
        return null
      }
      case 'weight': {
        if (s.toughness >= toughnessCap(s.layer)) return 'max'
        const price = toughnessPrice(s.toughness)
        if (s.money < price) return 'poor'
        pay(price)
        s.toughness++
        this.goal('buy')
        this.emit({ type: 'weight' })
        return null
      }
      case 'line': {
        if (!LINE_IDS.includes(c.id)) return 'unknown'
        if (s.lines[c.id] >= lineCap(c.id, s.layer)) return 'max'
        const price = linePrice(c.id, s.lines[c.id])
        if (s.money < price) return 'poor'
        pay(price)
        s.lines[c.id]++
        this.emit({ type: 'line', id: c.id })
        return null
      }
      case 'place': {
        if (!whole(c.slot, 0, BAG - 1) || !whole(c.station, 0, stationsOpen(s) - 1)) return 'locked'
        const egg = s.bag[c.slot]
        if (!egg) return 'no-egg'
        if (s.stations[c.station]) return 'busy'
        settle()
        s.bag[c.slot] = null
        const ms = eggKind(egg.id).seconds * (owns(s, 'Quick Hatch') ? 0.75 : 1) * 1000
        s.stations[c.station] = { ...egg, from: at, until: at + ms }
        this.emit({ type: 'placed', station: c.station, egg })
        this.emit({ type: 'bag' })
        return null
      }
      case 'hatch': {
        const inc = whole(c.station, 0, STATION_COUNT - 1) ? s.stations[c.station] : null
        if (!inc) return 'no-egg'
        if (at < inc.until) return 'too-early'
        settle()
        s.stations[c.station] = null
        this.hatch(c.station, inc)
        return null
      }
      case 'collect': {
        settle()
        const amount = Math.floor(s.bank)
        if (amount < 1) return null
        s.bank -= amount
        s.money += amount
        this.emit({ type: 'collected', amount })
        return null
      }
      case 'free': {
        if (at < s.free) return 'too-early'
        settle()
        const amount = freeMoney(s)
        s.free = at + FREE_MS
        s.money += amount
        this.emit({ type: 'free', amount })
        return null
      }
      case 'bonus': {
        const amount = freeMoney(s) * (c.crate ? AD_REWARD.crate : AD_REWARD.video)
        s.money += amount
        this.emit({ type: 'free', amount })
        return null
      }
      case 'egg': {
        const price = eggPrice(s.layer)
        if (s.money < price) return 'poor'
        const slot = s.bag.indexOf(null)
        if (slot < 0) return 'full'
        pay(price)
        s.bag[slot] = { id: eggId(s.layer, 0), size: 1 }
        this.emit({ type: 'bag' })
        this.emit({ type: 'money' })
        return null
      }
      case 'item': {
        if (!whole(c.i, 0, WINS_SHOP.length - 1)) return 'unknown'
        if (has(s.shop, c.i)) return 'max'
        if (!itemOnSale(s, c.i)) return 'locked'
        if (s.wins < WINS_SHOP[c.i].wins) return 'poor'
        settle()
        s.wins -= WINS_SHOP[c.i].wins
        s.shop |= 1 << c.i
        this.emit({ type: 'item', i: c.i })
        return null
      }
      case 'tool': {
        if (!whole(c.world, 0, WORLDS.length - 1)) return 'unknown'
        const bought = !ownsTool(s, c.world)
        if (bought) {
          if (!toolOnSale(s, c.world)) return 'locked'
          if (s.wins < WORLDS[c.world].tool.wins) return 'poor'
          s.wins -= WORLDS[c.world].tool.wins
          s.tools |= 1 << c.world
        }
        settle()
        s.tool = c.world
        this.emit({ type: 'tool', world: c.world, bought })
        return null
      }
      case 'merge': {
        if (!whole(c.stars, 0, PET_RULES.evolutions - 1)) return 'max'
        const same = s.pets.filter((p) => p.id === c.id && p.stars === c.stars && !s.trips.some((t) => t.n === p.n)).sort((a, b) => b.size - a.size || a.n - b.n)
        if (same.length < PET_RULES.mergeCount) return 'too-few'
        settle()
        const [keep, ...rest] = same.slice(0, PET_RULES.mergeCount)
        const gone = new Set(rest.map((p) => p.n))
        s.pets = s.pets.filter((p) => !gone.has(p.n))
        s.team = s.team.filter((n) => !gone.has(n))
        const pet = s.pets.find((p) => p.n === keep.n)!
        pet.stars++
        this.emit({ type: 'merged', pet })
        this.emit({ type: 'pets' })
        return null
      }
      case 'team': {
        if (!s.pets.some((p) => p.n === c.n)) return 'unknown'
        const i = s.team.indexOf(c.n)
        if (i < 0 && s.team.length >= teamSlots(s)) return 'full'
        settle()
        if (i < 0) s.team.push(c.n)
        else s.team.splice(i, 1)
        this.emit({ type: 'pets' })
        return null
      }
      case 'send': {
        if (!s.pets.some((p) => p.n === c.n) || s.trips.some((t) => t.n === c.n)) return 'unknown'
        if (s.trips.length >= tripSlots(s)) return 'full'
        settle()
        s.trips.push({ n: c.n, until: at + TRIP_MS, layer: s.layer })
        this.emit({ type: 'pets' })
        return null
      }
      case 'back': {
        const i = s.trips.findIndex((t) => t.n === c.n)
        if (i < 0) return 'unknown'
        if (at < s.trips[i].until) return 'too-early'
        const slot = s.bag.indexOf(null)
        if (slot < 0) return 'full'
        settle()
        const [trip] = s.trips.splice(i, 1)
        const pet = s.pets.find((p) => p.n === trip.n)
        const reach = Math.min(1, 0.25 + (pet ? petKind(pet.id).slot * 0.15 + pet.stars * 0.1 : 0) + this.roll() * 0.3)
        const egg: Egg = { id: eggId(trip.layer, eggTier(reach, this.roll())), size: eggSize(reach, this.roll()) }
        s.bag[slot] = egg
        this.emit({ type: 'trip', n: trip.n, egg })
        this.emit({ type: 'bag' })
        this.emit({ type: 'pets' })
        return null
      }
      case 'again': {
        if (!finished(s)) return 'locked'
        const fresh = newSave(at, s.rng)
        const keep = { seq: s.seq, wins: s.wins, dares: s.dares, found: s.found, tools: s.tools, tool: s.tool, shop: s.shop, bag: s.bag, stations: s.stations, pets: s.pets, team: s.team, trips: s.trips, petCount: s.petCount, best: s.best, over: true, again: s.again + 1, guest: s.guest, goal: GOALS.length - 1, dives: s.dives }
        Object.assign(s, fresh, keep)
        this.emit({ type: 'loaded' })
        return null
      }
      default:
        return 'unknown'
    }
  }

  // --- Dives ----------------------------------------------------------------------------
  // What cannot have happened. Generous: it stops made-up numbers, not good players.
  private checkDive(c: DiveReport, at: number): string | null {
    const { layer, to, at: began } = this.save.dive!
    const boss = this.save.dive!.boss && layer === to
    const { shaft } = LAYERS[layer]
    const seconds = (at - began) / 1000 + 1
    if (!real(c.fallen, 0, shaft + 1) || c.fallen > seconds * 48 * speedOf(layer) + 25) return 'too-deep'
    if (!real(c.points, 0, 400 + seconds * 60)) return 'too-good'
    const t = c.tally
    if (!t || typeof t !== 'object') return 'bad'
    const most: Record<keyof DiveReport['tally'], number> = { smash: 20 + seconds * 5, coins: 60 + seconds * 25, near: 10 + seconds * 3, perfect: 3 + seconds, combo: 40 + seconds * 8, ring: 8 + seconds * 2, stomp: 8 + seconds * 2 }
    for (const k of Object.keys(most) as (keyof typeof most)[]) if (!whole(t[k], 0, Math.floor(most[k]))) return 'too-good'
    if (!Array.isArray(c.found) || c.found.length > 20) return 'bad'
    for (const id of c.found) if (!isDiscovery(id, layer)) return 'bad'
    if (!whole(c.egg, -1, 500)) return 'bad'
    if (c.egg >= 0) {
      const egg = wildEggs(layer, this.save.dive!.seed)[c.egg]
      if (!egg || egg.slot * 40 > c.fallen + 12) return 'bad-egg'
    }
    if (!whole(c.hits, 0, CONTENT.bossPhases) || (c.hits && !boss)) return 'bad'
    // A won boss fight takes its time.
    if (c.hits >= CONTENT.bossPhases && seconds < 15) return 'too-good'
    return null
  }

  // One layer of the long way is behind the player: it pays at once, the fall goes on.
  private passLayer(c: DiveReport, at: number): void {
    const s = this.save
    const d = s.dive!
    const result = this.settleLayer(c)
    s.dive = { ...d, layer: d.layer + 1, passed: 0, seed: Math.floor(this.roll() * 2 ** 31), at, egg: result.egg }
    this.emit({ type: 'leg', result: { ...result, egg: null } })
  }

  private endDive(c: DiveReport): void {
    const s = this.save
    const result = this.settleLayer(c)
    s.dive = null
    if (result.egg) {
      if (result.out) {
        result.lost = result.egg
        result.egg = null
      } else {
        const slot = s.bag.indexOf(null)
        if (slot < 0) result.full = true
        else s.bag[slot] = result.egg
      }
    }
    s.dives++
    s.tries = result.out && !result.best ? s.tries + 1 : 0
    this.emit({ type: 'dive', result })
    if (result.egg && !result.full) this.emit({ type: 'bag' })
    this.goal('first-dive')
    if (result.best) this.goal('dive-deeper')
  }

  // What the layer the player is in was worth. `egg` = the one carried now, wherever it is from.
  private settleLayer(c: DiveReport): DiveOutcome {
    const s = this.save
    const { layer, to, seed, passed } = s.dive!
    const boss = s.dive!.boss && layer === to
    const { shaft, world } = LAYERS[layer]
    const reach = Math.min(1, c.fallen / shaft)
    const out = c.out === true
    const cleared = reach >= 1 && !out && !boss
    const depth = Math.floor(shownDepth(layer, c.fallen))
    const best = depth > s.best
    const beaten = boss && c.hits >= CONTENT.bossPhases && s.bosses < world
    const bounty = bountyOf(seed)
    const kind = boss ? 'boss' : 'push'
    const combo = Math.min(1, c.points / (parOf(layer) * Math.max(0.15, reach)))
    const paid = divePay(layer, s.lines, { kind, reach: boss ? Math.max(reach, c.hits / CONTENT.bossPhases) : reach, combo, knockedOut: out, bounty: c.tally[bounty.id] >= bounty.goal })
    const money = Math.round(paid * lootFactor(s) * carryShare(layer, s.toughness) * dropPay(layer, passed))
    let wins = 0

    if (!boss) {
      const steps = Math.floor(reach * 10) - Math.floor(s.reach[layer] * 10)
      if (steps > 0) wins += steps * winsFor(layer, 'record')
      s.reach[layer] = Math.max(s.reach[layer], reach)
    }
    wins += Math.min(4, c.tally.perfect) * winsFor(layer, 'perfect')
    // Challenges of the layer, over all dives into it.
    const done: number[] = []
    const row = s.challenges[layer]
    const feats: Record<Feat, number> = { ...c.tally, home: c.egg >= 0 && !out ? 1 : 0 }
    challengesOf(layer).forEach((ch, i) => {
      const before = row[i] ?? 0
      if (before >= ch.goal) {
        row[i] = before
        return
      }
      row[i] = Math.min(ch.goal, ch.best ? Math.max(before, feats[ch.what]) : before + feats[ch.what])
      if (row[i] < ch.goal) return
      done.push(i)
      wins += winsFor(layer, 'challenge')
    })
    const dare = cleared && !s.clears[layer] && !has(s.dares, layer) && readiness(layer, s.toughness) < DARE.badge
    if (dare) {
      s.dares |= 1 << layer
      wins += winsFor(layer, 'dare')
    }
    if (cleared) {
      const before = masteryOf(s, layer)
      s.clears[layer]++
      if (masteryOf(s, layer) > before) wins += winsFor(layer, 'mastery')
    }
    const found = c.found.filter((id, i) => !s.found.includes(id) && c.found.indexOf(id) === i)
    if (found.length) wins += found.length * winsFor(layer, 'hunt')
    s.found.push(...found)

    if (boss) {
      s.bossTries = beaten ? 0 : s.bossTries + 1
      if (beaten) {
        s.bosses = world
        wins += winsFor(layer, 'boss')
        this.addPet({ n: 0, id: `b${world - 1}`, size: 1.2, stars: 0 })
      }
    }
    // Someone hides at the end of every world until its book is full.
    if (found.length && isWorldEnd(layer) && allFound(s, world - 1) && !s.pets.some((p) => p.id === `s${world - 1}`)) this.addPet({ n: 0, id: `s${world - 1}`, size: 1.2, stars: 0 })

    let egg = s.dive!.egg
    if (c.egg >= 0) {
      const w = wildEggs(layer, seed)[c.egg]
      egg = { id: eggId(layer, w.tier), size: w.size }
    }
    s.money += money
    s.wins += wins
    if (best) s.best = depth
    return { layer, boss, depth, money, wins, out, cleared, best, egg, lost: null, full: false, found, challenges: done, beaten, hits: c.hits, dare }
  }

  private goal(from: Goal): void {
    const s = this.save
    if (GOALS[s.goal] !== from) return
    s.goal++
    s.trained = 0
    this.emit({ type: 'goal' })
  }

  // Opens the next layer as soon as nothing is missing any more.
  private advance(): void {
    const s = this.save
    if (missing(s).length) return
    if (s.layer < LAYERS.length - 1) {
      s.layer++
      s.start = s.layer
      this.emit({ type: 'opened', layer: s.layer })
    } else if (!s.over) {
      s.over = true
      this.emit({ type: 'ending' })
    }
  }

  // --- Pets ----------------------------------------------------------------------------
  private hatch(station: number, inc: Incubation): void {
    const s = this.save
    const { layer, tier } = eggKind(inc.id)
    const luck = s.lines.luck + teamHelp(s, 'luck') * 10
    const slot = hatchSlot(this.roll(), s.dry, tier, luck)
    s.dry = slot === 3 ? 0 : Math.min(EGGS.pity, s.dry + 1)
    const id = `p${layer}-${slot}`
    const isNew = !s.pets.some((p) => p.id === id)
    const pet = this.addPet({ n: 0, id, size: inc.size, stars: 0 })
    this.emit({ type: 'hatched', station, egg: { id: inc.id, size: inc.size }, pet, isNew })
  }
  private addPet(pet: Pet): Pet {
    const s = this.save
    pet.n = ++s.petCount
    s.pets.push(pet)
    if (s.team.length < teamSlots(s)) s.team.push(pet.n)
    if (s.pets.length > PET_ROOM) {
      // No room: the weakest one that is not busy goes, and leaves a gift.
      const free = s.pets.filter((p) => p !== pet && !s.team.includes(p.n) && !s.trips.some((t) => t.n === p.n))
      const weak = free.reduce((a, b) => (petIncome(b) < petIncome(a) ? b : a), free[0])
      if (weak) {
        s.pets.splice(s.pets.indexOf(weak), 1)
        const gift = Math.max(1, Math.round(petIncome(weak) * FARM.giftSeconds))
        s.bank += gift
        this.emit({ type: 'left', pet: weak, gift })
      }
    }
    this.emit({ type: 'pets' })
    return pet
  }
}

const allFound = (s: Save, world: number): boolean => {
  for (let layer = world * 4; layer < world * 4 + 4; layer++) for (let i = 0; i < discoveriesIn(layer); i++) if (!s.found.includes(`${layer}.${i}`)) return false
  return true
}
export const secretPetReady = allFound

// --- Dive numbers shared with run.ts ---------------------------------------------------
export const BOUNTIES: { id: Tally; goal: number; text: string }[] = [
  { id: 'smash', goal: 12, text: 'Smash 12 things' },
  { id: 'coins', goal: 60, text: 'Collect 60 coins' },
  { id: 'near', goal: 8, text: '8 near misses' },
  { id: 'perfect', goal: 2, text: 'Land 2 PERFECTS' },
  { id: 'combo', goal: 15, text: 'Reach a 15 combo' },
  { id: 'ring', goal: 4, text: 'Fly through 4 rings' },
]
export const bountyOf = (seed: number): (typeof BOUNTIES)[number] => BOUNTIES[seed % BOUNTIES.length]
// Points of a well played full dive.
export const parOf = (layer: number): number => 280 * (LAYERS[layer].shaft / 500) ** 0.9

// --- Reading saves nobody should trust ----------------------------------------------------
const whole = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const real = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
const isDiscovery = (id: unknown, only?: number): id is string => {
  if (typeof id !== 'string') return false
  const m = /^(\d{1,2})\.(\d{1,2})$/.exec(id)
  if (!m) return false
  const layer = Number(m[1])
  return layer < LAYERS.length && (only === undefined || only === layer) && Number(m[2]) < discoveriesIn(layer)
}

// Takes what makes sense from any object; null when it is not a save at all.
export function readSave(data: any, at: number): Save | null {
  if (!data || typeof data !== 'object' || data.v !== 1) return null
  const s = newSave(at, 1)
  const num = (v: unknown, fallback: number, max: number, min = 0): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : fallback)
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])
  const size = (v: unknown): number => (real(v, 0.5, 2) ? v : 1)
  s.seq = num(data.seq, 0, 2 ** 50)
  s.rng = num(data.rng, 1, 2 ** 32 - 1)
  s.at = num(data.at, at, at)
  s.money = num(data.money, 0, 1e15)
  s.wins = real(data.wins, 0, 1e9) ? data.wins : 0
  s.layer = num(data.layer, 0, LAYERS.length - 1)
  s.start = num(data.start, s.layer, s.layer)
  s.toughness = num(data.toughness, 0, toughnessCap(s.layer))
  s.hp = num(data.hp, TOUGHNESS.startHp, hpCap(s.toughness), TOUGHNESS.startHp)
  for (const id of LINE_IDS) s.lines[id] = num(data.lines?.[id], 0, lineCap(id, s.layer))
  s.again = num(data.again, 0, 99)
  s.best = num(data.best, 0, s.again ? layerEnd(LAYERS.length - 1) : layerEnd(s.layer))
  LAYERS.forEach((_, i) => {
    const seen = i <= s.layer
    s.reach[i] = seen && real(data.reach?.[i], 0, 1) ? data.reach[i] : 0
    s.clears[i] = seen ? num(data.clears?.[i], 0, 1e6) : 0
    const goals = challengesOf(i)
    if (seen) s.challenges[i] = goals.map((g, k) => num(data.challenges?.[i]?.[k], 0, g.goal))
  })
  s.dives = num(data.dives, 0, 1e9)
  s.tries = num(data.tries, 0, 1e6)
  s.bosses = num(data.bosses, 0, Math.floor((s.layer + 1) / 4))
  s.bossTries = num(data.bossTries, 0, 1e6)
  s.dares = num(data.dares, 0, 2 ** LAYERS.length - 1)
  s.found = [...new Set(list(data.found).filter((id) => isDiscovery(id)))]
  s.tools = num(data.tools, 0, 2 ** WORLDS.length - 1)
  s.tool = num(data.tool, -1, WORLDS.length - 1, -1)
  if (s.tool >= 0 && !ownsTool(s, s.tool)) s.tool = -1
  s.shop = num(data.shop, 0, 2 ** WINS_SHOP.length - 1)
  const egg = (e: any): Egg | null => (e && isEgg(e.id) ? { id: e.id, size: size(e.size) } : null)
  s.bag = s.bag.map((_, i) => egg(data.bag?.[i]))
  s.stations = s.stations.map((_, i) => {
    const e = i < stationsOpen(s) ? egg(data.stations?.[i]) : null
    if (!e) return null
    const ms = eggKind(e.id).seconds * 1000
    const until = Math.min(at + ms, num(data.stations[i].until, at, 2 ** 52))
    return { ...e, from: until - ms, until }
  })
  const numbers = new Set<number>()
  for (const p of list(data.pets).slice(0, PET_ROOM + 1)) {
    if (!p || !isPet(p.id) || !whole(p.n, 1, 2 ** 40) || numbers.has(p.n)) continue
    numbers.add(p.n)
    s.pets.push({ n: p.n, id: p.id, size: size(p.size), stars: num(p.stars, 0, PET_RULES.evolutions) })
  }
  s.petCount = Math.max(num(data.petCount, 0, 2 ** 40), ...numbers, 0)
  s.team = [...new Set(list(data.team).filter((n) => numbers.has(n)))].slice(0, teamSlots(s))
  for (const t of list(data.trips).slice(0, tripSlots(s))) if (t && numbers.has(t.n) && !s.trips.some((x) => x.n === t.n)) s.trips.push({ n: t.n, until: num(t.until, at, at + TRIP_MS), layer: num(t.layer, 0, s.layer) })
  s.dry = num(data.dry, 0, EGGS.pity)
  s.bank = real(data.bank, 0, 1e15) ? data.bank : 0
  s.free = num(data.free, at, at + FREE_MS)
  s.goal = num(data.goal, 0, GOALS.length - 1)
  s.trained = num(data.trained, 0, 100)
  s.rep = num(data.rep, 0, at)
  s.next = num(data.next, 1, 2 ** 31)
  const d = data.dive
  if (d && whole(d.layer, 0, s.layer) && whole(d.seed, 0, 2 ** 31) && real(d.at, 0, at)) {
    // Jumps from before the way down was one fall have no `to`.
    const to = num(d.to, d.layer, s.layer, d.layer)
    s.dive = { layer: d.layer, to, passed: num(d.passed, 0, d.layer), seed: d.seed, at: d.at, boss: d.boss === true, egg: egg(d.egg) }
  }
  s.over = data.over === true && finished(s)
  s.guest = data.guest === true
  return s
}

// The two browser saves from before the server existed (hub.progress, hub.farm).
const OLD_EGGS: Record<string, EggId> = { forest: 'e0-0', amber: 'e0-1', heartwood: 'e0-2' }
const OLD_PETS: Record<string, PetId> = { mouse: 'p0-0', ant: 'p0-1', squirrel: 'p0-2', owl: 'p0-3' }
const OLD_FOUND = ['camp', 'mural', 'hoard', 'heart', 'beetle', 'moth', 'eyes']
export function fromOldSaves(progress: any, farm: any, at: number, seed: number): Save | null {
  if ((!progress || typeof progress !== 'object') && (!farm || typeof farm !== 'object')) return null
  const p = progress ?? {}
  const f = farm ?? {}
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])
  const best = real(p.best, 0, 1e9) ? Math.min(500, p.best) : 0
  const egg = (e: any): Egg | null => (e && OLD_EGGS[e.id] ? { id: OLD_EGGS[e.id], size: e.size } : null)
  // Whatever hatched back then is ready now; eggs on their way go back into the bag.
  const eggs = [...list(f.hotbar).map(egg), ...list(f.stations).map((i) => (i ? egg({ id: i.egg, size: i.size }) : null))].filter(Boolean)
  const s = readSave({
    ...newSave(at, seed),
    money: real(p.money, 0, 1e12) ? Math.min(p.money, 5000) : 0,
    toughness: p.weight,
    hp: p.maxHp,
    lines: p.lines,
    best,
    reach: [best / 500],
    clears: [p.cleared ? 1 : 0],
    dives: p.dives,
    tries: p.tries,
    goal: p.goal,
    found: list(p.found).map((id) => `0.${OLD_FOUND.indexOf(id)}`),
    bag: eggs.slice(0, BAG),
    pets: list(f.pets).filter((x) => x && OLD_PETS[x.id]).map((x, i) => ({ n: i + 1, id: OLD_PETS[x.id], size: x.size, stars: 0 })),
    team: [1, 2, 3],
    bank: real(f.bank, 0, 2000) ? f.bank : 0,
    guest: true,
  }, at)
  return s
}

// A short fingerprint: if the browser's and the server's differ, the server's save is sent.
export function sumOf(s: Save): string {
  return [s.seq, s.rng, s.money, s.wins, s.hp, s.toughness, s.layer, s.pets.length, Math.round(s.bank * 100)].join(':')
}
