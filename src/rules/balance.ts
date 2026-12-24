// Copied from the game (src/hole/balance.ts) by `npm run sync-rules`. Do not edit here.
// Every balance number of the Hole. Data only: the formulas are in economy.ts,
// and `npm run sim` plays the whole game with these values and checks the
// pacing rules (docs/HOLE_SIMULATION.md). Change a number here, then run it.
//
// Prices are Money or Wins. Nothing may ever cost Gems, Robux or real money.

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic' | 'Secret'
export type Rig = 'rodent' | 'insect' | 'spider' | 'bird' | 'fish' | 'blob' | 'beast' | 'serpent' | 'hopper' | 'dragon' | 'golem' | 'floater'
export type Material = 'wood' | 'earth' | 'mushroom' | 'silk' | 'crystal' | 'coral' | 'ice' | 'bone' | 'coal' | 'basalt' | 'obsidian' | 'scale' | 'stone' | 'brass' | 'glass' | 'metal' | 'tissue' | 'spore' | 'neon' | 'dream' | 'time' | 'void' | 'heart'

export const HOLE_END = 1_000_000 // m, the final boss and the ending
export const TARGET_HOURS = { typical: 48, efficientMin: 40, casual: [55, 60] as [number, number] }

export interface Layer {
  name: string
  world: number // 1..6
  from: number // m shown on the HUD
  opensAt: number // active minutes when a typical player first gets here
  shaft: number // physical metres from this checkpoint to the next; HUD depth is scaled onto it
  dive: number // s, a full dive from checkpoint to checkpoint
  income: number // Money for one full, clean dive by a player with the expected upgrades
  toughness: number // Strength + Armour levels to buy here before the next layer opens
  price: number // price of one toughness level, in full dives (tuned by `npm run sim -- --tune`)
  mechanic: string
  material: Material
  pets: [name: string, rig: Rig][] // by rarity slot, WORLDS[].petRarity
}

const at = (h: number, m: number): number => h * 60 + m

