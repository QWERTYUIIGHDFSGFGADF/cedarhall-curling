'use strict';

// Authentic Bonspiel Scoreboard & Tactical Controls HUD Controller:
// Syncs end-by-end scoreboard grid, golden Hammer badge, stone counters, curl selector,
// power/sweep telemetry bar, and start / end-summary / match-over overlays.

class BonspielHud {
  constructor(callbacks) {
    this.cb = callbacks;
    this.els = {
      endPill: document.getElementById('hud-end-pill'),
      phasePill: document.getElementById('hud-phase-pill'),
      redName: document.getElementById('hud-red-name'),
      yellowName: document.getElementById('hud-yellow-name'),
      redHammer: document.getElementById('hud-red-hammer'),
      yellowHammer: document.getElementById('hud-yellow-hammer'),
      redTotal: document.getElementById('hud-red-total'),
      yellowTotal: document.getElementById('hud-yellow-total'),
      scoreboardCols: document.getElementById('scoreboard-ends-head'),
      scoreboardRedRow: document.getElementById('scoreboard-red-cells'),
      scoreboardYellowRow: document.getElementById('scoreboard-yellow-cells'),
      btnOutTurn: document.getElementById('btn-turn-ccw'),
      btnInTurn: document.getElementById('btn-turn-cw'),
      spinSelect: document.getElementById('spin-level-group'),
      weightFill: document.getElementById('weight-bar-fill'),
      weightTarget: document.getElementById('weight-bar-target'),
      weightLabel: document.getElementById('weight-zone-label'),
      weightReadout: document.getElementById('weight-speed-readout'),
      meterHeading: document.getElementById('meter-heading'),
      sweepBarWrap: document.getElementById('sweep-meter-wrap'),
      weightBarWrap: document.getElementById('weight-meter-wrap'),
      sweepFill: document.getElementById('sweep-bar-fill'),
      sweepReadout: document.getElementById('sweep-status-readout'),
      shotCallBadge: document.getElementById('shot-call-badge'),
      actionBtn: document.getElementById('btn-primary-action'),
      btnMute: document.getElementById('btn-mute'),
      btnLoupe: document.getElementById('btn-loupe'),
      btnHelp: document.getElementById('btn-help'),
      btnRestart: document.getElementById('btn-restart'),
      titleModal: document.getElementById('modal-title'),
      endModal: document.getElementById('modal-end'),
      matchModal: document.getElementById('modal-match'),
      helpModal: document.getElementById('modal-help'),
      endTitle: document.getElementById('end-modal-title'),
      endSub: document.getElementById('end-modal-sub'),
      endDetails: document.getElementById('end-modal-details'),
      endHammerNotice: document.getElementById('end-modal-hammer'),
      btnNextEnd: document.getElementById('btn-next-end'),
      matchTitle: document.getElementById('match-modal-title'),
      matchScore: document.getElementById('match-modal-score'),
      matchStats: document.getElementById('match-modal-stats'),
      btnPlayAgain: document.getElementById('btn-play-again'),
      liveStatus: document.getElementById('sr-status'),
    };

    this.bindControls();
  }

  bindControls() {
    const e = this.els;

    e.btnOutTurn.addEventListener('click', () => this.cb.onSetSpinDir(-1));
    e.btnInTurn.addEventListener('click', () => this.cb.onSetSpinDir(1));

    const spinBtns = e.spinSelect.querySelectorAll('[data-spin]');
    for (let i = 0; i < spinBtns.length; i++) {
      spinBtns[i].addEventListener('click', (ev) => {
        const val = parseFloat(ev.currentTarget.getAttribute('data-spin'));
        this.cb.onSetSpinStrength(val);
      });
    }

    // Weight bar direct click/drag allows precise weight tuning with mouse as well as hold-to-charge
    const track = document.getElementById('weight-bar-track');
    let draggingTrack = false;
    const applyTrackPointer = (clientX) => {
      const rect = track.getBoundingClientRect();
      const ratio = Math.max(0.05, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      this.cb.onSetPower(ratio);
    };
    track.addEventListener('pointerdown', (ev) => {
      draggingTrack = true;
      track.setPointerCapture(ev.pointerId);
      applyTrackPointer(ev.clientX);
    });
    track.addEventListener('pointermove', (ev) => {
      if (draggingTrack) applyTrackPointer(ev.clientX);
    });
    track.addEventListener('pointerup', () => {
      draggingTrack = false;
    });

    e.actionBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.cb.onActionDown();
    });
    window.addEventListener('pointerup', () => {
      this.cb.onActionUp();
    });

