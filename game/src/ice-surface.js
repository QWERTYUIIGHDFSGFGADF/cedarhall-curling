'use strict';

// Procedural Ice Surface & Persistent Swept Brush-Trail Layer:
// Pre-renders the warm cedar timber hall deck, pebbled glacial ice, under-ice house rings,
// hog/tee/back lines, and maintains an offscreen persistent brush-trail layer per End.

class IceSurfaceCache {
  constructor() {
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.layout = null;
    this.baseCanvas = document.createElement('canvas');
    this.baseCtx = this.baseCanvas.getContext('2d');
    this.trailCanvas = document.createElement('canvas');
    this.trailCtx = this.trailCanvas.getContext('2d');
    this.pebblePattern = null;
  }

  computeLayout(cssWidth, cssHeight) {
    const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
    const padX = Math.max(20, Math.round(cssWidth * 0.018));
    const padY = Math.max(46, Math.round(cssHeight * 0.11));
    const availW = Math.max(520, cssWidth - padX * 2);
    const availH = Math.max(240, cssHeight - padY * 2);

    // Fill ~76-80% of stage height so the House & granite stones are HUGE, sculptural, and crystal clear!
    // The entire Guard Zone + House (farHogX -> length) uses 100% true 1:1 isotropic scale (perfect circles).
    const sheetWorldH = G.halfWidth * 2;
    const houseZoneM = G.length - G.farHogX;           // 17.5 .. 28.6m = 11.1m
    const midCorridorM = G.farHogX - G.nearHogX;       // 6.2 .. 17.5m = 11.3m
    const leftDeckZoneM = G.nearHogX;                  // 0 .. 6.2m

    const maxScaleByHeight = Math.min(availH, 428) / sheetWorldH;
    // Reserve ~64% of width for the 1:1 isotropic Guard Zone + House, leaving generous room for delivery & sweeping corridor
    const maxScaleByWidth = (availW * 0.65) / houseZoneM;
    const finalYScale = Math.max(44, Math.min(maxScaleByHeight, maxScaleByWidth));

    const housePx = houseZoneM * finalYScale;
    const remainW = Math.max(240, availW - housePx);
    const leftPx = Math.round(remainW * 0.36);
    const midPx = remainW - leftPx;
    const totalIceW = leftPx + midPx + housePx;
    const totalIceH = sheetWorldH * finalYScale;

    const originX = Math.round((cssWidth - totalIceW) * 0.5);
    const originY = Math.round((cssHeight - totalIceH) * 0.5);
    const centerY = originY + totalIceH * 0.5;

    return {
      cssWidth,
      cssHeight,
      originX,
      originY,
      centerY,
      iceWidth: totalIceW,
      iceHeight: totalIceH,
      yScale: finalYScale,
      leftScale: leftPx / leftDeckZoneM,
      midScale: midPx / midCorridorM,
      houseScale: finalYScale,
      nearHogScreenX: originX + leftPx,
      farHogScreenX: originX + leftPx + midPx,
      backWallScreenX: originX + totalIceW,
    };
  }

  worldToScreen(wx, wy) {
    const L = this.layout;
    const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
    let sx;
    if (wx <= G.nearHogX) {
      sx = L.originX + wx * L.leftScale;
    } else if (wx <= G.farHogX) {
      sx = L.nearHogScreenX + (wx - G.nearHogX) * L.midScale;
    } else {
      sx = L.farHogScreenX + (wx - G.farHogX) * L.houseScale;
    }
    const sy = L.centerY + wy * L.yScale;
    return { x: sx, y: sy };
  }

  screenToWorld(sx, sy) {
    const L = this.layout;
    const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
    let wx;
    if (sx <= L.nearHogScreenX) {
      wx = (sx - L.originX) / L.leftScale;
    } else if (sx <= L.farHogScreenX) {
      wx = G.nearHogX + (sx - L.nearHogScreenX) / L.midScale;
    } else {
      wx = G.farHogX + (sx - L.farHogScreenX) / L.houseScale;
    }
    const wy = (sy - L.centerY) / L.yScale;
    return { x: wx, y: wy };
  }

  resize(cssWidth, cssHeight, dpr) {
    const safeDpr = Math.min(2, dpr || 1);
    if (
      this.width === cssWidth &&
      this.height === cssHeight &&
      this.dpr === safeDpr &&
      this.layout
    ) {
      return;
    }
    this.width = cssWidth;
    this.height = cssHeight;
    this.dpr = safeDpr;
    this.layout = this.computeLayout(cssWidth, cssHeight);

    this.baseCanvas.width = Math.round(cssWidth * safeDpr);
    this.baseCanvas.height = Math.round(cssHeight * safeDpr);
    this.trailCanvas.width = Math.round(cssWidth * safeDpr);
    this.trailCanvas.height = Math.round(cssHeight * safeDpr);

    this.renderBaseRink();
    this.clearTrails();
  }