export const LAYERS: Layer[] = [
  // World 1: The Living Earth
  { name: 'Root Hollow', world: 1, from: 0, opensAt: at(0, 0), shaft: 500, dive: 42, income: 130, toughness: 3, price: 0.59, mechanic: 'Breakable stumps', material: 'wood', pets: [['Root Mouse', 'rodent'], ['Twig Ant', 'insect'], ['Acorn Squirrel', 'rodent'], ['Moss Owl', 'bird']] },
  { name: 'Burrow City', world: 1, from: 500, opensAt: at(0, 5), shaft: 700, dive: 50, income: 220, toughness: 9, price: 2.65, mechanic: 'Side tunnels', material: 'earth', pets: [['Digger Mole', 'rodent'], ['Burrow Rabbit', 'hopper'], ['Lantern Badger', 'beast'], ['Mayor Hedgehog', 'rodent']] },
  { name: 'Mushroom Glow', world: 1, from: 1_500, opensAt: at(0, 40), shaft: 1_050, dive: 75, income: 370, toughness: 10, price: 3.07, mechanic: 'Bouncing', material: 'mushroom', pets: [['Cap Snail', 'blob'], ['Bounce Frog', 'hopper'], ['Glow Newt', 'serpent'], ['Truffle Boar', 'beast']] },
  { name: 'Spider Silk Chasm', world: 1, from: 3_000, opensAt: at(1, 30), shaft: 1_400, dive: 100, income: 630, toughness: 14, price: 2.82, mechanic: 'Sticky webs, slingshots', material: 'silk', pets: [['Silk Spider', 'spider'], ['Dust Moth', 'insect'], ['Web Weevil', 'insect'], ['Velvet Tarantula', 'spider']] },
  // World 2: The Hidden Deep
  { name: 'Crystal Caves', world: 2, from: 5_000, opensAt: at(3, 0), shaft: 1_700, dive: 120, income: 1_100, toughness: 9, price: 2.59, mechanic: 'Chain shattering', material: 'crystal', pets: [['Echo Bat', 'bird'], ['Crystal Crab', 'spider'], ['Geode Armadillo', 'golem'], ['Prism Stag', 'beast']] },
  { name: 'Sunken Sea', world: 2, from: 8_000, opensAt: at(4, 0), shaft: 1_850, dive: 130, income: 1_800, toughness: 10, price: 2.52, mechanic: 'Swimming, currents', material: 'coral', pets: [['Pink Axolotl', 'hopper'], ['Angler Fish', 'fish'], ['Lantern Jelly', 'floater'], ['Pearl Manta', 'fish']] },
  { name: 'Frozen Abyss', world: 2, from: 12_000, opensAt: at(5, 15), shaft: 2_000, dive: 140, income: 3_100, toughness: 10, price: 2.28, mechanic: 'Ice sliding, freezing', material: 'ice', pets: [['Slide Penguin', 'bird'], ['Ice Fox', 'beast'], ['Frost Walrus', 'blob'], ['Aurora Lynx', 'beast']] },
  { name: 'Fossil Graveyard', world: 2, from: 17_000, opensAt: at(6, 30), shaft: 2_100, dive: 150, income: 5_300, toughness: 11, price: 2.06, mechanic: 'Moving giant bones', material: 'bone', pets: [['Baby Raptor', 'dragon'], ['Bone Snake', 'serpent'], ['Amber Beetle', 'insect'], ['Tiny Mammoth', 'beast']] },
  // World 3: The Burning Core
  { name: 'Ember Tunnels', world: 3, from: 25_000, opensAt: at(8, 0), shaft: 2_250, dive: 160, income: 9_100, toughness: 11, price: 2.49, mechanic: 'Heat meter', material: 'coal', pets: [['Ash Rat', 'rodent'], ['Fire Salamander', 'serpent'], ['Cinder Wasp', 'insect'], ['Coal Bear', 'beast']] },
  { name: 'Magma Falls', world: 3, from: 35_000, opensAt: at(9, 30), shaft: 2_300, dive: 165, income: 15_000, toughness: 11, price: 2.51, mechanic: 'Updrafts, lava waves', material: 'basalt', pets: [['Magma Slug', 'blob'], ['Lava Golem', 'golem'], ['Lava Ray', 'fish'], ['Phoenix Chick', 'bird']] },
  { name: 'Obsidian Forge', world: 3, from: 47_000, opensAt: at(11, 15), shaft: 2_400, dive: 170, income: 26_000, toughness: 11, price: 2.41, mechanic: 'Crushing hammers', material: 'obsidian', pets: [['Forge Beetle', 'insect'], ['Iron Ram', 'beast'], ['Bellows Toad', 'hopper'], ['Anvil Rhino', 'golem']] },
  { name: 'Dragon Hollow', world: 3, from: 60_000, opensAt: at(13, 0), shaft: 2_450, dive: 175, income: 44_000, toughness: 12, price: 2.18, mechanic: 'Riding creatures', material: 'scale', pets: [['Drake Hatchling', 'dragon'], ['Baby Dragon', 'dragon'], ['Horned Basilisk', 'serpent'], ['Royal Wyvern', 'dragon']] },
  // World 4: The Lost Civilisation
  { name: 'Buried Temple', world: 4, from: 80_000, opensAt: at(15, 0), shaft: 2_500, dive: 180, income: 75_000, toughness: 12, price: 2.63, mechanic: 'Traps, rune doors', material: 'stone', pets: [['Gold Scarab', 'insect'], ['Stone Cat', 'golem'], ['Idol Monkey', 'beast'], ['Sun Cobra', 'serpent']] },
  { name: 'Clockwork City', world: 4, from: 105_000, opensAt: at(17, 0), shaft: 2_600, dive: 185, income: 130_000, toughness: 12, price: 2.57, mechanic: 'Gears, timed gates', material: 'brass', pets: [['Robot Spider', 'spider'], ['Clockwork Owl', 'bird'], ['Steam Pug', 'beast'], ['Brass Elephant', 'golem']] },
  { name: 'Storm Reactor', world: 4, from: 135_000, opensAt: at(19, 15), shaft: 2_650, dive: 190, income: 220_000, toughness: 12, price: 2.53, mechanic: 'Electric chains, magnets', material: 'metal', pets: [['Spark Ferret', 'rodent'], ['Volt Eel', 'serpent'], ['Coil Hedgehog', 'rodent'], ['Thunder Hawk', 'bird']] },
  { name: 'Mirror Labyrinth', world: 4, from: 170_000, opensAt: at(21, 30), shaft: 2_750, dive: 195, income: 370_000, toughness: 13, price: 2.31, mechanic: 'Portals, false paths', material: 'glass', pets: [['Glass Butterfly', 'insect'], ['Mirror Fox', 'beast'], ['Twin Chameleon', 'serpent'], ['Kaleido Peacock', 'bird']] },
  // World 5: The Alien Depths
  { name: 'Crashed Mothership', world: 5, from: 215_000, opensAt: at(24, 0), shaft: 2_800, dive: 200, income: 630_000, toughness: 13, price: 2.69, mechanic: 'Lasers, hacking switches', material: 'metal', pets: [['Alien Blob', 'blob'], ['Mini UFO', 'floater'], ['Repair Drone', 'floater'], ['Captain Tentacle', 'fish']] },
  { name: 'Alien Hive', world: 5, from: 270_000, opensAt: at(26, 30), shaft: 2_850, dive: 202, income: 1_100_000, toughness: 14, price: 2.6, mechanic: 'Changing gravity', material: 'tissue', pets: [['Hive Larva', 'blob'], ['Hover Squid', 'floater'], ['Acid Mantis', 'insect'], ['Brood Queen', 'spider']] },
  { name: 'Spore Jungle', world: 5, from: 335_000, opensAt: at(29, 15), shaft: 2_850, dive: 205, income: 1_800_000, toughness: 14, price: 2.57, mechanic: 'Living walls', material: 'spore', pets: [['Spore Monkey', 'beast'], ['Vine Serpent', 'serpent'], ['Pollen Toucan', 'bird'], ['Bloom Panther', 'beast']] },
  { name: 'Neon Nebula', world: 5, from: 410_000, opensAt: at(32, 0), shaft: 2_900, dive: 207, income: 3_100_000, toughness: 14, price: 2.55, mechanic: 'Orbiting islands', material: 'neon', pets: [['Star Jelly', 'floater'], ['Comet Hound', 'beast'], ['Orbit Turtle', 'golem'], ['Nebula Koi', 'fish']] },
  // World 6: Beyond Reality
  { name: 'Dream Rift', world: 6, from: 500_000, opensAt: at(35, 0), shaft: 2_950, dive: 210, income: 5_300_000, toughness: 15, price: 2.81, mechanic: 'Changing size', material: 'dream', pets: [['Dream Sheep', 'beast'], ['Pillow Bunny', 'hopper'], ['Lullaby Owl', 'bird'], ['Cloud Whale', 'fish']] },
  { name: 'Time Fracture', world: 6, from: 610_000, opensAt: at(38, 0), shaft: 2_950, dive: 212, income: 9_000_000, toughness: 15, price: 2.61, mechanic: 'Slowing, rewinding time', material: 'time', pets: [['Echo Raven', 'bird'], ['Hourglass Tortoise', 'golem'], ['Second Hare', 'hopper'], ['Eon Dragon', 'dragon']] },
  { name: 'The Void', world: 6, from: 730_000, opensAt: at(41, 0), shaft: 3_000, dive: 215, income: 15_000_000, toughness: 16, price: 2.87, mechanic: 'Light and shadow paths', material: 'void', pets: [['Shadow Cat', 'beast'], ['Void Ray', 'fish'], ['Null Moth', 'insect'], ['Eclipse Wolf', 'beast']] },
  { name: 'Heart of the Hole', world: 6, from: 860_000, opensAt: at(44, 30), shaft: 3_050, dive: 218, income: 26_000_000, toughness: 16, price: 2.6, mechanic: 'Combines all mechanics', material: 'heart', pets: [['Pulse Sprite', 'floater'], ['Origin Seedling', 'golem'], ['Star Whale', 'fish'], ['The Unknown', 'floater']] },
]

