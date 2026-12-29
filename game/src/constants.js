'use strict';

// Cedarhall Curling Club — Core physical constants, sheet geometry, team palettes, and rule parameters.
// All world positions use meters: +X points down the sheet (hack -> house), Y = 0 is the center line.

const SHEET_GEOMETRY = Object.freeze({
  length: 28.6,          // Total visible ice length (m)
  halfWidth: 2.55,       // Half-width of ice surface to wooden bumper rails (m)
  hackX: 2.15,           // Delivery hack starting point (m)
  nearTeeX: 3.35,        // Near tee line (m)
  nearHogX: 6.20,        // Near hog line — delivery release line (m)
  farHogX: 17.50,        // Far hog line — stones must fully clear to stay in play (m)
  teeX: 24.85,           // Far tee line — center of house (button X) (m)
  backX: 26.75,          // Back line — stones fully crossing are out of play (m)
  house12Radius: 1.83,   // 12-foot outer ring radius (m)
  house8Radius: 1.22,    // 8-foot ring radius (m)
  house4Radius: 0.61,    // 4-foot ring radius (m)
  buttonRadius: 0.17,    // Center button radius (m)
  stoneRadius: 0.185,    // Granite stone radius (scaled slightly for crisp overhead readability)
});

const PHYSICS_CONFIG = Object.freeze({
  fixedDt: 1 / 120,             // 120 Hz deterministic simulation step
  baseDecel: 1.68,              // Base pebbled-ice longitudinal deceleration (m/s^2)
  lowSpeedBite: 0.24,           // Extra pebble bite as stone nears rest (m/s^2)
  sweepFrictionReduction: 0.30, // Sweeping cuts longitudinal friction up to 30%
  sweepCurlReduction: 0.56,     // Sweeping straightens curl up to 56%
  glazedIceFrictionBonus: 0.07, // Previously swept lane gives subtle glide bonus
  glazedIceCurlBonus: 0.14,     // Previously swept lane reduces curl slightly
  baseCurlAccel: 0.165,         // Lateral curl acceleration scale (m/s^2)
  restitution: 0.87,            // Granite-on-granite elastic restitution
  spinTransfer: 0.18,           // Tangential collision spin coupling
  stopSpeed: 0.032,             // Velocity threshold below which stone snaps to rest (m/s)
  maxAimAngleDeg: 11.5,         // Maximum release angle from center line (degrees)
  minLaunchSpeed: 5.55,         // Minimum release speed at power 0 (m/s)
  maxLaunchSpeed: 11.65,        // Maximum peel speed at power 1 (m/s)
});

const MATCH_PRESETS = Object.freeze({
  quick: Object.freeze({ id: 'quick', label: 'Club Bonspiel (4 Ends)', ends: 4, stonesPerTeam: 6, fgzRocks: 4 }),
  classic: Object.freeze({ id: 'classic', label: 'Provincial Final (6 Ends)', ends: 6, stonesPerTeam: 6, fgzRocks: 4 }),
  championship: Object.freeze({ id: 'championship', label: 'Grand Slam (8 Ends)', ends: 8, stonesPerTeam: 8, fgzRocks: 5 }),
});

const AI_PROFILES = Object.freeze({
  club: Object.freeze({
    id: 'club',
    name: 'Skip Callum',
    tier: 'Club',
    angleJitterRad: 0.0085,
    speedJitter: 0.19,
    sweepSkill: 0.65,
    aggressiveness: 0.45,
  }),
  provincial: Object.freeze({
    id: 'provincial',
    name: 'Skip Ingrid',
    tier: 'Provincial',
    angleJitterRad: 0.0042,
    speedJitter: 0.095,
    sweepSkill: 0.86,
    aggressiveness: 0.68,
  }),
  grandslam: Object.freeze({
    id: 'grandslam',
    name: 'Skip Henrik',
    tier: 'Grand Slam',
    angleJitterRad: 0.0018,
    speedJitter: 0.042,
    sweepSkill: 0.98,
    aggressiveness: 0.84,
  }),
});

const TEAM_PALETTE = Object.freeze({
  red: Object.freeze({
    id: 'red',
    name: 'RED',
    label: 'Cedarhall Red',
    primary: '#d42a3a',
    bright: '#ff5263',
    dark: '#881320',
    rim: '#f7c9ce',
    trail: 'rgba(135, 224, 245, 0.42)',
    glow: 'rgba(212, 42, 58, 0.38)',
  }),
  yellow: Object.freeze({
    id: 'yellow',
    name: 'YELLOW',
    label: 'Highland Gold',
    primary: '#eab308',
    bright: '#fde047',
    dark: '#926006',
    rim: '#fef3c7',
    trail: 'rgba(155, 232, 248, 0.40)',
    glow: 'rgba(234, 179, 8, 0.38)',
  }),
});

const WEIGHT_ZONES = Object.freeze([
  { id: 'guard', label: 'GUARD', min: 0.20, max: 0.40, color: '#38bdf8' },
  { id: 'draw', label: 'DRAW', min: 0.40, max: 0.62, color: '#22c55e' },
  { id: 'hit', label: 'TAKEOUT', min: 0.62, max: 0.84, color: '#f59e0b' },
  { id: 'peel', label: 'PEEL', min: 0.84, max: 1.00, color: '#ef4444' },
]);

function speedForPower(power) {
  const p = Math.max(0, Math.min(1, power));
  // Gentle precision curve in guard/draw band, accelerating cleanly into hit/peel range.
  const shaped = p < 0.62
    ? p * 0.72
    : 0.62 * 0.72 + Math.pow((p - 0.62) / 0.38, 1.18) * (1 - 0.62 * 0.72);
  return PHYSICS_CONFIG.minLaunchSpeed + shaped * (PHYSICS_CONFIG.maxLaunchSpeed - PHYSICS_CONFIG.minLaunchSpeed);
}

function powerForSpeed(speed) {
  const clamped = Math.max(PHYSICS_CONFIG.minLaunchSpeed, Math.min(PHYSICS_CONFIG.maxLaunchSpeed, speed));
  const norm = (clamped - PHYSICS_CONFIG.minLaunchSpeed) / (PHYSICS_CONFIG.maxLaunchSpeed - PHYSICS_CONFIG.minLaunchSpeed);
  const split = 0.62 * 0.72;
  if (norm <= split) return norm / 0.72;
  return 0.62 + Math.pow((norm - split) / (1 - split), 1 / 1.18) * 0.38;
}

function describeWeightZone(power) {
  for (let i = 0; i < WEIGHT_ZONES.length; i++) {
    const z = WEIGHT_ZONES[i];
    if (power >= z.min && power <= z.max) return z;
  }
  return power < 0.20
    ? { id: 'short', label: 'LIGHT', min: 0, max: 0.20, color: '#94a3b8' }
    : WEIGHT_ZONES[WEIGHT_ZONES.length - 1];
}

window.CedarhallCurling = window.CedarhallCurling || {};
window.CedarhallCurling.constants = {
  SHEET_GEOMETRY,
  PHYSICS_CONFIG,
  MATCH_PRESETS,
  AI_PROFILES,
  TEAM_PALETTE,
  WEIGHT_ZONES,
  speedForPower,
  powerForSpeed,
  describeWeightZone,
};
