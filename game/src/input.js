'use strict';

// Unified Mouse & Keyboard Input Controller for Cedarhall Curling:
// - Mouse move over sheet aims skip's target broom and calculates draw weight hint
// - Right-click or Q/E/C toggles In-Turn (CW) vs Out-Turn (CCW) curl
// - Hold Left-Click or Hold Space charges delivery power; release throws stone
// - Quick Enter (or mouse wheel + Enter) throws at current calibrated weight
// - During slide: hold Space, hold Left-Click, or scrub mouse to sweep vigorously!

class CurlingInputController {
  constructor(canvas, iceCache, handlers) {
    this.canvas = canvas;
    this.ice = iceCache;
    this.handlers = handlers;

    this.keys = Object.create(null);
    this.mouseDown = false;
    this.actionBtnDown = false;
    this.scrubEnergy = 0;
    this.lastPointerX = 0;
    this.lastPointerY = 0;
    this.pointerDownTime = 0;
    this.pointerCharging = false;

    this.bindEvents();
  }

  bindEvents() {
    const canvas = this.canvas;

    canvas.addEventListener('pointermove', (ev) => {
      const rect = canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const dist = Math.hypot(sx - this.lastPointerX, sy - this.lastPointerY);
      this.lastPointerX = sx;
      this.lastPointerY = sy;

      if (this.mouseDown) {
        this.scrubEnergy = Math.min(1, this.scrubEnergy + dist * 0.018);
      }

      if (this.ice.layout) {
        const w = this.ice.screenToWorld(sx, sy);
        this.handlers.onPointerAim(w.x, w.y);
      }
    });

    canvas.addEventListener('pointerdown', (ev) => {
      this.handlers.onUserGesture();
      if (ev.button === 2) {
        this.handlers.onToggleSpinDir();
        return;
      }
      if (ev.button !== 0) return;

      const rect = canvas.getBoundingClientRect();
      this.lastPointerX = ev.clientX - rect.left;
      this.lastPointerY = ev.clientY - rect.top;
      this.mouseDown = true;
      this.pointerDownTime = performance.now();

      if (this.ice.layout) {
        const w = this.ice.screenToWorld(this.lastPointerX, this.lastPointerY);
        this.handlers.onPointerAim(w.x, w.y);
      }
      this.pointerCharging = this.handlers.onPrimaryDown();
    });

    window.addEventListener('pointerup', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      if (!this.mouseDown) return;
      this.mouseDown = false;
      const heldMs = performance.now() - this.pointerDownTime;
      if (this.pointerCharging) {
        this.pointerCharging = false;
        this.handlers.onPrimaryUp(heldMs);
      }
    });

    canvas.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
    });

    canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const delta = ev.deltaY < 0 ? 0.025 : -0.025;
      this.handlers.onAdjustPower(delta);
    }, { passive: false });

    window.addEventListener('keydown', (ev) => {
      this.handlers.onUserGesture();
      const code = ev.code;

      if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
        ev.preventDefault();
      }

      if (!this.keys[code]) {
        this.keys[code] = true;
        this.handleKeyPressOnce(code);
      }
    });

    window.addEventListener('keyup', (ev) => {
      const code = ev.code;
      this.keys[code] = false;
      if (code === 'Space') {
        this.handlers.onSpaceUp();
      }
    });
  }

  handleKeyPressOnce(code) {
    if (code === 'KeyQ') this.handlers.onSetSpinDir(-1);
    else if (code === 'KeyE') this.handlers.onSetSpinDir(1);
    else if (code === 'KeyC') this.handlers.onToggleSpinDir();
    else if (code === 'Digit1') this.handlers.onSetSpinStrength(0.65);
    else if (code === 'Digit2') this.handlers.onSetSpinStrength(1.0);
    else if (code === 'Digit3') this.handlers.onSetSpinStrength(1.35);
    else if (code === 'KeyM') this.handlers.onToggleMute();
    else if (code === 'KeyH' || code === 'KeyZ') this.handlers.onToggleLoupe();
    else if (code === 'KeyR') this.handlers.onQuickRestartEnd();
    else if (code === 'Enter') this.handlers.onEnterConfirm();
    else if (code === 'Space') this.handlers.onSpaceDown();
  }

  pollContinuous(dt) {
    // Smooth keyboard aiming & fine power adjustment
    let angleDelta = 0;
    if (this.keys.ArrowUp || this.keys.KeyW) angleDelta -= 1;
    if (this.keys.ArrowDown || this.keys.KeyS) angleDelta += 1;
    if (angleDelta !== 0) {
      this.handlers.onAdjustAimAngle(angleDelta * dt * 0.22);
    }

    let powerDelta = 0;
    if (this.keys.ArrowRight || this.keys.KeyD) powerDelta += 1;
    if (this.keys.ArrowLeft || this.keys.KeyA) powerDelta -= 1;
    if (powerDelta !== 0) {
      this.handlers.onAdjustPower(powerDelta * dt * 0.42);
    }

    // Decay scrub boost smoothly
    this.scrubEnergy = Math.max(0, this.scrubEnergy - dt * 2.4);
  }

  getHumanSweepIntensity() {
    const held = Boolean(this.keys.Space || this.mouseDown || this.actionBtnDown);
    if (!held) return 0;
    // Holding Space or Left-Click gives strong 82% sweep; scrubbing mouse boosts to full 100% "HARD!"
    return Math.min(1, 0.82 + this.scrubEnergy * 0.25);
  }
}

window.CedarhallCurling = window.CedarhallCurling || {};
window.CedarhallCurling.input = {
  CurlingInputController,
};