export interface World {
  name: string
  petRarity: [Rarity, Rarity, Rarity, Rarity]
  tool: { name: string; wins: number } // on sale from the world's second layer
  boss: { name: string; seconds: number; pet: [name: string, rig: Rig] }
  secretPet: [name: string, rig: Rig]
}
export const WORLDS: World[] = [
  { name: 'The Living Earth', petRarity: ['Common', 'Uncommon', 'Rare', 'Epic'], tool: { name: 'Grapple Vine', wins: 30 }, boss: { name: 'Mother Silkfang', seconds: 200, pet: ['Little Silkfang', 'spider'] }, secretPet: ['Star Unicorn', 'beast'] },
  { name: 'The Hidden Deep', petRarity: ['Common', 'Uncommon', 'Epic', 'Legendary'], tool: { name: 'Water Jet', wins: 160 }, boss: { name: 'The Bone Colossus', seconds: 240, pet: ['Pocket Colossus', 'golem'] }, secretPet: ['Lost Submarine Pup', 'beast'] },
  { name: 'The Burning Core', petRarity: ['Uncommon', 'Rare', 'Epic', 'Legendary'], tool: { name: 'Heat Shield', wins: 320 }, boss: { name: 'Emberwing the Old', seconds: 270, pet: ['Emberwing Jr.', 'dragon'] }, secretPet: ['Living Spark', 'floater'] },
  { name: 'The Lost Civilisation', petRarity: ['Uncommon', 'Rare', 'Legendary', 'Mythic'], tool: { name: 'Magnet Boots', wins: 550 }, boss: { name: 'The Mirror King', seconds: 300, pet: ['Mirror Prince', 'blob'] }, secretPet: ['Last Explorer\'s Parrot', 'bird'] },
  { name: 'The Alien Depths', petRarity: ['Rare', 'Epic', 'Legendary', 'Mythic'], tool: { name: 'Gravity Flip', wins: 700 }, boss: { name: 'The Star Eater', seconds: 330, pet: ['Star Nibbler', 'floater'] }, secretPet: ['Homesick Visitor', 'blob'] },
  { name: 'Beyond Reality', petRarity: ['Rare', 'Epic', 'Legendary', 'Mythic'], tool: { name: 'Time Slow', wins: 900 }, boss: { name: 'The Maker', seconds: 350, pet: ['The Maker\'s Shadow', 'dragon'] }, secretPet: ['You, But Smaller', 'hopper'] },
]

