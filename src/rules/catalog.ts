// Copied from the game (src/hole/catalog.ts) by `npm run sync-rules`. Do not edit here.
import { CONTENT, LAYERS, WORLDS } from './balance.js'
import type { Rarity, Rig } from './balance.js'

// What there is to own and to do, worked out from balance.ts: eggs, pets,
// challenges, where a shaft's levels are. Pure; the server reads it too.

// --- Eggs: `e<layer>-<tier>` ------------------------------------------------------
export type EggId = string
export interface EggKind {
  id: EggId
  layer: number
  tier: number // 0..2, the deeper it lies the higher
  name: string
  rarity: Rarity
  seconds: number // to hatch
}
const EGG_RARITY: Rarity[] = ['Common', 'Rare', 'Epic']
// Three names per layer, simplest first.
const EGG_NAMES: [string, string, string][] = [
  ['Forest Egg', 'Amber Egg', 'Heartwood Egg'], ['Clay Egg', 'Lantern Egg', 'Burrow Crown Egg'], ['Spore Egg', 'Glowcap Egg', 'Truffle Egg'], ['Silk Egg', 'Dew Egg', 'Widow Egg'],
  ['Quartz Egg', 'Amethyst Egg', 'Prism Egg'], ['Pebble Egg', 'Coral Egg', 'Pearl Egg'], ['Snow Egg', 'Glacier Egg', 'Aurora Egg'], ['Bone Egg', 'Fossil Egg', 'Titan Egg'],
  ['Coal Egg', 'Cinder Egg', 'Ember Egg'], ['Basalt Egg', 'Magma Egg', 'Phoenix Egg'], ['Iron Egg', 'Obsidian Egg', 'Forge Egg'], ['Scale Egg', 'Drake Egg', 'Royal Dragon Egg'],
  ['Sandstone Egg', 'Jade Egg', 'Sun Idol Egg'], ['Copper Egg', 'Clockwork Egg', 'Master Gear Egg'], ['Wire Egg', 'Static Egg', 'Thunder Egg'], ['Glass Egg', 'Mirror Egg', 'Kaleido Egg'],
  ['Hull Egg', 'Plasma Egg', 'Captain\'s Egg'], ['Jelly Egg', 'Hive Egg', 'Brood Egg'], ['Pollen Egg', 'Bloom Egg', 'Jungle Heart Egg'], ['Stardust Egg', 'Comet Egg', 'Nebula Egg'],
  ['Pillow Egg', 'Lullaby Egg', 'Nightmare Egg'], ['Second Egg', 'Hourglass Egg', 'Eon Egg'], ['Shadow Egg', 'Eclipse Egg', 'Nothing Egg'], ['Pulse Egg', 'Origin Egg', 'The Last Egg'],
]
const EGG_SECONDS = [20, 30, 45]
export const EGG_KINDS: EggKind[] = LAYERS.flatMap((l, layer) => EGG_SECONDS.map((s, tier) => ({ id: `e${layer}-${tier}`, layer, tier, name: EGG_NAMES[layer][tier], rarity: EGG_RARITY[tier], seconds: Math.round(s * (1 + (l.world - 1) * 0.12)) })))
const eggById = new Map(EGG_KINDS.map((e) => [e.id, e]))
export const eggKind = (id: EggId): EggKind => eggById.get(id)!
export const isEgg = (id: unknown): id is EggId => typeof id === 'string' && eggById.has(id)
export const eggId = (layer: number, tier: number): EggId => `e${layer}-${tier}`

// --- Pets: `p<layer>-<slot>`, `b<world>` from bosses, `s<world>` from secrets ----------
export type PetId = string
export interface PetKind {
  id: PetId
  name: string
  rig: Rig
  rarity: Rarity
  layer: number // whose income it earns by
  slot: number // place among its layer's four, commonest first
}
export const PET_KINDS: PetKind[] = [
  ...LAYERS.flatMap((l, layer) => l.pets.map(([name, rig], slot) => ({ id: `p${layer}-${slot}`, name, rig, rarity: WORLDS[l.world - 1].petRarity[slot], layer, slot }))),
  ...WORLDS.flatMap((w, i) => [
    { id: `b${i}`, name: w.boss.pet[0], rig: w.boss.pet[1], rarity: 'Legendary' as Rarity, layer: i * 4 + 3, slot: 3 },
    { id: `s${i}`, name: w.secretPet[0], rig: w.secretPet[1], rarity: 'Secret' as Rarity, layer: i * 4 + 3, slot: 3 },
  ]),
]
const petById = new Map(PET_KINDS.map((p) => [p.id, p]))
export const petKind = (id: PetId): PetKind => petById.get(id)!
export const isPet = (id: unknown): id is PetId => typeof id === 'string' && petById.has(id)

