// Copied from the game (src/hole/fall.ts) by `npm run sync-rules`. Do not edit here.
// How a body moves through the shaft. Pure: the caller owns the velocity, the
// input and the collisions (player.js).

export const FALL = {
  gravity: 24, // m/s^2
  neutral: 19, // terminal speeds, m/s, in the first layer
  dive: 32,
  brake: 9,
  // Every metre without touching anything makes the fall faster: long drops hurt.
  momentum: 0.42, // most it adds to the neutral speed...
  momentumOver: 110, // ...after this many metres
  breath: 2.2, // s the brake holds at full strength...
  breathBack: 5, // ...and s until it is fully back
  updraft: 13, // rising speed at the middle of a draft
  steer: 13, // m/s sideways
  steerDive: 10,
  accel: 42, // m/s^2 toward the wished sideways speed
  slow: 42, // most a brake can take off, m/s^2
  bounce: 12, // m/s up off a leaf bowl...
  bouncePerSpeed: 0.18, // ...plus this much of the fall
  toss: 8, // m/s sideways off a bowl
  stickyWalk: 0.45,
  vineSwing: 1.15, // s on a vine
  fling: 15, // m/s sideways off a vine
}
export interface FallInput {
  x: number // wished direction, length 0..1
  z: number
  dive: boolean
  brake: boolean
  control?: number // 1 = no Air Control upgrades
  drop?: number // m since something was last touched
  breath?: number // 0..1, what is left of the brake
}
export interface Velocity {
  x: number
  y: number
  z: number
}

// Speeds grow with the layer: 32 m/s flat out in the first, 44 in the last.
export const speedOf = (layer: number): number => 1 + (layer / 23) * 0.375

// Speed the fall settles at, first layer.
export function terminalOf({ brake, dive, control = 1, drop = 0, breath = 1 }: Omit<FallInput, 'x' | 'z'>): number {
  const free = FALL.neutral * (1 + FALL.momentum * Math.min(1, drop / FALL.momentumOver))
  if (brake) return free + (FALL.brake / control - free) * Math.min(1, breath * 4)
  return dive ? FALL.dive : free
}

export function fallStep(v: Velocity, dt: number, input: FallInput, speed: number, lift: number): void {
  const control = input.control ?? 1
  const terminal = terminalOf(input) * speed
  // Air drag that balances gravity exactly at the terminal speed.
  const pull = v.y > 0 ? -FALL.gravity : Math.min(FALL.slow, FALL.gravity * ((v.y / terminal) ** 2 - 1)) * (input.dive ? 1.35 : 1)
  v.y += pull * dt
  if (lift > 0) v.y += (FALL.updraft - v.y) * Math.min(1, lift * 4 * dt)
  const steer = (input.dive ? FALL.steerDive : FALL.steer) * Math.sqrt(speed) * control
  const dx = input.x * steer - v.x
  const dz = input.z * steer - v.z
  const d = Math.hypot(dx, dz)
  // Without input the body keeps most of its drift: flings and bounces carry on.
  const step = FALL.accel * (input.x || input.z ? 1 : 0.22) * dt
  if (d <= step) {
    v.x += dx
    v.z += dz
  } else {
    v.x += (dx / d) * step
    v.z += (dz / d) * step
  }
}

// What is left of the speed after smashing through something that needs `needed` m/s.
export const speedAfterSmash = (speed: number, needed: number): number => Math.sqrt(Math.max(9, speed * speed - needed * needed * 0.85))
export const bounceSpeed = (impact: number): number => FALL.bounce + impact * FALL.bouncePerSpeed