    e.btnMute.addEventListener('click', () => this.cb.onToggleMute());
    e.btnLoupe.addEventListener('click', () => this.cb.onToggleLoupe());
    e.btnHelp.addEventListener('click', () => this.toggleHelpModal());
    e.btnRestart.addEventListener('click', () => this.cb.onOpenTitle());
    e.btnNextEnd.addEventListener('click', () => this.cb.onAdvanceEnd());
    e.btnPlayAgain.addEventListener('click', () => this.cb.onRestartMatch());

    document.getElementById('btn-close-help').addEventListener('click', () => {
      e.helpModal.classList.add('hidden');
    });

    // Title screen option selectors
    const bindChoiceGroup = (containerId, attr, handler) => {
      const wrap = document.getElementById(containerId);
      const buttons = wrap.querySelectorAll(`[${attr}]`);
      for (let i = 0; i < buttons.length; i++) {
        buttons[i].addEventListener('click', (ev) => {
          for (let j = 0; j < buttons.length; j++) buttons[j].classList.remove('active');
          ev.currentTarget.classList.add('active');
          handler(ev.currentTarget.getAttribute(attr));
        });
      }
    };

    bindChoiceGroup('opt-mode', 'data-mode', (v) => this.cb.onSelectOption('mode', v));
    bindChoiceGroup('opt-difficulty', 'data-diff', (v) => this.cb.onSelectOption('difficulty', v));
    bindChoiceGroup('opt-preset', 'data-preset', (v) => this.cb.onSelectOption('preset', v));