// What a pet does on your team, by its kind of body.
export type Help = 'coins' | 'steer' | 'armour' | 'combo' | 'luck' | 'heal'
export const RIG_HELP: Record<Rig, Help> = { rodent: 'coins', insect: 'combo', spider: 'steer', bird: 'steer', fish: 'heal', blob: 'heal', beast: 'armour', serpent: 'combo', hopper: 'steer', dragon: 'coins', golem: 'armour', floater: 'luck' }
export const HELP_TEXT: Record<Help, string> = { coins: 'loot', steer: 'steering', armour: 'less damage', combo: 'combo time', luck: 'egg luck', heal: 'healing' }

// --- Where things are in a shaft -----------------------------------------------------
export const SECTION = 40 // m
export const slotsOf = (layer: number): number => Math.floor(LAYERS[layer].shaft / SECTION)
export const landmarkSlot = (layer: number): number => (layer ? Math.floor(slotsOf(layer) / 2) | 1 : 6)
// Nearly closed floors that have to be landed on.
export const isLevel = (layer: number, slot: number): boolean => (layer ? slot % 4 === 2 : slot === 2 || slot === 4 || slot === 8 || slot === 10)

// --- Discoveries: `<layer>.<n>` ---------------------------------------------------------
// 0-2 secret rooms, 3 landmark, 4 walker, 5 flyer, 6 the thing in the dark, 7... relics.
export const RELICS_FROM = 7
export const discoveriesIn = (layer: number): number => [7, 7, 7, 7, 10, 13][LAYERS[layer].world - 1]

// --- Challenges ----------------------------------------------------------------------------
export type Tally = 'smash' | 'coins' | 'near' | 'perfect' | 'combo' | 'ring'
export type Feat = Tally | 'home' | 'stomp'
export interface Challenge {
  what: Feat
  goal: number
  best: boolean // reached in one dive; otherwise added up over dives
  text: string
}
// What a decent dive brings: something in any dive, more in a long shaft (from the test bot's dives).
const usual = (what: Exclude<Feat, 'combo' | 'home'>, shaft: number): number => ({ smash: 5 + shaft / 300, coins: 50 + shaft / 22, near: 2.5 + shaft / 1100, perfect: 1 + shaft / 2000, ring: 2 + shaft / 1200, stomp: 1 + shaft / 1500 })[what]
const round = (n: number): number => (n < 12 ? Math.max(2, Math.round(n)) : Math.round(n / 5) * 5)
export function challengesOf(layer: number): Challenge[] {
  const { shaft, world } = LAYERS[layer]
  const dives = 2.6 / (layer ? 1 : CONTENT.firstLayerEase)
  const goal = (what: Exclude<Feat, 'combo' | 'home'>): number => round(usual(what, shaft) * dives)
  const eggs = layer ? 3 : 2
  const chain = 8 + world * 2 + (layer % 4)
  const all: Challenge[] = [
    { what: 'smash', goal: goal('smash'), best: false, text: `Smash ${goal('smash')} things` },
    { what: 'coins', goal: goal('coins'), best: false, text: `Collect ${goal('coins')} coins` },
    { what: 'home', goal: eggs, best: false, text: `Bring home ${eggs} eggs` },
    { what: 'combo', goal: chain, best: true, text: `Reach a ${chain} combo` },
    { what: 'ring', goal: goal('ring'), best: false, text: `Fly through ${goal('ring')} rings` },
    { what: 'perfect', goal: goal('perfect'), best: false, text: `Land ${goal('perfect')} PERFECTS` },
    { what: 'near', goal: goal('near'), best: false, text: `Get ${goal('near')} near misses` },
    { what: 'stomp', goal: goal('stomp'), best: false, text: `Stomp ${goal('stomp')} creatures` },
  ]
  // Five of the eight, another mix in every layer.
  return Array.from({ length: CONTENT.challenges }, (_, i) => all[(i * 3 + layer * 2) % 8])
}
