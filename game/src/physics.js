'use strict';

// Deterministic 120Hz curling physics engine:
// - Velocity-dependent pebbled-ice deceleration with low-speed bite
// - Realistic rotation-driven curl that intensifies late in the slide ("late break")
// - Live sweeping & persistent glazed-ice brush trail modifiers
// - Sub-stepped elastic granite-on-granite collisions with spin coupling
// - Exact forward trajectory prediction using the same integrator

function createStone(id, team, x, y, vx, vy, spinDir, spinStrength) {
  const dir = spinDir >= 0 ? 1 : -1;
  const strength = typeof spinStrength === 'number' ? spinStrength : 1.0;
  return {
    id,
    team,
    x,
    y,
    vx: vx || 0,
    vy: vy || 0,
    angle: (team === 'red' ? -0.35 : 0.35) + (id % 5) * 0.22,
    omega: dir * (2.6 + strength * 1.45),
    spinDir: dir,
    spinStrength: strength,
    inPlay: true,
    crossedFarHog: x > window.CedarhallCurling.constants.SHEET_GEOMETRY.farHogX,
    touchedStoneInPlay: false,
    outReason: null,
    isActiveDelivery: false,
    sweptDistance: 0,
    impactFlash: 0,
  };
}

function sampleGlazeAt(x, y, glazePatches) {
  if (!glazePatches || glazePatches.length === 0) return 0;
  let best = 0;
  for (let i = glazePatches.length - 1; i >= 0; i--) {
    const g = glazePatches[i];
    const dx = x - g.x;
    if (dx > 0.75 || dx < -0.75) continue;
    const dy = y - g.y;
    const d2 = dx * dx + dy * dy;
    const r = g.radius;
    if (d2 < r * r) {
      const w = (1 - Math.sqrt(d2) / r) * g.strength;
      if (w > best) best = w;
      if (best >= 0.95) break;
    }
  }
  return best;
}

function stepPhysicsTick(stones, dt, sweepState, glazePatches, events) {
  const { SHEET_GEOMETRY: G, PHYSICS_CONFIG: P } = window.CedarhallCurling.constants;
  const radius = G.stoneRadius;
  const minDist = radius * 2;
  const minDistSq = minDist * minDist;

  let anyMoving = false;

  for (let i = 0; i < stones.length; i++) {
    const s = stones[i];
    if (!s.inPlay) continue;
    if (s.impactFlash > 0) s.impactFlash = Math.max(0, s.impactFlash - dt * 3.5);

    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= P.stopSpeed) {
      s.vx = 0;
      s.vy = 0;
      s.omega *= 0.85;
      if (Math.abs(s.omega) < 0.05) s.omega = 0;
      continue;
    }

    anyMoving = true;
    const ux = s.vx / speed;
    const uy = s.vy / speed;

    // Active sweeping applies primarily to the stone currently being delivered (or stones just ahead of broom)
    let activeSweep = 0;
    if (sweepState && sweepState.intensity > 0 && s.id === sweepState.targetStoneId) {
      activeSweep = Math.max(0, Math.min(1, sweepState.intensity));
      s.sweptDistance += speed * dt * activeSweep;
    }

    const glaze = sampleGlazeAt(s.x, s.y, glazePatches);
    const dragMultiplier = Math.max(
      0.58,
      1 - activeSweep * P.sweepFrictionReduction - glaze * P.glazedIceFrictionBonus
    );
    const curlMultiplier = Math.max(
      0.34,
      1 - activeSweep * P.sweepCurlReduction - glaze * P.glazedIceCurlBonus
    );

    // Longitudinal pebbled-ice deceleration (slightly stronger bite at slow speed)
    const decel = (P.baseDecel + P.lowSpeedBite / (speed + 0.45)) * dragMultiplier;
    const newSpeed = Math.max(0, speed - decel * dt);

    // Lateral curl perpendicular to velocity: clockwise (+1) curls toward +Y (right looking down sheet)
    const perpX = -uy;
    const perpY = ux;
    const spinMag = Math.min(1.25, Math.abs(s.omega) / 3.2);
    const spinSign = s.omega >= 0 ? 1 : -1;
    // Late break factor: curling stones hook dramatically more as speed drops below ~4 m/s
    const lateBreak = 0.42 + 1.55 / (1 + speed * 0.46);
    const curlAccel = spinSign * spinMag * P.baseCurlAccel * lateBreak * curlMultiplier;

    let nvx = ux * newSpeed + perpX * curlAccel * dt;
    let nvy = uy * newSpeed + perpY * curlAccel * dt;

    // Preserve realistic energy envelope so curl curves the trajectory without adding forward energy
    const postSpeed = Math.hypot(nvx, nvy);
    if (postSpeed > newSpeed && postSpeed > 0.0001) {
      const scale = newSpeed / postSpeed;
      nvx *= scale;
      nvy *= scale;
    }

    s.vx = nvx;
    s.vy = nvy;
    s.x += s.vx * dt;
    s.y += s.vy * dt;

    // Angular rotation slowly decays with sliding time
    const omegaDecay = 0.16 * dt;
    if (Math.abs(s.omega) > omegaDecay) {
      s.omega -= Math.sign(s.omega) * omegaDecay;
    }
    s.angle += s.omega * dt;

    // Track far hog line clearance (entire stone must clear the far hog line)
    if (!s.crossedFarHog && s.x - radius >= G.farHogX) {
      s.crossedFarHog = true;
    }

    // Check side board or back line out-of-play violations immediately
    if (Math.abs(s.y) + radius >= G.halfWidth) {
      s.inPlay = false;
      s.vx = 0;
      s.vy = 0;
      s.outReason = 'sideboard';
      if (events) events.push({ type: 'out', reason: 'sideboard', stone: s, x: s.x, y: s.y });
    } else if (s.x - radius > G.backX) {
      s.inPlay = false;
      s.vx = 0;
      s.vy = 0;
      s.outReason = 'backline';
      if (events) events.push({ type: 'out', reason: 'backline', stone: s, x: s.x, y: s.y });
    }
  }

  // Pairwise elastic granite-on-granite collision resolution
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.inPlay) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.inPlay) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDistSq || d2 < 1e-9) continue;

      const dist = Math.sqrt(d2);
      const nx = dx / dist;
      const ny = dy / dist;

      // Separate overlap symmetrically
      const overlap = (minDist - dist) * 0.502;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;

      // Relative velocity along collision normal
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const vn = rvx * nx + rvy * ny;
      if (vn >= 0) continue;

      const impulse = -(1 + P.restitution) * vn * 0.5;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;

      // Subtle tangential gear-effect spin exchange on oblique impacts
      const tx = -ny;
      const ty = nx;
      const vt = rvx * tx + rvy * ty;
      const spinShift = vt * P.spinTransfer;
      a.omega += spinShift;
      b.omega -= spinShift;

      // Mark stone contact for hog-line rule exemption
      if (a.isActiveDelivery && b.crossedFarHog) a.touchedStoneInPlay = true;
      if (b.isActiveDelivery && a.crossedFarHog) b.touchedStoneInPlay = true;

      const impactSpeed = Math.abs(vn);
      a.impactFlash = Math.min(1, impactSpeed / 5.5);
      b.impactFlash = Math.min(1, impactSpeed / 5.5);
      anyMoving = true;

      if (events && impactSpeed > 0.14) {
        events.push({
          type: 'collision',
          x: (a.x + b.x) * 0.5,
          y: (a.y + b.y) * 0.5,
          nx,
          ny,
          speed: impactSpeed,
          stoneA: a,
          stoneB: b,
        });
      }
    }
  }

  return anyMoving;
}

