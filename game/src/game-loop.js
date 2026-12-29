'use strict';

// Main Game Loop & State Machine for Cedarhall Curling Club:
// Coordinates fixed-step 120Hz physics, AI turn choreography, sweeping brush trails,
// particle effects, rule enforcement, end/hammer progression, and HUD sync.

class CedarhallCurlingGame {
  constructor() {
    const { MATCH_PRESETS, AI_PROFILES } = window.CedarhallCurling.constants;
    const { IceSurfaceCache } = window.CedarhallCurling.iceSurface;
    const { CurlingRenderer } = window.CedarhallCurling.renderer;
    const { BonspielHud } = window.CedarhallCurling.hud;
    const { CurlingInputController } = window.CedarhallCurling.input;
    const { CurlingAudioEngine } = window.CedarhallCurling.audio;

    this.canvas = document.getElementById('rink-canvas');
    this.stageEl = document.getElementById('rink-stage');
    this.ice = new IceSurfaceCache();
    this.renderer = new CurlingRenderer(this.canvas, this.ice);
    this.audio = new CurlingAudioEngine();

    this.options = {
      mode: 'ai',
      difficulty: 'provincial',
      presetId: 'quick',
    };

    this.state = {
      phase: 'title', // title | aiming | sliding | settle | endSummary | matchOver
      mode: 'ai',
      preset: MATCH_PRESETS.quick,
      aiProfile: AI_PROFILES.provincial,
      currentEnd: 1,
      hammer: 'yellow', // Red throws first in End 1 for immediate play; Yellow holds End 1 Hammer
      scores: { red: 0, yellow: 0 },
      endHistory: [],
      stones: [],
      glazePatches: [],
      nextStoneId: 1,
      shotsThrownInEnd: 0,
      redThrown: 0,
      yellowThrown: 0,
      currentTeam: 'red',
      isHumanTurn: true,
      activeStoneId: null,
      activeStoneTeam: 'red',
      preShotSnapshot: [],
      aimAngle: -0.025,
      power: 0.53,
      recommendedPower: 0.53,
      manualPowerLocked: false,
      spinDir: 1, // +1 = In-Turn (CW), -1 = Out-Turn (CCW)
      spinStrength: 1.0,
      skipTarget: { x: 24.85, y: 0 },
      shotCallLabel: 'DRAW TO BUTTON',
      isCharging: false,
      chargePower: 0.22,
      chargeDir: 1,
      chargeOrigin: null,
      sweepIntensity: 0,
      sweepPhase: 0,
      trailStampDist: 0,
      lastTrailPos: null,
      aimPreview: null,
      aimSweepPreview: null,
      previewDirty: true,
      houseEval: null,
      aiPlan: null,
      aiThinkTimer: 0,
      settleTimer: 0,
      cameraShake: 0,
      particles: [],
      shockwaves: [],
      banner: null,
      showLoupe: true,
      muted: false,
      stats: { collisions: 0, sweptMeters: 0 },
    };

    this.hud = new BonspielHud({
      onSetSpinDir: (dir) => this.setSpinDir(dir),
      onSetSpinStrength: (strength) => this.setSpinStrength(strength),
      onSetPower: (p) => this.setManualPower(p),
      onActionDown: () => {
        this.audio.unlock();
        this.input.actionBtnDown = true;
        if (this.state.phase === 'aiming' && this.state.isHumanTurn) {
          this.beginCharge('button');
        }
      },
      onActionUp: () => {
        this.input.actionBtnDown = false;
        if (this.state.isCharging && this.state.chargeOrigin === 'button') {
          this.releaseChargedShot();
        }
      },
      onToggleMute: () => this.toggleMute(),
      onToggleLoupe: () => this.toggleLoupe(),
      onOpenTitle: () => this.openTitleMenu(),
      onAdvanceEnd: () => this.advanceToNextEnd(),
      onRestartMatch: () => this.startNewMatch(),
      onSelectOption: (key, val) => {
        this.audio.unlock();
        this.audio.playUiTick(580);
        if (key === 'mode') this.options.mode = val;
        else if (key === 'difficulty') this.options.difficulty = val;
        else if (key === 'preset') this.options.presetId = val;
      },
      onStartMatch: () => {
        this.audio.unlock();
        this.audio.playUiTick(740);
        this.startNewMatch();
      },
    });

    this.input = new CurlingInputController(this.canvas, this.ice, {
      onUserGesture: () => this.audio.unlock(),
      onPointerAim: (wx, wy) => this.handlePointerAim(wx, wy),
      onToggleSpinDir: () => this.setSpinDir(-this.state.spinDir),
      onSetSpinDir: (d) => this.setSpinDir(d),
      onSetSpinStrength: (s) => this.setSpinStrength(s),
      onAdjustAimAngle: (delta) => this.adjustAimAngle(delta),
      onAdjustPower: (delta) => this.adjustManualPower(delta),
      onPrimaryDown: () => {
        if (this.state.phase === 'aiming' && this.state.isHumanTurn) {
          this.beginCharge('pointer');
          return true;
        }
        return false;
      },
      onPrimaryUp: (heldMs) => {
        if (this.state.isCharging && this.state.chargeOrigin === 'pointer') {
          // Very quick click (<165ms) fires at calibrated bar weight; longer hold uses charged meter!
          if (heldMs < 165) {
            this.state.isCharging = false;
            this.launchStone(this.state.aimAngle, this.state.power, this.state.spinDir, this.state.spinStrength);
          } else {
            this.releaseChargedShot();
          }
        }
      },
      onSpaceDown: () => {
        if (this.state.phase === 'title') {
          this.startNewMatch();
        } else if (this.state.phase === 'endSummary') {
          this.advanceToNextEnd();
        } else if (this.state.phase === 'matchOver') {
          this.startNewMatch();
        } else if (this.state.phase === 'aiming' && this.state.isHumanTurn) {
          this.beginCharge('space');
        }
      },
      onSpaceUp: () => {
        if (this.state.isCharging && this.state.chargeOrigin === 'space') {
          this.releaseChargedShot();
        }
      },
      onEnterConfirm: () => {
        if (this.state.phase === 'title') {
          this.startNewMatch();
        } else if (this.state.phase === 'endSummary') {
          this.advanceToNextEnd();
        } else if (this.state.phase === 'matchOver') {
          this.startNewMatch();
        } else if (this.state.phase === 'aiming' && this.state.isHumanTurn) {
          this.state.isCharging = false;
          this.launchStone(this.state.aimAngle, this.state.power, this.state.spinDir, this.state.spinStrength);
        }
      },
      onToggleMute: () => this.toggleMute(),
      onToggleLoupe: () => this.toggleLoupe(),
      onQuickRestartEnd: () => {
        if (this.state.phase === 'aiming' || this.state.phase === 'sliding') {
          this.startNewMatch();
        }
      },
    });

    this.lastFrameMs = performance.now();
    this.physicsAccum = 0;

    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());

