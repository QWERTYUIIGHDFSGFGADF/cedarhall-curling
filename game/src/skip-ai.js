'use strict';

// Tactical AI Skip — Evaluates board state, FGZ, hammer, and stones remaining,
// then runs exact forward physics rollouts to pick optimal draws, guards, freezes,
// come-arounds, or takeouts, and actively sweeps live deliveries.

function scoreSimulatedBoard(simStones, aiTeam, hasHammer, shotsLeftAfter, fgzActive, preSnap) {
  const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
  const { evaluateHouse, isInFreeGuardZone, distanceToButton } = window.CedarhallCurling.rules;
  const oppTeam = aiTeam === 'yellow' ? 'red' : 'yellow';

  // Penalize FGZ violations heavily so AI obeys curling rules intelligently
  if (fgzActive) {
    for (let i = 0; i < preSnap.length; i++) {
      const p = preSnap[i];
      if (p.inPlay && p.wasInFgz && p.team === oppTeam) {
        const now = simStones.find((s) => s.id === p.id);
        if (now && !now.inPlay) return -9999;
      }
    }
  }

  // Penalize thrown stone failing hog line or sailing out the back when a draw/guard was intended
  const thrown = simStones.find((s) => s.id === -999);
  const house = evaluateHouse(simStones);
  let score = 0;

  if (house.winner === aiTeam) {
    score += house.points * 34;
    if (house.ranked.length > 0) {
      // Bonus for tight button control
      score += Math.max(0, 1.8 - house.ranked[0].dist) * 14;
    }
  } else if (house.winner === oppTeam) {
    score -= house.points * 38;
    if (house.ranked.length > 0) {
      score -= Math.max(0, 1.8 - house.ranked[0].dist) * 10;
    }
  }

  // Reward well-placed guards early in the end (especially without hammer or protecting shot rock)
  for (let i = 0; i < simStones.length; i++) {
    const s = simStones[i];
    if (!s.inPlay) continue;
    const dist = distanceToButton(s);
    if (s.team === aiTeam || s.id === -999) {
      if (dist <= G.house12Radius + G.stoneRadius) {
        score += Math.max(0, 2.0 - dist) * 6;
        // Prefer front-of-tee biting stones over back-house stones
        if (s.x <= G.teeX + 0.35) score += 3.5;
      } else if (isInFreeGuardZone(s) && shotsLeftAfter >= 3) {
        const centerAlign = Math.max(0, 1 - Math.abs(s.y) / 1.1);
        const depthQuality = 1 - Math.abs(s.x - 21.1) / 3.0;
        const guardNeed = house.winner === aiTeam ? 14 : (!hasHammer ? 12 : 5);
        score += Math.max(0, centerAlign * depthQuality) * guardNeed;
      }
    } else if (dist <= G.house12Radius + G.stoneRadius) {
      score -= Math.max(0, 2.0 - dist) * 5;
    }
  }

  // Slight penalty for wasting a stone out-of-play if it didn't clear an opponent rock
  if (thrown && (!thrown.inPlay || (!thrown.crossedFarHog && !thrown.touchedStoneInPlay))) {
    score -= 9;
  }

  return score;
}