    document.getElementById('btn-start-match').addEventListener('click', () => {
      this.cb.onStartMatch();
    });
  }

  toggleHelpModal() {
    this.els.helpModal.classList.toggle('hidden');
  }

  buildScoreboardGrid(totalEnds, includeExtra) {
    const count = totalEnds + (includeExtra ? 1 : 0);
    let headHtml = '';
    let redHtml = '';
    let yelHtml = '';
    for (let i = 1; i <= count; i++) {
      const isExtra = i > totalEnds;
      const lbl = isExtra ? 'EX' : String(i);
      headHtml += `<span class="sb-cell" data-end="${i}">${lbl}</span>`;
      redHtml += `<span class="sb-cell" data-team="red" data-end="${i}">·</span>`;
      yelHtml += `<span class="sb-cell" data-team="yellow" data-end="${i}">·</span>`;
    }
    this.els.scoreboardCols.innerHTML = headHtml;
    this.els.scoreboardRedRow.innerHTML = redHtml;
    this.els.scoreboardYellowRow.innerHTML = yelHtml;
  }

  sync(state) {
    const { describeWeightZone, speedForPower } = window.CedarhallCurling.constants;
    const e = this.els;

    // 1. Top scoreboard: End badge, team labels, golden Hammer indicators, end-by-end table
    const isExtra = state.currentEnd > state.preset.ends;
    e.endPill.textContent = isExtra
      ? 'EXTRA END'
      : `END ${state.currentEnd} / ${state.preset.ends}`;

    e.redName.textContent = state.mode === 'pvp' ? 'RED · P1' : 'RED · YOU';
    e.yellowName.textContent = state.mode === 'pvp'
      ? 'YELLOW · P2'
      : `YELLOW · ${state.aiProfile.name.toUpperCase()}`;

    e.redHammer.classList.toggle('active', state.hammer === 'red');
    e.yellowHammer.classList.toggle('active', state.hammer === 'yellow');

    e.redTotal.textContent = String(state.scores.red);
    e.yellowTotal.textContent = String(state.scores.yellow);

    const cols = e.scoreboardCols.querySelectorAll('.sb-cell');
    const redCells = e.scoreboardRedRow.querySelectorAll('.sb-cell');
    const yelCells = e.scoreboardYellowRow.querySelectorAll('.sb-cell');
    for (let i = 0; i < cols.length; i++) {
      const endNum = i + 1;
      const isCurrent = endNum === state.currentEnd && state.phase !== 'matchOver';
      cols[i].classList.toggle('current-end', isCurrent);
      redCells[i].classList.toggle('current-end', isCurrent);
      yelCells[i].classList.toggle('current-end', isCurrent);

      const rec = state.endHistory[i];
      if (rec) {
        redCells[i].textContent = String(rec.red);
        yelCells[i].textContent = String(rec.yellow);
        redCells[i].classList.toggle('scored', rec.red > 0);
        yelCells[i].classList.toggle('scored', rec.yellow > 0);
      } else {
        redCells[i].textContent = isCurrent ? '•' : '·';
        yelCells[i].textContent = isCurrent ? '•' : '·';
        redCells[i].classList.remove('scored');
        yelCells[i].classList.remove('scored');
      }
    }

    // 2. Live phase pill
    e.phasePill.className = 'phase-pill';
    if (state.phase === 'title') {
      e.phasePill.textContent = 'READY ON SHEET B';
    } else if (state.phase === 'aiming') {
      if (state.isHumanTurn) {
        const who = state.currentTeam === 'red' ? 'RED' : 'YELLOW';
        e.phasePill.textContent = state.isCharging ? `${who} · CHARGING WEIGHT` : `${who} TURN · AIM & THROW`;
        e.phasePill.classList.add(state.currentTeam === 'red' ? 'team-red' : 'team-yellow');
      } else {
        e.phasePill.textContent = `${state.aiProfile.name.toUpperCase()} · READING ICE`;
        e.phasePill.classList.add('team-yellow');
      }
    } else if (state.phase === 'sliding') {
      if (state.activeStoneTeam === 'red' || state.mode === 'pvp') {
        e.phasePill.textContent = state.sweepIntensity > 0.1 ? 'SWEEPING HARD!' : 'SLIDING · [SPACE] SWEEP';
        e.phasePill.classList.add('phase-sweep');
      } else {
        e.phasePill.textContent = state.sweepIntensity > 0.1 ? 'AI SWEEPING!' : 'AI STONE IN PLAY';
        e.phasePill.classList.add('team-yellow');
      }
    } else if (state.phase === 'endSummary') {
      e.phasePill.textContent = `END ${state.currentEnd} COMPLETE`;
      e.phasePill.classList.add('phase-score');
    } else if (state.phase === 'matchOver') {
      e.phasePill.textContent = 'FINAL SCORE';
      e.phasePill.classList.add('phase-score');
    }

    // 3. Curl & spin selector states
    e.btnOutTurn.classList.toggle('active', state.spinDir < 0);
    e.btnInTurn.classList.toggle('active', state.spinDir > 0);
    const spinBtns = e.spinSelect.querySelectorAll('[data-spin]');
    for (let i = 0; i < spinBtns.length; i++) {
      const val = parseFloat(spinBtns[i].getAttribute('data-spin'));
      spinBtns[i].classList.toggle('active', Math.abs(val - state.spinStrength) < 0.08);
    }

    // 4. Weight Gauge vs Live Sweep Telemetry Gauge
    const inSlide = state.phase === 'sliding';
    e.weightBarWrap.classList.toggle('hidden', inSlide);
    e.sweepBarWrap.classList.toggle('hidden', !inSlide);

    if (!inSlide) {
      const displayPower = state.isCharging ? state.chargePower : state.power;
      const zone = describeWeightZone(displayPower);
      const speed = speedForPower(displayPower);
      e.meterHeading.textContent = state.isCharging
        ? 'RELEASING — LET GO AT TARGET WEIGHT'
        : 'DELIVERY WEIGHT (HOLD SPACE / LEFT-CLICK TO THROW)';
      e.weightFill.style.width = `${(displayPower * 100).toFixed(1)}%`;
      e.weightFill.style.background = `linear-gradient(90deg, #38bdf8 0%, ${zone.color} 100%)`;
      e.weightTarget.style.left = `${(state.recommendedPower * 100).toFixed(1)}%`;
      e.weightLabel.textContent = zone.label;
      e.weightLabel.style.color = zone.color;
      e.weightReadout.textContent = `${speed.toFixed(1)} m/s`;
      e.shotCallBadge.textContent = state.shotCallLabel || 'DRAW TO HOUSE';
    } else {
      const active = state.stones.find((s) => s.id === state.activeStoneId);
      const spd = active ? Math.hypot(active.vx, active.vy) : 0;
      const pct = Math.round(state.sweepIntensity * 100);
      e.meterHeading.textContent = state.activeStoneTeam === 'red' || state.mode === 'pvp'
        ? 'SWEEP PRESSURE — HOLD SPACE OR SCRUB MOUSE AHEAD OF STONE'
        : `${state.aiProfile.name.toUpperCase()} SWEEPERS ON ICE`;
      e.sweepFill.style.width = `${pct}%`;
      e.sweepReadout.textContent = pct > 10
        ? `POLISHING ICE ${pct}% · ${spd.toFixed(1)} m/s`
        : `GLIDING FREE · ${spd.toFixed(1)} m/s`;
      e.shotCallBadge.textContent = state.shotCallLabel || 'IN PLAY';
    }

    // 5. Primary Action Button
    if (state.phase === 'aiming' && state.isHumanTurn) {
      e.actionBtn.disabled = false;
      e.actionBtn.textContent = state.isCharging ? 'RELEASE STONE!' : 'HOLD TO THROW';
      e.actionBtn.className = 'primary-action-btn mode-throw';
    } else if (state.phase === 'sliding' && (state.activeStoneTeam === 'red' || state.mode === 'pvp')) {
      e.actionBtn.disabled = false;
      e.actionBtn.textContent = state.sweepIntensity > 0.1 ? 'SWEEPING!' : 'HOLD TO SWEEP';
      e.actionBtn.className = 'primary-action-btn mode-sweep';
    } else {
      e.actionBtn.disabled = true;
      e.actionBtn.textContent = state.phase === 'aiming' ? 'AI AIMING...' : 'WATCHING...';
      e.actionBtn.className = 'primary-action-btn mode-wait';
    }

    // 6. Utility icon toggles
    e.btnMute.textContent = state.muted ? '🔇' : '🔊';
    e.btnMute.title = state.muted ? 'Unmute Audio (M)' : 'Mute Audio (M)';
    e.btnLoupe.classList.toggle('active', state.showLoupe);

    // 7. Modals visibility
    e.titleModal.classList.toggle('hidden', state.phase !== 'title');
    e.endModal.classList.toggle('hidden', state.phase !== 'endSummary');
    e.matchModal.classList.toggle('hidden', state.phase !== 'matchOver');
  }

  populateEndSummary(state, endResult) {
    const e = this.els;
    const isFinalScheduled = state.currentEnd >= state.preset.ends;
    const tiedAtRegulation = isFinalScheduled && state.scores.red === state.scores.yellow;

    if (!endResult.winner) {
      e.endTitle.textContent = `END ${state.currentEnd} · BLANK END (0 – 0)`;
      e.endSub.textContent = 'No stones counted in the 12-foot house.';
    } else {
      const teamLabel = endResult.winner === 'red' ? 'RED' : 'YELLOW';
      const stole = endResult.winner !== endResult.hammerHolder;
      const ptsWord = endResult.points === 1 ? '1 POINT' : `${endResult.points} POINTS`;
      e.endTitle.textContent = stole
        ? `${teamLabel} STEALS ${ptsWord}!`
        : `${teamLabel} SCORES ${ptsWord}!`;
      e.endSub.textContent = stole
        ? `${teamLabel} won the end without the Hammer — huge momentum swing!`
        : `${teamLabel} converted Last-Stone Hammer advantage cleanly.`;
    }

    const bestDist = endResult.closestCm !== null ? `${endResult.closestCm} cm from button` : 'No house stones';
    e.endDetails.innerHTML = `
      <div class="stat-chip"><span>Match Score</span><strong>RED ${state.scores.red} – ${state.scores.yellow} YEL</strong></div>
      <div class="stat-chip"><span>Shot Rock</span><strong>${bestDist}</strong></div>
    `;

    const nextHammer = state.hammer === 'red' ? 'RED (YOU)' : (state.mode === 'pvp' ? 'YELLOW (P2)' : state.aiProfile.name.toUpperCase());
    e.endHammerNotice.textContent = tiedAtRegulation
      ? `Tied after regulation! ${nextHammer} holds the Hammer for a Sudden-Death Extra End.`
      : `${nextHammer} holds the Hammer (Last Stone) for End ${state.currentEnd + 1}.`;

    e.btnNextEnd.textContent = tiedAtRegulation
      ? 'PLAY EXTRA END'
      : `START END ${state.currentEnd + 1}`;
    this.announce(`${e.endTitle.textContent} Score Red ${state.scores.red}, Yellow ${state.scores.yellow}.`);
  }

  populateMatchOver(state) {
    const e = this.els;
    const redWon = state.scores.red > state.scores.yellow;
    const title = state.mode === 'pvp'
      ? (redWon ? 'RED TEAM WINS THE BONSPIEL!' : 'YELLOW TEAM WINS THE BONSPIEL!')
      : (redWon ? 'CEDARHALL BONSPIEL CHAMPION!' : `${state.aiProfile.name.toUpperCase()} TAKES THE SHEET`);

    e.matchTitle.textContent = title;
    e.matchScore.innerHTML = `
      <span class="final-team red">RED <strong>${state.scores.red}</strong></span>
      <span class="final-dash">—</span>
      <span class="final-team yellow"><strong>${state.scores.yellow}</strong> YELLOW</span>
    `;
    e.matchStats.innerHTML = `
      <div class="stat-chip"><span>Ends Played</span><strong>${state.endHistory.length}</strong></div>
      <div class="stat-chip"><span>Takeout Hits</span><strong>${state.stats.collisions}</strong></div>
      <div class="stat-chip"><span>Ice Swept</span><strong>${state.stats.sweptMeters.toFixed(1)} m</strong></div>
    `;
    this.announce(`${title} Final score Red ${state.scores.red} to Yellow ${state.scores.yellow}.`);
  }

  announce(text) {
    if (this.els.liveStatus) this.els.liveStatus.textContent = text;
  }
}

window.CedarhallCurling = window.CedarhallCurling || {};
window.CedarhallCurling.hud = {
  BonspielHud,
};