  clearTrails() {
    this.trailCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.trailCtx.clearRect(0, 0, this.width, this.height);
  }

  stampBrushTrail(x, y, vx, vy, intensity, team, strokePhase) {
    if (!this.layout || intensity <= 0.04) return;
    const ctx = this.trailCtx;
    const p = this.worldToScreen(x, y);
    const r = Math.max(12, this.layout.yScale * 0.30 * (0.78 + intensity * 0.44));
    const heading = Math.atan2(vy, vx);

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Clip cleanly inside ice bounds
    ctx.beginPath();
    ctx.rect(this.layout.originX + 2, this.layout.originY + 2, this.layout.iceWidth - 4, this.layout.iceHeight - 4);
    ctx.clip();

    // 1. Rich polished melt-ice glaze ribbon (glacial aqua outer rim + luminous frosted center)
    const grad = ctx.createRadialGradient(p.x, p.y, r * 0.14, p.x, p.y, r * 1.55);
    grad.addColorStop(0, `rgba(255, 255, 255, ${(0.38 * intensity).toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(56, 189, 248, ${(0.32 * intensity).toFixed(3)})`);
    grad.addColorStop(0.80, `rgba(14, 116, 174, ${(0.18 * intensity).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(14, 116, 174, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 1.55, 0, Math.PI * 2);
    ctx.fill();

    // 2. Crisp rhythmic broom-bristle cross-scour marks unmistakably visible from above
    ctx.translate(p.x, p.y);
    ctx.rotate(heading);
    const sweepOffset = Math.sin(strokePhase) * r * 0.42;

    // Cool sapphire bristle furrow shadow
    ctx.strokeStyle = team === 'red'
      ? `rgba(2, 132, 199, ${(0.44 * intensity).toFixed(3)})`
      : `rgba(14, 116, 144, ${(0.42 * intensity).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, sweepOffset - r * 0.68);
    ctx.lineTo(3, sweepOffset + r * 0.68);
    ctx.stroke();

    // Bright specular frost ridge beside bristle stroke
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.72 * intensity).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-1.5, sweepOffset - r * 0.60);
    ctx.lineTo(5, sweepOffset + r * 0.60);
    ctx.stroke();

    // Twin outer glaze edge chevrons showing directional polish lane
    ctx.strokeStyle = `rgba(12, 148, 210, ${(0.34 * intensity).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-7, -r * 0.68);
    ctx.lineTo(5, -r * 0.20);
    ctx.moveTo(-7, r * 0.68);
    ctx.lineTo(5, r * 0.20);
    ctx.stroke();

    ctx.restore();
  }

  stampStoneWake(x, y, vx, vy, speed) {
    if (!this.layout || speed < 1.2) return;
    const ctx = this.trailCtx;
    const p = this.worldToScreen(x, y);
    const alpha = Math.min(0.08, (speed / 12) * 0.075);
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = `rgba(210, 240, 255, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, this.layout.yScale * 0.10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  createPebbleTexture() {
    const tile = document.createElement('canvas');
    tile.width = 160;
    tile.height = 160;
    const tctx = tile.getContext('2d');

    // Deterministic LCG for crisp frozen water-droplet pebble grain
    let seed = 48271;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 620; i++) {
      const px = rand() * 160;
      const py = rand() * 160;
      const pr = 0.65 + rand() * 1.45;
      const bright = rand() > 0.44;
      tctx.fillStyle = bright
        ? `rgba(255, 255, 255, ${(0.16 + rand() * 0.24).toFixed(3)})`
        : `rgba(148, 184, 212, ${(0.08 + rand() * 0.14).toFixed(3)})`;
      tctx.beginPath();
      tctx.arc(px, py, pr, 0, Math.PI * 2);
      tctx.fill();
    }

    // Subtle longitudinal Zamboni scrape sheen lines
    for (let i = 0; i < 18; i++) {
      const y = rand() * 160;
      tctx.strokeStyle = `rgba(255, 255, 255, ${(0.04 + rand() * 0.06).toFixed(3)})`;
      tctx.lineWidth = 0.8;
      tctx.beginPath();
      tctx.moveTo(0, y);
      tctx.lineTo(160, y + (rand() - 0.5) * 4);
      tctx.stroke();
    }

    return tile;
  }

  renderBaseRink() {
    const ctx = this.baseCtx;
    const L = this.layout;
    const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Warm Nordic Cedar Timber Hall Deck (distinctive club character!)
    const deckGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    deckGrad.addColorStop(0, '#2a1d17');
    deckGrad.addColorStop(0.14, '#3a271d');
    deckGrad.addColorStop(0.5, '#251a15');
    deckGrad.addColorStop(0.86, '#3a271d');
    deckGrad.addColorStop(1, '#261a14');
    ctx.fillStyle = deckGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle timber floorboard seams along the side aprons
    ctx.strokeStyle = 'rgba(18, 10, 6, 0.42)';
    ctx.lineWidth = 1;
    const plankStep = 18;
    for (let y = 8; y < this.height; y += plankStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
    // Fine vertical plank end-joints
    ctx.strokeStyle = 'rgba(255, 224, 182, 0.04)';
    for (let x = 60; x < this.width; x += 140) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, L.originY - 12);
      ctx.moveTo(x + 70, L.originY + L.iceHeight + 12);
      ctx.lineTo(x + 70, this.height);
      ctx.stroke();
    }

    // Warm tungsten-amber club wall sconce pools along top and bottom timber walkways
    const lampXs = [0.14, 0.36, 0.62, 0.86];
    for (let i = 0; i < lampXs.length; i++) {
      const lx = this.width * lampXs[i];
      const topLamp = ctx.createRadialGradient(lx, 8, 4, lx, 16, 130);
      topLamp.addColorStop(0, 'rgba(251, 191, 96, 0.24)');
      topLamp.addColorStop(0.5, 'rgba(245, 158, 11, 0.08)');
      topLamp.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = topLamp;
      ctx.fillRect(lx - 135, 0, 270, L.originY + 6);

      const botLamp = ctx.createRadialGradient(lx, this.height - 8, 4, lx, this.height - 16, 130);
      botLamp.addColorStop(0, 'rgba(251, 191, 96, 0.22)');
      botLamp.addColorStop(0.5, 'rgba(245, 158, 11, 0.07)');
      botLamp.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = botLamp;
      ctx.fillRect(lx - 135, L.originY + L.iceHeight - 6, 270, this.height - (L.originY + L.iceHeight) + 6);
    }

    // 2. Oiled Oak Bumper Frame & Dark Rubber Gutter surrounding the ice sheet
    const railPad = 14;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 5;
    const railGrad = ctx.createLinearGradient(0, L.originY - railPad, 0, L.originY + L.iceHeight + railPad);
    railGrad.addColorStop(0, '#7c5333');
    railGrad.addColorStop(0.06, '#5c3c24');
    railGrad.addColorStop(0.5, '#462d1b');
    railGrad.addColorStop(0.94, '#5c3c24');
    railGrad.addColorStop(1, '#3d2515');
    ctx.fillStyle = railGrad;
    this.roundRectPath(ctx, L.originX - railPad, L.originY - railPad, L.iceWidth + railPad * 2, L.iceHeight + railPad * 2, 10);
    ctx.fill();
    ctx.restore();

    // Brushed brass corner brackets on the timber rink rails
    ctx.strokeStyle = 'rgba(232, 189, 106, 0.45)';
    ctx.lineWidth = 1.5;
    this.roundRectPath(ctx, L.originX - railPad + 1.5, L.originY - railPad + 1.5, L.iceWidth + railPad * 2 - 3, L.iceHeight + railPad * 2 - 3, 9);
    ctx.stroke();

    // Dark recessed bumper lip right next to ice edge
    ctx.fillStyle = '#182433';
    ctx.fillRect(L.originX - 4, L.originY - 4, L.iceWidth + 8, L.iceHeight + 8);

    // Engraved brass sheet plaques spaced cleanly clear of stone racks & right-side status pills
    this.drawBrassPlaque(ctx, L.originX + 275, L.originY - railPad - 16, 'SHEET B · HACK END');
    this.drawBrassPlaque(ctx, L.originX + L.iceWidth * 0.56, L.originY - railPad - 16, 'CEDARHALL CURLING CLUB · EST. 1924');
    this.drawBrassPlaque(ctx, L.originX + L.iceWidth * 0.56, L.originY + L.iceHeight + railPad + 16, 'PEBBLED GLACIAL ICE · SWEEP TO CARRY & STRAIGHTEN');

    // 3. Crisp Glacial-White Pebbled Ice Sheet
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.originX, L.originY, L.iceWidth, L.iceHeight);
    ctx.clip();