function predictDeliveryPath(existingStones, aimAngleRad, power, spinDir, spinStrength, glazePatches, sweepIntensity) {
  const { SHEET_GEOMETRY: G, PHYSICS_CONFIG: P, speedForPower } = window.CedarhallCurling.constants;
  const speed = speedForPower(power);
  const simStones = [];
  for (let i = 0; i < existingStones.length; i++) {
    const s = existingStones[i];
    if (!s.inPlay) continue;
    simStones.push({
      id: s.id,
      team: s.team,
      x: s.x,
      y: s.y,
      vx: 0,
      vy: 0,
      angle: s.angle,
      omega: 0,
      spinDir: s.spinDir,
      spinStrength: s.spinStrength,
      inPlay: true,
      crossedFarHog: s.crossedFarHog,
      touchedStoneInPlay: s.touchedStoneInPlay,
      outReason: null,
      isActiveDelivery: false,
      sweptDistance: 0,
      impactFlash: 0,
    });
  }

  const launchX = G.nearHogX;
  const launchY = Math.tan(aimAngleRad) * (G.nearHogX - G.hackX) * 0.55;
  const active = createStone(
    -999,
    'preview',
    launchX,
    launchY,
    Math.cos(aimAngleRad) * speed,
    Math.sin(aimAngleRad) * speed,
    spinDir,
    spinStrength
  );
  active.isActiveDelivery = true;
  simStones.push(active);

  const sweepCfg = sweepIntensity > 0
    ? { intensity: sweepIntensity, targetStoneId: -999 }
    : null;

  const points = [{ x: G.hackX, y: 0 }, { x: active.x, y: active.y }];
  let firstHit = null;
  const maxSteps = 960; // Up to 8 seconds of simulated ice travel
  const dt = P.fixedDt;

  for (let step = 0; step < maxSteps; step++) {
    const stepEvents = [];
    const moving = stepPhysicsTick(simStones, dt, sweepCfg, glazePatches, stepEvents);
    if (step % 4 === 0 && active.inPlay) {
      points.push({ x: active.x, y: active.y });
    }
    if (!firstHit && stepEvents.length > 0) {
      for (let k = 0; k < stepEvents.length; k++) {
        if (stepEvents[k].type === 'collision') {
          firstHit = {
            x: stepEvents[k].x,
            y: stepEvents[k].y,
            targetId: stepEvents[k].stoneA.id === -999 ? stepEvents[k].stoneB.id : stepEvents[k].stoneA.id,
            speed: stepEvents[k].speed,
          };
          break;
        }
      }
    }
    if (!moving) break;
  }

  if (active.inPlay) {
    points.push({ x: active.x, y: active.y });
  }

  return {
    points,
    finalStone: active,
    simStones,
    firstHit,
    launchX,
    launchY,
    launchSpeed: speed,
  };
}

function estimateRequiredPower(targetX, targetY, spinDir, spinStrength, glazePatches) {
  const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
  let lo = 0.08;
  let hi = 0.96;
  const rawAngle = Math.atan2(targetY, Math.max(2, targetX - G.hackX));
  // Binary search initial weight for a draw stopping near targetX
  for (let iter = 0; iter < 11; iter++) {
    const mid = (lo + hi) * 0.5;
    const sim = predictDeliveryPath([], rawAngle, mid, spinDir, spinStrength, glazePatches, 0);
    if (!sim.finalStone.inPlay && sim.finalStone.outReason === 'backline') {
      hi = mid;
    } else if (sim.finalStone.x < targetX) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Math.max(0.15, Math.min(0.98, (lo + hi) * 0.5));
}

window.CedarhallCurling = window.CedarhallCurling || {};
window.CedarhallCurling.physics = {
  createStone,
  sampleGlazeAt,
  stepPhysicsTick,
  predictDeliveryPath,
  estimateRequiredPower,
};