    this.hud.buildScoreboardGrid(this.state.preset.ends, false);
    this.seedTitleShowcaseBoard();
    this.hud.sync(this.state);

    requestAnimationFrame((ts) => this.tick(ts));
  }

  handleResize() {
    const rect = this.stageEl.getBoundingClientRect();
    const w = Math.max(640, Math.round(rect.width));
    const h = Math.max(360, Math.round(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    this.ice.resize(w, h, dpr);
    // Redraw any existing persistent glaze trails after resize
    this.rebuildTrailCanvasFromPatches();
  }

  rebuildTrailCanvasFromPatches() {
    this.ice.clearTrails();
    const patches = this.state.glazePatches;
    for (let i = 0; i < patches.length; i++) {
      const g = patches[i];
      this.ice.stampBrushTrail(g.x, g.y, g.vx, g.vy, g.strength, g.team, g.phase);
    }
  }

  seedTitleShowcaseBoard() {
    // Attractive live curling house behind the title card so the arena feels alive immediately
    const { createStone } = window.CedarhallCurling.physics;
    const { evaluateHouse } = window.CedarhallCurling.rules;
    const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;

    this.state.stones = [
      createStone(1, 'red', G.teeX - 0.14, 0.12, 0, 0, 1, 1),
      createStone(2, 'yellow', G.teeX + 0.34, -0.36, 0, 0, -1, 1),
      createStone(3, 'red', G.teeX - 0.56, -0.45, 0, 0, 1, 1),
      createStone(4, 'yellow', 21.35, -0.18, 0, 0, 1, 1),
      createStone(5, 'yellow', G.teeX + 0.82, 0.58, 0, 0, -1, 1),
    ];
    this.state.glazePatches = [];
    for (let k = 0; k < 22; k++) {
      const t = k / 21;
      const x = 14.5 + t * 9.8;
      const y = -0.35 + t * t * 0.48;
      this.state.glazePatches.push({ x, y, vx: 1, vy: 0.08, radius: 0.32, strength: 0.78, team: 'red', phase: k * 1.15 });
    }
    this.rebuildTrailCanvasFromPatches();
    this.state.houseEval = evaluateHouse(this.state.stones);
  }

  openTitleMenu() {
    this.state.phase = 'title';
    this.state.isCharging = false;
    this.state.sweepIntensity = 0;
    this.audio.updateContinuous(0, 0, 0);
    this.hud.sync(this.state);
  }

  startNewMatch() {
    const { MATCH_PRESETS, AI_PROFILES } = window.CedarhallCurling.constants;
    const preset = MATCH_PRESETS[this.options.presetId] || MATCH_PRESETS.quick;
    const aiProfile = AI_PROFILES[this.options.difficulty] || AI_PROFILES.provincial;

    this.state.mode = this.options.mode;
    this.state.preset = preset;
    this.state.aiProfile = aiProfile;
    this.state.currentEnd = 1;
    this.state.hammer = 'yellow'; // Red opens End 1 so human acts immediately; Yellow gets End 1 Hammer
    this.state.scores = { red: 0, yellow: 0 };
    this.state.endHistory = [];
    this.state.stats = { collisions: 0, sweptMeters: 0 };

    this.hud.buildScoreboardGrid(preset.ends, false);
    this.beginEnd(1);
    this.showBanner('MATCH UNDERWAY', `End 1 of ${preset.ends} · Yellow holds opening Hammer`, '#e8c476', 2.4);
  }

  beginEnd(endNumber) {
    const { evaluateHouse } = window.CedarhallCurling.rules;
    this.state.currentEnd = endNumber;
    this.state.stones = [];
    this.state.glazePatches = [];
    this.state.particles = [];
    this.state.shockwaves = [];
    this.state.nextStoneId = 1;
    this.state.shotsThrownInEnd = 0;
    this.state.redThrown = 0;
    this.state.yellowThrown = 0;
    this.state.activeStoneId = null;
    this.state.sweepIntensity = 0;
    this.state.isCharging = false;
    this.ice.clearTrails();
    this.state.houseEval = evaluateHouse(this.state.stones);

    this.prepareNextTurn();
  }

  prepareNextTurn() {
    const { getThrowOrderTeam } = window.CedarhallCurling.rules;
    const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
    const totalShots = this.state.preset.stonesPerTeam * 2;

    if (this.state.shotsThrownInEnd >= totalShots) {
      this.concludeEnd();
      return;
    }

    const team = getThrowOrderTeam(this.state.hammer, this.state.shotsThrownInEnd);
    this.state.currentTeam = team;
    this.state.isHumanTurn = this.state.mode === 'pvp' || team === 'red';
    this.state.phase = 'aiming';
    this.state.isCharging = false;
    this.state.sweepIntensity = 0;
    this.state.activeStoneId = null;
    this.state.aiPlan = null;

    if (this.state.isHumanTurn) {
      // Smart default aim aimed near the button with balanced draw weight
      this.state.skipTarget = { x: G.teeX, y: 0 };
      this.state.aimAngle = this.state.spinDir > 0 ? -0.044 : 0.044;
      this.state.power = 0.53;
      this.state.recommendedPower = 0.53;
      this.state.manualPowerLocked = false;
      this.state.shotCallLabel = this.state.shotsThrownInEnd === totalShots - 1
        ? 'HAMMER · LAST STONE'
        : 'DRAW TO BUTTON';
      this.state.previewDirty = true;
    } else {
      // Queue AI Skip analysis with brief realistic reading-the-ice pause
      this.state.aiThinkTimer = 0.72;
      this.state.shotCallLabel = `${this.state.aiProfile.name.toUpperCase()} READING HOUSE`;
    }

    this.hud.sync(this.state);
  }

  setSpinDir(dir) {
    if (this.state.phase !== 'aiming' || !this.state.isHumanTurn) return;
    const next = dir >= 0 ? 1 : -1;
    if (next === this.state.spinDir) return;
    this.state.spinDir = next;
    this.state.previewDirty = true;
    this.audio.playUiTick(next > 0 ? 640 : 520);
    this.hud.sync(this.state);
  }

  setSpinStrength(val) {
    if (this.state.phase !== 'aiming' || !this.state.isHumanTurn) return;
    this.state.spinStrength = Math.max(0.55, Math.min(1.45, val));
    this.state.previewDirty = true;
    this.audio.playUiTick(600);
    this.hud.sync(this.state);
  }

  setManualPower(p) {
    if (this.state.phase !== 'aiming' || !this.state.isHumanTurn) return;
    this.state.power = Math.max(0.10, Math.min(1, p));
    this.state.manualPowerLocked = true;
    this.state.previewDirty = true;
    this.updateShotCallLabel();
    this.hud.sync(this.state);
  }

  adjustManualPower(delta) {
    if (this.state.phase !== 'aiming' || !this.state.isHumanTurn) return;
    this.setManualPower(this.state.power + delta);
  }

  adjustAimAngle(delta) {
    if (this.state.phase !== 'aiming' || !this.state.isHumanTurn) return;
    const { PHYSICS_CONFIG: P } = window.CedarhallCurling.constants;
    const maxAng = (P.maxAimAngleDeg * Math.PI) / 180;
    this.state.aimAngle = Math.max(-maxAng, Math.min(maxAng, this.state.aimAngle + delta));
    this.state.previewDirty = true;
    this.hud.sync(this.state);
  }

  handlePointerAim(wx, wy) {
    if (this.state.phase !== 'aiming' || !this.state.isHumanTurn || this.state.isCharging) return;
    const { SHEET_GEOMETRY: G, PHYSICS_CONFIG: P } = window.CedarhallCurling.constants;

    const clampedX = Math.max(G.farHogX - 1.5, Math.min(G.backX + 0.4, wx));
    const clampedY = Math.max(-G.halfWidth + 0.25, Math.min(G.halfWidth - 0.25, wy));
    this.state.skipTarget = { x: clampedX, y: clampedY };

    const rawAng = Math.atan2(clampedY, Math.max(4.5, clampedX - G.hackX));
    const maxAng = (P.maxAimAngleDeg * Math.PI) / 180;
    this.state.aimAngle = Math.max(-maxAng, Math.min(maxAng, rawAng));

    // Estimate recommended draw/guard/takeout weight from cursor position on ice
    let targetPower;
    if (clampedX < G.farHogX + 0.5) {
      targetPower = 0.28;
    } else if (clampedX <= G.backX - 0.1) {
      // Smooth calibrated mapping across guard zone & house
      const t = (clampedX - G.farHogX) / (G.backX - G.farHogX);
      targetPower = 0.28 + t * 0.34;
    } else {
      targetPower = 0.80;
    }
    this.state.recommendedPower = Math.max(0.22, Math.min(0.95, targetPower));
    // Preserve manually dialed weight (e.g., Takeout/Peel set via bar or wheel) while aiming with mouse!
    if (!this.state.manualPowerLocked) {
      this.state.power = this.state.recommendedPower;
    }
    this.state.previewDirty = true;
    this.updateShotCallLabel();
  }

  updateShotCallLabel() {
    const p = this.state.isCharging ? this.state.chargePower : this.state.power;
    const preview = this.state.aimPreview;
    if (preview && preview.firstHit) {
      this.state.shotCallLabel = p >= 0.84 ? 'POWER PEEL / DOUBLE' : (p >= 0.63 ? 'TAKEOUT HIT' : 'TAP / RAISE');
    } else if (p < 0.40) {
      this.state.shotCallLabel = Math.abs(this.state.skipTarget.y) < 0.55 ? 'CENTER GUARD' : 'CORNER GUARD';
    } else if (p <= 0.62) {
      this.state.shotCallLabel = 'DRAW TO HOUSE';
    } else {
      this.state.shotCallLabel = 'WEIGHTED HIT';
    }
  }

  beginCharge(origin) {
    if (this.state.phase !== 'aiming' || !this.state.isHumanTurn) return;
    this.state.isCharging = true;
    this.state.chargeOrigin = origin;
    this.state.chargePower = 0.16;
    this.state.chargeDir = 1;
    this.audio.playUiTick(480);
    this.hud.sync(this.state);
  }

  releaseChargedShot() {
    if (!this.state.isCharging) return;
    const p = this.state.chargePower;
    this.state.isCharging = false;
    this.state.chargeOrigin = null;
    this.state.power = p;
    this.launchStone(this.state.aimAngle, p, this.state.spinDir, this.state.spinStrength);
  }

  launchStone(angleRad, power, spinDir, spinStrength) {
    const { SHEET_GEOMETRY: G, speedForPower } = window.CedarhallCurling.constants;
    const { createStone } = window.CedarhallCurling.physics;
    const { snapshotBoardState } = window.CedarhallCurling.rules;

    this.state.preShotSnapshot = snapshotBoardState(this.state.stones);

    const speed = speedForPower(power);
    const launchX = G.nearHogX;
    const launchY = Math.tan(angleRad) * (G.nearHogX - G.hackX) * 0.55;
    const stone = createStone(
      this.state.nextStoneId++,
      this.state.currentTeam,
      launchX,
      launchY,
      Math.cos(angleRad) * speed,
      Math.sin(angleRad) * speed,
      spinDir,
      spinStrength
    );
    stone.isActiveDelivery = true;
    this.state.stones.push(stone);

    if (this.state.currentTeam === 'red') this.state.redThrown++;
    else this.state.yellowThrown++;

    this.state.activeStoneId = stone.id;
    this.state.activeStoneTeam = stone.team;
    this.state.phase = 'sliding';
    this.state.sweepIntensity = 0;
    this.state.trailStampDist = 0;
    this.state.lastTrailPos = { x: stone.x, y: stone.y };
    this.audio.playReleaseWhoosh();
    this.hud.sync(this.state);
  }

  spawnImpactEffects(ev) {
    const count = Math.min(18, 6 + Math.round(ev.speed * 2.2));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * (1.2 + ev.speed * 0.5);
      this.state.particles.push({
        x: ev.x,
        y: ev.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 1.5 + Math.random() * 2.2,
        life: 0.25 + Math.random() * 0.25,
        maxLife: 0.5,
        color: i % 3 === 0 ? '#fef08a' : '#e0f2fe',
      });
    }
    this.state.shockwaves.push({
      x: ev.x,
      y: ev.y,
      strength: Math.min(1.5, ev.speed / 5.5),
      life: 0.34,
      maxLife: 0.34,
    });
    this.state.cameraShake = Math.min(1, this.state.cameraShake + ev.speed / 12);
    this.state.stats.collisions++;
    this.audio.playGraniteClack(ev.speed);
  }

  spawnSweepSparkles(x, y, intensity) {
    if (Math.random() > 0.45 + intensity * 0.4) return;
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.4 + Math.random() * 1.1;
      this.state.particles.push({
        x: x + (Math.random() - 0.5) * 0.26,
        y: y + (Math.random() - 0.5) * 0.34,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 1.2 + Math.random() * 1.9,
        life: 0.24 + Math.random() * 0.24,
        maxLife: 0.48,
        color: i === 0 ? '#ffffff' : '#bae6fd',
      });
    }
  }

  finishShot() {
    const { enforcePostShotRules, evaluateHouse } = window.CedarhallCurling.rules;
    const notices = enforcePostShotRules(
      this.state.stones,
      this.state.preShotSnapshot,
      this.state.activeStoneId,
      this.state.shotsThrownInEnd,
      this.state.preset.fgzRocks
    );

    const active = this.state.stones.find((s) => s.id === this.state.activeStoneId);
    if (active) active.isActiveDelivery = false;

    this.state.shotsThrownInEnd++;
    this.state.sweepIntensity = 0;
    this.state.houseEval = evaluateHouse(this.state.stones);
    this.audio.updateContinuous(0, 0, 0);

    if (notices.length > 0) {
      this.showBanner(notices[0].title, notices[0].detail, '#f87171', 2.4);
    }

    this.state.phase = 'settle';
    this.state.settleTimer = notices.length > 0 ? 1.1 : 0.45;
    this.hud.sync(this.state);
  }

  concludeEnd() {
    const { evaluateHouse, resolveHammerForNextEnd } = window.CedarhallCurling.rules;
    const evalRes = evaluateHouse(this.state.stones);
    this.state.houseEval = evalRes;

    const hammerHolder = this.state.hammer;
    const endRec = { red: 0, yellow: 0 };
    if (evalRes.winner === 'red') {
      endRec.red = evalRes.points;
      this.state.scores.red += evalRes.points;
    } else if (evalRes.winner === 'yellow') {
      endRec.yellow = evalRes.points;
      this.state.scores.yellow += evalRes.points;
    }
    this.state.endHistory.push(endRec);

    // Rotate Hammer according to official curling rules
    this.state.hammer = resolveHammerForNextEnd(hammerHolder, evalRes.winner);

    const closestCm = evalRes.ranked.length > 0 ? Math.round(evalRes.ranked[0].dist * 100) : null;
    const reachedEndLimit = this.state.currentEnd >= this.state.preset.ends;
    const isTied = this.state.scores.red === this.state.scores.yellow;

    if (reachedEndLimit && !isTied) {
      this.state.phase = 'matchOver';
      this.audio.playEndChime(this.state.scores.red > this.state.scores.yellow, false);
      this.hud.populateMatchOver(this.state);
      this.hud.sync(this.state);
      return;
    }

    // If tied at regulation end, add Extra End column to scoreboard!
    if (reachedEndLimit && isTied) {
      this.hud.buildScoreboardGrid(this.state.preset.ends, true);
    }

    this.state.phase = 'endSummary';
    this.audio.playEndChime(evalRes.winner === 'red', !evalRes.winner);
    this.hud.populateEndSummary(this.state, {
      winner: evalRes.winner,
      points: evalRes.points,
      hammerHolder,
      closestCm,
    });
    this.hud.sync(this.state);
  }

  advanceToNextEnd() {
    if (this.state.phase !== 'endSummary') return;
    this.audio.playUiTick(680);
    this.beginEnd(this.state.currentEnd + 1);
  }

  toggleMute() {
    this.state.muted = !this.state.muted;
    this.audio.setMuted(this.state.muted);
    this.hud.sync(this.state);
  }

  toggleLoupe() {
    this.state.showLoupe = !this.state.showLoupe;
    this.audio.playUiTick(560);
    this.hud.sync(this.state);
  }

  showBanner(title, detail, accent, duration) {
    this.state.banner = {
      title,
      detail,
      accent: accent || '#e8c476',
      timer: duration || 2.0,
    };
  }

  refreshAimPreviews() {
    if (!this.state.previewDirty) return;
    this.state.previewDirty = false;
    const { predictDeliveryPath } = window.CedarhallCurling.physics;
    const p = this.state.isCharging ? this.state.chargePower : this.state.power;
    this.state.aimPreview = predictDeliveryPath(
      this.state.stones,
      this.state.aimAngle,
      p,
      this.state.spinDir,
      this.state.spinStrength,
      this.state.glazePatches,
      0
    );
    // Only show "IF SWEPT" ghost for guard/draw weights where sweeping visibly stretches the draw!
    if (p <= 0.64 && (!this.state.aimPreview.firstHit)) {
      this.state.aimSweepPreview = predictDeliveryPath(
        this.state.stones,
        this.state.aimAngle,
        p,
        this.state.spinDir,
        this.state.spinStrength,
        this.state.glazePatches,
        0.92
      );
    } else {
      this.state.aimSweepPreview = null;
    }
    this.updateShotCallLabel();
  }

  tick(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    const timeSec = nowMs / 1000;

    this.input.pollContinuous(dt);
    this.update(dt, timeSec);
    this.renderer.drawFrame(this.state, timeSec);

    requestAnimationFrame((ts) => this.tick(ts));
  }

  update(dt, timeSec) {
    const { PHYSICS_CONFIG: P } = window.CedarhallCurling.constants;
    const { stepPhysicsTick } = window.CedarhallCurling.physics;
    const { evaluateHouse } = window.CedarhallCurling.rules;
    const { chooseAiShot, computeAiSweepIntensity } = window.CedarhallCurling.ai;

    if (this.state.cameraShake > 0) {
      this.state.cameraShake = Math.max(0, this.state.cameraShake - dt * 3.8);
    }
    if (this.state.banner) {
      this.state.banner.timer -= dt;
      if (this.state.banner.timer <= 0) this.state.banner = null;
    }

    // Update particles & collision shockwaves
    for (let i = this.state.particles.length - 1; i >= 0; i--) {
      const pt = this.state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) this.state.particles.splice(i, 1);
    }
    for (let i = this.state.shockwaves.length - 1; i >= 0; i--) {
      const w = this.state.shockwaves[i];
      w.life -= dt;
      if (w.life <= 0) this.state.shockwaves.splice(i, 1);
    }

    // Phase-specific logic
    if (this.state.phase === 'aiming') {
      if (this.state.isHumanTurn) {
        if (this.state.isCharging) {
          this.state.chargePower += this.state.chargeDir * dt * 0.68;
          if (this.state.chargePower >= 1.0) {
            this.state.chargePower = 1.0;
            this.state.chargeDir = -1;
          } else if (this.state.chargePower <= 0.14) {
            this.state.chargePower = 0.14;
            this.state.chargeDir = 1;
          }
          this.state.previewDirty = true;
        }
        this.refreshAimPreviews();
        this.hud.sync(this.state);
      } else {
        this.state.aiThinkTimer -= dt;
        if (this.state.aiThinkTimer <= 0) {
          const plan = chooseAiShot(this.state, this.state.aiProfile);
          this.state.aiPlan = plan;
          this.state.aimAngle = plan.angle;
          this.state.power = plan.power;
          this.state.spinDir = plan.spinDir;
          this.state.spinStrength = plan.spinStrength;
          this.state.shotCallLabel = `${this.state.aiProfile.name.toUpperCase()} · ${plan.label}`;
          this.showBanner(plan.label, `${this.state.aiProfile.name} delivers (${plan.spinDir > 0 ? 'In-Turn' : 'Out-Turn'})`, '#facc15', 1.6);
          this.launchStone(plan.angle, plan.power, plan.spinDir, plan.spinStrength);
        }
      }
      return;
    }

    if (this.state.phase === 'sliding') {
      const active = this.state.stones.find((s) => s.id === this.state.activeStoneId && s.inPlay);
      const humanControlsSweep = this.state.mode === 'pvp' || this.state.activeStoneTeam === 'red';

      let targetSweep = 0;
      if (active) {
        targetSweep = humanControlsSweep
          ? this.input.getHumanSweepIntensity()
          : computeAiSweepIntensity(active, this.state.aiPlan, this.state.aiProfile);
      }
      this.state.sweepIntensity += (targetSweep - this.state.sweepIntensity) * Math.min(1, dt * 16);
      if (this.state.sweepIntensity < 0.02) this.state.sweepIntensity = 0;

      if (this.state.sweepIntensity > 0.06) {
        this.state.sweepPhase += dt * (18 + this.state.sweepIntensity * 12);
      }

      // Fixed 120Hz physics accumulator
      this.physicsAccum += dt;
      const events = [];
      let stillMoving = true;

      while (this.physicsAccum >= P.fixedDt) {
        this.physicsAccum -= P.fixedDt;
        const sweepCfg = active && this.state.sweepIntensity > 0.05
          ? { intensity: this.state.sweepIntensity, targetStoneId: active.id }
          : null;
        stillMoving = stepPhysicsTick(this.state.stones, P.fixedDt, sweepCfg, this.state.glazePatches, events);
        if (!stillMoving) {
          this.physicsAccum = 0;
          break;
        }
      }

      // Handle collision and out-of-play events
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === 'collision') {
          this.spawnImpactEffects(ev);
          if (ev.speed > 4.2) {
            this.showBanner('GRANITE TAKEOUT!', 'Clean hit on the nose', '#fb923c', 1.25);
          }
        }
      }

      // Paint persistent swept brush trails & frost spray ahead of active sliding stone
      if (active && active.inPlay) {
        const speed = Math.hypot(active.vx, active.vy);
        if (speed > 0.25 && this.state.lastTrailPos) {
          const stepDist = Math.hypot(active.x - this.state.lastTrailPos.x, active.y - this.state.lastTrailPos.y);
          if (stepDist >= 0.16) {
            const ux = active.vx / speed;
            const uy = active.vy / speed;
            if (this.state.sweepIntensity > 0.08) {
              const bx = active.x + ux * 0.44;
              const by = active.y + uy * 0.44;
              this.state.glazePatches.push({
                x: bx,
                y: by,
                vx: active.vx,
                vy: active.vy,
                radius: 0.34,
                strength: this.state.sweepIntensity,
                team: active.team,
                phase: this.state.sweepPhase,
              });
              if (this.state.glazePatches.length > 260) {
                this.state.glazePatches.shift();
              }
              this.ice.stampBrushTrail(bx, by, active.vx, active.vy, this.state.sweepIntensity, active.team, this.state.sweepPhase);
              this.spawnSweepSparkles(bx, by, this.state.sweepIntensity);
              this.state.stats.sweptMeters += stepDist * this.state.sweepIntensity;
            } else {
              this.ice.stampStoneWake(active.x, active.y, active.vx, active.vy, speed);
            }
            this.state.lastTrailPos = { x: active.x, y: active.y };
          }
        }
      }

      // Live audio & house evaluation during slide
      let maxSpd = 0;
      for (let i = 0; i < this.state.stones.length; i++) {
        const s = this.state.stones[i];
        if (s.inPlay) maxSpd = Math.max(maxSpd, Math.hypot(s.vx, s.vy));
      }
      this.audio.updateContinuous(maxSpd, this.state.sweepIntensity, timeSec);
      this.state.houseEval = evaluateHouse(this.state.stones);
      this.hud.sync(this.state);

      if (!stillMoving) {
        this.finishShot();
      }
      return;
    }

    if (this.state.phase === 'settle') {
      this.state.settleTimer -= dt;
      if (this.state.settleTimer <= 0) {
        this.prepareNextTurn();
      }
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.CedarhallCurling.app = new CedarhallCurlingGame();
});