    const iceGrad = ctx.createLinearGradient(0, L.originY, 0, L.originY + L.iceHeight);
    iceGrad.addColorStop(0, '#cee3f2');
    iceGrad.addColorStop(0.08, '#e3f1fa');
    iceGrad.addColorStop(0.5, '#eef7fd');
    iceGrad.addColorStop(0.92, '#e1eff8');
    iceGrad.addColorStop(1, '#c8dfef');
    ctx.fillStyle = iceGrad;
    ctx.fillRect(L.originX, L.originY, L.iceWidth, L.iceHeight);

    // Subtle Free Guard Zone tint between Far Hog Line and Front of House
    const fgzStartX = this.worldToScreen(G.farHogX, 0).x;
    const fgzEndX = this.worldToScreen(G.teeX - G.house12Radius, 0).x;
    ctx.fillStyle = 'rgba(56, 152, 212, 0.055)';
    ctx.fillRect(fgzStartX, L.originY, Math.max(0, fgzEndX - fgzStartX), L.iceHeight);

    // Under-ice faint heritage watermark in the mid corridor
    ctx.save();
    ctx.fillStyle = 'rgba(30, 78, 140, 0.08)';
    ctx.font = '700 17px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const midCenterX = (L.nearHogScreenX + L.farHogScreenX) * 0.5;
    ctx.fillText('CEDARHALL', midCenterX, L.centerY - 12);
    ctx.font = '600 10px system-ui, -apple-system, sans-serif';
    ctx.fillText('EST. 1924 · BONSPIEL SHEET B', midCenterX, L.centerY + 8);
    ctx.restore();

