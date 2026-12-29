'use strict';

// Official Curling Rules Engine:
// - Far hog line violation detection
// - Free Guard Zone (FGZ) protection & automatic stone restoration
// - House biting detection and closest-to-button scoring
// - Hammer rotation (scoring team relinquishes hammer; blank end retains hammer)
// - Extra end tiebreaker handling

function distanceToButton(stone) {
  const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
  return Math.hypot(stone.x - G.teeX, stone.y);
}

function isBitingHouse(stone) {
  if (!stone.inPlay) return false;
  const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
  return distanceToButton(stone) <= G.house12Radius + G.stoneRadius;
}

function isInFreeGuardZone(stone) {
  if (!stone.inPlay) return false;
  const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
  // Between far hog line and tee line, and NOT touching the house
  const pastHog = stone.x - G.stoneRadius >= G.farHogX;
  const beforeTee = stone.x <= G.teeX;
  return pastHog && beforeTee && !isBitingHouse(stone);
}

function snapshotBoardState(stones) {
  return stones.map((s) => ({
    id: s.id,
    team: s.team,
    x: s.x,
    y: s.y,
    angle: s.angle,
    inPlay: s.inPlay,
    crossedFarHog: s.crossedFarHog,
    touchedStoneInPlay: s.touchedStoneInPlay,
    outReason: s.outReason,
    wasInFgz: isInFreeGuardZone(s),
  }));
}

function enforcePostShotRules(stones, preShotSnapshot, deliveredStoneId, shotsThrownBeforeThis, fgzRockLimit) {
  const notices = [];
  const delivered = stones.find((s) => s.id === deliveredStoneId);

  // 1. Far Hog Line Violation: thrown stone must clear far hog line unless it struck a stone already in play
  if (delivered && delivered.inPlay && !delivered.crossedFarHog && !delivered.touchedStoneInPlay) {
    delivered.inPlay = false;
    delivered.outReason = 'hog';
    notices.push({
      type: 'hog',
      title: 'HOG LINE VIOLATION',
      detail: 'Stone stopped short of the far hog line and is removed.',
    });
  }

  // 2. Free Guard Zone (FGZ) rule: during the first N rocks of an end, opponent FGZ guards cannot be removed
  const fgzActive = shotsThrownBeforeThis < fgzRockLimit;
  if (fgzActive && delivered) {
    const protectedIds = preShotSnapshot
      .filter((snap) => snap.inPlay && snap.wasInFgz && snap.team !== delivered.team)
      .map((snap) => snap.id);

    let fgzViolated = false;
    for (let i = 0; i < protectedIds.length; i++) {
      const current = stones.find((s) => s.id === protectedIds[i]);
      if (current && !current.inPlay) {
        fgzViolated = true;
        break;
      }
    }

    if (fgzViolated) {
      // Restore all pre-existing stones to pre-shot coordinates and remove the violating stone
      for (let i = 0; i < preShotSnapshot.length; i++) {
        const snap = preShotSnapshot[i];
        const target = stones.find((s) => s.id === snap.id);
        if (!target) continue;
        target.x = snap.x;
        target.y = snap.y;
        target.vx = 0;
        target.vy = 0;
        target.angle = snap.angle;
        target.omega = 0;
        target.inPlay = snap.inPlay;
        target.crossedFarHog = snap.crossedFarHog;
        target.outReason = snap.outReason;
      }
      delivered.inPlay = false;
      delivered.vx = 0;
      delivered.vy = 0;
      delivered.outReason = 'fgz';
      notices.push({
        type: 'fgz',
        title: 'FREE GUARD ZONE PROTECTED',
        detail: 'Opponent guard restored; thrown stone removed from play.',
      });
    }
  }

  return notices;
}

function evaluateHouse(stones) {
  const inHouse = [];
  for (let i = 0; i < stones.length; i++) {
    const s = stones[i];
    if (!isBitingHouse(s)) continue;
    inHouse.push({
      stone: s,
      id: s.id,
      team: s.team,
      dist: distanceToButton(s),
    });
  }

  inHouse.sort((a, b) => a.dist - b.dist);

  if (inHouse.length === 0) {
    return {
      winner: null,
      points: 0,
      ranked: [],
      countingIds: [],
      closestRed: null,
      closestYellow: null,
      isCloseMeasure: false,
    };
  }

  const leaderTeam = inHouse[0].team;
  const countingIds = [];
  let points = 0;
  let closestRed = null;
  let closestYellow = null;

  for (let i = 0; i < inHouse.length; i++) {
    const entry = inHouse[i];
    if (entry.team === 'red' && closestRed === null) closestRed = entry;
    if (entry.team === 'yellow' && closestYellow === null) closestYellow = entry;
  }

  for (let i = 0; i < inHouse.length; i++) {
    if (inHouse[i].team === leaderTeam) {
      points++;
      countingIds.push(inHouse[i].id);
    } else {
      break;
    }
  }

  const isCloseMeasure = Boolean(
    closestRed && closestYellow && Math.abs(closestRed.dist - closestYellow.dist) < 0.34
  );

  return {
    winner: leaderTeam,
    points,
    ranked: inHouse,
    countingIds,
    closestRed,
    closestYellow,
    isCloseMeasure,
  };
}

function resolveHammerForNextEnd(currentHammer, endWinner) {
  // Blank end: team holding hammer retains it. Otherwise, non-scoring team receives hammer.
  if (!endWinner) return currentHammer;
  return endWinner === 'red' ? 'yellow' : 'red';
}

function getThrowOrderTeam(hammerTeam, shotIndexInEnd) {
  // Non-hammer team throws stones 0, 2, 4, ...; hammer team throws 1, 3, 5, ... (including last rock!)
  const firstTeam = hammerTeam === 'red' ? 'yellow' : 'red';
  return shotIndexInEnd % 2 === 0 ? firstTeam : hammerTeam;
}

window.CedarhallCurling = window.CedarhallCurling || {};
window.CedarhallCurling.rules = {
  distanceToButton,
  isBitingHouse,
  isInFreeGuardZone,
  snapshotBoardState,
  enforcePostShotRules,
  evaluateHouse,
  resolveHammerForNextEnd,
  getThrowOrderTeam,
};