// --- Dives -------------------------------------------------------------------
export const DIVE = {
  resultSeconds: 5, // the next jump is never further away than this
  startReach: 0.5, // share of the shaft a player reaches on arriving in a layer...
  fullReach: 1, // ...and with all of the layer's toughness
  payFloor: 0.4, // basic pay; the rest grows in a line to 1 at a full dive
  floorAt: 0.5, // reach at which the basic pay is fully earned, so tiny dives cannot be farmed
  knockoutKeeps: 0.7, // share of the loot kept when knocked out (never below 0.4)
  // Every failed try at the last stretch adds this much reach ("Grit"), so with
  // the toughness in hand nobody needs more than 5 tries for a checkpoint.
  gritPerTry: 0.08,
  gritTries: 5, // the fifth always gets there
  // Until a free layer (CONTENT.freeLayers) was cleared, every dive so far takes away this
  // much damage, so a newcomer without any upgrade is through within a few tries.
  firstGrit: 0.17,
  // One small goal inside every dive ("smash 12 stumps"); progress is kept.
  bounty: 0.06, // extra loot of that dive
  comboBonus: 0.18, // most extra loot perfect play can add
  // Loot of the other kinds of dive against a plain one
  kind: { push: 1, challenge: 0.95, mastery: 1, hunt: 0.9, trial: 0.9, explore: 0.85, boss: 1.3 },
}