    // 4. Official Under-Ice Markings (Slightly veiled by translucent ice!)
    const nearTeeX = this.worldToScreen(G.nearTeeX, 0).x;
    const nearHogX = this.worldToScreen(G.nearHogX, 0).x;
    const farHogX = this.worldToScreen(G.farHogX, 0).x;
    const teeX = this.worldToScreen(G.teeX, 0).x;
    const backX = this.worldToScreen(G.backX, 0).x;

    // Near mini-house indicator (subtle) at hack end for authentic curling rink geometry
    ctx.save();
    ctx.globalAlpha = 0.22;
    this.drawHouseRings(ctx, nearTeeX, L.centerY, L.yScale * 0.55);
    ctx.restore();

    // Main Far House (Big, bold, crystal-clear concentric rings!)
    this.drawHouseRings(ctx, teeX, L.centerY, L.yScale);

    // Center line (crisp midnight navy)
    ctx.strokeStyle = 'rgba(26, 62, 108, 0.42)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(this.worldToScreen(G.hackX - 0.5, 0).x, L.centerY);
    ctx.lineTo(backX + 18, L.centerY);
    ctx.stroke();

    // Near Hog Line & Far Hog Line (distinct crimson bands)
    const hogWidth = Math.max(5, L.yScale * 0.085);
    ctx.fillStyle = 'rgba(185, 32, 46, 0.72)';
    ctx.fillRect(nearHogX - hogWidth * 0.5, L.originY, hogWidth, L.iceHeight);
    ctx.fillRect(farHogX - hogWidth * 0.5, L.originY, hogWidth, L.iceHeight);

    // Under-ice rotated labels beside Hog, Tee, and Back lines
    this.drawIceLineLabel(ctx, nearHogX - 11, L.originY + 42, 'DELIVERY', 'rgba(153, 27, 38, 0.58)');
    this.drawIceLineLabel(ctx, farHogX - 11, L.originY + 42, 'HOG LINE', 'rgba(153, 27, 38, 0.66)');
    this.drawIceLineLabel(ctx, (farHogX + fgzEndX) * 0.5, L.originY + 14, 'GUARD ZONE', 'rgba(30, 86, 138, 0.44)', true);
    this.drawIceLineLabel(ctx, backX + 11, L.originY + 42, 'BACK LINE', 'rgba(30, 58, 95, 0.54)');

    // Tee Line & Back Line (thin crisp slate-blue lines)
    ctx.strokeStyle = 'rgba(28, 60, 102, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(teeX, L.originY);
    ctx.lineTo(teeX, L.originY + L.iceHeight);
    ctx.moveTo(backX, L.originY);
    ctx.lineTo(backX, L.originY + L.iceHeight);
    ctx.stroke();

    // Twin Rubber Hacks at Hack End
    const hackPos = this.worldToScreen(G.hackX, 0);
    ctx.fillStyle = '#1f2937';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.fillRect(hackPos.x - 10, hackPos.y - 16, 13, 10);
    ctx.strokeRect(hackPos.x - 10, hackPos.y - 16, 13, 10);
    ctx.fillRect(hackPos.x - 10, hackPos.y + 6, 13, 10);
    ctx.strokeRect(hackPos.x - 10, hackPos.y + 6, 13, 10);

