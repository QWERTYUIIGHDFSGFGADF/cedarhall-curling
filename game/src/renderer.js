'use strict';

// Overhead 2D Canvas Renderer for Cedarhall Curling:
// - 3D sculpted Scottish granite stones with speckled mineral texture & rotating gooseneck handles
// - Twin animated sweeping brooms, frost spray particles & collision shockwaves
// - Aiming curl trajectory preview (unswept + swept extension + collision deflection vector)
// - Caliper distance rings, counting stone badges, reserve stone racks & House Magnifier Loupe

class CurlingRenderer {
  constructor(canvas, iceCache) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ice = iceCache;
    this.granitePatternRed = null;
    this.granitePatternYellow = null;
  }

  drawFrame(state, timeSec) {
    const ctx = this.ctx;
    const L = this.ice.layout;
    if (!L) return;

    const dpr = this.ice.dpr;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Apply subtle impact camera micro-shake on heavy takeouts
    let shakeX = 0;
    let shakeY = 0;
    if (state.cameraShake > 0.01) {
      const mag = state.cameraShake * 5.5;
      shakeX = Math.sin(timeSec * 62) * mag;
      shakeY = Math.cos(timeSec * 53) * mag;
      ctx.translate(shakeX, shakeY);
    }

    // 1. Base rink deck, wooden rails, pebbled ice, and under-ice rings
    ctx.drawImage(this.ice.baseCanvas, 0, 0, this.ice.width, this.ice.height);

    // 2. Persistent swept brush trails on the ice surface
    ctx.drawImage(this.ice.trailCanvas, 0, 0, this.ice.width, this.ice.height);

    // 3. Wooden side stone racks displaying remaining unthrown rocks for both teams
    this.drawReserveStoneRacks(ctx, state);

    // 4. Aiming trajectory preview & skip's target broom during aiming phase
    if (state.phase === 'aiming' && state.isHumanTurn) {
      this.drawAimPreview(ctx, state, timeSec);
    }

    // 5. Caliper measurement rings & counting indicators around the Button
    this.drawHouseTelemetry(ctx, state, timeSec);

    // 6. All stones in play (with 3D granite shading & rotating gooseneck handles)
    const countingSet = new Set(state.houseEval ? state.houseEval.countingIds : []);
    for (let i = 0; i < state.stones.length; i++) {
      const s = state.stones[i];
      if (!s.inPlay) continue;
      const rankIdx = state.houseEval
        ? state.houseEval.ranked.findIndex((r) => r.id === s.id)
        : -1;
      const isCounting = countingSet.has(s.id);
      this.drawGraniteStone(ctx, s, isCounting ? rankIdx + 1 : 0, s.id === state.activeStoneId, timeSec);
    }

    // Draw the waiting stone at the hack during aiming phase
    if (state.phase === 'aiming') {
      const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
      const hackStone = {
        id: -1,
        team: state.currentTeam,
        x: G.hackX + 1.05,
        y: Math.tan(state.aimAngle) * 0.48,
        angle: state.aimAngle + (state.spinDir > 0 ? 0.35 : -0.35),
        spinDir: state.spinDir,
        vx: 0,
        vy: 0,
        impactFlash: 0,
      };
      this.drawGraniteStone(ctx, hackStone, 0, true, timeSec);
      this.drawSpinIndicatorBadge(ctx, hackStone, state.spinDir);
    }

    // 7. Animated twin sweeping brooms ahead of the active sliding stone
    if (state.phase === 'sliding' && state.activeStoneId !== null) {
      const active = state.stones.find((s) => s.id === state.activeStoneId && s.inPlay);
      if (active) {
        this.drawSweepingBrooms(ctx, active, state.sweepIntensity, state.sweepPhase, timeSec);
      }
    }

    // 8. Ice-spray frost sparkles & granite collision shockwaves
    this.drawParticlesAndEffects(ctx, state);

    // 9. On-canvas Live House Summary badge (top-right apron) & Zoomed House Loupe (bottom-left apron)
    this.drawRinkCornerBadges(ctx, state);
    const modalOpen = state.phase === 'title' || state.phase === 'endSummary' || state.phase === 'matchOver';
    if (state.showLoupe && !modalOpen && state.houseEval && state.houseEval.ranked.length > 0) {
      this.drawHouseLoupe(ctx, state, timeSec);
    }

    // 10. Floating callout banner (e.g., "TAKEOUT!", "SWEEP HARD!", "FREE GUARD ZONE")
    if (state.banner && state.banner.timer > 0) {
      this.drawFloatingBanner(ctx, state.banner);
    }

    ctx.restore();
  }

  drawReserveStoneRacks(ctx, state) {
    const L = this.ice.layout;
    const totalPerTeam = state.preset.stonesPerTeam;
    const redLeft = Math.max(0, totalPerTeam - state.redThrown);
    const yellowLeft = Math.max(0, totalPerTeam - state.yellowThrown);

    const drawRack = (team, count, yCenter) => {
      const pal = window.CedarhallCurling.constants.TEAM_PALETTE[team];
      const startX = L.originX + 16;
      const spacing = 19;
      const rackW = totalPerTeam * spacing + 48;

      // Wooden trough rack on apron cleanly on far-left with team tag
      ctx.save();
      ctx.fillStyle = 'rgba(18, 12, 9, 0.72)';
      ctx.strokeStyle = 'rgba(218, 174, 96, 0.42)';
      ctx.lineWidth = 1.1;
      this.ice.roundRectPath(ctx, startX - 8, yCenter - 11, rackW, 22, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = team === 'red' ? '#fda4af' : '#fde047';
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(team === 'red' ? 'RED' : 'YEL', startX - 2, yCenter + 0.5);

      for (let i = 0; i < totalPerTeam; i++) {
        const cx = startX + 34 + i * spacing;
        const available = i < count;
        ctx.beginPath();
        ctx.arc(cx, yCenter, 6.8, 0, Math.PI * 2);
        if (available) {
          ctx.fillStyle = '#475569';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(cx, yCenter, 4.7, 0, Math.PI * 2);
          ctx.fillStyle = pal.primary;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(cx - 1.2, yCenter - 1.2, 1.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,255,255,0.55)';
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fill();
        }
      }
      ctx.restore();
    };

    drawRack('red', redLeft, L.originY - 30);
    drawRack('yellow', yellowLeft, L.originY + L.iceHeight + 30);
  }

  drawAimPreview(ctx, state, timeSec) {
    const L = this.ice.layout;
    const pal = window.CedarhallCurling.constants.TEAM_PALETTE[state.currentTeam];
    const preview = state.aimPreview;
    const sweepPreview = state.aimSweepPreview;
    if (!preview || !preview.points || preview.points.length < 2) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(L.originX, L.originY, L.iceWidth, L.iceHeight);
    ctx.clip();

    // 1. Optional Full-Sweep Extension Preview (translucent icy-cyan dashed path)
    if (sweepPreview && sweepPreview.points && sweepPreview.points.length > 2) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < sweepPreview.points.length; i++) {
        const pt = this.ice.worldToScreen(sweepPreview.points[i].x, sweepPreview.points[i].y);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.36)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 6]);
      ctx.stroke();

      if (sweepPreview.finalStone && sweepPreview.finalStone.inPlay) {
        const endPt = this.ice.worldToScreen(sweepPreview.finalStone.x, sweepPreview.finalStone.y);
        const sr = window.CedarhallCurling.constants.SHEET_GEOMETRY.stoneRadius * L.yScale;
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.48)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(endPt.x, endPt.y, sr, 0, Math.PI * 2);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(12, 74, 110, 0.78)';
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('IF SWEPT', endPt.x, endPt.y - sr - 5);
      }
      ctx.restore();
    }

    // 2. Primary Unswept Curved Trajectory Arc (exact physics simulation)
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < preview.points.length; i++) {
      const pt = this.ice.worldToScreen(preview.points[i].x, preview.points[i].y);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.strokeStyle = state.currentTeam === 'red' ? 'rgba(212, 42, 58, 0.82)' : 'rgba(180, 118, 4, 0.85)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -timeSec * 28;
    ctx.stroke();

    // Ghost landing ring at predicted stopping or impact point
    const sr = window.CedarhallCurling.constants.SHEET_GEOMETRY.stoneRadius * L.yScale;
    if (preview.firstHit) {
      const hitPt = this.ice.worldToScreen(preview.firstHit.x, preview.firstHit.y);
      ctx.setLineDash([]);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(hitPt.x, hitPt.y, sr * 1.15, 0, Math.PI * 2);
      ctx.stroke();

      // Draw crisp impact crosshair
      ctx.beginPath();
      ctx.moveTo(hitPt.x - 8, hitPt.y);
      ctx.lineTo(hitPt.x + 8, hitPt.y);
      ctx.moveTo(hitPt.x, hitPt.y - 8);
      ctx.lineTo(hitPt.x, hitPt.y + 8);
      ctx.stroke();

      // Show struck stone's post-impact deflection vector when target moves noticeably
      const origTarget = state.stones.find((s) => s.id === preview.firstHit.targetId);
      const finalTarget = preview.simStones
        ? preview.simStones.find((s) => s.id === preview.firstHit.targetId)
        : null;
      if (origTarget && finalTarget) {
        const dx = finalTarget.x - origTarget.x;
        const dy = finalTarget.y - origTarget.y;
        const moveDist = Math.hypot(dx, dy);
        if (moveDist > 0.25) {
          const tStart = this.ice.worldToScreen(origTarget.x, origTarget.y);
          const capDist = Math.min(moveDist, 2.2);
          const tEnd = this.ice.worldToScreen(
            origTarget.x + (dx / moveDist) * capDist,
            origTarget.y + (dy / moveDist) * capDist
          );
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(tStart.x, tStart.y);
          ctx.lineTo(tEnd.x, tEnd.y);
          ctx.stroke();

          const ang = Math.atan2(tEnd.y - tStart.y, tEnd.x - tStart.x);
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.moveTo(tEnd.x, tEnd.y);
          ctx.lineTo(tEnd.x - Math.cos(ang - 0.5) * 9, tEnd.y - Math.sin(ang - 0.5) * 9);
          ctx.lineTo(tEnd.x - Math.cos(ang + 0.5) * 9, tEnd.y - Math.sin(ang + 0.5) * 9);
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (preview.finalStone && preview.finalStone.inPlay) {
      const endPt = this.ice.worldToScreen(preview.finalStone.x, preview.finalStone.y);
      ctx.setLineDash([]);
      ctx.fillStyle = state.currentTeam === 'red' ? 'rgba(212, 42, 58, 0.16)' : 'rgba(234, 179, 8, 0.22)';
      ctx.strokeStyle = pal.primary;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(endPt.x, endPt.y, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // 3. Skip's Target Broom planted at cursor aim spot on the ice
    if (state.skipTarget) {
      const sp = this.ice.worldToScreen(state.skipTarget.x, state.skipTarget.y);
      this.drawSkipTargetBroom(ctx, sp.x, sp.y, pal.primary, timeSec);
    }

    ctx.restore();
  }

  drawSkipTargetBroom(ctx, x, y, teamColor, timeSec) {
    const pulse = 1 + Math.sin(timeSec * 5.2) * 0.08;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(pulse, pulse);

    // Subtle target ring on ice
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();

    // Oval curling brush head held upright by the skip
    ctx.rotate(-0.42);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 11, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = teamColor;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10.5, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Carbon-fiber shaft tilted up-right
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(14, -18);
    ctx.stroke();

    ctx.restore();
  }

  drawSpinIndicatorBadge(ctx, stone, spinDir) {
    const p = this.ice.worldToScreen(stone.x, stone.y);
    const r = window.CedarhallCurling.constants.SHEET_GEOMETRY.stoneRadius * this.ice.layout.yScale + 9;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.strokeStyle = spinDir > 0 ? '#0284c7' : '#d97706';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    const startA = spinDir > 0 ? -Math.PI * 0.65 : Math.PI * 0.65;
    const endA = spinDir > 0 ? Math.PI * 0.35 : -Math.PI * 0.35;
    ctx.beginPath();
    ctx.arc(0, 0, r, startA, endA, spinDir < 0);
    ctx.stroke();

    // Arrowhead showing curl turn direction
    const tipX = Math.cos(endA) * r;
    const tipY = Math.sin(endA) * r;
    const tang = endA + (spinDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(tang - 0.55) * 6.5, tipY - Math.sin(tang - 0.55) * 6.5);
    ctx.lineTo(tipX - Math.cos(tang + 0.55) * 6.5, tipY - Math.sin(tang + 0.55) * 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawGraniteStone(ctx, stone, countingRank, isActive, timeSec) {
    const L = this.ice.layout;
    const { SHEET_GEOMETRY: G, TEAM_PALETTE } = window.CedarhallCurling.constants;
    const p = this.ice.worldToScreen(stone.x, stone.y);
    const r = G.stoneRadius * L.yScale;
    const pal = TEAM_PALETTE[stone.team] || TEAM_PALETTE.red;

    ctx.save();
    ctx.translate(p.x, p.y);

    // 1. Subtle golden counting ring underneath shot rock / scoring rocks
    if (countingRank > 0) {
      const glowAlpha = 0.45 + 0.25 * Math.sin(timeSec * 4.5);
      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${glowAlpha.toFixed(3)})`;
      ctx.lineWidth = countingRank === 1 ? 3.2 : 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Soft directional shadow on the ice surface
    ctx.fillStyle = 'rgba(15, 32, 54, 0.34)';
    ctx.beginPath();
    ctx.arc(2.5, 3.6, r * 1.03, 0, Math.PI * 2);
    ctx.fill();

    // 3. Outer Scottish Granite Body (beveled dark slate granite with specular highlight)
    const bodyGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.34, r * 0.1, 0, 0, r);
    bodyGrad.addColorStop(0, '#9aa6b4');
    bodyGrad.addColorStop(0.45, '#596573');
    bodyGrad.addColorStop(0.82, '#343d48');
    bodyGrad.addColorStop(1, '#1e252e');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Striking band highlight arc (polished granite rim)
    ctx.strokeStyle = 'rgba(232, 241, 250, 0.55)';
    ctx.lineWidth = Math.max(1.2, r * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.90, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();

    // Subtle mineral granite flecks on outer collar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let f = 0; f < 6; f++) {
      const a = stone.angle + f * 1.05;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, Math.max(0.8, r * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Vibrant Team Colored Top Cap Ring
    const capR = r * 0.68;
    const capGrad = ctx.createRadialGradient(-capR * 0.3, -capR * 0.32, capR * 0.1, 0, 0, capR);
    capGrad.addColorStop(0, pal.bright);
    capGrad.addColorStop(0.6, pal.primary);
    capGrad.addColorStop(1, pal.dark);
    ctx.fillStyle = capGrad;
    ctx.beginPath();
    ctx.arc(0, 0, capR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Inner recessed chrome bolt collar
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fill();

    // 5. Rotating 3D Gooseneck Handle (visibly rotates with stone.angle!)
    ctx.save();
    ctx.rotate(stone.angle);

    // Handle cast shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
    this.ice.roundRectPath(ctx, -r * 0.14 + 1.5, -r * 0.13 + 2.2, r * 0.72, r * 0.28, r * 0.12);
    ctx.fill();

    // Gooseneck grip body
    const handleGrad = ctx.createLinearGradient(0, -r * 0.15, 0, r * 0.15);
    handleGrad.addColorStop(0, pal.rim);
    handleGrad.addColorStop(0.45, pal.primary);
    handleGrad.addColorStop(1, pal.dark);
    ctx.fillStyle = handleGrad;
    this.ice.roundRectPath(ctx, -r * 0.16, -r * 0.14, r * 0.74, r * 0.28, r * 0.13);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.58)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Specular ridge along handle top
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.05, -r * 0.05);
    ctx.lineTo(r * 0.48, -r * 0.05);
    ctx.stroke();

    // Center brass mounting pin
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Impact flash rim on granite collisions
    if (stone.impactFlash > 0.05) {
      ctx.strokeStyle = `rgba(255, 251, 235, ${(stone.impactFlash * 0.9).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Active sliding halo
    if (isActive && Math.hypot(stone.vx, stone.vy) > 0.2) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Counting rank pill (#1, #2, ...) neatly positioned top-right of scoring stones
    if (countingRank > 0) {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(r * 0.85, -r * 0.85, 7.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(countingRank), r * 0.85, -r * 0.85 + 0.5);
    }

    ctx.restore();
  }

  drawSweepingBrooms(ctx, stone, intensity, sweepPhase, timeSec) {
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed < 0.15) return;

    const L = this.ice.layout;
    const ux = stone.vx / speed;
    const uy = stone.vy / speed;
    const heading = Math.atan2(uy, ux);
    const pal = window.CedarhallCurling.constants.TEAM_PALETTE[stone.team];

    // Place twin sweeper broom heads just ahead of the moving granite stone
    const leadDistM = 0.52;
    const aheadX = stone.x + ux * leadDistM;
    const aheadY = stone.y + uy * leadDistM;
    const pos = this.ice.worldToScreen(aheadX, aheadY);

    const active = intensity > 0.08;
    const osc = active ? Math.sin(sweepPhase) * (10 + intensity * 12) : Math.sin(timeSec * 3) * 2.5;
    const broomColor = stone.team === 'red' ? '#dc2626' : '#d97706';

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(heading);

    // Glowing ice-polish contact aura & sweeping motion arcs beneath active brooms
    if (active) {
      const aura = ctx.createRadialGradient(0, osc * 0.35, 3, 0, osc * 0.35, 34 + intensity * 14);
      aura.addColorStop(0, `rgba(255, 255, 255, ${(0.65 * intensity).toFixed(3)})`);
      aura.addColorStop(0.5, `rgba(56, 189, 248, ${(0.40 * intensity).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, osc * 0.35, 34 + intensity * 14, 0, Math.PI * 2);
      ctx.fill();

      // Dynamic bristle scrub motion lines
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.72 * intensity).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, -24);
      ctx.lineTo(-10, 24);
      ctx.moveTo(12, -20);
      ctx.lineTo(12, 20);
      ctx.stroke();
    }

    // Draw Lead Sweeper (top side) & Second Sweeper (bottom side)
    const drawOneBroom = (sideSign, phaseOffset) => {
      const lateral = active
        ? Math.sin(sweepPhase + phaseOffset) * (9 + intensity * 9)
        : sideSign * 16;
      const forward = sideSign < 0 ? -5 : 7;

      ctx.save();
      ctx.translate(forward, lateral);

      // Sweeper broom head shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(2, 3, 5.5, 13, 0.12 * sideSign, 0, Math.PI * 2);
      ctx.fill();

      // Synthetic curling brush pad
      ctx.fillStyle = broomColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 12.5, 0.12 * sideSign, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // White grip stripe on pad
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(-1.5, -7, 3, 14);

      // Carbon-fiber handle pole extending outward to curler's stance off the line
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-10, sideSign * 42);
      ctx.stroke();

      // Team trim grip band on handle
      ctx.strokeStyle = pal.bright;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-6, sideSign * 26);
      ctx.lineTo(-9, sideSign * 38);
      ctx.stroke();

      ctx.restore();
    };

    drawOneBroom(-1, 0);
    drawOneBroom(1, Math.PI);

    ctx.restore();

    // Live tactical sweep badge floating cleanly above active sweepers
    if (active) {
      ctx.save();
      const label = intensity > 0.72 ? 'SWEEP HARD!' : 'SWEEPING';
      ctx.font = '800 10.5px system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 18;
      const bx = pos.x - tw * 0.5;
      const by = Math.max(L.originY + 8, pos.y - 44);
      ctx.fillStyle = 'rgba(12, 74, 110, 0.90)';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1.4;
      this.ice.roundRectPath(ctx, bx, by, tw, 20, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f0f9ff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pos.x, by + 10.5);
      ctx.restore();
    }
  }

  drawHouseTelemetry(ctx, state, timeSec) {
    const evalRes = state.houseEval;
    if (!evalRes || evalRes.ranked.length === 0) return;

    const L = this.ice.layout;
    const { SHEET_GEOMETRY: G, TEAM_PALETTE } = window.CedarhallCurling.constants;
    const btn = this.ice.worldToScreen(G.teeX, 0);

    // Draw subtle caliper measurement circle for the Shot Rock (closest stone to button)
    const best = evalRes.ranked[0];
    const bestR = best.dist * L.yScale;
    const pal = TEAM_PALETTE[best.team];

    ctx.save();
    ctx.beginPath();
    ctx.rect(L.originX, L.originY, L.iceWidth, L.iceHeight);
    ctx.clip();

    // Shot rock radius caliper arc
    ctx.strokeStyle = best.team === 'red' ? 'rgba(212, 42, 58, 0.50)' : 'rgba(202, 138, 4, 0.56)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(btn.x, btn.y, bestR, 0, Math.PI * 2);
    ctx.stroke();

    // If opposing stones are in a close measure, draw second caliper ring too!
    if (evalRes.isCloseMeasure && evalRes.closestRed && evalRes.closestYellow) {
      const opp = best.team === 'red' ? evalRes.closestYellow : evalRes.closestRed;
      const oppR = opp.dist * L.yScale;
      ctx.strokeStyle = opp.team === 'red' ? 'rgba(212, 42, 58, 0.36)' : 'rgba(202, 138, 4, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.arc(btn.x, btn.y, oppR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle pulsing highlight around the button during End Settlement
    if (state.phase === 'endSummary' && evalRes.winner) {
      const pulse = 0.25 + 0.15 * Math.sin(timeSec * 5);
      ctx.setLineDash([]);
      ctx.strokeStyle = pal.primary;
      ctx.globalAlpha = pulse + 0.35;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(btn.x, btn.y, Math.max(16, bestR), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawHouseLoupe(ctx, state, timeSec) {
    const L = this.ice.layout;
    const { SHEET_GEOMETRY: G, TEAM_PALETTE } = window.CedarhallCurling.constants;
    // Tuck compactly in the lower-left ice corner well below the hack centerline
    const size = Math.min(136, Math.round(L.iceHeight * 0.36));
    const cx = L.originX + size * 0.5 + 14;
    const cy = L.originY + L.iceHeight - size * 0.5 - 12;
    const radius = size * 0.5;
    const zoomScale = (radius / (G.house12Radius * 1.08));

    ctx.save();

    // Brushed brass & slate circular frame
    ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.strokeStyle = '#d4a652';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Clip interior of magnifier
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    // Ice background inside loupe
    ctx.fillStyle = '#eaf5fc';
    ctx.fillRect(cx - radius, cy - radius, size, size);

    // Draw zoomed house rings
    this.ice.drawHouseRings(ctx, cx, cy, zoomScale);

    // Crosshairs
    ctx.strokeStyle = 'rgba(26, 62, 108, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // Caliper ring for closest stone
    if (state.houseEval && state.houseEval.ranked.length > 0) {
      const top = state.houseEval.ranked[0];
      ctx.strokeStyle = TEAM_PALETTE[top.team].primary;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(cx, cy, top.dist * zoomScale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw zoomed stones inside house view
    const countingIds = new Set(state.houseEval ? state.houseEval.countingIds : []);
    for (let i = 0; i < state.stones.length; i++) {
      const s = state.stones[i];
      if (!s.inPlay) continue;
      const dx = s.x - G.teeX;
      const dy = s.y;
      if (Math.hypot(dx, dy) > G.house12Radius + 0.5) continue;
      const sx = cx + dx * zoomScale;
      const sy = cy + dy * zoomScale;
      const sr = G.stoneRadius * zoomScale;
      const pal = TEAM_PALETTE[s.team];

      ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
      ctx.beginPath();
      ctx.arc(sx + 1.2, sy + 1.8, sr, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3f4a56';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(sx, sy, sr * 0.68, 0, Math.PI * 2);
      ctx.fill();

      if (countingIds.has(s.id)) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, sr + 1.8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();

    // Label pill at top of loupe
    const badgeW = 92;
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#d4a652';
    ctx.lineWidth = 1.2;
    this.ice.roundRectPath(ctx, cx - badgeW * 0.5, cy - radius - 11, badgeW, 18, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8e7c2';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HOUSE CALIPER', cx, cy - radius - 1.5);

    // Distance readout at bottom of loupe
    if (state.houseEval && state.houseEval.ranked.length > 0) {
      const lead = state.houseEval.ranked[0];
      const cm = Math.round(lead.dist * 100);
      const txt = `${lead.team.toUpperCase()} SHOT · ${cm} cm`;
      const rw = Math.max(106, ctx.measureText(txt).width + 18);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      this.ice.roundRectPath(ctx, cx - rw * 0.5, cy + radius - 7, rw, 18, 9);
      ctx.fill();
      ctx.strokeStyle = TEAM_PALETTE[lead.team].primary;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(txt, cx, cy + radius + 2.5);
    }

    ctx.restore();
  }

  drawRinkCornerBadges(ctx, state) {
    const L = this.ice.layout;
    const { TEAM_PALETTE } = window.CedarhallCurling.constants;
    const evalRes = state.houseEval;
    const fgzActive = state.shotsThrownInEnd < state.preset.fgzRocks;

    // Top-right apron status strip: Lying stones & FGZ protection badge
    ctx.save();
    const xRight = L.originX + L.iceWidth;
    const yTop = L.originY - 30;

    // Lying pill
    let lyingText = 'HOUSE EMPTY';
    let lyingBorder = 'rgba(218, 174, 96, 0.45)';
    let dotColor = '#94a3b8';
    if (evalRes && evalRes.winner) {
      lyingText = `LYING ${evalRes.winner.toUpperCase()} ×${evalRes.points}`;
      lyingBorder = TEAM_PALETTE[evalRes.winner].primary;
      dotColor = TEAM_PALETTE[evalRes.winner].bright;
    }

    ctx.font = '800 11px system-ui, sans-serif';
    const pillW = Math.max(118, ctx.measureText(lyingText).width + 30);
    const pillX = xRight - pillW;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = lyingBorder;
    ctx.lineWidth = 1.4;
    this.ice.roundRectPath(ctx, pillX, yTop - 11, pillW, 22, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = dotColor;
    ctx.beginPath();
    ctx.arc(pillX + 12, yTop, 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(lyingText, pillX + 21, yTop + 0.5);

    // Free Guard Zone badge beside it
    if (fgzActive) {
      const fgzText = `FGZ ${state.shotsThrownInEnd + 1}/${state.preset.fgzRocks}`;
      const fw = ctx.measureText(fgzText).width + 20;
      const fx = pillX - fw - 10;
      ctx.fillStyle = 'rgba(14, 74, 110, 0.88)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
      ctx.lineWidth = 1.2;
      this.ice.roundRectPath(ctx, fx, yTop - 11, fw, 22, 11);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.textAlign = 'center';
      ctx.fillText(fgzText, fx + fw * 0.5, yTop + 0.5);
    }

    ctx.restore();
  }

  drawParticlesAndEffects(ctx, state) {
    // Expanding granite collision rings
    for (let i = 0; i < state.shockwaves.length; i++) {
      const w = state.shockwaves[i];
      const p = this.ice.worldToScreen(w.x, w.y);
      const t = 1 - w.life / w.maxLife;
      const rad = 10 + t * (26 + w.strength * 24);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 250, 235, ${((1 - t) * 0.8).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, (1 - t) * 3.4);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ice shaving crystals & collision sparks
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      const p = this.ice.worldToScreen(pt.x, pt.y);
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawFloatingBanner(ctx, banner) {
    const L = this.ice.layout;
    const alpha = Math.min(1, banner.timer * 2.2);
    ctx.save();
    ctx.globalAlpha = alpha;
    const cx = L.originX + L.iceWidth * 0.5;
    const cy = L.originY + 34;

    ctx.font = '800 14px system-ui, sans-serif';
    const titleW = ctx.measureText(banner.title).width;
    ctx.font = '600 11px system-ui, sans-serif';
    const subW = banner.detail ? ctx.measureText(banner.detail).width : 0;
    const bw = Math.max(180, Math.max(titleW, subW) + 38);
    const bh = banner.detail ? 44 : 30;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.strokeStyle = banner.accent || '#e8c476';
    ctx.lineWidth = 1.8;
    this.ice.roundRectPath(ctx, cx - bw * 0.5, cy - bh * 0.5, bw, bh, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 13.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(banner.title, cx, banner.detail ? cy - 7 : cy + 0.5);

    if (banner.detail) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 11px system-ui, sans-serif';
      ctx.fillText(banner.detail, cx, cy + 10);
    }
    ctx.restore();
  }
}

window.CedarhallCurling = window.CedarhallCurling || {};
window.CedarhallCurling.renderer = {
  CurlingRenderer,
};