// --- Going deeper than the weights are good for ---------------------------------
// Nothing but a layer's bottom (and a world's boss) opens the next one. Weights are only
// recommended: toughnessGate(layer) for a layer's bottom. Without them it is this hard.
export const DARE = {
  // Share of the shaft in which someone who just arrived, with the weights of all layers above,
  // is still fine; almost all of this layer's weights add `more`, and it shrinks without the last one's.
  safe: 0.5,
  more: 0.1,
  least: 0.15,
  fade: 0.06, // below it, over this share of the shaft, resting stops healing...
  strain: 14, // ...all damage grows by this much with none of the layer's weights, less with some...
  soft: 2.8, // ...and landings hurt from this much less speed on (m/s): braking alone is not enough
  carry: 0.85, // Money per minute, against diving where the weights are good for
  badge: 0.5, // Daredevil: a bottom reached with less than this share of the layer's weights
}

// --- The way down ----------------------------------------------------------------
// Every jump starts at the grass. A layer with all its weights is a shortcut: its walls race
// past in one fast drop. From the first layer whose weights are missing on it is the long way:
// every layer at full length, one after the other, without a rest that heals.
export const WAY = {
  each: 3, // s of the drop per layer...
  most: 20, // ...and in all
  pays: 1.7, // x on the Money per second of the drop, against diving the layer after it
  longest: 600, // s of full layers above the one a player jumps for, at most
}

// --- Money upgrades ------------------------------------------------------------
// Strength and Armour share one pool ("toughness"): a layer recommends a SUM of them,
// so mixing them freely can never leave a player behind.
export type Line = 'airControl' | 'magnet' | 'luck' | 'lootValue' | 'combo' | 'petPower' | 'farm'
export const TOUGHNESS = {
  startHp: 100,
  ahead: 2, // levels on sale beyond what the next layer needs, so there is always something to buy
  hpPerLevel: 1.06, // x per level; damage grows alongside it, layer by layer
  priceRamp: [0.8, 1.2] as [number, number], // first to last level inside a layer
}
// One level of each line goes on sale per layer, from its first layer on.
export const LINES: Record<Line, { name: string; fromLayer: number; price: number; income: number; does: string }> = {
  lootValue: { name: 'Loot Value', fromLayer: 1, price: 0.55, income: 0.05, does: 'loot is worth more' },
  magnet: { name: 'Magnet', fromLayer: 1, price: 0.4, income: 0.02, does: 'pulls loot in from further away' },
  combo: { name: 'Combo', fromLayer: 2, price: 0.45, income: 0.03, does: 'combos last longer and pay more' },
  airControl: { name: 'Air Control', fromLayer: 1, price: 0.3, income: 0.01, does: 'sharper steering, stronger brake' },
  luck: { name: 'Egg Luck', fromLayer: 1, price: 0.3, income: 0.01, does: 'rarer pets from eggs' },
  petPower: { name: 'Pet Power', fromLayer: 4, price: 0.4, income: 0.02, does: 'stronger pet abilities' },
  farm: { name: 'Farm Income', fromLayer: 4, price: 0.4, income: 0, does: 'pets on the farm earn more' },
}

// --- Farm ----------------------------------------------------------------------
// Every pet on the farm earns Money per second into the plot's collector, which
// the player empties by walking over it. A pet's income follows the layer it came
// from, so eggs from deeper down are worth more. The collector holds only so many
// minutes: that, not a hidden rule, is what keeps idle and offline income small.
export const FARM = {
  pets: 4, // that earn at a time; a better one takes the place of the weakest
  earns: [0.0078, 0.011, 0.0155, 0.023], // by rarity slot, share of what diving the layer earns per second...
  early: { times: 5, fades: 0.88 }, // ...x this in the first layer, less with every layer until it is 1
  limit: 0.25, // most the farm may add to active income over the whole game (checked by the simulation)
  storeMinutes: 10,
  perLevel: 0.02,
  offlineRate: 0.5,
  carry: 1.5, // power of carryShare() for pets from layers the weights are not good for yet
  giftSeconds: 120, // income a pet leaves behind when a better one takes its place
}