function chooseAiShot(state, profile) {
  const { SHEET_GEOMETRY: G, PHYSICS_CONFIG: P } = window.CedarhallCurling.constants;
  const { predictDeliveryPath, estimateRequiredPower } = window.CedarhallCurling.physics;
  const { evaluateHouse, snapshotBoardState, isInFreeGuardZone } = window.CedarhallCurling.rules;

  const aiTeam = state.currentTeam;
  const oppTeam = aiTeam === 'yellow' ? 'red' : 'yellow';
  const hasHammer = state.hammer === aiTeam;
  const fgzActive = state.shotsThrownInEnd < state.preset.fgzRocks;
  const totalShotsInEnd = state.preset.stonesPerTeam * 2;
  const shotsLeftAfter = totalShotsInEnd - state.shotsThrownInEnd - 1;
  const preSnap = snapshotBoardState(state.stones);
  const houseNow = evaluateHouse(state.stones);

  const candidates = [];

  // Helper to push draw/guard candidate aimed at a desired landing point with curl compensation
  function addDrawCandidate(label, targetX, targetY, spinDir, spinStrength) {
    const estPower = estimateRequiredPower(targetX, targetY, spinDir, spinStrength, state.glazePatches);
    // Estimate lateral curl offset to compensate aim angle
    const approxCurl = spinDir * (0.92 + (spinStrength - 0.8) * 0.25) * (1.28 - estPower * 0.55);
    const compensatedY = targetY - approxCurl;
    const baseAngle = Math.atan2(compensatedY, Math.max(3, targetX - G.hackX));
    const maxAng = (P.maxAimAngleDeg * Math.PI) / 180;

    // Test three nearby angle tweaks and two weight tweaks for crisp precision
    const angleOffsets = [-0.014, 0, 0.014];
    const powerOffsets = [-0.018, 0.012];
    for (let a = 0; a < angleOffsets.length; a++) {
      const ang = Math.max(-maxAng, Math.min(maxAng, baseAngle + angleOffsets[a]));
      for (let w = 0; w < powerOffsets.length; w++) {
        candidates.push({
          label,
          angle: ang,
          power: Math.max(0.24, Math.min(0.68, estPower + powerOffsets[w])),
          spinDir,
          spinStrength,
          targetX,
          targetY,
          kind: label.includes('GUARD') ? 'guard' : 'draw',
        });
      }
    }
  }

  // Helper to push takeout/hit candidate aimed directly at an opponent stone
  function addTakeoutCandidate(label, targetStone, spinDir, power) {
    const approxCurl = spinDir * (power > 0.84 ? 0.16 : 0.28);
    const aimY = targetStone.y - approxCurl;
    const baseAngle = Math.atan2(aimY, Math.max(3, targetStone.x - G.hackX));
    const maxAng = (P.maxAimAngleDeg * Math.PI) / 180;
    const offsets = [-0.008, 0, 0.008];
    for (let i = 0; i < offsets.length; i++) {
      candidates.push({
        label,
        angle: Math.max(-maxAng, Math.min(maxAng, baseAngle + offsets[i])),
        power,
        spinDir,
        spinStrength: 0.75,
        targetX: targetStone.x,
        targetY: targetStone.y,
        kind: 'takeout',
      });
    }
  }

  // 1. Always consider classic draws to button & 4-foot wings (both in-turn and out-turn)
  addDrawCandidate('DRAW TO BUTTON', G.teeX - 0.06, 0, 1, 1.0);
  addDrawCandidate('DRAW TO BUTTON', G.teeX - 0.06, 0, -1, 1.0);
  addDrawCandidate('DRAW TOP 4-FOOT', G.teeX - 0.36, -0.42, 1, 1.05);
  addDrawCandidate('DRAW TOP 4-FOOT', G.teeX - 0.36, 0.42, -1, 1.05);

  // 2. Early end guard options
  if (shotsLeftAfter >= 4) {
    addDrawCandidate('CENTER GUARD', 21.15, 0, 1, 0.9);
    addDrawCandidate('CORNER GUARD', 21.25, -0.82, 1, 0.9);
    addDrawCandidate('CORNER GUARD', 21.25, 0.82, -1, 0.9);
  }

  // 3. Takeout / hit-and-roll on opponent house rocks
  const oppHouseRocks = houseNow.ranked.filter((r) => r.team === oppTeam);
  for (let i = 0; i < Math.min(2, oppHouseRocks.length); i++) {
    const target = oppHouseRocks[i].stone;
    addTakeoutCandidate('TAKEOUT', target, target.y >= 0 ? -1 : 1, 0.78);
    addTakeoutCandidate('POWER PEEL', target, target.y >= 0 ? 1 : -1, 0.90);
    // Freeze just in front of opponent's shot rock
    addDrawCandidate('FREEZE DRAW', target.x - G.stoneRadius * 2.15, target.y, target.y >= 0 ? -1 : 1, 1.05);
  }

  // 4. Come-around draw behind existing center guards
  const guards = state.stones.filter((s) => s.inPlay && isInFreeGuardZone(s) && Math.abs(s.y) < 0.85);
  if (guards.length > 0) {
    addDrawCandidate('COME-AROUND', G.teeX - 0.12, guards[0].y, 1, 1.2);
    addDrawCandidate('COME-AROUND', G.teeX - 0.12, guards[0].y, -1, 1.2);
  }

  let bestChoice = null;
  let bestScore = -Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const sim = predictDeliveryPath(
      state.stones,
      c.angle,
      c.power,
      c.spinDir,
      c.spinStrength,
      state.glazePatches,
      0
    );
    let sc = scoreSimulatedBoard(sim.simStones, aiTeam, hasHammer, shotsLeftAfter, fgzActive, preSnap);
    if (c.kind === 'takeout') sc += (profile.aggressiveness - 0.5) * 8;
    if (sc > bestScore) {
      bestScore = sc;
      bestChoice = c;
    }
  }

  if (!bestChoice) {
    bestChoice = {
      label: 'DRAW TO BUTTON',
      angle: -0.04,
      power: 0.52,
      spinDir: 1,
      spinStrength: 1.0,
      targetX: G.teeX,
      targetY: 0,
      kind: 'draw',
    };
  }

  // Apply realistic human-like skip execution variance according to difficulty tier
  const jitterAngle = (Math.random() - 0.5) * 2 * profile.angleJitterRad;
  const jitterPower = (Math.random() - 0.5) * 2 * (profile.speedJitter / 6.0);
  const maxAng = (P.maxAimAngleDeg * Math.PI) / 180;

  return {
    label: bestChoice.label,
    kind: bestChoice.kind,
    angle: Math.max(-maxAng, Math.min(maxAng, bestChoice.angle + jitterAngle)),
    power: Math.max(0.22, Math.min(0.98, bestChoice.power + jitterPower)),
    spinDir: bestChoice.spinDir,
    spinStrength: bestChoice.spinStrength,
    targetX: bestChoice.targetX,
    targetY: bestChoice.targetY,
  };
}

function computeAiSweepIntensity(stone, plan, profile) {
  if (!stone || !stone.inPlay || !plan) return 0;
  const { SHEET_GEOMETRY: G, PHYSICS_CONFIG: P } = window.CedarhallCurling.constants;
  if (stone.x < G.nearHogX + 1.4 || stone.x > G.teeX + 0.4) return 0;

  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 0.25) return 0;

  // Estimate unswept remaining distance: v^2 / (2 * effectiveDecel)
  const estStopX = stone.x + (speed * speed) / (2 * (P.baseDecel + 0.14));
  const shortFall = plan.targetX - estStopX;

  if (plan.kind === 'takeout') {
    // Sweep fast hits lightly if curling off-line
    const yDrift = Math.abs(stone.y - plan.targetY);
    return yDrift > 0.28 && stone.x < G.teeX - 1.5 ? 0.55 * profile.sweepSkill : 0;
  }

  if (shortFall > 0.45) {
    return Math.min(1, (shortFall / 2.2) * profile.sweepSkill);
  }
  return 0;
}

window.CedarhallCurling = window.CedarhallCurling || {};
window.CedarhallCurling.ai = {
  chooseAiShot,
  computeAiSweepIntensity,
};