    // 5. Procedural Frozen Water-Droplet Pebble Overlay (on top of painted rings -> true depth!)
    if (!this.pebblePattern) {
      this.pebblePattern = ctx.createPattern(this.createPebbleTexture(), 'repeat');
    }
    if (this.pebblePattern) {
      ctx.fillStyle = this.pebblePattern;
      ctx.fillRect(L.originX, L.originY, L.iceWidth, L.iceHeight);
    }

    // 6. Overhead Arena Skylight Glossy Specular Bands across the Ice
    const sheen = ctx.createLinearGradient(L.originX, L.originY, L.originX + L.iceWidth * 0.4, L.originY + L.iceHeight);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
    sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.04)');
    sheen.addColorStop(0.50, 'rgba(255, 255, 255, 0.16)');
    sheen.addColorStop(0.75, 'rgba(205, 232, 250, 0.04)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0.18)');
    ctx.fillStyle = sheen;
    ctx.fillRect(L.originX, L.originY, L.iceWidth, L.iceHeight);

    // Inner ambient edge shadow from bumper rails onto ice margins
    const topEdge = ctx.createLinearGradient(0, L.originY, 0, L.originY + 14);
    topEdge.addColorStop(0, 'rgba(14, 34, 58, 0.24)');
    topEdge.addColorStop(1, 'rgba(14, 34, 58, 0)');
    ctx.fillStyle = topEdge;
    ctx.fillRect(L.originX, L.originY, L.iceWidth, 14);

    const botEdge = ctx.createLinearGradient(0, L.originY + L.iceHeight - 14, 0, L.originY + L.iceHeight);
    botEdge.addColorStop(0, 'rgba(14, 34, 58, 0)');
    botEdge.addColorStop(1, 'rgba(14, 34, 58, 0.24)');
    ctx.fillStyle = botEdge;
    ctx.fillRect(L.originX, L.originY + L.iceHeight - 14, L.iceWidth, 14);

    ctx.restore();
    ctx.restore();
  }

  drawHouseRings(ctx, cx, cy, scale) {
    const { SHEET_GEOMETRY: G } = window.CedarhallCurling.constants;
    const r12 = G.house12Radius * scale;
    const r8 = G.house8Radius * scale;
    const r4 = G.house4Radius * scale;
    const rBtn = G.buttonRadius * scale;

    // 12-foot Royal Sapphire outer ring
    ctx.beginPath();
    ctx.arc(cx, cy, r12, 0, Math.PI * 2);
    ctx.fillStyle = '#1f5394';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(15, 38, 72, 0.55)';
    ctx.stroke();

    // 8-foot Frost White ring
    ctx.beginPath();
    ctx.arc(cx, cy, r8, 0, Math.PI * 2);
    ctx.fillStyle = '#f1f7fc';
    ctx.fill();

    // 4-foot Crimson ring
    ctx.beginPath();
    ctx.arc(cx, cy, r4, 0, Math.PI * 2);
    ctx.fillStyle = '#c82638';
    ctx.fill();

    // Center Button
    ctx.beginPath();
    ctx.arc(cx, cy, rBtn, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fbfe';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(180, 140, 56, 0.85)';
    ctx.stroke();

    // Pinpoint button center dot
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2.2, rBtn * 0.22), 0, Math.PI * 2);
    ctx.fillStyle = '#b7892b';
    ctx.fill();
  }

  drawIceLineLabel(ctx, x, y, text, color, horizontal) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = '700 9.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (horizontal) {
      ctx.fillText(text, x, y);
    } else {
      ctx.translate(x, y);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(text, 0, 0);
    }
    ctx.restore();
  }

  drawBrassPlaque(ctx, cx, cy, label) {
    ctx.save();
    ctx.font = '700 9.5px system-ui, -apple-system, sans-serif';
    const w = Math.max(96, ctx.measureText(label).width + 22);
    const h = 16;
    const grad = ctx.createLinearGradient(cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5);
    grad.addColorStop(0, '#c99b49');
    grad.addColorStop(0.5, '#e8c476');
    grad.addColorStop(1, '#a97b2c');
    ctx.fillStyle = grad;
    this.roundRectPath(ctx, cx - w * 0.5, cy - h * 0.5, w, h, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(42, 24, 10, 0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#291a0e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 0.5);
    ctx.restore();
  }

  roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

window.CedarhallCurling = window.CedarhallCurling || {};
window.CedarhallCurling.iceSurface = {
  IceSurfaceCache,
};