// --- What a layer contains -------------------------------------------------------
export const SHARE = { dive: 0.6, boss: 0.12, pets: 0.12, gym: 0.08, secrets: 0.08 }
export const CONTENT = {
  challenges: 5,
  freeLayers: 1, // these (Root Hollow) are easy for everybody and ask for no weights at all
  firstLayerEase: 2, // challenges of Root Hollow go this much faster
  masteryLevels: 3,
  secrets: 3,
  // Discovery Book entries per layer, by world. The brief asks for 5; the 2.5 to
  // 3.5 hour layers of Worlds 4-6 need more to show something new every 20 minutes.
  discoveries: [5, 5, 5, 6, 10, 13],
  muralPieces: 4, // entries that complete a mural: a story chapter and a reward
  rareEvents: 1,
  bossPhases: 3,
  bossTries: 5, // with the recommended weights the boss tires after each loss; the fifth try always wins
  maxSameDives: 5,
  sealFromLayer: 17, // longer layers get a seal half-way as a big goal of 2-3 hours at most
  hintMinutes: 12, // nothing new for this long: the next discovery shows itself
}

// --- Pets and eggs -----------------------------------------------------------------
export const EGGS = {
  // Three eggs per layer: the deeper, the rarer and better. Odds of the layer's four pets, shown to the player.
  odds: [
    [0.62, 0.26, 0.1, 0.02],
    [0.36, 0.36, 0.2, 0.08],
    [0.1, 0.3, 0.38, 0.22],
  ],
  from: [0, 0.35, 0.7], // share of the shaft from which each egg can lie about...
  chance: [1, 0.65, 0.6], // ...and how often it is that one instead of a simpler one
  size: { least: 0.8, spread: 0.4, deep: 0.4 }, // the "[124%]": x on the pet's income and size
  luck: 0.06, // more of the two rarest pets per Luck level
  pity: 10, // hatches without the rarest one before it is guaranteed
  price: 0.45, // Money, in full dives of the layer
  foundPerDive: 0.7, // dives that bring one home: it has to be found, carried and kept until END RUN
  handleSeconds: 45, // carry, place, hatch scene, choose
  careSeconds: 100, // one round of merging, evolving, team and expeditions
}
export const PET_RULES = { evolutions: 3, mergeCount: 3, startSlots: 3, maxSlots: 8, bossPets: 6, secretPets: 6 }

// --- Wins --------------------------------------------------------------------------
export const WINS = {
  // Each is multiplied by the world number.
  challenge: 6,
  mastery: 4,
  boss: 40,
  hunt: 3,
  record: 1, // per tenth of a layer reached for the first time
  perfect: 0.5, // per perfect landing
  dare: 10, // a Daredevil badge, once per layer
}
export interface WinsItem {
  name: string
  wins: number
  fromLayer: number
}
export const WINS_SHOP: WinsItem[] = [
  { name: 'Hatching station 3', wins: 25, fromLayer: 2 },
  { name: 'Pet slot 4', wins: 60, fromLayer: 3 },
  { name: 'Second Wind: one revive per dive', wins: 90, fromLayer: 4 },
  { name: 'Hatching station 4', wins: 130, fromLayer: 5 },
  { name: 'Quick Hatch: 25% faster', wins: 180, fromLayer: 6 },
  { name: 'Pet slot 5', wins: 240, fromLayer: 7 },
  { name: 'Hatching station 5', wins: 300, fromLayer: 9 },
  { name: 'Long Combo: combos fade slower', wins: 380, fromLayer: 10 },
  { name: 'Expedition slot 2', wins: 460, fromLayer: 11 },
  { name: 'Pet slot 6', wins: 560, fromLayer: 13 },
  { name: 'Hatching station 6', wins: 650, fromLayer: 14 },
  { name: 'Treasure Sense: secrets glow', wins: 750, fromLayer: 15 },
  { name: 'Pet slot 7', wins: 900, fromLayer: 17 },
  { name: 'Hatching station 7', wins: 1_000, fromLayer: 18 },
  { name: 'Expedition slot 3', wins: 1_150, fromLayer: 19 },
  { name: 'Pet slot 8', wins: 1_350, fromLayer: 21 },
  { name: 'Hatching station 8', wins: 1_500, fromLayer: 22 },
  { name: 'Deep Breath: tools ready sooner', wins: 1_700, fromLayer: 23 },
]

// Rewarded ads pay in money: this many times the free-money pad's amount.
export const AD_REWARD = { video: 3, crate: 12 }
