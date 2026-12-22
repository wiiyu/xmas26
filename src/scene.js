import { drawQRCanvas } from './qr.js?v=54';
import {
  loadForestAssets,
  drawBottomCenter,
  tintCanopySeasonal,
  tintCanopyWinter,
  tintGroundSeasonal,
  createWatercolorPaperTiles,
  createWatercolorEdgeMask
} from './assets.js?v=54';

const TAU = Math.PI * 2;
// Preview canvas backing-store cap. Print export (exportPrintPNG) renders offscreen at
// 2480x1748 independent of this value, so a low preview resolution never affects output quality.
const PREVIEW_MAX_DPR = 1;
const LOGICAL_HEIGHT = 1020;
const LOGICAL_WIDTH = Math.round(LOGICAL_HEIGHT * ((2480 * 0.815) / 1748)); // 1179
const MIN_RENDER_SCALE = 0.55;
const CTREE_SCALE = 0.80;
const LIGHT_SCALE = 0.50;
const AUTUMN_WALK_DIST_UNIT = 1350;
const DEST_DECOR_RADIUS_UNIT = 240;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function starTwinkle(elapsed, phase, speed = 2.6) {
  const s1 = Math.sin(elapsed * speed + phase);
  const s2 = Math.sin(elapsed * (speed * 1.618) + phase * 2.3);
  const raw = clamp(0.5 + 0.34 * s1 + 0.22 * s2, 0, 1);
  const spark = Math.pow(raw, 2.4);
  return {
    intensity: 0.22 + 0.98 * spark,
    spark
  };
}

const SPARKLE_COLORS = ['#ffe074', '#ffd98a', '#ffca76', '#fff4d6', '#ffba84'];

const SEASON_QUOTES = {
  spring: [
    ['春分'],
    ['spring officially began,', 'and so did we.']
  ],
  summer: [
    ['The sun is bright and hot,', 'but I still like staying', 'under the same sun with you.']
  ],
  autumn: [
    ['Leaves are turning red.', 'Doing nothing, just breathing quietly', 'with you feels good.']
  ],
  winter: [
    ["It's getting cold.", 'I want to finish this year', 'with you.']
  ],
  christmas: [
    ['Beautiful love,', 'with you under the sun,', 'even just breathing feels good.'],
    ['It’s a beautiful life, a beautiful day.', 'I’ll stay by your side.']
  ]
};

function sampleCanopySpanAtV(spans, vNorm) {
  if (spans && spans.length > 0) {
    let best = spans[0];
    let bestDist = Math.abs(best.vNorm - vNorm);
    for (let i = 1; i < spans.length; i++) {
      const d = Math.abs(spans[i].vNorm - vNorm);
      if (d < bestDist) {
        bestDist = d;
        best = spans[i];
      }
    }
    return best;
  }
  const half = (1 - vNorm) * 0.34;
  return { vNorm, left: 0.5 - half, right: 0.5 + half };
}

function createCTreeLightStrands(shape, rnd = Math.random, isHero = false) {
  const spans = shape && shape.spans ? shape.spans : [];
  const strandCount = isHero ? 4 + Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 3);
  const dir = rnd() < 0.5 ? 1 : -1;
  const strands = [];
  const lights = [];

  for (let sIdx = 0; sIdx < strandCount; sIdx++) {
    const frac = sIdx / Math.max(1, strandCount - 1);
    const vCenter = lerp(0.76, 0.22, frac);
    const tilt = 0.14 + (1 - frac) * 0.03;
    const vHigh = clamp(vCenter + tilt * 0.55, 0.18, 0.88);
    const vLow = clamp(vCenter - tilt * 0.55, 0.12, 0.82);
    const bulbCount = Math.max(2, Math.round(lerp(1.8, isHero ? 4.0 : 3.4, frac)));

    const pts = [];
    const steps = 8;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const vBase = lerp(vHigh, vLow, t);
      const sag = Math.sin(t * Math.PI) * 0.028;
      const v = clamp(vBase - sag, 0.10, 0.90);
      const span = sampleCanopySpanAtV(spans, v);
      const xFrac = dir > 0 ? t : 1 - t;
      pts.push({
        xNorm: lerp(span.left, span.right, xFrac),
        vNorm: v
      });
    }
    strands.push(pts);

    for (let bIdx = 0; bIdx < bulbCount; bIdx++) {
      const bt = bulbCount === 1 ? 0.5 : lerp(0.14, 0.86, bIdx / (bulbCount - 1));
      const vBase = lerp(vHigh, vLow, bt);
      const sag = Math.sin(bt * Math.PI) * 0.028;
      const v = clamp(vBase - sag, 0.10, 0.90);
      const span = sampleCanopySpanAtV(spans, v);
      const xFrac = dir > 0 ? bt : 1 - bt;
      lights.push({
        lightIdx: Math.floor(rnd() * 4),
        xNorm: lerp(span.left, span.right, xFrac),
        vNorm: v,
        scale: 0.80 + rnd() * 0.22,
        flipX: rnd() < 0.5,
        twinklePhase: rnd() * TAU,
        twinkleSpeed: 2.1 + rnd() * 1.9,
        popDelay: 0.06 + sIdx * 0.09 + bt * 0.22
      });
    }
  }
  return { strands, lights };
}

function segDist(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby || 1), 0, 1);
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

/**
 * Interactive hand-painted Forest Picnic scene using real PNG assets:
 * - ground_bg.png (aspect-preserved cover crop)
 * - Canopy_main_01..06.png & Trunk_01..06.png (natural pixel proportions, bottom-center anchor)
 * - base_grass_01..06.png (1-3 tufts per tree, scaled to ~1/9 of trunk height, drawn in front)
 * - Random front/back order between trunk & canopy; small percentage of bare-trunk trees
 * - 1-2 diagonal breathing corridors + Poisson disk scattering
 * - Fixed-root ground emergence/retraction when dragging the red blanket
 */
export class ForestPicnicScene {
  constructor(container, options = {}) {
    this.container = container;
    this.options = options;

    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.assets = null;
    this.paperTiles = null;
    this._paperPatterns = new WeakMap();
    this._bloomCanvas = null;
    this._bloomCtx = null;
    this._maskedBgCanvas = null;
    this._maskedBgSpring = null;
    this._maskedBgSummer = null;
    this._maskedBgAutumn = null;
    this._maskedBgWinter = null;
    this._artCanvas = null;
    this._artCtx = null;
    this._alphaCanvas = null;
    this._alphaCtx = null;
    this._lastSyncedNight = -1;
    this._debugSeasonLock = false;
    this._cardFrameEl = this.container.closest('.card-frame');
    this._titleEl = this._cardFrameEl ? this._cardFrameEl.querySelector('.typo-title') : null;
    this._titleTextEl = this._titleEl ? this._titleEl.querySelector('.typo-title-text') : null;
    this._quoteEl = this._cardFrameEl ? this._cardFrameEl.querySelector('.typo-quote') : null;
    this._titleKey = 'spring';
    this._titleSwitchTimer = null;

    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this._isLowEndDevice =
      (typeof navigator !== 'undefined' && (
        (navigator.hardwareConcurrency || 4) <= 4 ||
        (navigator.deviceMemory || 8) <= 4
      ));
    this._lastRenderAt = 0;
    this.unit = 1;
    this.edgeInsets = { left: 28, right: 28, top: 26, bottom: 24 };
    this.edgeSeed = Math.floor(Math.random() * 10000);
    this.elapsed = 0;
    this.destroyed = false;
    this.ready = false;

    // Background crop ratios (kept stable across frames; randomized on init)
    this.bgOffsetX = Math.random();
    this.bgOffsetY = Math.random();

    this.trees = [];
    this.corridors = [];
    this.trail = [];
    this.soilSpecks = [];
    this.sparkles = [];
    this.snowflakes = [];

    this.heart = null;
    this.heartTree = null;
    this.christmas = { phase: 'idle', snowProgress: 0, decorProgress: 0, nightAmount: 0 };

    // Character-movement driven seasonal progression (Spring : Summer : Autumn = 1 : 1 : 2)
    this.walkDistance = 0;
    this.seasonProgress = 0;
    this.autumnProgress = 0;
    this.seasonWalkDist = AUTUMN_WALK_DIST_UNIT;

    this.blanket = {
      x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0,
      angle: -0.04, lift: 0, dragging: false, pointerId: null, gx: 0, gy: 0
    };
    this.couple = { x: 0, y: 0, stand: 0, state: 'lying', phase: 0, facing: 0, settle: 0 };
    this.dog = { x: 0, y: 0, stand: 0, state: 'lying', phase: 0, tail: 0, facing: 0, sideBias: 1 };

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onResize = this._onResize.bind(this);
    this._tick = this._tick.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
    this._docVisible = true;
    this._inView = true;
  }

  async mount() {
    this.container.appendChild(this.canvas);
    this._resize();

    this.assets = await loadForestAssets();
    if (this.destroyed) return this;

    this._initWorld();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!this.destroyed) this._updateTitleSplit();
      });
    }

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove, { passive: false });
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this._onResize());
      this.resizeObserver.observe(this.container);
    } else {
      window.addEventListener('resize', this._onResize);
    }

    // Pause rendering while the tab is hidden or the canvas is off-screen.
    this._docVisible = document.visibilityState !== 'hidden';
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    if (typeof IntersectionObserver !== 'undefined') {
      this._intersectionObserver = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        this._inView = entry ? entry.isIntersecting : true;
        this._syncRunning();
      });
      this._intersectionObserver.observe(this.container);
    }

    this.raf = 0;
    this._syncRunning();
    return this;
  }

  _onVisibilityChange() {
    this._docVisible = document.visibilityState !== 'hidden';
    this._syncRunning();
  }

  _syncRunning() {
    if (this.destroyed) return;
    const shouldRun = this._docVisible && this._inView;
    if (shouldRun && !this.raf) {
      // Reset the clock so the first frame after resuming doesn't see a huge dt.
      this.last = performance.now();
      this.raf = requestAnimationFrame(this._tick);
    } else if (!shouldRun && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  destroy() {
    this.destroyed = true;
    if (this._titleSwitchTimer) clearTimeout(this._titleSwitchTimer);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    if (this._intersectionObserver) this._intersectionObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    else window.removeEventListener('resize', this._onResize);
    this.canvas.remove();
  }

  /**
   * Re-scatters the forest with fresh random seed (handy while iterating on layout).
   */
  rescatter() {
    if (!this.assets) return;
    this.bgOffsetX = Math.random();
    this.bgOffsetY = Math.random();
    this.edgeSeed = Math.floor(Math.random() * 10000);
    this.sparkles = [];
    this.snowflakes = [];
    this.christmas = { phase: 'idle', snowProgress: 0, decorProgress: 0, nightAmount: 0 };
    this._rebuildMaskedBg();
    this._buildForest();
    this._placeHeartTrigger();
    this.walkDistance = 0;
    this.seasonProgress = 0;
    this.autumnProgress = 0;
    this._syncTitleNight();
    this._syncSeasonTitle(true);
  }

  /**
   * Resets the scene back to initial daytime state and re-places the hidden heart.
   */
  reset() {
    if (!this.assets) return;
    this._debugSeasonLock = false;
    this.walkDistance = 0;
    this.seasonProgress = 0;
    this.autumnProgress = 0;
    this.trail = [];
    this.soilSpecks = [];
    this.sparkles = [];
    this.snowflakes = [];
    this.christmas = { phase: 'idle', snowProgress: 0, decorProgress: 0, nightAmount: 0 };
    this._initWorld();
  }

  /**
   * Returns current heart trigger coordinates and Christmas phase state.
   */
  getHeartPosition() {
    if (!this.heart) return null;
    return {
      x: this.heart.x,
      y: this.heart.y,
      triggered: this.christmas.phase !== 'idle',
      phase: this.christmas.phase
    };
  }

  /**
   * Debug helper: triggers the Christmas transformation directly if still idle.
   */
  triggerChristmas() {
    if (this.christmas.phase === 'idle' && this.heart) {
      this._triggerChristmas();
    }
  }

  /**
   * Debug helper: jump canopy yellowing progress (0..1).
   */
  setAutumn(v) {
    this._debugSeasonLock = true;
    this.autumnProgress = clamp(v, 0, 1);
    this.seasonProgress = this.autumnProgress <= 0.5
      ? (this.autumnProgress / 0.5) * 0.375
      : 0.375 + ((this.autumnProgress - 0.5) / 0.5) * 0.25;
    this.walkDistance = this.seasonProgress * this.seasonWalkDist;
    this._syncSeasonTitle(true);
  }

  /**
   * Debug helper: jump directly to 'spring' | 'summer' | 'autumn' | 'winter' | 'winter-night'.
   */
  setSeason(mode) {
    if (!this.ready) return;
    this._debugSeasonLock = true;
    if (mode === 'spring' || mode === 'summer' || mode === 'autumn') {
      this.christmas = { phase: 'idle', snowProgress: 0, decorProgress: 0, nightAmount: 0 };
      this.snowflakes = [];
      this.seasonProgress = mode === 'spring' ? 0 : mode === 'summer' ? 0.375 : 0.75;
      this.autumnProgress = mode === 'spring' ? 0 : mode === 'summer' ? 0.5 : 1;
      if (this.heartTree) {
        this.heartTree.grow = 0;
        this.heartTree.starAnim = 0;
        this.heartTree.decorAnim = 0;
      }
      for (const t of this.trees) {
        t.starAnim = 0;
        t.decorAnim = 0;
        t.hasChristmasDecor = false;
        t.morphToChristmas = false;
        t.morphDelay = 0;
      }
      this._syncTitleNight();
      this._syncSeasonTitle(true);
      return;
    }

    if (mode === 'winter' || mode === 'winter-night') {
      const isDecor = mode === 'winter-night';
      this.seasonProgress = 1;
      this.autumnProgress = 1;
      this.christmas = {
        phase: isDecor ? 'active' : 'snowing',
        snowProgress: 1,
        decorProgress: isDecor ? 1 : 0,
        nightAmount: 1
      };
      if (this.heartTree) {
        this.heartTree.grow = 1;
        this.heartTree.growVel = 0;
        this.heartTree.starAnim = 1;
        this.heartTree.decorAnim = isDecor ? 1 : 0;
      }
      // On 'winter-night', surrounding ring regrows as decorated pines; on 'winter', only the beacon pine grows
      for (const t of this.trees) {
        const nearDest = this._isNearDestination(t);
        const tooCloseToHero =
          this.heartTree && Math.hypot(t.x - this.heartTree.x, t.y - this.heartTree.y) < 52 * this.unit;
        if (isDecor && nearDest && !tooCloseToHero) {
          t.treeType = 'christmas';
          t.grow = 1;
          t.growVel = 0;
          t.hasChristmasDecor = true;
          t.morphToChristmas = false;
          t.morphDelay = 0;
          t.starAnim = 1;
          t.decorAnim = 1;
        } else if (t.treeType === 'christmas') {
          t.hasChristmasDecor = false;
          t.starAnim = 0;
          t.decorAnim = 0;
        } else {
          t.hasChristmasDecor = false;
          t.starAnim = 0;
          t.decorAnim = 0;
        }
      }
      this._syncTitleNight();
      this._syncSeasonTitle(true);
    }
  }

  /**
   * Exports the current scene at 300 DPI for half-A4 (A5: 2480x1748 landscape or 1748x2480 portrait).
   */
  async exportPrintPNG(orientation = 'landscape') {
    if (!this.ready) return false;

    // Ask for the save location first (needs the click's user activation, before the slow render).
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const stamp = `${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}_${pad2(now.getHours())}-${pad2(now.getMinutes())}`;
    const fileName = `christmas-forest-a5-300dpi-${this._titleKey}-${stamp}.png`;
    let fileHandle = null;
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        fileHandle = await window.showSaveFilePicker({
          suggestedName: fileName,
          types: [{ description: 'PNG image', accept: { 'image/png': ['.png'] } }]
        });
      } catch (err) {
        if (err && err.name === 'AbortError') return false; // user cancelled
        fileHandle = null; // fall back to a normal download
      }
    }

    const outW = orientation === 'portrait' ? 1748 : 2480;
    const outH = orientation === 'portrait' ? 2480 : 1748;
    const off = document.createElement('canvas');
    off.width = outW;
    off.height = outH;
    const octx = off.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';

    // 1. Card paper background
    octx.fillStyle = '#f6f2e8';
    octx.fillRect(0, 0, outW, outH);

    // 2. Right-side forest artwork (18.5% left typography column, 81.5% artwork)
    const typoW = outW * 0.185;
    const artX = typoW;
    const artW = outW - typoW;
    const artH = outH;
    const scale = Math.min(artW / this.width, artH / this.height);
    const ox = artX + (artW - this.width * scale) * 0.5;
    const oy = (artH - this.height * scale) * 0.5;

    const artOff = document.createElement('canvas');
    artOff.width = outW;
    artOff.height = outH;
    const actx = artOff.getContext('2d');
    actx.imageSmoothingEnabled = true;
    actx.imageSmoothingQuality = 'high';

    const alphaOff = document.createElement('canvas');
    alphaOff.width = outW;
    alphaOff.height = outH;
    const alctx = alphaOff.getContext('2d');

    // Draw masked artwork into offscreen print buffer at 300 DPI scale
    const printCache = new Map();
    const mask = createWatercolorEdgeMask(this.width, this.height, this.edgeInsets, this.edgeSeed);

    actx.save();
    actx.setTransform(scale, 0, 0, scale, ox, oy);
    this._drawSceneContent(actx, true, printCache, true);
    actx.restore();

    // Apply organic deckle edge mask to the print artwork
    actx.save();
    actx.setTransform(scale, 0, 0, scale, ox, oy);
    actx.globalCompositeOperation = 'destination-in';
    actx.drawImage(mask, 0, 0, this.width, this.height);
    actx.restore();

    alctx.drawImage(artOff, 0, 0);

    // Premultiply against card paper before night atmosphere, lights, and watercolor paper grain
    actx.save();
    actx.globalCompositeOperation = 'destination-over';
    actx.fillStyle = '#f6f2e8';
    actx.fillRect(0, 0, outW, outH);
    actx.restore();

    actx.save();
    actx.setTransform(scale, 0, 0, scale, ox, oy);
    this._drawNightAtmosphere(actx);
    this._drawChristmasLightIllumination(actx);
    this._drawWatercolorPaper(actx, true);
    actx.restore();

    actx.save();
    actx.globalCompositeOperation = 'destination-in';
    actx.drawImage(alphaOff, 0, 0);
    actx.restore();

    octx.drawImage(artOff, 0, 0);

    // Emissive stars, lights, sparkles & snow
    octx.save();
    octx.setTransform(scale, 0, 0, scale, ox, oy);
    this._drawNightEmissive(octx);
    octx.restore();

    // 3. Left-column typography (matches CSS line-box metrics, tracking & transform origins 1:1)
    const padLeft = outW * 0.022;
    const colRight = typoW - outW * 0.016;
    const padTop = outW * 0.048;
    const padBot = outW * 0.042;
    const supportsLetterSpacing = 'letterSpacing' in octx;
    const setTracking = (px) => {
      if (supportsLetterSpacing) octx.letterSpacing = `${px}px`;
    };
    const measureTracked = (text, trackingPx) => {
      if (supportsLetterSpacing || !trackingPx || text.length <= 1) {
        return octx.measureText(text).width;
      }
      return octx.measureText(text).width + trackingPx * (text.length - 1);
    };
    const fillTracked = (text, x, y, trackingPx) => {
      if (supportsLetterSpacing || !trackingPx || text.length <= 1) {
        octx.fillText(text, x, y);
        return;
      }
      let cx = x;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        octx.fillText(ch, cx, y);
        cx += octx.measureText(ch).width + trackingPx;
      }
    };
    const getCssBaselineOffset = (lineHeight) => {
      const m = octx.measureText('Hg');
      const ascent = m.fontBoundingBoxAscent;
      const descent = m.fontBoundingBoxDescent;
      if (Number.isFinite(ascent) && Number.isFinite(descent) && ascent + descent > 0) {
        return (lineHeight - (ascent + descent)) * 0.5 + ascent;
      }
      return lineHeight * 0.8;
    };

    octx.save();
    octx.textAlign = 'left';
    octx.textBaseline = 'alphabetic';

    // Kicker: "Remembering our"
    const kickerFontSize = outW * 0.0108;
    const kickerLineH = kickerFontSize * 1.15;
    const kickerTrack = kickerFontSize * 0.01;
    octx.fillStyle = '#2b2621';
    octx.font = `400 ${kickerFontSize}px "Cutive Mono", "Courier New", monospace`;
    setTracking(kickerTrack);
    fillTracked('Remembering our', padLeft, padTop + getCssBaselineOffset(kickerLineH), kickerTrack);
    setTracking(0);

    // Bottom row: For Jill (left) + QR code (right-aligned)
    const qrSize = outW * 0.038;
    const artistFontSize = outW * 0.0138;
    const artistLineH = artistFontSize * 1.2;
    const artistBoxTop = outH - padBot - artistLineH;
    octx.font = `400 ${artistFontSize}px "Homemade Apple", "Reenie Beanie", "Splash", cursive`;
    const artistW = octx.measureText('For Jill').width;
    const artistBaselineY = artistBoxTop + getCssBaselineOffset(artistLineH);
    const artistCenterX = padLeft + artistW * 0.5;
    const artistCenterY = artistBoxTop + artistLineH * 0.5;
    octx.save();
    octx.translate(artistCenterX, artistCenterY);
    octx.rotate((-1.5 * Math.PI) / 180);
    octx.fillStyle = '#0e0c0a';
    octx.fillText('For Jill', -artistW * 0.5, artistBaselineY - artistCenterY);
    octx.restore();

    drawQRCanvas(octx, colRight - qrSize, outH - padBot - qrSize, qrSize, '#736b60');

    // Quote stanzas (matches active season's quote in preview)
    octx.fillStyle = '#171512';
    const quoteFontSize = outW * 0.0090;
    const quoteLineH = quoteFontSize * 1.46;
    const quoteTrack = quoteFontSize * 0.005;
    const stanzaGap = outW * 0.0055;
    octx.font = `400 ${quoteFontSize}px "Cutive Mono", "Noto Serif SC", "Songti SC", "STSong", "SimSun", "Courier New", monospace`;
    setTracking(quoteTrack);
    const quoteMaxW = colRight - padLeft;
    const wrapLines = (text, maxW) => {
      const words = text.split(' ');
      const lines = [];
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && measureTracked(candidate, quoteTrack) > maxW) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      }
      if (line) lines.push(line);
      return lines;
    };
    const rawStanzas = SEASON_QUOTES[this._titleKey] || SEASON_QUOTES.spring;
    const wrappedStanzas = rawStanzas.map((stanza) =>
      stanza.flatMap((text) => wrapLines(text, quoteMaxW))
    );
    const bottomRowH = Math.max(qrSize, artistLineH);
    const quoteBoxBottom = outH - padBot - bottomRowH - outW * 0.0115;
    const totalQuoteH =
      wrappedStanzas.reduce((sum, lines) => sum + lines.length * quoteLineH, 0) +
      Math.max(0, wrappedStanzas.length - 1) * stanzaGap;
    let curY = quoteBoxBottom - totalQuoteH;
    const quoteBaselineOff = getCssBaselineOffset(quoteLineH);
    wrappedStanzas.forEach((lines, sIdx) => {
      lines.forEach((line, idx) => {
        fillTracked(line, padLeft, curY + idx * quoteLineH + quoteBaselineOff, quoteTrack);
      });
      curY += lines.length * quoteLineH + (sIdx < wrappedStanzas.length - 1 ? stanzaGap : 0);
    });
    setTracking(0);

    // 4. Overlapping seasonal title + indented 2026 in dark ink
    const isXmas = this._titleKey === 'christmas';
    const titleX = outW * 0.022;
    const titleY = outW * 0.0686;
    const titleSize = outW * (isXmas ? 0.062 : 0.084);
    const titleLineH = titleSize * (isXmas ? 0.90 : 0.95);
    const labelMap = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
    const titleLines = isXmas ? ['Merry', 'Christmas'] : [labelMap[this._titleKey] || 'Spring'];
    const titleBoxH = titleLineH * titleLines.length;
    octx.save();
    octx.font = `400 ${titleSize}px "Splash", "Homemade Apple", cursive`;
    const titleBaselineOff = getCssBaselineOffset(titleLineH);
    octx.translate(titleX, titleY + titleBoxH * 0.5);
    octx.rotate((-1.8 * Math.PI) / 180);
    octx.translate(0, -titleBoxH * 0.5);
    octx.fillStyle = '#0b0a09';
    titleLines.forEach((line, idx) => {
      octx.fillText(line, 0, idx * titleLineH + titleBaselineOff);
    });
    octx.restore();

    const yearFontSize = outW * 0.0136;
    const yearLineH = yearFontSize * 1.1;
    const yearTrack = yearFontSize * 0.14;
    const yearTop = outW * (isXmas ? 0.2036 : 0.1676);
    octx.fillStyle = '#12100e';
    octx.font = `400 ${yearFontSize}px "Cutive Mono", "Courier New", monospace`;
    setTracking(yearTrack);
    fillTracked('2026', outW * 0.106, yearTop + getCssBaselineOffset(yearLineH), yearTrack);
    setTracking(0);
    octx.restore();

    const blob = await new Promise((resolve) => off.toBlob(resolve, 'image/png'));
    let saved = false;
    if (blob) {
      if (fileHandle) {
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        saved = true;
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.download = fileName;
        a.href = url;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        saved = true;
      }
    }

    // Release large temporary 300 DPI buffers promptly for low-memory devices
    artOff.width = 0;
    artOff.height = 0;
    alphaOff.width = 0;
    alphaOff.height = 0;
    off.width = 0;
    off.height = 0;
    if (printCache && printCache.clear) printCache.clear();
    return saved;
  }

  // ------------------------------------------------------------------ layout
  _resize() {
    const r = this.container.getBoundingClientRect();
    const prevW = this.width;
    const prevH = this.height;
    this.width = LOGICAL_WIDTH;
    this.height = LOGICAL_HEIGHT;
    const cssW = Math.max(1, r.width);
    const cssH = Math.max(1, r.height);
    const deviceDpr = window.devicePixelRatio || 1;
    const desiredScale = Math.max((cssW * deviceDpr) / this.width, (cssH * deviceDpr) / this.height);
    const maxDpr = Math.min(PREVIEW_MAX_DPR, this._dprCap || Infinity);
    this.dpr = clamp(desiredScale, MIN_RENDER_SCALE, maxDpr);
    this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
    this.unit = clamp(Math.min(this.width, this.height) / 1020, 0.46, 0.90);

    const u = this.unit;
    this.edgeInsets = {
      left: Math.round(44 * u),
      right: Math.round(44 * u),
      top: Math.round(40 * u),
      bottom: Math.round(38 * u)
    };

    if (this._artCanvas) {
      this._artCanvas.width = this.canvas.width;
      this._artCanvas.height = this.canvas.height;
    }
    if (this._alphaCanvas) {
      this._alphaCanvas.width = this.canvas.width;
      this._alphaCanvas.height = this.canvas.height;
    }

    this._updateTitleSplit();
    if (this.assets && (prevW !== this.width || prevH !== this.height || !this._maskedBgCanvas)) {
      this._rebuildMaskedBg();
    }
  }

  _updateTitleSplit() {}

  _syncTitleNight() {}

  _syncSeasonTitle(immediate = false) {
    if (!this._titleEl || !this._titleTextEl) return;
    let key = 'spring';
    if (this.christmas.phase === 'decorating' || this.christmas.phase === 'active') {
      key = 'christmas';
    } else if (
      this.christmas.phase === 'snowing' ||
      (this.christmas.phase === 'idle' && this.christmas.nightAmount >= 0.35)
    ) {
      key = 'winter';
    } else if (this.seasonProgress >= 0.50) {
      key = 'autumn';
    } else if (this.seasonProgress >= 0.25) {
      key = 'summer';
    }

    if (key === this._titleKey && !immediate) return;
    this._titleKey = key;

    const applyTitle = () => {
      if (this.destroyed) return;
      const labels = {
        spring: { html: 'Spring', aria: 'Spring' },
        summer: { html: 'Summer', aria: 'Summer' },
        autumn: { html: 'Autumn', aria: 'Autumn' },
        winter: { html: 'Winter', aria: 'Winter' },
        christmas: { html: 'Merry<br />Christmas', aria: 'Merry Christmas' }
      };
      const spec = labels[key] || labels.spring;
      this._titleTextEl.innerHTML = spec.html;
      this._titleEl.setAttribute('aria-label', spec.aria);
      this._titleEl.classList.toggle('is-christmas', key === 'christmas');

      if (this._quoteEl) {
        const stanzas = SEASON_QUOTES[key] || SEASON_QUOTES.spring;
        this._quoteEl.innerHTML = stanzas
          .map((lines) => `<p class="typo-address">${lines.join('<br />')}</p>`)
          .join('');
      }
    };

    if (this._titleSwitchTimer) {
      clearTimeout(this._titleSwitchTimer);
      this._titleSwitchTimer = null;
    }

    if (immediate) {
      this._titleEl.classList.remove('is-switching');
      if (this._quoteEl) this._quoteEl.classList.remove('is-switching');
      applyTitle();
      return;
    }

    this._titleEl.classList.add('is-switching');
    if (this._quoteEl) this._quoteEl.classList.add('is-switching');
    this._titleSwitchTimer = setTimeout(() => {
      this._titleSwitchTimer = null;
      applyTitle();
      if (!this.destroyed && this._titleEl) {
        this._titleEl.classList.remove('is-switching');
      }
      if (!this.destroyed && this._quoteEl) {
        this._quoteEl.classList.remove('is-switching');
      }
    }, 200);
  }

  _rebuildMaskedBg() {
    if (!this.assets || this.width <= 0 || this.height <= 0) return;
    const bg = this.assets.groundBg;
    const mask = createWatercolorEdgeMask(this.width, this.height, this.edgeInsets, this.edgeSeed);

    const buildOne = (target, srcOverride) => {
      const c = target || document.createElement('canvas');
      c.width = this.width;
      c.height = this.height;
      const bCtx = c.getContext('2d');
      bCtx.clearRect(0, 0, this.width, this.height);
      this._drawBackground(bCtx, srcOverride);
      bCtx.save();
      bCtx.globalCompositeOperation = 'destination-in';
      bCtx.imageSmoothingEnabled = true;
      bCtx.imageSmoothingQuality = 'high';
      bCtx.drawImage(mask, 0, 0, this.width, this.height);
      bCtx.restore();
      return c;
    };

    this._maskedBgSpring = buildOne(this._maskedBgSpring, bg.springImg);
    this._maskedBgSummer = buildOne(this._maskedBgSummer, bg.summerImg);
    this._maskedBgAutumn = buildOne(this._maskedBgAutumn, bg.img);
    this._maskedBgWinter = buildOne(this._maskedBgWinter, bg.winterImg);
    this._maskedBgCanvas = this._maskedBgAutumn;
  }

  _onResize() {
    const pw = this.width;
    const ph = this.height;
    this._resize();
    if (!this.ready || pw <= 0 || ph <= 0) return;
    if (pw === this.width && ph === this.height) return;

    const u = this.unit;
    const minX = this.edgeInsets.left + 34 * u;
    const maxX = Math.max(minX + 8, this.width - this.edgeInsets.right - 34 * u);
    const minBY = this.edgeInsets.top + 34 * u;
    const maxBY = Math.max(minBY + 8, this.height - this.edgeInsets.bottom - 34 * u);

    const rx = this.width / pw;
    const ry = this.height / ph;
    for (const e of [this.blanket, this.couple, this.dog]) {
      e.x = clamp(e.x * rx, minX, maxX);
      e.y = clamp(e.y * ry, minBY, maxBY);
    }
    this.blanket.tx = this.blanket.x;
    this.blanket.ty = this.blanket.y;
    if (this.christmas.phase === 'idle') {
      this._buildForest();
      this._placeHeartTrigger();
    } else {
      if (this.heart) {
        const padXL = this.edgeInsets.left + 52 * u;
        const padXR = this.edgeInsets.right + 52 * u;
        const minY = this.edgeInsets.top + 145 * u;
        const maxY = Math.max(minY + 16, this.height - this.edgeInsets.bottom - 38 * u);
        this.heart.x = clamp(this.heart.x * rx, padXL, this.width - padXR);
        this.heart.y = clamp(this.heart.y * ry, minY, maxY);
      }
      if (this.heartTree && this.heart) {
        this.heartTree.x = this.heart.x;
        this.heartTree.y = this.heart.y - 6 * u;
      }
      this._buildForest();
    }
  }

  _initWorld() {
    const inL = this.edgeInsets.left;
    const inR = this.width - this.edgeInsets.right;
    const inT = this.edgeInsets.top;
    const inB = this.height - this.edgeInsets.bottom;
    const artW = Math.max(80, inR - inL);
    const artH = Math.max(80, inB - inT);

    // Randomize starting blanket in the upper-right / mid-right safe area of the forest
    this.blanket.x = this.blanket.tx = inL + artW * (0.62 + Math.random() * 0.24);
    this.blanket.y = this.blanket.ty = inT + artH * (0.22 + Math.random() * 0.24);
    this.couple.x = this.blanket.x;
    this.couple.y = this.blanket.y;
    const d = this._dogRest();
    this.dog.x = d.x;
    this.dog.y = d.y;

    this._rebuildMaskedBg();
    this._buildForest();
    this._placeHeartTrigger();
    this.walkDistance = 0;
    this.seasonProgress = 0;
    this.autumnProgress = 0;
    this._syncTitleNight();
    this._syncSeasonTitle(true);
    this.ready = true;
  }

  _distToHeart() {
    if (!this.heart) return Infinity;
    const ex = (this.blanket.x + this.couple.x) * 0.5;
    const ey = (this.blanket.y + this.couple.y) * 0.5;
    return Math.hypot(ex - this.heart.x, ey - this.heart.y);
  }

  _isNearDestination(t) {
    return Boolean(
      this.heart &&
      Math.hypot(t.x - this.heart.x, t.y - this.heart.y) <= DEST_DECOR_RADIUS_UNIT * this.unit
    );
  }

  _computeHeartProximity() {
    if (this.christmas.phase !== 'idle') return 1;
    if (!this.heart) return 0;
    const u = this.unit;
    const ex = (this.blanket.x + this.couple.x) * 0.5;
    const ey = (this.blanket.y + this.couple.y) * 0.5;
    const dist = Math.hypot(ex - this.heart.x, ey - this.heart.y);
    const minDist = 115 * u;
    const farX = Math.max(this.heart.x - this.edgeInsets.left, this.width - this.edgeInsets.right - this.heart.x);
    const farY = Math.max(this.heart.y - this.edgeInsets.top, this.height - this.edgeInsets.bottom - this.heart.y);
    const maxDist = Math.max(260 * u, Math.hypot(farX, farY) * 0.85);
    return clamp(1 - (dist - minDist) / Math.max(1, maxDist - minDist), 0, 1);
  }

  _clearR() {
    return 118 * this.unit;
  }

  _blanketSize() {
    return { w: 112 * this.unit, h: 78 * this.unit };
  }

  _dogRest() {
    const u = this.unit;
    const c = Math.cos(this.blanket.angle);
    const s = Math.sin(this.blanket.angle);
    return {
      x: this.blanket.x - 32 * u * c - 15 * u * s,
      y: this.blanket.y - 32 * u * s + 15 * u * c
    };
  }

  /**
   * Shared pixel-to-world base scale so trunks and canopies keep their exact
   * natural pixel proportions relative to each other.
   */
  _pixelScale() {
    return 0.223125 * this.unit;
  }

  _allowedTreePoint(x, y) {
    for (const cor of this.corridors) {
      if (segDist(x, y, cor.ax, cor.ay, cor.bx, cor.by) < cor.halfW) return false;
    }
    return true;
  }

  _buildForest() {
    const W = this.width;
    const H = this.height;
    const u = this.unit;
    const rnd = Math.random;

    // 1-2 diagonal breathing corridors (空隙) across the woodland
    this.corridors = [];
    const corridorCount = rnd() < 0.55 ? 2 : 1;
    for (let i = 0; i < corridorCount; i++) {
      const fromLeft = i % 2 === 0;
      const ax = fromLeft ? -40 * u : W + 40 * u;
      const ay = H * (0.18 + rnd() * 0.64);
      const bx = fromLeft ? W + 40 * u : -40 * u;
      const by = clamp(ay + (rnd() > 0.5 ? 1 : -1) * H * (0.28 + rnd() * 0.34), -40 * u, H + 40 * u);
      this.corridors.push({
        ax, ay, bx, by,
        halfW: (34 + rnd() * 14) * u
      });
    }

    // Poisson disk sampling (Bridson) inset from the watercolor ground edge so outer
    // tree canopies protrude organically ~15-25px past ground_bg without hitting canvas borders
    const inL = this.edgeInsets.left;
    const inR = W - this.edgeInsets.right;
    const inT = this.edgeInsets.top;
    const inB = H - this.edgeInsets.bottom;
    const r = 84 * u;
    const x0 = inL + 22 * u;
    const y0 = inT + 115 * u;
    const w = Math.max(40, inR - 22 * u - x0);
    const h = Math.max(40, inB + 4 * u - y0);
    const cell = r / Math.SQRT2;
    const gw = Math.ceil(w / cell);
    const gh = Math.ceil(h / cell);
    const grid = new Array(gw * gh).fill(-1);
    const pts = [];
    const active = [];

    const fits = (x, y) => {
      const gx = Math.floor((x - x0) / cell);
      const gy = Math.floor((y - y0) / cell);
      for (let j = Math.max(0, gy - 2); j <= Math.min(gh - 1, gy + 2); j++) {
        for (let i = Math.max(0, gx - 2); i <= Math.min(gw - 1, gx + 2); i++) {
          const k = grid[j * gw + i];
          if (k >= 0 && Math.hypot(pts[k].x - x, pts[k].y - y) < r) return false;
        }
      }
      return true;
    };

    const add = (x, y) => {
      pts.push({ x, y });
      grid[Math.floor((y - y0) / cell) * gw + Math.floor((x - x0) / cell)] = pts.length - 1;
      active.push(pts.length - 1);
    };

    const grow = () => {
      while (active.length) {
        const ai = Math.floor(rnd() * active.length);
        const p = pts[active[ai]];
        let found = false;
        for (let k = 0; k < 24; k++) {
          const a = rnd() * TAU;
          const d = r * (1 + rnd());
          const x = p.x + Math.cos(a) * d;
          const y = p.y + Math.sin(a) * d;
          if (x < x0 || y < y0 || x >= x0 + w || y >= y0 + h) continue;
          if (!this._allowedTreePoint(x, y) || !fits(x, y)) continue;
          add(x, y);
          found = true;
          break;
        }
        if (!found) active.splice(ai, 1);
      }
    };

    // Multi-seed so regions separated by corridors are all filled evenly
    for (let seed = 0; seed < 500; seed++) {
      const x = x0 + rnd() * w;
      const y = y0 + rnd() * h;
      if (this._allowedTreePoint(x, y) && fits(x, y)) {
        add(x, y);
        grow();
      }
    }

    const { trunks, canopies, grasses, cCanopies, cTrunks, stars } = this.assets;
    const clearR = this._clearR();
    const pxScale = this._pixelScale();

    // Sort top-to-bottom first so neighbor exclusion & painter's order align cleanly
    pts.sort((a, b) => a.y - b.y);

    const nearR = 2.25 * r;
    const farR = 3.6 * r;
    const trunkCounts = new Array(trunks.length).fill(0);
    const canopyCounts = new Array(canopies.length).fill(0);
    const assigned = [];

    const pickBalancedVariant = (countLen, counts, usedNear, nearestDist) => {
      const free = [];
      for (let id = 0; id < countLen; id++) {
        if (!usedNear.has(id)) free.push(id);
      }
      if (free.length > 0) {
        let minC = Infinity;
        for (const id of free) minC = Math.min(minC, counts[id]);
        const pool = free.filter((id) => counts[id] <= minC + 1);
        return pool[Math.floor(rnd() * pool.length)];
      }
      // Fallback: pick whichever variant's closest same-ID neighbor is farthest away
      let bestId = 0;
      let bestD = -1;
      for (let id = 0; id < countLen; id++) {
        if (nearestDist[id] > bestD) {
          bestD = nearestDist[id];
          bestId = id;
        }
      }
      return bestId;
    };

    this.trees = pts.map((p) => {
      const s = 0.80 + rnd() * 0.44;
      const noCanopy = rnd() < 0.07;

      const usedTrunksNear = new Set();
      const usedCanopiesNear = new Set();
      const nearestTrunkDist = new Array(trunks.length).fill(Infinity);
      const nearestCanopyDist = new Array(canopies.length).fill(Infinity);
      const nearestTrunkMatch = new Array(trunks.length).fill(null);
      const nearestCanopyMatch = new Array(canopies.length).fill(null);

      // Scan backward through already-assigned trees within farR
      for (let ai = assigned.length - 1; ai >= 0; ai--) {
        const other = assigned[ai];
        if (p.y - other.y > farR) break; // sorted by y, so earlier trees are even farther
        const d = Math.hypot(p.x - other.x, p.y - other.y);
        if (d > farR) continue;

        if (d < nearR) usedTrunksNear.add(other.trunkIdx);
        if (d < nearestTrunkDist[other.trunkIdx]) {
          nearestTrunkDist[other.trunkIdx] = d;
          nearestTrunkMatch[other.trunkIdx] = other;
        }

        if (!other.noCanopy) {
          if (d < nearR) usedCanopiesNear.add(other.canopyIdx);
          if (d < nearestCanopyDist[other.canopyIdx]) {
            nearestCanopyDist[other.canopyIdx] = d;
            nearestCanopyMatch[other.canopyIdx] = other;
          }
        }
      }

      const trunkIdx = pickBalancedVariant(trunks.length, trunkCounts, usedTrunksNear, nearestTrunkDist);
      trunkCounts[trunkIdx]++;

      const canopyIdx = pickBalancedVariant(canopies.length, canopyCounts, usedCanopiesNear, nearestCanopyDist);
      if (!noCanopy) canopyCounts[canopyIdx]++;

      // Invert flip relative to nearest same-ID match within farR for extra visual contrast
      const sameTrunk = nearestTrunkMatch[trunkIdx];
      const trunkFlipX = sameTrunk ? !sameTrunk.trunkFlipX : rnd() < 0.5;

      const sameCanopy = nearestCanopyMatch[canopyIdx];
      // Canopies stay upright (horizontal flip only)
      const canopyFlipX = sameCanopy ? !sameCanopy.canopyFlipX : rnd() < 0.5;
      const canopyFlipY = false;

      const trunkAsset = trunks[trunkIdx];
      const canopyAsset = canopies[canopyIdx];

      const trunkInFront = rnd() < 0.48;
      const canopyLiftRatio = 0.15 + rnd() * 0.08;
      const canopyOffsetX = (rnd() - 0.5) * 14;

      // 1-3 base_grass tufts without replacement so one tree never repeats the same grass tuft
      const grassCount = Math.min(grasses.length, 1 + Math.floor(rnd() * 3));
      const grassPool = grasses.map((_, idx) => idx);
      for (let gi = grassPool.length - 1; gi > 0; gi--) {
        const j = Math.floor(rnd() * (gi + 1));
        const tmp = grassPool[gi];
        grassPool[gi] = grassPool[j];
        grassPool[j] = tmp;
      }

      const grassTufts = [];
      for (let gi = 0; gi < grassCount; gi++) {
        const gIdx = grassPool[gi];
        let spread = 0;
        if (grassCount === 2) spread = (gi === 0 ? -1 : 1) * (0.55 + rnd() * 0.65);
        else if (grassCount === 3) spread = (gi - 1) * (0.75 + rnd() * 0.55) + (rnd() - 0.5) * 0.2;
        else spread = (rnd() - 0.5) * 1.1;

        grassTufts.push({
          idx: gIdx,
          scaleFactor: 0.44 + rnd() * 0.14,
          dxFactor: spread * 24,
          dyFactor: (rnd() - 0.35) * 6.5,
          flipX: rnd() < 0.5
        });
      }

      const cCanopyIdx = Math.floor(rnd() * cCanopies.length);
      const cTrunkIdx = Math.floor(rnd() * cTrunks.length);
      const cCanopyAsset = cCanopies[cCanopyIdx];
      const cTrunkAsset = cTrunks[cTrunkIdx];
      const cCanopyLiftRatio = 0.08 + rnd() * 0.06;

      // Perimeter safety cap so outer canopies & C-Trees protrude past ground_bg
      // without being hard-sliced by the outer canvas rectangle
      let tx = p.x;
      let ty = p.y;
      let safeS = s;
      const maxHalfW = Math.max(
        noCanopy ? trunkAsset.w * 0.5 : canopyAsset.w * 0.5,
        cCanopyAsset.w * 0.5 * CTREE_SCALE
      ) * pxScale;
      const maxH = Math.max(
        trunkAsset.h,
        noCanopy ? 0 : canopyAsset.h + trunkAsset.h * canopyLiftRatio,
        (cCanopyAsset.h + cTrunkAsset.h * cCanopyLiftRatio + 130) * CTREE_SCALE
      ) * pxScale;

      const availX = Math.max(24 * u, Math.min(tx - 6 * u, W - 6 * u - tx));
      const availTop = Math.max(48 * u, ty - 6 * u);
      const maxSByBounds = Math.min(availX / Math.max(1, maxHalfW), availTop / Math.max(1, maxH));
      if (safeS > maxSByBounds) {
        safeS = Math.max(0.62, maxSByBounds);
      }
      const needHalfW = maxHalfW * safeS + 6 * u;
      if (tx < needHalfW) tx = needHalfW;
      else if (tx > W - needHalfW) tx = W - needHalfW;
      const needTopH = maxH * safeS + 6 * u;
      if (ty < needTopH) ty = needTopH;
      if (ty > H - 6 * u) ty = H - 6 * u;

      const trunkH = trunkAsset.h * pxScale * safeS;
      const canopyH = noCanopy ? 0 : canopyAsset.h * pxScale * safeS;
      const totalH = Math.max(trunkH, canopyH + trunkH * canopyLiftRatio);
      const visualY = ty - totalH * 0.42;
      const dist = Math.hypot(tx - this.blanket.x, (visualY - this.blanket.y) * 0.88);
      const clearedAtStart = dist < clearR;

      const cPx = pxScale * safeS * CTREE_SCALE;
      const cTrunkH = cTrunkAsset.h * cPx;
      const cCanopyH = cCanopyAsset.h * cPx;
      const cTotalH = Math.max(cTrunkH, cCanopyH + cTrunkH * cCanopyLiftRatio);

      const cLightData = createCTreeLightStrands(cCanopyAsset.shape, rnd, false);
      const treeObj = {
        x: tx,
        y: ty,
        s: safeS,
        trunkIdx,
        canopyIdx,
        noCanopy,
        trunkInFront,
        trunkFlipX,
        canopyFlipX,
        canopyFlipY,
        canopyLiftRatio,
        canopyOffsetX,
        autumnOffset: (rnd() - 0.5) * 0.22,
        grassTufts,
        totalH,
        swayPhase: rnd() * TAU,
        swaySpeed: 0.85 + rnd() * 0.55,
        shadowIdx: Math.floor(rnd() * this.assets.shadows.length),
        shadowFlipX: rnd() < 0.5,
        shadowAngle: (rnd() - 0.5) * 0.34,
        shadowScaleX: 0.90 + rnd() * 0.26,
        shadowScaleY: 0.85 + rnd() * 0.32,
        bloomIdx: Math.floor(rnd() * this.assets.bloomMasks.length),
        bloomAngle: rnd() * TAU,
        gapOffsetX: (rnd() - 0.5) * 3.5,
        gapOffsetY: (rnd() - 0.5) * 2.5,
        grow: clearedAtStart ? 0 : 1,
        growVel: 0,
        wasUnder: clearedAtStart,
        treeType: clearedAtStart ? 'christmas' : 'normal',
        hasChristmasDecor: false,
        morphToChristmas: false,
        morphDelay: 0,
        cCanopyIdx,
        cTrunkIdx,
        cTrunkInFront: rnd() < 0.48,
        cCanopyFlipX: rnd() < 0.5,
        cTrunkFlipX: rnd() < 0.5,
        cCanopyLiftRatio,
        cCanopyOffsetX: (rnd() - 0.5) * 10,
        cTotalH,
        starAnim: 0,
        decorAnim: 0,
        starIdx: Math.floor(rnd() * stars.length),
        starScale: 0.82 + rnd() * 0.18,
        starPhase: rnd() * TAU,
        starPopDelay: 0.04 + rnd() * 0.14,
        decorStrands: cLightData.strands,
        decorLights: cLightData.lights
      };
      assigned.push(treeObj);
      return treeObj;
    });
  }

  _placeHeartTrigger() {
    const W = this.width;
    const H = this.height;
    const u = this.unit;
    const pxScale = this._pixelScale();
    const clearR = this._clearR();
    const { canopies, grasses, hearts, cCanopies, cTrunks, stars } = this.assets;

    const inL = this.edgeInsets.left;
    const inR = W - this.edgeInsets.right;
    const inT = this.edgeInsets.top;
    const inB = H - this.edgeInsets.bottom;
    const artW = Math.max(80, inR - inL);
    const artH = Math.max(80, inB - inT);
    const artDiag = Math.hypot(artW, artH);

    // Strictly bottom-left region of the forest
    const minX = inL + artW * 0.10;
    const maxX = Math.max(minX + 16, inL + artW * 0.34);
    const minY = inT + artH * 0.68;
    const maxY = Math.max(minY + 16, inB - 28 * u);
    const minStartDist = Math.max(clearR + 180 * u, artDiag * 0.48);

    let bestX = (minX + maxX) * 0.5;
    let bestY = (minY + maxY) * 0.5;
    let bestScore = -Infinity;

    for (let i = 0; i < 180; i++) {
      const hx = minX + Math.random() * Math.max(8, maxX - minX);
      const hy = minY + Math.random() * Math.max(8, maxY - minY);

      const distBlanket = Math.hypot(hx - this.blanket.x, hy - this.blanket.y);
      if (distBlanket < minStartDist && i < 140) continue;

      let score = 0;
      if (this._allowedTreePoint(hx, hy)) score += 2.0;

      let coverCount = 0;
      let nearRootPenalty = 0;
      for (const t of this.trees) {
        const dRoot = Math.hypot(t.x - hx, t.y - hy);
        if (dRoot < 24 * u) nearRootPenalty += 4;
        if (t.grow > 0.8 && !t.noCanopy && t.y > hy + 14 * u && hy > t.y - t.totalH * 0.86) {
          const canW = canopies[t.canopyIdx].w * pxScale * t.s;
          if (Math.abs(t.x - hx) < canW * 0.36) {
            coverCount++;
          }
        }
      }

      if (coverCount === 1 || coverCount === 2) score += 18;
      else if (coverCount > 2) score += 12;
      else score -= 12;

      score -= nearRootPenalty;
      score += Math.min(distBlanket / Math.max(1, W * 0.35), 1.5);

      if (score > bestScore) {
        bestScore = score;
        bestX = hx;
        bestY = hy;
      }
    }

    // 2-3 unique base_grass tufts around the small heart
    const grassCount = Math.min(grasses.length, 2 + Math.floor(Math.random() * 2));
    const grassPool = grasses.map((_, idx) => idx);
    for (let gi = grassPool.length - 1; gi > 0; gi--) {
      const j = Math.floor(Math.random() * (gi + 1));
      const tmp = grassPool[gi];
      grassPool[gi] = grassPool[j];
      grassPool[j] = tmp;
    }
    const grassTufts = [];
    for (let gi = 0; gi < grassCount; gi++) {
      const gIdx = grassPool[gi];
      const spread = grassCount === 2 ? (gi === 0 ? -1 : 1) : (gi - 1);
      grassTufts.push({
        idx: gIdx,
        scaleFactor: 0.44 + Math.random() * 0.14,
        dx: spread * (18 + Math.random() * 10) * u,
        dy: (Math.random() * 4.5) * u,
        flipX: Math.random() < 0.5
      });
    }

    this.heart = {
      x: bestX,
      y: bestY,
      heartIdx: Math.floor(Math.random() * hearts.length),
      flipX: Math.random() < 0.5,
      swayPhase: Math.random() * TAU,
      grassTufts,
      glowPhase: Math.random() * TAU
    };

    const heroCanopyIdx = Math.floor(Math.random() * cCanopies.length);
    const heroTrunkIdx = Math.floor(Math.random() * cTrunks.length);
    const heroCanopyAsset = cCanopies[heroCanopyIdx];
    const heroTrunkAsset = cTrunks[heroTrunkIdx];
    const heroLiftRatio = 0.09 + Math.random() * 0.04;
    const heroS = 1.24;
    const heroTotalH = Math.max(
      heroTrunkAsset.h * pxScale * heroS * CTREE_SCALE,
      (heroCanopyAsset.h + heroTrunkAsset.h * heroLiftRatio) * pxScale * heroS * CTREE_SCALE
    );

    const heroLightData = createCTreeLightStrands(heroCanopyAsset.shape, Math.random, true);
    this.heartTree = {
      x: bestX,
      y: bestY - 6 * u,
      s: heroS,
      isHero: true,
      treeType: 'christmas',
      cCanopyIdx: heroCanopyIdx,
      cTrunkIdx: heroTrunkIdx,
      cTrunkInFront: Math.random() < 0.5,
      cCanopyFlipX: Math.random() < 0.5,
      cTrunkFlipX: Math.random() < 0.5,
      cCanopyLiftRatio: heroLiftRatio,
      cCanopyOffsetX: (Math.random() - 0.5) * 6,
      cTotalH: heroTotalH,
      starIdx: Math.floor(Math.random() * stars.length),
      starScale: 1.18,
      starPhase: Math.random() * TAU,
      starPopDelay: 0.04,
      decorStrands: heroLightData.strands,
      decorLights: heroLightData.lights,
      grow: 0,
      growVel: 0,
      starAnim: 0,
      decorAnim: 0,
      bloomIdx: Math.floor(Math.random() * this.assets.bloomMasks.length),
      bloomAngle: Math.random() * TAU,
      gapOffsetX: (Math.random() - 0.5) * 3,
      gapOffsetY: (Math.random() - 0.5) * 2,
      shadowIdx: Math.floor(Math.random() * this.assets.shadows.length),
      shadowFlipX: Math.random() < 0.5,
      shadowAngle: (Math.random() - 0.5) * 0.26,
      shadowScaleX: 1.05,
      shadowScaleY: 0.96,
      swayPhase: Math.random() * TAU,
      swaySpeed: 0.9
    };

    const routeDist = Math.hypot(bestX - this.blanket.x, bestY - this.blanket.y);
    this.seasonWalkDist = clamp(routeDist * 1.12, 700 * u, 1180 * u);
  }

  // ------------------------------------------------------------------- input
  _pt(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / Math.max(1, r.width)) * this.width,
      y: ((e.clientY - r.top) / Math.max(1, r.height)) * this.height
    };
  }

  _pointUnderBlanket(px, py) {
    const { w, h } = this._blanketSize();
    const b = this.blanket;
    const c = Math.cos(-b.angle);
    const s = Math.sin(-b.angle);
    const dx = px - b.x;
    const dy = py - b.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    return Math.abs(lx) <= w * 0.52 && Math.abs(ly) <= h * 0.54;
  }

  _overBlanket(px, py) {
    const { w, h } = this._blanketSize();
    const b = this.blanket;
    const c = Math.cos(-b.angle);
    const s = Math.sin(-b.angle);
    const dx = px - b.x;
    const dy = py - b.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    return (lx * lx) / (w * 0.72) ** 2 + (ly * ly) / (h * 0.85) ** 2 <= 1;
  }

  _onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this._debugSeasonLock = false;
    const p = this._pt(e);
    if (!this._overBlanket(p.x, p.y)) return;

    const b = this.blanket;
    b.dragging = true;
    b.pointerId = e.pointerId;
    b.gx = b.x - p.x;
    b.gy = b.y - p.y;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch (_) {}
    this.canvas.style.cursor = 'grabbing';
    e.preventDefault();
  }

  _onPointerMove(e) {
    const b = this.blanket;
    const p = this._pt(e);
    if (b.dragging && e.pointerId === b.pointerId) {
      const u = this.unit;
      const minX = this.edgeInsets.left + 34 * u;
      const maxX = Math.max(minX + 8, this.width - this.edgeInsets.right - 34 * u);
      const minY = this.edgeInsets.top + 34 * u;
      const maxY = Math.max(minY + 8, this.height - this.edgeInsets.bottom - 34 * u);
      b.tx = clamp(p.x + b.gx, minX, maxX);
      b.ty = clamp(p.y + b.gy, minY, maxY);
      e.preventDefault();
    } else if (e.pointerType === 'mouse') {
      this.canvas.style.cursor = this._overBlanket(p.x, p.y) ? 'grab' : 'default';
    }
  }

  _onPointerUp(e) {
    const b = this.blanket;
    if (b.dragging && e.pointerId === b.pointerId) {
      b.dragging = false;
      b.pointerId = null;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch (_) {}
      const p = this._pt(e);
      this.canvas.style.cursor = this._overBlanket(p.x, p.y) ? 'grab' : 'default';
    }
  }

  _crumb(x, y, r) {
    const last = this.trail[this.trail.length - 1];
    if (last && Math.hypot(x - last.x, y - last.y) < 18 * this.unit && Math.abs(r - last.r) < 20) return;
    this.trail.push({ x, y, r, age: 0, max: 0.9 });
    if (this.trail.length > 48) this.trail.shift();
  }

  _specks(x, y, up) {
    const u = this.unit;
    for (let i = 0; i < (up ? 3 : 2) && this.soilSpecks.length < 90; i++) {
      const sp = (Math.random() - 0.5) * 18 * u;
      this.soilSpecks.push({
        x: x + sp * 0.6,
        y,
        vx: sp * 1.2,
        vy: (-16 - Math.random() * 22) * u,
        r: (1.3 + Math.random() * 1.6) * u,
        life: 0,
        max: 0.3 + Math.random() * 0.2,
        grass: Math.random() > 0.45
      });
    }
  }

  // ------------------------------------------------------------------ update
  _update(dt) {
    this.elapsed += dt;
    const u = this.unit;
    const b = this.blanket;

    // 1. Blanket
    const px = b.x;
    const py = b.y;
    const k = 1 - Math.exp(-(b.dragging ? 20 : 12) * dt);
    b.x = lerp(b.x, b.tx, k);
    b.y = lerp(b.y, b.ty, k);
    b.vx = (b.x - px) / Math.max(dt, 0.001);
    b.vy = (b.y - py) / Math.max(dt, 0.001);
    b.lift = lerp(b.lift, b.dragging ? 1 : 0, 1 - Math.exp(-15 * dt));
    b.angle = lerp(b.angle, -0.04 + clamp(b.vx * 0.00028, -0.18, 0.18), 1 - Math.exp(-8 * dt));
    if (Math.hypot(b.vx, b.vy) > 40 * u) this._crumb(b.x, b.y, 74 * u);

    // 2. Couple holding hands & walking to follow the blanket
    const c = this.couple;
    const dxC = b.x - c.x;
    const dyC = b.y - c.y;
    const distC = Math.hypot(dxC, dyC);

    if (c.state === 'lying') {
      if (distC > 28 * u) {
        c.state = 'walking';
        c.settle = 0;
      } else {
        c.x = lerp(c.x, b.x, 1 - Math.exp(-10 * dt));
        c.y = lerp(c.y, b.y, 1 - Math.exp(-10 * dt));
      }
    }
    if (c.state === 'walking') {
      c.stand = lerp(c.stand, 1, 1 - Math.exp(-11 * dt));
      if (distC > 8 * u) {
        const speed = clamp(128 * u + distC * 0.58, 128 * u, 285 * u);
        const step = Math.min(distC, speed * dt);
        c.x += (dxC / distC) * step;
        c.y += (dyC / distC) * step;
        this.walkDistance += step;
        let diff = Math.atan2(dyC, dxC) - c.facing;
        while (diff > Math.PI) diff -= TAU;
        while (diff < -Math.PI) diff += TAU;
        c.facing += diff * (1 - Math.exp(-11 * dt));
        c.phase += dt * (8.5 + (speed / (128 * u)) * 2.2);
        this._crumb(c.x, c.y, 60 * u);
      } else if (!b.dragging) {
        c.settle += dt;
        c.x = lerp(c.x, b.x, 1 - Math.exp(-14 * dt));
        c.y = lerp(c.y, b.y, 1 - Math.exp(-14 * dt));
        if (c.settle > 0.14) c.state = 'lying';
      }
    } else {
      c.stand = lerp(c.stand, 0, 1 - Math.exp(-9 * dt));
    }

    // 3. Grey-black-white dog (follows next to the girl on the left)
    const d = this.dog;
    const rest = c.state === 'walking'
      ? { x: c.x - 28 * u, y: c.y + 8 * u }
      : this._dogRest();
    const toRestX = rest.x - d.x;
    const toRestY = rest.y - d.y;
    const distD = Math.hypot(toRestX, toRestY);

    if (d.state === 'lying' && (c.state === 'walking' || distD > 36 * u)) {
      d.state = 'walking';
      d.sideBias = Math.random() > 0.5 ? 1 : -1;
    }
    if (d.state === 'walking') {
      if (distD > 10 * u) {
        const weave = Math.sin(this.elapsed * 5.2) * Math.min(18 * u, distD * 0.24) * d.sideBias;
        const perpX = -toRestY / Math.max(distD, 0.001);
        const perpY = toRestX / Math.max(distD, 0.001);
        const gx = rest.x + perpX * weave;
        const gy = rest.y + perpY * weave;
        const gdx = gx - d.x;
        const gdy = gy - d.y;
        const gDist = Math.hypot(gdx, gdy);
        const dogSpeed = clamp(150 * u + distD * 0.65, 150 * u, 325 * u);
        const step = Math.min(gDist, dogSpeed * dt);
        d.x += (gdx / Math.max(gDist, 0.001)) * step;
        d.y += (gdy / Math.max(gDist, 0.001)) * step;
        let diff = Math.atan2(gdy, gdx) - d.facing;
        while (diff > Math.PI) diff -= TAU;
        while (diff < -Math.PI) diff += TAU;
        d.facing += diff * (1 - Math.exp(-13 * dt));
        d.stand = lerp(d.stand, 1, 1 - Math.exp(-13 * dt));
        d.phase += dt * 14.5;
        d.tail += dt * 19;
        this._crumb(d.x, d.y, 40 * u);
      } else if (c.state === 'lying' && !b.dragging) {
        d.x = lerp(d.x, rest.x, 1 - Math.exp(-12 * dt));
        d.y = lerp(d.y, rest.y, 1 - Math.exp(-12 * dt));
        d.state = 'lying';
      } else {
        d.x = lerp(d.x, rest.x, 1 - Math.exp(-10 * dt));
        d.y = lerp(d.y, rest.y, 1 - Math.exp(-10 * dt));
        d.tail += dt * 14;
      }
    } else {
      d.x = lerp(d.x, rest.x, 1 - Math.exp(-10 * dt));
      d.y = lerp(d.y, rest.y, 1 - Math.exp(-10 * dt));
      d.stand = lerp(d.stand, 0, 1 - Math.exp(-8 * dt));
      d.tail += dt * 3.2;
    }

    // 4. Trail decay
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].age += dt;
      if (this.trail[i].age >= this.trail[i].max) this.trail.splice(i, 1);
    }

    // 4b. Walk-distance driven Spring : Summer : Autumn = 1 : 1 : 2, then Winter Night (beacon star)
    if (!this._debugSeasonLock) {
      const targetSeason = clamp(this.walkDistance / Math.max(1, this.seasonWalkDist), 0, 1);
      this.seasonProgress = lerp(this.seasonProgress, targetSeason, 1 - Math.exp(-4.5 * dt));
      const sp = this.seasonProgress;
      this.autumnProgress = sp <= 0.375
        ? lerp(0, 0.5, sp / 0.375)
        : sp <= 0.625
          ? lerp(0.5, 1.0, (sp - 0.375) / 0.25)
          : 1.0;

      if (this.christmas.phase === 'idle') {
        const targetNight = sstep(0.92, 1.0, this.seasonProgress);
        this.christmas.nightAmount = lerp(this.christmas.nightAmount, targetNight, 1 - Math.exp(-3.2 * dt));
        this.christmas.snowProgress = sstep(0.25, 0.95, this.christmas.nightAmount);
        this._syncTitleNight();

        // Grow beacon pine with big star behind the heart during Winter (NO string lights yet)
        if (this.heartTree && this.christmas.nightAmount >= 0.25) {
          const ht = this.heartTree;
          ht.growVel += (1 - ht.grow) * 26 * dt;
          ht.growVel *= Math.exp(-9.2 * dt);
          ht.grow = clamp(ht.grow + ht.growVel * dt, 0, 1.04);
          if (ht.grow >= 0.72) {
            ht.starAnim = clamp(ht.starAnim + dt / 0.85, 0, 1);
          }
          ht.decorAnim = 0;
        }
      }
      this._syncSeasonTitle(false);
    }

    if (this.christmas.phase === 'idle' && this.heart && this.seasonProgress >= 0.90) {
      const distCoupleHeart = Math.hypot(c.x - this.heart.x, c.y - this.heart.y);
      const distBlanketHeart = Math.hypot(b.x - this.heart.x, b.y - this.heart.y);
      if (distCoupleHeart < 112 * u || (!b.dragging && distBlanketHeart < 106 * u)) {
        this._triggerChristmas();
      }
    }

    if (this.christmas.snowProgress > 0.05) {
      // Gentle falling snow particles (both during Autumn-proximity Winter preview and active Christmas)
      const targetFlakes = Math.round(90 * clamp(this.christmas.snowProgress, 0, 1));
      if (this.snowflakes.length < targetFlakes && Math.random() < dt * 36) {
        this.snowflakes.push({
          x: Math.random() * this.width,
          y: -8 * u,
          vy: (24 + Math.random() * 26) * u,
          vx: (Math.random() - 0.5) * 10 * u,
          r: (1.4 + Math.random() * 2.2) * u,
          swayPhase: Math.random() * TAU,
          swayAmp: (6 + Math.random() * 10) * u,
          alpha: 0.35 + Math.random() * 0.45
        });
      }
      for (let i = 0; i < this.snowflakes.length; i++) {
        const fl = this.snowflakes[i];
        fl.y += fl.vy * dt;
        fl.x += (fl.vx + Math.sin(this.elapsed * 1.3 + fl.swayPhase) * fl.swayAmp) * dt;
        if (fl.y > this.height + 10 * u) {
          fl.y = -8 * u;
          fl.x = Math.random() * this.width;
        }
        if (fl.x < -12 * u) fl.x = this.width + 12 * u;
        else if (fl.x > this.width + 12 * u) fl.x = -12 * u;
      }
    } else if (this.snowflakes.length > 0) {
      this.snowflakes = [];
    }

    if (this.christmas.phase !== 'idle') {
      this.christmas.nightAmount = clamp(this.christmas.nightAmount + dt / 2.8, 0, 1);
      this._syncTitleNight();
      this._syncSeasonTitle(false);
      this.christmas.snowProgress = clamp(this.christmas.snowProgress + dt / 1.6, 0, 1);

      const ht = this.heartTree;
      if (ht) {
        ht.growVel += (1 - ht.grow) * 26 * dt;
        ht.growVel *= Math.exp(-9.2 * dt);
        ht.grow = clamp(ht.grow + ht.growVel * dt, 0, 1.04);

        if (!this._debugSeasonLock && this.christmas.phase === 'snowing' && this.christmas.snowProgress >= 0.35 && ht.grow >= 0.78) {
          this.christmas.phase = 'decorating';
          this._syncSeasonTitle(false);
          this._spawnSparkles(ht.x, ht.y - ht.cTotalH * 0.5, 16, 48 * u);
          for (const t of this.trees) {
            if (t.treeType === 'christmas' && t.hasChristmasDecor && t.grow >= 0.78 && Math.random() < 0.55) {
              this._spawnSparkles(t.x, t.y - t.cTotalH * 0.45, 3, 22 * u);
            }
          }
        }

        if (this.christmas.phase === 'decorating' || this.christmas.phase === 'active') {
          this.christmas.decorProgress = clamp(this.christmas.decorProgress + dt / 1.1, 0, 1);
          ht.starAnim = clamp(ht.starAnim + dt / 0.8, 0, 1);
          ht.decorAnim = clamp(ht.decorAnim + dt / 1.0, 0, 1);
          if (this.christmas.decorProgress >= 1) {
            this.christmas.phase = 'active';
          }
        }
      }
    }

    // 5. Fixed-root tree growth / retraction
    const clearers = [
      { x: b.x, y: b.y, r: this._clearR() * (1 - b.lift * 0.05), st: 1 },
      { x: c.x, y: c.y, r: (c.state === 'walking' ? 68 : 54) * u, st: 0.96 },
      { x: d.x, y: d.y, r: (d.state === 'walking' ? 42 : 34) * u, st: 0.85 }
    ];
    for (const tr of this.trail) {
      const life = 1 - tr.age / tr.max;
      clearers.push({ x: tr.x, y: tr.y, r: tr.r * (0.45 + 0.55 * life), st: life * 0.92 });
    }

    let shrinkCount = 0;
    let growCount = 0;

    for (const t of this.trees) {
      const visualY = t.y - t.totalH * 0.42;
      let cleared = false;
      for (const cl of clearers) {
        if (cl.st <= 0.22) continue;
        const edge = cl.r * (0.94 * cl.st + 0.06);
        const dx = t.x - cl.x;
        const dy = visualY - cl.y;
        if (Math.abs(dx) > edge * 1.15 || Math.abs(dy) > edge * 1.35) continue;
        if (Math.hypot(dx, dy * 0.88) <= edge) {
          cleared = true;
          break;
        }
      }

      if (cleared && this.christmas.phase !== 'idle') {
        t.hasChristmasDecor = true;
        if (t.treeType === 'normal') {
          t.morphToChristmas = true;
          t.morphDelay = 0;
        }
      }

      if (t.morphToChristmas) {
        if (t.morphDelay > 0) {
          t.morphDelay = Math.max(0, t.morphDelay - dt);
        } else {
          cleared = true;
        }
      }

      if (!cleared && this.christmas.phase !== 'idle' && this.heartTree) {
        if (Math.hypot(t.x - this.heartTree.x, t.y - this.heartTree.y) < 52 * u) {
          cleared = true;
        }
      }

      const target = cleared ? 0 : 1;
      const sinking = target < t.grow;
      const stiff = sinking ? 220 : 76;
      const damp = sinking ? 24 : 15.2;
      t.growVel += (target - t.grow) * stiff * dt;
      t.growVel *= Math.exp(-damp * dt);
      t.grow += t.growVel * dt;
      if (t.grow < 0) {
        t.grow = 0;
        if (t.growVel < 0) t.growVel = 0;
      }

      if (t.grow <= 0.14) {
        if (t.treeType === 'normal') {
          t.treeType = 'christmas';
          t.starAnim = 0;
          t.decorAnim = 0;
        }
        if (t.morphToChristmas) {
          t.morphToChristmas = false;
          t.morphDelay = 0;
        }
        if (this.christmas.phase !== 'idle') {
          t.hasChristmasDecor = true;
        }
      }

      if (this.christmas.phase !== 'idle' && t.treeType === 'christmas') {
        if ((this.christmas.phase === 'decorating' || this.christmas.phase === 'active') && t.hasChristmasDecor) {
          if (t.grow >= 0.78) {
            t.starAnim = clamp(t.starAnim + dt / 0.85, 0, 1);
            t.decorAnim = clamp(t.decorAnim + dt / 0.95, 0, 1);
          } else if (t.grow < 0.5) {
            t.starAnim = lerp(t.starAnim, 0, 1 - Math.exp(-12 * dt));
            t.decorAnim = lerp(t.decorAnim, 0, 1 - Math.exp(-12 * dt));
          }
        } else {
          t.starAnim = 0;
          t.decorAnim = 0;
        }
      } else {
        t.starAnim = 0;
        t.decorAnim = 0;
      }

      const under = t.grow < 0.14;
      if (under !== t.wasUnder) {
        t.wasUnder = under;
        this._specks(t.x, t.y, !under);
        if (under) shrinkCount++;
        else growCount++;
      }
    }


    // 6. Soil flecks & sparkles
    for (let i = this.soilSpecks.length - 1; i >= 0; i--) {
      const s = this.soilSpecks[i];
      s.life += dt;
      if (s.life >= s.max) {
        this.soilSpecks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 90 * u * dt;
    }

    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const sp = this.sparkles[i];
      sp.life += dt;
      if (sp.life >= sp.max) {
        this.sparkles.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= Math.exp(-2.2 * dt);
      sp.vy = sp.vy * Math.exp(-1.8 * dt) - 8 * u * dt;
    }
  }

  _triggerChristmas() {
    if (this.christmas.phase !== 'idle' || !this.heart) return;
    this.christmas.phase = 'snowing';
    this.christmas.snowProgress = 0;
    this.christmas.decorProgress = 0;
    const u = this.unit;
    for (let i = 0; i < 24; i++) {
      this.snowflakes.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height * 0.45,
        vy: (24 + Math.random() * 26) * u,
        vx: (Math.random() - 0.5) * 10 * u,
        r: (1.4 + Math.random() * 2.2) * u,
        swayPhase: Math.random() * TAU,
        swayAmp: (6 + Math.random() * 10) * u,
        alpha: 0.35 + Math.random() * 0.45
      });
    }
    for (const t of this.trees) {
      if (this._isNearDestination(t)) {
        t.hasChristmasDecor = true;
        if (t.treeType === 'normal') {
          t.morphToChristmas = true;
          const d = Math.hypot(t.x - this.heart.x, t.y - this.heart.y);
          t.morphDelay = clamp((d / Math.max(1, DEST_DECOR_RADIUS_UNIT * u)) * 0.45, 0, 0.45);
        }
      }
    }
    this._specks(this.heart.x, this.heart.y - 4 * u, true);
    this._spawnSparkles(this.heart.x, this.heart.y - 10 * u, 14, 28 * u);
  }

  _spawnSparkles(x, y, count, spreadR) {
    const u = this.unit;
    for (let i = 0; i < count && this.sparkles.length < 140; i++) {
      const ang = Math.random() * TAU;
      const r = Math.random() * spreadR;
      this.sparkles.push({
        x: x + Math.cos(ang) * r,
        y: y + Math.sin(ang) * r * 0.75,
        vx: (Math.random() - 0.5) * 32 * u,
        vy: (-18 - Math.random() * 34) * u,
        r: (1.6 + Math.random() * 2.2) * u,
        life: 0,
        max: 0.7 + Math.random() * 0.65,
        color: SPARKLE_COLORS[Math.floor(Math.random() * SPARKLE_COLORS.length)]
      });
    }
  }

  // ------------------------------------------------------------------ render
  _drawBackground(ctx, bgImgOverride = null) {
    const bg = this.assets.groundBg;
    const src = bgImgOverride || bg.img;
    const srcW = src.naturalWidth || src.width;
    const srcH = src.naturalHeight || src.height;
    // Aspect-preserving cover crop so the watercolor grain never stretches
    const viewRatio = this.width / this.height;
    const imgRatio = srcW / srcH;
    let sw = srcW;
    let sh = srcH;
    if (imgRatio > viewRatio) {
      sw = srcH * viewRatio;
    } else {
      sh = srcW / viewRatio;
    }
    const sx = (srcW - sw) * this.bgOffsetX;
    const sy = (srcH - sh) * this.bgOffsetY;
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, this.width, this.height);
  }

  _drawTreeGrass(ctx, t) {
    const u = this.unit;
    const pxScale = this._pixelScale() * t.s;
    const nightT = sstep(0, 1, this.christmas.nightAmount);

    for (const tuft of t.grassTufts) {
      const gAsset = this.assets.grasses[tuft.idx];
      const gScale = pxScale * tuft.scaleFactor;
      const gW = gAsset.w * gScale;
      const gH = gAsset.h * gScale;
      const gx = t.x + tuft.dxFactor * u * t.s;
      const gy = t.y + tuft.dyFactor * u * t.s;
      if (nightT < 0.995 || !gAsset.winterImg) {
        drawBottomCenter(ctx, gAsset, gx, gy, gW, gH, tuft.flipX, false);
      }
      if (nightT > 0.005 && gAsset.winterImg) {
        ctx.save();
        if (nightT < 0.995) ctx.globalAlpha = nightT;
        drawBottomCenter(ctx, gAsset, gx, gy, gW, gH, tuft.flipX, false, gAsset.winterImg);
        ctx.restore();
      }
    }
  }

  _drawTree(ctx, t, printMode = false, printCache = null) {
    if (t.grow > 0.015) {
      if (t.treeType === 'christmas') {
        this._drawChristmasTree(ctx, t, false, printMode);
      } else {
        const u = this.unit;
        const pxScale = this._pixelScale() * t.s;
        const emerge = clamp(t.grow, 0, 1);

        const trunkAsset = this.assets.trunks[t.trunkIdx];
        const canopyAsset = this.assets.canopies[t.canopyIdx];

        const trunkW = trunkAsset.w * pxScale;
        const trunkH = trunkAsset.h * pxScale;
        const canopyW = canopyAsset.w * pxScale;
        const canopyH = canopyAsset.h * pxScale;
        const canopyLift = trunkH * t.canopyLiftRatio;
        const canopyX = t.canopyOffsetX * pxScale;

        // 1) Irregular soft-edged watercolor wash shadow at the fixed trunk root
        const shadowVis = sstep(0.06, 0.88, emerge);
        const nightT = sstep(0, 1, this.christmas.nightAmount);
        if (shadowVis > 0.01) {
          const ap = clamp(this.autumnProgress, 0, 1);
          const seasonShadowAlpha = ap <= 0.5 ? lerp(0.66, 0.80, ap * 2) : lerp(0.80, 0.68, (ap - 0.5) * 2);
          const shW = (t.noCanopy ? trunkW * 0.95 : canopyW * 0.92) * t.shadowScaleX * (0.58 + 0.42 * shadowVis);
          const shH = 38 * u * t.s * t.shadowScaleY * (0.58 + 0.42 * shadowVis);
          ctx.save();
          ctx.translate(t.x + 5 * u * t.s, t.y + 2 * u * t.s);
          ctx.rotate(t.shadowAngle);
          if (t.shadowFlipX) ctx.scale(-1, 1);
          ctx.globalCompositeOperation = 'multiply';
          if (nightT < 0.995) {
            const shAsset = this.assets.shadows[t.shadowIdx];
            ctx.globalAlpha = seasonShadowAlpha * shadowVis * (1 - nightT);
            ctx.drawImage(shAsset, -shW * 0.5, -shH * 0.5, shW, shH);
          }
          if (nightT > 0.005 && this.assets.winterShadows) {
            const wShAsset = this.assets.winterShadows[t.shadowIdx];
            ctx.globalAlpha = 0.54 * shadowVis * nightT;
            ctx.drawImage(wShAsset, -shW * 0.5, -shH * 0.5, shW, shH);
          }
          ctx.restore();
        }

        // 2) Separate trunk emergence & organic watercolor canopy bloom
        ctx.save();
        ctx.translate(t.x, t.y);

        const swayShear = Math.sin(this.elapsed * t.swaySpeed + t.swayPhase)
          * 0.024
          * sstep(0.45, 1, emerge);
        ctx.transform(1, 0, swayShear, 1, 0, 0);

        const trunkT = sstep(0.0, 0.72, emerge);
        const canopyT = sstep(0.16, 1.0, emerge);

        const drawTrunkPass = (mode) => {
          if (trunkT <= 0.008) return;

          if (trunkT >= 0.995 || printMode) {
            ctx.save();
            if (mode === 'divide') {
              // Exact Divide(B, S) === ColorDodge(B, 1 - S), glazed with bright warm paper ivory
              ctx.globalCompositeOperation = 'color-dodge';
              ctx.globalAlpha = 0.90;
              drawBottomCenter(ctx, trunkAsset, 0, 0, trunkW, trunkH, t.trunkFlipX, false, trunkAsset.divideImg);

              ctx.globalCompositeOperation = 'multiply';
              ctx.globalAlpha = 0.58;
              drawBottomCenter(ctx, trunkAsset, 0, 0, trunkW, trunkH, t.trunkFlipX, false, trunkAsset.glazeImg);
            } else {
              drawBottomCenter(ctx, trunkAsset, 0, 0, trunkW, trunkH, t.trunkFlipX, false);
            }
            ctx.restore();
            return;
          }

          const trunkAlpha = sstep(0.0, 0.22, trunkT);
          if (mode === 'divide') {
            this._drawRevealingTrunk(ctx, t, trunkAsset, trunkAsset.divideImg, trunkW, trunkH, trunkT, 'color-dodge', trunkAlpha * 0.90);
            this._drawRevealingTrunk(ctx, t, trunkAsset, trunkAsset.glazeImg, trunkW, trunkH, trunkT, 'multiply', trunkAlpha * 0.58);
          } else {
            this._drawRevealingTrunk(ctx, t, trunkAsset, null, trunkW, trunkH, trunkT, 'source-over', trunkAlpha);
          }
        };

        const drawCanopyPass = () => {
          if (t.noCanopy || canopyT <= 0.008) return;

          const treeProg = this.autumnProgress >= 0.96
            ? 1
            : clamp(this.autumnProgress + t.autumnOffset * 0.45, 0, 1);
          const steps = canopyAsset.yellowSteps;
          const stepIdx = Math.round(treeProg * (steps.length - 1));
          let srcOverride = steps[stepIdx];
          if (printMode && stepIdx < steps.length - 1 && printCache) {
            const key = `${t.canopyIdx}:${stepIdx}`;
            if (!printCache.has(key)) {
              printCache.set(key, tintCanopySeasonal(canopyAsset.img, stepIdx / (steps.length - 1), canopyAsset.w));
            }
            srcOverride = printCache.get(key);
          } else if (printMode && stepIdx === steps.length - 1) {
            srcOverride = canopyAsset.img;
          }

          // Discontinuous warm-paper watercolor reserve gap behind canopy
          if (canopyAsset.whiteGap) {
            const gapVis = sstep(0.32, 1.0, canopyT);
            if (gapVis > 0.01) {
              const { canvas: gapCanvas, pad } = canopyAsset.whiteGap;
              const gw = canopyW * (1 + 2 * pad);
              const gh = canopyH * (1 + 2 * pad);
              const gx = canopyX + t.gapOffsetX * u * t.s;
              const gy = -canopyLift + canopyH * pad + t.gapOffsetY * u * t.s;
              ctx.save();
              ctx.globalAlpha = 0.88 * (1 - 0.72 * nightT) * gapVis;
              drawBottomCenter(ctx, canopyAsset, gx, gy, gw, gh, t.canopyFlipX, false, gapCanvas);
              ctx.restore();
            }
          }

          let winterSrc = canopyAsset.winterImg;
          if (printMode && nightT > 0.005 && printCache) {
            const wKey = `w:${t.canopyIdx}`;
            if (!printCache.has(wKey)) {
              printCache.set(wKey, tintCanopyWinter(canopyAsset.img, canopyAsset.w, false));
            }
            winterSrc = printCache.get(wKey);
          }

          if (canopyT >= 0.995 || printMode) {
            if (nightT < 0.995 || !winterSrc) {
              drawBottomCenter(ctx, canopyAsset, canopyX, -canopyLift, canopyW, canopyH, t.canopyFlipX, false, srcOverride);
            }
            if (nightT > 0.005 && winterSrc) {
              ctx.save();
              if (nightT < 0.995) ctx.globalAlpha = nightT;
              drawBottomCenter(ctx, canopyAsset, canopyX, -canopyLift, canopyW, canopyH, t.canopyFlipX, false, winterSrc);
              ctx.restore();
            }
          } else {
            if (nightT < 0.995 || !winterSrc) {
              this._drawBloomingCanopy(ctx, t, canopyAsset, srcOverride, canopyX, canopyLift, canopyW, canopyH, canopyT);
            }
            if (nightT > 0.005 && winterSrc) {
              ctx.save();
              if (nightT < 0.995) ctx.globalAlpha = nightT;
              this._drawBloomingCanopy(ctx, t, canopyAsset, winterSrc, canopyX, canopyLift, canopyW, canopyH, canopyT);
              ctx.restore();
            }
          }
        };

        // Random front/back order between trunk and canopy;
        // trunks in front of a canopy use warm-paper Divide blending
        if (t.trunkInFront && !t.noCanopy) {
          drawCanopyPass();
          drawTrunkPass('divide');
        } else if (t.trunkInFront) {
          drawTrunkPass('normal');
        } else {
          drawTrunkPass('normal');
          drawCanopyPass();
        }

        ctx.restore();
      }
    }

    // Fixed non-shrinking base_grass tufts in front of their own tree (unless covered by blanket)
    if (!this._pointUnderBlanket(t.x, t.y)) {
      this._drawTreeGrass(ctx, t);
    }
  }

  _getCTreeMetrics(t, isHero = false) {
    const pxScale = this._pixelScale() * t.s * CTREE_SCALE;
    const cCanopyAsset = this.assets.cCanopies[t.cCanopyIdx];
    const cTrunkAsset = this.assets.cTrunks[t.cTrunkIdx];
    const trunkW = cTrunkAsset.w * pxScale;
    const trunkH = cTrunkAsset.h * pxScale;
    const canopyW = cCanopyAsset.w * pxScale;
    const canopyH = cCanopyAsset.h * pxScale;
    const canopyLift = trunkH * t.cCanopyLiftRatio;
    const canopyX = t.cCanopyOffsetX * pxScale;
    const emerge = clamp(t.grow, 0, 1);
    const swayShear = Math.sin(this.elapsed * t.swaySpeed + t.swayPhase)
      * (isHero ? 0.018 : 0.022)
      * sstep(0.45, 1, emerge);
    return {
      pxScale,
      cCanopyAsset,
      cTrunkAsset,
      trunkW,
      trunkH,
      canopyW,
      canopyH,
      canopyLift,
      canopyX,
      emerge,
      swayShear
    };
  }

  _getCTreeDecorationCoords(t, isHero = false) {
    const m = this._getCTreeMetrics(t, isHero);
    const shape = m.cCanopyAsset.shape || { apexX: 0.5, apexY: 0.02 };
    const normApexX = t.cCanopyFlipX ? 1 - shape.apexX : shape.apexX;
    const starX = m.canopyX + (normApexX - 0.5) * m.canopyW;
    const starY = -m.canopyLift - m.canopyH * (1 - shape.apexY);
    const mapPoint = (xNorm, vNorm) => {
      const normX = t.cCanopyFlipX ? 1 - xNorm : xNorm;
      return {
        x: m.canopyX + (normX - 0.5) * m.canopyW,
        y: -m.canopyLift - vNorm * m.canopyH
      };
    };
    const strands = (t.decorStrands || []).map((pts) => pts.map((pt) => mapPoint(pt.xNorm, pt.vNorm)));
    const lights = (t.decorLights || []).map((ld) => {
      const pos = mapPoint(ld.xNorm, ld.vNorm);
      return {
        ld,
        x: pos.x,
        y: pos.y
      };
    });
    return { m, starX, starY, strands, lights };
  }

  _drawChristmasTree(ctx, t, isHero = false, printMode = false) {
    if (t.grow <= 0.015) return;
    const u = this.unit;
    const m = this._getCTreeMetrics(t, isHero);
    const {
      cCanopyAsset,
      cTrunkAsset,
      trunkW,
      trunkH,
      canopyW,
      canopyH,
      canopyLift,
      canopyX,
      emerge,
      swayShear
    } = m;

    // 1) Root watercolor shadow
    const shadowVis = sstep(0.06, 0.88, emerge);
    const nightT = sstep(0, 1, this.christmas.nightAmount);
    if (shadowVis > 0.01) {
      const shW = canopyW * 0.88 * t.shadowScaleX * (0.58 + 0.42 * shadowVis);
      const shH = 34 * u * t.s * t.shadowScaleY * (0.58 + 0.42 * shadowVis);
      ctx.save();
      ctx.translate(t.x + 4 * u * t.s, t.y + 2 * u * t.s);
      ctx.rotate(t.shadowAngle);
      if (t.shadowFlipX) ctx.scale(-1, 1);
      ctx.globalCompositeOperation = 'multiply';
      if (nightT < 0.995) {
        const shAsset = this.assets.shadows[t.shadowIdx];
        ctx.globalAlpha = (isHero ? 0.72 : 0.64) * shadowVis * (1 - nightT);
        ctx.drawImage(shAsset, -shW * 0.5, -shH * 0.5, shW, shH);
      }
      if (nightT > 0.005 && this.assets.winterShadows) {
        const wShAsset = this.assets.winterShadows[t.shadowIdx];
        ctx.globalAlpha = (isHero ? 0.58 : 0.52) * shadowVis * nightT;
        ctx.drawImage(wShAsset, -shW * 0.5, -shH * 0.5, shW, shH);
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.transform(1, 0, swayShear, 1, 0, 0);

    const trunkT = sstep(0.0, 0.72, emerge);
    const canopyT = sstep(0.16, 1.0, emerge);

    // C-Tree trunks are ALWAYS rendered in original black ink (never white/divide)
    const drawCTrunkPass = () => {
      if (trunkT <= 0.008) return;
      if (trunkT >= 0.995 || printMode) {
        drawBottomCenter(ctx, cTrunkAsset, 0, 0, trunkW, trunkH, t.cTrunkFlipX, false);
        return;
      }
      const trunkAlpha = sstep(0.0, 0.22, trunkT);
      this._drawRevealingTrunk(ctx, t, cTrunkAsset, null, trunkW, trunkH, trunkT, 'source-over', trunkAlpha, t.cTrunkFlipX);
    };

    const drawCCanopyPass = () => {
      if (canopyT <= 0.008) return;
      const nightT = sstep(0, 1, this.christmas.nightAmount);

      if (cCanopyAsset.whiteGap) {
        const gapVis = sstep(0.32, 1.0, canopyT);
        if (gapVis > 0.01) {
          const { canvas: gapCanvas, pad } = cCanopyAsset.whiteGap;
          const gw = canopyW * (1 + 2 * pad);
          const gh = canopyH * (1 + 2 * pad);
          const gx = canopyX + t.gapOffsetX * u * t.s;
          const gy = -canopyLift + canopyH * pad + t.gapOffsetY * u * t.s;
          ctx.save();
          ctx.globalAlpha = 0.88 * (1 - 0.72 * nightT) * gapVis;
          drawBottomCenter(ctx, cCanopyAsset, gx, gy, gw, gh, t.cCanopyFlipX, false, gapCanvas);
          ctx.restore();
        }
      }

      if (canopyT >= 0.995 || printMode) {
        if (nightT < 0.995 || !cCanopyAsset.winterImg) {
          drawBottomCenter(ctx, cCanopyAsset, canopyX, -canopyLift, canopyW, canopyH, t.cCanopyFlipX, false);
        }
        if (nightT > 0.005 && cCanopyAsset.winterImg) {
          ctx.save();
          if (nightT < 0.995) ctx.globalAlpha = nightT;
          drawBottomCenter(ctx, cCanopyAsset, canopyX, -canopyLift, canopyW, canopyH, t.cCanopyFlipX, false, cCanopyAsset.winterImg);
          ctx.restore();
        }
      } else {
        if (nightT < 0.995 || !cCanopyAsset.winterImg) {
          this._drawBloomingCanopy(ctx, t, cCanopyAsset, null, canopyX, canopyLift, canopyW, canopyH, canopyT, t.cCanopyFlipX);
        }
        if (nightT > 0.005 && cCanopyAsset.winterImg) {
          ctx.save();
          if (nightT < 0.995) ctx.globalAlpha = nightT;
          this._drawBloomingCanopy(ctx, t, cCanopyAsset, cCanopyAsset.winterImg, canopyX, canopyLift, canopyW, canopyH, canopyT, t.cCanopyFlipX);
          ctx.restore();
        }
      }
    };

    if (t.cTrunkInFront) {
      drawCCanopyPass();
      drawCTrunkPass();
    } else {
      drawCTrunkPass();
      drawCCanopyPass();
    }

    if (t.decorAnim > 0.01 || t.starAnim > 0.01) {
      this._drawChristmasDecorations(ctx, t, isHero);
    }

    ctx.restore();
  }

  _drawChristmasDecorations(ctx, t, isHero = false) {
    const u = this.unit;
    const { m, starX, starY, strands, lights } = this._getCTreeDecorationCoords(t, isHero);
    const { pxScale } = m;

    // 1) Delicate diagonally draped hand-drawn ink garland wires
    const wireAlpha = sstep(0, 0.5, t.decorAnim);
    if (wireAlpha > 0.01 && strands.length > 0) {
      ctx.save();
      ctx.globalAlpha = wireAlpha;
      ctx.strokeStyle = 'rgba(22, 26, 32, 0.82)';
      ctx.lineWidth = 1.25 * u;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const pts of strands) {
        if (pts.length < 2) continue;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const mx = (pts[i].x + pts[i + 1].x) * 0.5;
          const my = (pts[i].y + pts[i + 1].y) * 0.5;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2) Smaller Light bulbs along the diagonal garlands
    if (t.decorAnim > 0.01) {
      for (const { ld, x, y } of lights) {
        const localT = clamp((t.decorAnim - ld.popDelay) / 0.55, 0, 1);
        if (localT <= 0.01) continue;
        const pop = localT < 1 ? 1 + Math.sin(localT * Math.PI) * 0.32 : 1;
        const scale = sstep(0, 0.65, localT) * pop * ld.scale;
        const lAsset = this.assets.lights[ld.lightIdx % this.assets.lights.length];
        const dw = lAsset.w * pxScale * scale * LIGHT_SCALE;
        const dh = lAsset.h * pxScale * scale * LIGHT_SCALE;

        ctx.save();
        ctx.globalAlpha = sstep(0, 0.4, localT);
        ctx.translate(x, y);
        if (ld.flipX) ctx.scale(-1, 1);
        ctx.drawImage(lAsset.img, -dw * 0.5, -dh * 0.5, dw, dh);
        ctx.restore();
      }
    }

    // 3) Star at the apex of the C-Tree (driven independently by starAnim so beacon star shines in Winter)
    const starT = clamp(((t.starAnim || 0) - (t.starPopDelay || 0.05)) / 0.6, 0, 1);
    if (starT > 0.01) {
      const pop = starT < 1 ? 1 + Math.sin(starT * Math.PI) * 0.34 : 1;
      const scale = sstep(0, 0.65, starT) * pop * (t.starScale || 0.9);
      const sAsset = this.assets.stars[t.starIdx % this.assets.stars.length];
      const sw = sAsset.w * pxScale * scale;
      const sh = sAsset.h * pxScale * scale;

      ctx.save();
      ctx.globalAlpha = sstep(0, 0.4, starT);
      ctx.translate(starX, starY);
      ctx.drawImage(sAsset.img, -sw * 0.5, -sh * 0.5, sw, sh);
      ctx.restore();
    }
  }

  _drawHeartTrigger(ctx) {
    if (!this.heart) return;
    const u = this.unit;
    const h = this.heart;
    const pxScale = this._pixelScale();

    // 1) Ordinary base_grass tufts around the heart grass
    for (const tuft of h.grassTufts) {
      const gAsset = this.assets.grasses[tuft.idx];
      const gScale = pxScale * tuft.scaleFactor;
      const gW = gAsset.w * gScale;
      const gH = gAsset.h * gScale;
      drawBottomCenter(ctx, gAsset, h.x + tuft.dx, h.y + 3 * u + tuft.dy, gW, gH, tuft.flipX, false);
    }

    // 2) Heart grass PNG asset (Heart_01 or Heart_02) at 2x size
    const heartAsset = this.assets.hearts[h.heartIdx % this.assets.hearts.length];
    const hScale = pxScale * 1.44;
    const hW = heartAsset.w * hScale;
    const hH = heartAsset.h * hScale;
    const swayShear = Math.sin(this.elapsed * 1.4 + h.swayPhase) * 0.03;

    ctx.save();
    ctx.translate(h.x, h.y + 2 * u);
    ctx.transform(1, 0, swayShear, 1, 0, 0);
    drawBottomCenter(ctx, heartAsset, 0, 0, hW, hH, h.flipX, false);
    ctx.restore();
  }

  _drawRevealingTrunk(ctx, t, trunkAsset, srcOverride, trunkW, trunkH, trunkT, globalOp, globalAlpha, flipX = t.trunkFlipX) {
    if (!this._bloomCanvas) {
      this._bloomCanvas = document.createElement('canvas');
      this._bloomCtx = this._bloomCanvas.getContext('2d');
    }
    const bw = Math.min(420, Math.max(8, Math.ceil(trunkW * 1.15)));
    const bh = Math.min(420, Math.max(8, Math.ceil(trunkH * 1.15)));
    if (this._bloomCanvas.width < bw || this._bloomCanvas.height < bh) {
      this._bloomCanvas.width = Math.max(this._bloomCanvas.width, bw);
      this._bloomCanvas.height = Math.max(this._bloomCanvas.height, bh);
    }

    const bCtx = this._bloomCtx;
    bCtx.save();
    bCtx.setTransform(1, 0, 0, 1, 0, 0);
    bCtx.clearRect(0, 0, bw, bh);

    // 1. Draw stationary trunk inside offscreen scratch canvas
    bCtx.globalCompositeOperation = 'source-over';
    bCtx.globalAlpha = 1;
    const drawX = bw * 0.5;
    const drawY = bh - Math.round((bh - trunkH) * 0.5);
    drawBottomCenter(bCtx, trunkAsset, drawX, drawY, trunkW, trunkH, flipX, false, srcOverride);

    // 2. Sweep a feathered, slightly tilted linear gradient mask from bottom to top
    const feather = Math.max(12, trunkH * 0.26);
    const frontY = lerp(drawY + feather * 0.5, drawY - trunkH - feather, trunkT);
    const tiltX = Math.cos(t.swayPhase) * trunkW * 0.14;
    const grad = bCtx.createLinearGradient(drawX - tiltX, frontY + feather, drawX + tiltX, frontY);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    bCtx.globalCompositeOperation = 'destination-in';
    bCtx.fillStyle = grad;
    bCtx.fillRect(0, 0, bw, bh);
    bCtx.restore();

    // 3. Composite back onto scene at exact fixed root alignment
    ctx.save();
    ctx.globalCompositeOperation = globalOp;
    ctx.globalAlpha = globalAlpha;
    ctx.drawImage(
      this._bloomCanvas,
      0, 0, bw, bh,
      -drawX, -drawY, bw, bh
    );
    ctx.restore();
  }

  _drawBloomingCanopy(ctx, t, canopyAsset, srcOverride, canopyX, canopyLift, canopyW, canopyH, canopyT, flipX = t.canopyFlipX) {
    if (!this._bloomCanvas) {
      this._bloomCanvas = document.createElement('canvas');
      this._bloomCtx = this._bloomCanvas.getContext('2d');
    }
    const bw = Math.min(420, Math.max(8, Math.ceil(canopyW * 1.15)));
    const bh = Math.min(420, Math.max(8, Math.ceil(canopyH * 1.15)));
    if (this._bloomCanvas.width < bw || this._bloomCanvas.height < bh) {
      this._bloomCanvas.width = Math.max(this._bloomCanvas.width, bw);
      this._bloomCanvas.height = Math.max(this._bloomCanvas.height, bh);
    }

    const bCtx = this._bloomCtx;
    bCtx.save();
    bCtx.setTransform(1, 0, 0, 1, 0, 0);
    bCtx.clearRect(0, 0, bw, bh);

    // 1. Draw the canopy centered inside the scratch buffer
    bCtx.globalCompositeOperation = 'source-over';
    bCtx.globalAlpha = 1;
    const drawX = bw * 0.5;
    const drawY = (bh + canopyH) * 0.5;
    drawBottomCenter(bCtx, canopyAsset, drawX, drawY, canopyW, canopyH, flipX, false, srcOverride);

    // 2. Mask with an expanding irregular watercolor cloud blotch
    const mask = this.assets.bloomMasks[t.bloomIdx];
    const maskSize = Math.max(bw, bh) * (0.18 + 1.42 * canopyT);
    bCtx.globalCompositeOperation = 'destination-in';
    bCtx.globalAlpha = sstep(0.0, 0.72, canopyT);
    bCtx.translate(bw * 0.5, bh * 0.54);
    bCtx.rotate(t.bloomAngle);
    bCtx.drawImage(mask, -maskSize * 0.5, -maskSize * 0.5, maskSize, maskSize);
    bCtx.restore();

    // 3. Composite back onto scene with gentle outward watercolor swell
    const swell = 0.86 + 0.14 * sstep(0, 0.9, canopyT);
    const dw = bw * swell;
    const dh = bh * swell;
    ctx.save();
    ctx.globalAlpha = sstep(0.0, 0.55, canopyT);
    ctx.drawImage(
      this._bloomCanvas,
      0, 0, bw, bh,
      canopyX - dw * 0.5, -canopyLift - canopyH * 0.5 - dh * 0.5, dw, dh
    );
    ctx.restore();
  }

  _fillWatercolorShape(ctx, buildPath, baseRgb, edgeRgb, alpha = 0.84, gradRadius = 12, cx = 0, cy = 0) {
    const u = this.unit;
    const [r, g, b] = baseRgb;
    const [er, eg, eb] = edgeRgb;
    const lr = Math.min(255, r + 26);
    const lg = Math.min(255, g + 26);
    const lb = Math.min(255, b + 24);
    const rad = Math.max(2, gradRadius * u);

    ctx.save();
    ctx.beginPath();
    buildPath(ctx);
    const gWash = ctx.createRadialGradient(cx - rad * 0.16, cy - rad * 0.2, rad * 0.08, cx, cy, rad);
    gWash.addColorStop(0, `rgba(${lr}, ${lg}, ${lb}, ${clamp(alpha * 0.86, 0, 1)})`);
    gWash.addColorStop(0.68, `rgba(${r}, ${g}, ${b}, ${alpha})`);
    gWash.addColorStop(1, `rgba(${er}, ${eg}, ${eb}, ${clamp(alpha * 1.06, 0, 0.94)})`);
    ctx.fillStyle = gWash;
    ctx.fill();

    // Subtle wet-edge pigment rim
    ctx.strokeStyle = `rgba(${er}, ${eg}, ${eb}, ${clamp(alpha * 0.36, 0, 0.42)})`;
    ctx.lineWidth = 0.75 * u;
    ctx.stroke();
    ctx.restore();
  }

  _drawBlanket(ctx) {
    const u = this.unit;
    const { w, h } = this._blanketSize();
    const b = this.blanket;
    const nightT = sstep(0, 1, this.christmas.nightAmount);

    ctx.save();
    ctx.translate(b.x, b.y - b.lift * 6 * u);
    ctx.rotate(b.angle);
    const s = 1 + b.lift * 0.035;
    ctx.scale(s, s);

    // Soft diffused watercolor shadow
    const shR = Math.round(lerp(38, 26, nightT));
    const shG = Math.round(lerp(56, 40, nightT));
    const shB = Math.round(lerp(42, 66, nightT));
    ctx.fillStyle = `rgba(${shR}, ${shG}, ${shB}, ${0.15 - b.lift * 0.05})`;
    ctx.beginPath();
    ctx.roundRect(-w * 0.5 + (4 + b.lift * 6) * u, -h * 0.5 + (6 + b.lift * 8) * u, w, h, 10 * u);
    ctx.fill();

    // Painterly translucent fringe tassels
    ctx.strokeStyle = 'rgba(239, 226, 208, 0.80)';
    ctx.lineWidth = 1.45 * u;
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const fy = -h * 0.40 + (i / 8) * h * 0.80;
      const fl = Math.sin(this.elapsed * 3.5 + i) * (0.7 + b.lift * 2) * u;
      const len = (5.4 + ((i * 7) % 3) * 0.7) * u;
      ctx.beginPath();
      ctx.moveTo(-w * 0.48, fy);
      ctx.lineTo(-w * 0.48 - len, fy + fl);
      ctx.moveTo(w * 0.48, fy);
      ctx.lineTo(w * 0.48 + len, fy - fl);
      ctx.stroke();
    }

    // Hand-painted translucent watercolor blanket sprite
    const padRatio = 10 / 200;
    const dw = w * (1 + padRatio * 2);
    const dh = h * (1 + padRatio * 2);
    if (this.assets && this.assets.blanketImg) {
      if (nightT < 0.995 || !this.assets.blanketNightImg) {
        ctx.save();
        if (nightT > 0.005 && this.assets.blanketNightImg) ctx.globalAlpha = 1 - nightT;
        ctx.drawImage(this.assets.blanketImg, -dw * 0.5, -dh * 0.5, dw, dh);
        ctx.restore();
      }
      if (nightT > 0.005 && this.assets.blanketNightImg) {
        ctx.save();
        if (nightT < 0.995) ctx.globalAlpha = nightT;
        ctx.drawImage(this.assets.blanketNightImg, -dw * 0.5, -dh * 0.5, dw, dh);
        ctx.restore();
      }
    }

    // Cozy watercolor camping lantern on top-right corner of the blanket during winter night
    if (nightT > 0.02) {
      const lx = w * 0.34;
      const ly = -h * 0.24;
      ctx.save();
      ctx.globalAlpha = nightT * 0.88;
      ctx.fillStyle = 'rgba(50, 43, 38, 0.86)';
      ctx.beginPath();
      ctx.roundRect(lx - 3.6 * u, ly - 5.2 * u, 7.2 * u, 9.6 * u, 2 * u);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 226, 144, 0.92)';
      ctx.beginPath();
      ctx.roundRect(lx - 2.4 * u, ly - 3.2 * u, 4.8 * u, 5.8 * u, 1.2 * u);
      ctx.fill();
      ctx.strokeStyle = 'rgba(50, 43, 38, 0.82)';
      ctx.lineWidth = 1.1 * u;
      ctx.beginPath();
      ctx.arc(lx, ly - 5.5 * u, 2.5 * u, Math.PI, 0);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawLyingFigure(ctx, { x, y, angle, coatRgb, coatEdgeRgb, pantsRgba, hairStyle, isLongDress = false, swayPhase }) {
    const u = this.unit;
    const footWiggle = Math.sin(this.elapsed * 1.6 + swayPhase * 2) * 1.3 * u;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    ctx.fillStyle = 'rgba(64, 24, 28, 0.14)';
    ctx.beginPath();
    ctx.ellipse(1.5 * u, 2.5 * u, 10 * u, 24 * u, 0, 0, TAU);
    ctx.fill();

    if (!isLongDress) {
      ctx.strokeStyle = pantsRgba;
      ctx.lineWidth = 5.2 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-3.2 * u, 7 * u);
      ctx.lineTo(-4.2 * u + footWiggle * 0.5, 20.5 * u);
      ctx.moveTo(3.2 * u, 7 * u);
      ctx.lineTo(4.5 * u - footWiggle * 0.4, 20 * u);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(48, 46, 52, 0.82)';
    ctx.beginPath();
    ctx.ellipse(-4.5 * u + footWiggle * 0.5, 22 * u, 2.5 * u, 3.1 * u, 0.2, 0, TAU);
    ctx.ellipse(4.8 * u - footWiggle * 0.4, 21.5 * u, 2.5 * u, 3.1 * u, -0.2, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = `rgba(${coatRgb[0]}, ${coatRgb[1]}, ${coatRgb[2]}, 0.84)`;
    ctx.lineWidth = 4.1 * u;
    ctx.beginPath();
    ctx.moveTo(-6.5 * u, -6 * u);
    ctx.quadraticCurveTo(-10 * u, 1 * u, -8.6 * u, 8.5 * u);
    ctx.moveTo(6.5 * u, -6 * u);
    ctx.quadraticCurveTo(10 * u, 1 * u, 8.4 * u, 8.5 * u);
    ctx.stroke();

    ctx.fillStyle = 'rgba(245, 226, 207, 0.86)';
    ctx.beginPath();
    ctx.arc(-8.6 * u, 9 * u, 2.0 * u, 0, TAU);
    ctx.arc(8.4 * u, 9 * u, 2.0 * u, 0, TAU);
    ctx.fill();

    if (isLongDress) {
      this._fillWatercolorShape(
        ctx,
        (c2) => {
          c2.moveTo(-6.2 * u, -9.5 * u);
          c2.quadraticCurveTo(0, -10.8 * u, 6.2 * u, -9.5 * u);
          c2.quadraticCurveTo(8.8 * u, 4 * u, 10.2 * u, 18.2 * u);
          c2.quadraticCurveTo(0, 20.6 * u, -10.2 * u, 18.2 * u);
          c2.quadraticCurveTo(-8.8 * u, 4 * u, -6.2 * u, -9.5 * u);
          c2.closePath();
        },
        coatRgb,
        coatEdgeRgb,
        0.86,
        17,
        0,
        5 * u
      );
    } else {
      this._fillWatercolorShape(
        ctx,
        (c2) => c2.roundRect(-7.6 * u, -9.5 * u, 15.2 * u, 19 * u, 7 * u),
        coatRgb,
        coatEdgeRgb,
        0.84,
        12,
        0,
        0
      );
    }

    ctx.fillStyle = 'rgba(247, 239, 227, 0.84)';
    ctx.beginPath();
    ctx.ellipse(0, -9 * u, 4.6 * u, 2.2 * u, 0, 0, TAU);
    ctx.fill();

    const headY = -16.6 * u;
    this._fillWatercolorShape(
      ctx,
      (c2) => c2.arc(0, headY, 6.7 * u, 0, TAU),
      [245, 224, 204],
      [208, 178, 154],
      0.88,
      7.5,
      0,
      headY
    );

    this._fillWatercolorShape(
      ctx,
      (c2) => {
        if (hairStyle === 'bob') {
          c2.arc(0, headY - 1.2 * u, 7.1 * u, Math.PI * 0.88, Math.PI * 2.12);
          c2.quadraticCurveTo(7.2 * u, headY + 4.4 * u, 5 * u, headY + 4 * u);
          c2.quadraticCurveTo(0, headY - 3.5 * u, -5 * u, headY + 4 * u);
          c2.quadraticCurveTo(-7.2 * u, headY + 4.4 * u, -7.1 * u, headY - 1.2 * u);
        } else {
          c2.arc(0, headY - 1.4 * u, 6.9 * u, Math.PI * 0.96, Math.PI * 2.04);
          c2.quadraticCurveTo(0, headY - 3.1 * u, -6.9 * u, headY - 1.4 * u);
        }
      },
      [48, 44, 50],
      [26, 24, 28],
      0.86,
      8,
      0,
      headY - 1 * u
    );

    // Small round top hair bun on both girl and boy
    const bunR = hairStyle === 'bob' ? 3.0 * u : 2.7 * u;
    const bunY = headY - (hairStyle === 'bob' ? 8.4 : 8.2) * u;
    this._fillWatercolorShape(
      ctx,
      (c2) => c2.arc(0, bunY, bunR, 0, TAU),
      [48, 44, 50],
      [26, 24, 28],
      0.88,
      3.5,
      0,
      bunY
    );
    ctx.restore();
  }

  _drawCouple(ctx) {
    const u = this.unit;
    const c = this.couple;
    const redSpec = {
      coatRgb: [236, 94, 76],
      coatEdgeRgb: [188, 54, 44],
      pantsRgba: 'rgba(238, 226, 210, 0.85)',
      hairStyle: 'bob',
      isLongDress: true
    };
    const blueSpec = {
      coatRgb: [76, 130, 184],
      coatEdgeRgb: [46, 86, 134],
      pantsRgba: 'rgba(46, 60, 78, 0.85)',
      hairStyle: 'short',
      isLongDress: false
    };

    if (c.stand < 0.18) {
      ctx.save();
      ctx.translate(c.x, c.y - this.blanket.lift * 6 * u);
      ctx.rotate(this.blanket.angle);
      this._drawLyingFigure(ctx, { x: -10 * u, y: -1 * u, angle: -0.08, swayPhase: 0, ...redSpec });
      this._drawLyingFigure(ctx, { x: 16 * u, y: 1 * u, angle: 0.08, swayPhase: 1.9, ...blueSpec });
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(c.x, c.y);
    const wp = c.phase;
    const dirX = Math.cos(c.facing);
    const redX = -12.5 * u;
    const blueX = 12.5 * u;
    const redBob = Math.abs(Math.sin(wp)) * 4 * u;
    const blueBob = Math.abs(Math.sin(wp + Math.PI * 0.85)) * 4 * u;

    ctx.fillStyle = 'rgba(36, 52, 46, 0.16)';
    ctx.beginPath();
    ctx.ellipse(redX, 14 * u, 9 * u, 4.4 * u, 0, 0, TAU);
    ctx.ellipse(blueX, 14 * u, 9 * u, 4.4 * u, 0, 0, TAU);
    ctx.fill();

    const claspY = -2 * u - (redBob + blueBob) * 0.45 + Math.sin(wp * 2) * 1.1 * u;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.8 * u;
    ctx.strokeStyle = `rgba(${redSpec.coatRgb[0]}, ${redSpec.coatRgb[1]}, ${redSpec.coatRgb[2]}, 0.84)`;
    ctx.beginPath();
    ctx.moveTo(redX + 4 * u, -6 * u - redBob);
    ctx.quadraticCurveTo(redX * 0.45, claspY + 2 * u, -1 * u, claspY);
    ctx.stroke();

    ctx.strokeStyle = `rgba(${blueSpec.coatRgb[0]}, ${blueSpec.coatRgb[1]}, ${blueSpec.coatRgb[2]}, 0.84)`;
    ctx.beginPath();
    ctx.moveTo(blueX - 4 * u, -6 * u - blueBob);
    ctx.quadraticCurveTo(blueX * 0.45, claspY + 2 * u, 1 * u, claspY);
    ctx.stroke();

    ctx.fillStyle = 'rgba(245, 226, 207, 0.86)';
    ctx.beginPath();
    ctx.arc(0, claspY, 3 * u, 0, TAU);
    ctx.fill();

    const drawWalker = (wx, bob, phaseOffset, spec, outerSide) => {
      const stride = Math.sin(wp + phaseOffset) * 5 * u;
      ctx.save();
      ctx.translate(wx, -bob);

      if (!spec.isLongDress) {
        ctx.strokeStyle = spec.pantsRgba;
        ctx.lineWidth = 4.6 * u;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2.5 * u, 3 * u);
        ctx.lineTo(-2.5 * u + stride * dirX * 0.55, 13 * u + stride * 0.55);
        ctx.moveTo(2.5 * u, 3 * u);
        ctx.lineTo(2.5 * u - stride * dirX * 0.55, 13 * u - stride * 0.55);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(46, 44, 50, 0.84)';
      ctx.beginPath();
      ctx.arc(-2.5 * u + stride * dirX * 0.55, 13.8 * u + stride * 0.55, 2.3 * u, 0, TAU);
      ctx.arc(2.5 * u - stride * dirX * 0.55, 13.8 * u - stride * 0.55, 2.3 * u, 0, TAU);
      ctx.fill();

      const swing = Math.sin(wp + phaseOffset) * 3.4 * u;
      ctx.strokeStyle = `rgba(${spec.coatRgb[0]}, ${spec.coatRgb[1]}, ${spec.coatRgb[2]}, 0.84)`;
      ctx.lineWidth = 3.8 * u;
      ctx.beginPath();
      ctx.moveTo(outerSide * 5.5 * u, -6 * u);
      ctx.lineTo(outerSide * 9 * u, 1.5 * u + swing);
      ctx.stroke();

      ctx.fillStyle = 'rgba(245, 226, 207, 0.86)';
      ctx.beginPath();
      ctx.arc(outerSide * 9.2 * u, 2.2 * u + swing, 1.9 * u, 0, TAU);
      ctx.fill();

      if (spec.isLongDress) {
        const hemSway = stride * 0.25;
        this._fillWatercolorShape(
          ctx,
          (c2) => {
            c2.moveTo(-6.0 * u, -11 * u);
            c2.quadraticCurveTo(0, -12.2 * u, 6.0 * u, -11 * u);
            c2.quadraticCurveTo(9.0 * u + hemSway * 0.5, 0, 10.6 * u + hemSway, 11.4 * u);
            c2.quadraticCurveTo(hemSway * 0.6, 13.2 * u, -10.6 * u + hemSway, 11.4 * u);
            c2.quadraticCurveTo(-9.0 * u + hemSway * 0.5, 0, -6.0 * u, -11 * u);
            c2.closePath();
          },
          spec.coatRgb,
          spec.coatEdgeRgb,
          0.86,
          15,
          0,
          1 * u
        );
      } else {
        this._fillWatercolorShape(
          ctx,
          (c2) => c2.roundRect(-7.2 * u, -11 * u, 14.4 * u, 16.5 * u, 6.8 * u),
          spec.coatRgb,
          spec.coatEdgeRgb,
          0.84,
          11,
          0,
          -2 * u
        );
      }

      ctx.fillStyle = 'rgba(247, 239, 227, 0.84)';
      ctx.beginPath();
      ctx.ellipse(0, -10.5 * u, 4.5 * u, 2.1 * u, 0, 0, TAU);
      ctx.fill();

      const headY = -18 * u;
      this._fillWatercolorShape(
        ctx,
        (c2) => c2.arc(0, headY, 6.6 * u, 0, TAU),
        [245, 224, 204],
        [208, 178, 154],
        0.88,
        7.5,
        0,
        headY
      );

      this._fillWatercolorShape(
        ctx,
        (c2) => {
          if (spec.hairStyle === 'bob') {
            c2.arc(0, headY - 1.2 * u, 7 * u, Math.PI * 0.85, Math.PI * 2.15);
            c2.quadraticCurveTo(7.2 * u, headY + 4.4 * u, 4.6 * u, headY + 4 * u);
            c2.quadraticCurveTo(0, headY - 3.2 * u, -4.6 * u, headY + 4 * u);
            c2.quadraticCurveTo(-7.2 * u, headY + 4.4 * u, -7 * u, headY - 1.2 * u);
          } else {
            c2.arc(0, headY - 1.4 * u, 6.9 * u, Math.PI * 0.94, Math.PI * 2.06);
            c2.quadraticCurveTo(0, headY - 3 * u, -6.9 * u, headY - 1.4 * u);
          }
        },
        [48, 44, 50],
        [26, 24, 28],
        0.86,
        8,
        0,
        headY - 1 * u
      );

      // Small round top hair bun on both girl and boy
      const bunR = spec.hairStyle === 'bob' ? 3.0 * u : 2.7 * u;
      const bunY = headY - (spec.hairStyle === 'bob' ? 8.4 : 8.2) * u;
      this._fillWatercolorShape(
        ctx,
        (c2) => c2.arc(0, bunY, bunR, 0, TAU),
        [48, 44, 50],
        [26, 24, 28],
        0.88,
        3.5,
        0,
        bunY
      );
      ctx.restore();
    };

    drawWalker(redX, redBob, 0, redSpec, -1);
    drawWalker(blueX, blueBob, Math.PI, blueSpec, 1);
    ctx.restore();
  }

  _drawDog(ctx) {
    const u = this.unit;
    const d = this.dog;
    const liftY = d.stand < 0.2 ? -this.blanket.lift * 6 * u : 0;
    const hop = d.stand * Math.abs(Math.sin(d.phase)) * 5 * u;

    ctx.save();
    ctx.translate(d.x, d.y + liftY);

    ctx.fillStyle = 'rgba(36, 52, 46, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 6 * u, (10 - hop * 0.22) * u, 4.6 * u, 0, 0, TAU);
    ctx.fill();

    ctx.translate(0, -hop);
    if (d.stand > 0.2 && Math.cos(d.facing) < -0.1) ctx.scale(-1, 1);

    const wag = Math.sin(d.tail) * (d.stand > 0.2 ? 0.55 : 0.28);
    const stride = Math.sin(d.phase) * 4.2 * u * d.stand;

    // Tail: dark charcoal-grey base with fluffy white tip
    ctx.save();
    ctx.translate(-9 * u, -1 * u);
    ctx.rotate(-0.7 + wag);
    ctx.strokeStyle = 'rgba(72, 75, 80, 0.90)';
    ctx.lineWidth = 3 * u;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-2.8 * u, -1.9 * u, -4.2 * u, -4.1 * u);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(246, 244, 238, 0.94)';
    ctx.lineWidth = 2.9 * u;
    ctx.beginPath();
    ctx.moveTo(-4.0 * u, -3.9 * u);
    ctx.quadraticCurveTo(-5.2 * u, -5.6 * u, -6.2 * u, -7.2 * u);
    ctx.stroke();
    ctx.fillStyle = 'rgba(246, 244, 238, 0.94)';
    ctx.beginPath();
    ctx.ellipse(-6.2 * u, -7.2 * u, 2.5 * u, 1.8 * u, 0.45, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Legs: white
    ctx.strokeStyle = 'rgba(246, 244, 238, 0.92)';
    ctx.lineWidth = 2.8 * u;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const lx of [-5.5, -3.2, 4.2, 6.2]) {
      ctx.moveTo(lx * u, 2 * u);
      ctx.lineTo(lx * u + (lx > 0 ? stride : -stride) * 0.6, 7.2 * u);
    }
    ctx.stroke();

    // Body: charcoal black-grey coat
    this._fillWatercolorShape(
      ctx,
      (c2) => c2.ellipse(0, -0.4 * u, 10 * u, 5.8 * u, -0.05, 0, TAU),
      [78, 82, 88],
      [48, 52, 58],
      0.90,
      10,
      0,
      -0.4 * u
    );

    // Subtle darker charcoal back shading
    this._fillWatercolorShape(
      ctx,
      (c2) => c2.ellipse(-2.0 * u, -2.1 * u, 6.2 * u, 3.6 * u, -0.08, 0, TAU),
      [46, 50, 56],
      [28, 31, 36],
      0.82,
      6,
      -2.0 * u,
      -2.1 * u
    );

    // White belly underside
    ctx.fillStyle = 'rgba(246, 244, 238, 0.90)';
    ctx.beginPath();
    ctx.ellipse(-0.4 * u, 3.6 * u, 6.4 * u, 2.1 * u, -0.04, 0, TAU);
    ctx.fill();

    // White neck / chest ruff
    ctx.fillStyle = 'rgba(246, 244, 238, 0.93)';
    ctx.beginPath();
    ctx.ellipse(5.8 * u, -0.2 * u, 4.6 * u, 4.4 * u, 0.12, 0, TAU);
    ctx.fill();

    // Head: charcoal black-grey
    this._fillWatercolorShape(
      ctx,
      (c2) => c2.arc(8.4 * u, -4.4 * u, 5 * u, 0, TAU),
      [82, 86, 92],
      [46, 50, 56],
      0.92,
      6,
      8.4 * u,
      -4.4 * u
    );

    // Muzzle / snout: charcoal black-grey
    this._fillWatercolorShape(
      ctx,
      (c2) => c2.ellipse(11.9 * u, -3.2 * u, 3.2 * u, 2.3 * u, 0.08, 0, TAU),
      [74, 78, 84],
      [44, 48, 54],
      0.90,
      4,
      11.9 * u,
      -3.2 * u
    );

    // Nose: dark black
    ctx.fillStyle = 'rgba(26, 28, 32, 0.92)';
    ctx.beginPath();
    ctx.arc(14.5 * u, -3.5 * u, 1.2 * u, 0, TAU);
    ctx.fill();

    // Ears: dark charcoal black-grey
    ctx.fillStyle = 'rgba(44, 48, 54, 0.90)';
    ctx.beginPath();
    ctx.ellipse(6 * u, -6.6 * u, 2.4 * u, 4 * u, 0.48, 0, TAU);
    ctx.ellipse(9.8 * u, -7.8 * u, 2 * u, 3.2 * u, -0.24, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  _drawMaskedBackground(ctx) {
    if (!this._maskedBgAutumn) {
      this._drawBackground(ctx);
      return;
    }
    const ap = clamp(this.autumnProgress, 0, 1);
    const nightT = sstep(0, 1, this.christmas.nightAmount);

    if (nightT < 0.995) {
      ctx.save();
      if (nightT > 0.005) ctx.globalAlpha = 1 - nightT;
      if (ap <= 0.5) {
        const u = ap * 2;
        if (u < 0.995 && this._maskedBgSpring) {
          ctx.drawImage(this._maskedBgSpring, 0, 0, this.width, this.height);
        }
        if (u > 0.005 && this._maskedBgSummer) {
          ctx.save();
          if (u < 0.995) ctx.globalAlpha *= u;
          ctx.drawImage(this._maskedBgSummer, 0, 0, this.width, this.height);
          ctx.restore();
        }
      } else {
        const u = (ap - 0.5) * 2;
        if (u < 0.995 && this._maskedBgSummer) {
          ctx.drawImage(this._maskedBgSummer, 0, 0, this.width, this.height);
        }
        if (u > 0.005 && this._maskedBgAutumn) {
          ctx.save();
          if (u < 0.995) ctx.globalAlpha *= u;
          ctx.drawImage(this._maskedBgAutumn, 0, 0, this.width, this.height);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    if (nightT > 0.005 && this._maskedBgWinter) {
      ctx.save();
      if (nightT < 0.995) ctx.globalAlpha = nightT;
      ctx.drawImage(this._maskedBgWinter, 0, 0, this.width, this.height);
      ctx.restore();
    }
  }

  _drawPrintBackground(ctx, printCache = null) {
    const bg = this.assets.groundBg;
    const ap = clamp(this.autumnProgress, 0, 1);
    const nightT = sstep(0, 1, this.christmas.nightAmount);

    const getPrintBg = (mode) => {
      if (mode === 'autumn') return bg.img;
      if (!printCache) {
        return mode === 'spring' ? bg.springImg : mode === 'summer' ? bg.summerImg : bg.winterImg;
      }
      const key = `bg:${mode}`;
      if (!printCache.has(key)) {
        printCache.set(key, tintGroundSeasonal(bg.img, mode, 1600));
      }
      return printCache.get(key);
    };

    if (nightT < 0.995) {
      ctx.save();
      if (nightT > 0.005) ctx.globalAlpha = 1 - nightT;
      if (ap <= 0.5) {
        const u = ap * 2;
        if (u < 0.995) this._drawBackground(ctx, getPrintBg('spring'));
        if (u > 0.005) {
          ctx.save();
          if (u < 0.995) ctx.globalAlpha *= u;
          this._drawBackground(ctx, getPrintBg('summer'));
          ctx.restore();
        }
      } else {
        const u = (ap - 0.5) * 2;
        if (u < 0.995) this._drawBackground(ctx, getPrintBg('summer'));
        if (u > 0.005) {
          ctx.save();
          if (u < 0.995) ctx.globalAlpha *= u;
          this._drawBackground(ctx, bg.img);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    if (nightT > 0.005 && bg.winterImg) {
      ctx.save();
      if (nightT < 0.995) ctx.globalAlpha = nightT;
      this._drawBackground(ctx, getPrintBg('winter'));
      ctx.restore();
    }
  }

  _drawSceneContent(ctx, printMode = false, printCache = null, skipAtmosphere = false) {
    const u = this.unit;

    // 1. Hand-painted watercolor background (masked with organic deckle edge in live mode)
    if (printMode) {
      this._drawPrintBackground(ctx, printCache);
    } else {
      this._drawMaskedBackground(ctx);
    }

    // 1b. Fixed grass tufts covered by the blanket sit naturally underneath it
    for (let i = 0; i < this.trees.length; i++) {
      const tree = this.trees[i];
      if (this._pointUnderBlanket(tree.x, tree.y)) {
        this._drawTreeGrass(ctx, tree);
      }
    }

    // 2. Red picnic blanket flat on the meadow
    this._drawBlanket(ctx);

    // 3. Y-sorted hand-painted trees interleaved with couple, dog, heartTree & heart
    const coupleSortY = this.couple.y + (this.couple.stand > 0.2 ? 12 * u : 24 * u);
    const dogSortY = this.dog.y + 6 * u;
    const actors = [
      { y: coupleSortY, draw: () => this._drawCouple(ctx) },
      { y: dogSortY, draw: () => this._drawDog(ctx) }
    ];
    if (this.heartTree && this.heartTree.grow > 0.015) {
      actors.push({ y: this.heartTree.y, draw: () => this._drawChristmasTree(ctx, this.heartTree, true, printMode) });
    }
    if (this.heart) {
      actors.push({ y: this.heart.y, draw: () => this._drawHeartTrigger(ctx) });
    }
    actors.sort((a, b) => a.y - b.y);

    let actorIdx = 0;
    for (let i = 0; i < this.trees.length; i++) {
      const tree = this.trees[i];
      while (actorIdx < actors.length && actors[actorIdx].y <= tree.y) {
        actors[actorIdx].draw();
        actorIdx++;
      }
      this._drawTree(ctx, tree, printMode, printCache);
    }
    while (actorIdx < actors.length) {
      actors[actorIdx].draw();
      actorIdx++;
    }

    // 4. Subtle sprout soil flecks
    if (this.soilSpecks.length > 0) {
      ctx.save();
      for (const s of this.soilSpecks) {
        const t = s.life / s.max;
        ctx.globalAlpha = (1 - sstep(0.4, 1, t)) * 0.55;
        ctx.fillStyle = s.grass ? '#628a49' : '#6f513b';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (1 - t * 0.4), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    if (!skipAtmosphere) {
      // 5. Night atmosphere, Christmas light pixel illumination & emissive glow
      this._drawNightAtmosphere(ctx);
      this._drawChristmasLightIllumination(ctx);
      this._drawNightEmissive(ctx);

      // 6. Full-canvas cold-press watercolor paper texture
      this._drawWatercolorPaper(ctx);
    }
  }

  _isPointOccludedByFrontTree(wx, wy, ownerY) {
    const u = this.unit;
    const pxScale = this._pixelScale();
    for (let i = this.trees.length - 1; i >= 0; i--) {
      const other = this.trees[i];
      if (other.y <= ownerY + 12 * u) break;
      if (other.grow <= 0.45) continue;
      if (other.treeType === 'christmas') {
        const cCanopyAsset = this.assets.cCanopies[other.cCanopyIdx];
        const cTrunkAsset = this.assets.cTrunks[other.cTrunkIdx];
        const s = pxScale * other.s * CTREE_SCALE;
        const canW = cCanopyAsset.w * s;
        const canH = cCanopyAsset.h * s;
        const lift = cTrunkAsset.h * s * other.cCanopyLiftRatio;
        const canBottom = other.y - lift;
        const canTop = canBottom - canH;
        if (wy <= canBottom && wy >= canTop) {
          const frac = (canBottom - wy) / Math.max(1, canH);
          const halfW = canW * 0.42 * (1 - frac * 0.85);
          if (Math.abs(wx - other.x) < halfW) return true;
        }
      } else if (!other.noCanopy) {
        const canAsset = this.assets.canopies[other.canopyIdx];
        const canW = canAsset.w * pxScale * other.s;
        if (Math.abs(wx - other.x) < canW * 0.38 && wy <= other.y - 8 * u && wy >= other.y - other.totalH * 0.92) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Pre-rendered radial glow sprite (128x128, stays smooth in the 300 DPI export). Replaces per-frame createRadialGradient():
   * the sprite is baked once at full strength and then scaled / faded via globalAlpha,
   * which is mathematically the same as scaling the gradient's color-stop alphas.
   * `stops` is a list of [offset, cssColor]; `innerRatio` is the inner radius / outer radius.
   */
  _glowSprite(key, stops, innerRatio) {
    if (!this._glowCache) this._glowCache = new Map();
    let c = this._glowCache.get(key);
    if (c) return c;
    const S = 128;
    c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(S / 2, S / 2, innerRatio * (S / 2), S / 2, S / 2, S / 2);
    for (const [off, color] of stops) grad.addColorStop(off, color);
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    this._glowCache.set(key, c);
    return c;
  }

  _drawGlow(ctx, sprite, x, y, radius, alpha) {
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  }

  _drawNightAtmosphere(ctx) {
    const n = sstep(0, 1, this.christmas.nightAmount);
    if (n <= 0.001) return;
    const u = this.unit;
    const maxR = Math.hypot(this.width, this.height) * 0.68;
    const b = this.blanket;
    const { w: bw, h: bh } = this._blanketSize();
    const bs = 1 + b.lift * 0.035;

    // Exclude the red picnic blanket from both night wash and golden glow haze
    const clipPath = new Path2D();
    clipPath.rect(0, 0, this.width, this.height);
    const blanketHole = new Path2D();
    blanketHole.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 8 * u);
    const mat = new DOMMatrix()
      .translate(b.x, b.y - b.lift * 6 * u)
      .rotate((b.angle * 180) / Math.PI)
      .scale(bs, bs);
    clipPath.addPath(blanketHole, mat);

    ctx.save();
    ctx.clip(clipPath, 'evenodd');

    // 1) Gentle airy cool-blue edge framing only (keeps snow, highlights & clearing crisp)
    ctx.globalCompositeOperation = 'multiply';
    const mulGrad = ctx.createRadialGradient(
      b.x, b.y, maxR * 0.45,
      b.x, b.y, maxR
    );
    mulGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    mulGrad.addColorStop(1, `rgba(148, 174, 212, ${0.16 * n})`);
    ctx.fillStyle = mulGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2) Soft painterly warm lantern glow radiating outward onto snow & trees around the blanket
    const outerR = 175 * u;
    ctx.globalCompositeOperation = 'screen';
    const outerWarm = ctx.createRadialGradient(
      b.x, b.y, 16 * u,
      b.x, b.y, outerR
    );
    outerWarm.addColorStop(0, `rgba(255, 198, 122, ${0.34 * n})`);
    outerWarm.addColorStop(0.50, `rgba(255, 180, 96, ${0.14 * n})`);
    outerWarm.addColorStop(1, 'rgba(255, 180, 96, 0)');
    ctx.fillStyle = outerWarm;
    ctx.beginPath();
    ctx.arc(b.x, b.y, outerR, 0, TAU);
    ctx.fill();

    const innerR = 98 * u;
    ctx.globalCompositeOperation = 'color-dodge';
    const innerDodge = ctx.createRadialGradient(
      b.x + 10 * u, b.y - 4 * u, 10 * u,
      b.x + 10 * u, b.y - 4 * u, innerR
    );
    innerDodge.addColorStop(0, `rgba(255, 216, 146, ${0.22 * n})`);
    innerDodge.addColorStop(1, 'rgba(255, 216, 146, 0)');
    ctx.fillStyle = innerDodge;
    ctx.beginPath();
    ctx.arc(b.x + 10 * u, b.y - 4 * u, innerR, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Illuminates nearby snow, pine needles, and ground pixels around each visible
   * Christmas light bulb and tree-top star before paper texture compositing.
   */
  _drawChristmasLightIllumination(ctx) {
    const n = sstep(0, 1, this.christmas.nightAmount);
    if (n <= 0.01) return;
    const u = this.unit;

    const illuminateTree = (t, isHero) => {
      if (t.grow <= 0.015 || (t.decorAnim <= 0.01 && (t.starAnim || 0) <= 0.01)) return;
      const { m, starX, starY, lights } = this._getCTreeDecorationCoords(t, isHero);
      const { swayShear } = m;

      if (t.decorAnim > 0.01) for (const { ld, x, y } of lights) {
        const localT = clamp((t.decorAnim - ld.popDelay) / 0.55, 0, 1);
        if (localT <= 0.05) continue;
        const wx = t.x + x + swayShear * y;
        const wy = t.y + y;
        if (!isHero && this._isPointOccludedByFrontTree(wx, wy, t.y)) continue;

        const lAsset = this.assets.lights[ld.lightIdx % this.assets.lights.length];
        const [lr, lg, lb] = lAsset.glowRgb || [255, 196, 94];
        const { intensity: twinkle } = starTwinkle(this.elapsed, ld.twinklePhase, ld.twinkleSpeed || 2.6);
        const alpha = n * sstep(0, 0.6, localT) * twinkle;

        // Pass 1: tight colored screen spill around the bulb without washing out the pine
        const screenR = (isHero ? 16 : 13) * u * ld.scale;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        this._drawGlow(ctx, this._glowSprite(`lightScreen|${lr},${lg},${lb}`, [
          [0, `rgba(${lr}, ${lg}, ${lb}, 0.38)`],
          [0.55, `rgba(${lr}, ${lg}, ${lb}, 0.15)`],
          [1, `rgba(${lr}, ${lg}, ${lb}, 0)`]
        ], 0.03), wx, wy, screenR, alpha);

        // Pass 2: subtle localized dodge lift at the bulb core
        const dodgeR = (isHero ? 9 : 7) * u * ld.scale;
        ctx.globalCompositeOperation = 'color-dodge';
        this._drawGlow(ctx, this._glowSprite(`lightDodge|${lr},${lg},${lb}`, [
          [0, `rgba(${lr}, ${lg}, ${lb}, 0.16)`],
          [1, `rgba(${lr}, ${lg}, ${lb}, 0)`]
        ], 0.05), wx, wy, dodgeR, alpha);
        ctx.restore();
      }

      const starT = clamp(((t.starAnim || 0) - (t.starPopDelay || 0.05)) / 0.6, 0, 1);
      if (starT > 0.05) {
        const wx = t.x + starX + swayShear * starY;
        const wy = t.y + starY;
        if (isHero || !this._isPointOccludedByFrontTree(wx, wy, t.y)) {
          const sAsset = this.assets.stars[t.starIdx % this.assets.stars.length];
          const [sr, sg, sb] = sAsset.glowRgb || [255, 212, 82];
          const { intensity: twinkle } = starTwinkle(this.elapsed, t.starPhase || 0, 1.9);
          const alpha = n * sstep(0, 0.6, starT) * twinkle;
          const sc = t.starScale || 0.9;

          const screenR = (isHero ? 30 : 24) * u * sc;
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          this._drawGlow(ctx, this._glowSprite(`starScreen|${sr},${sg},${sb}`, [
            [0, `rgba(${sr}, ${sg}, ${sb}, 0.34)`],
            [0.58, `rgba(${sr}, ${sg}, ${sb}, 0.12)`],
            [1, `rgba(${sr}, ${sg}, ${sb}, 0)`]
          ], 0.033), wx, wy, screenR, alpha);

          const dodgeR = (isHero ? 16 : 13) * u * sc;
          ctx.globalCompositeOperation = 'color-dodge';
          this._drawGlow(ctx, this._glowSprite(`starDodge|${sr},${sg},${sb}`, [
            [0, `rgba(${sr}, ${sg}, ${sb}, 0.14)`],
            [1, `rgba(${sr}, ${sg}, ${sb}, 0)`]
          ], 0.06), wx, wy, dodgeR, alpha);
          ctx.restore();
        }
      }
    };

    if (this.heartTree) illuminateTree(this.heartTree, true);
    for (const t of this.trees) {
      if (t.treeType === 'christmas') illuminateTree(t, false);
    }
  }

  _drawNightEmissive(ctx) {
    const u = this.unit;
    const n = this.christmas.nightAmount;

    if (this.snowflakes.length > 0) {
      const snowVis = clamp(this.christmas.snowProgress * 1.4, 0, 1);
      const { left, right, top, bottom } = this.edgeInsets;
      const fadeW = 28 * u;
      ctx.save();
      ctx.fillStyle = '#fffcf5';
      for (let i = 0; i < this.snowflakes.length; i++) {
        const fl = this.snowflakes[i];
        const edgeFade = Math.min(
          sstep(left - 8 * u, left + fadeW, fl.x),
          sstep(this.width - right + 8 * u, this.width - right - fadeW, fl.x),
          sstep(top - 8 * u, top + fadeW, fl.y),
          sstep(this.height - bottom + 8 * u, this.height - bottom - fadeW, fl.y)
        );
        if (edgeFade <= 0.01) continue;
        ctx.globalAlpha = fl.alpha * snowVis * edgeFade;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, fl.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    if (n > 0.01) {
      const drawTreeGlow = (t, isHero) => {
        if (t.grow <= 0.015 || (t.decorAnim <= 0.01 && (t.starAnim || 0) <= 0.01)) return;
        const { m, starX, starY, lights } = this._getCTreeDecorationCoords(t, isHero);
        const { pxScale, swayShear } = m;

        // 1) Glowing Light ornaments
        if (t.decorAnim > 0.01) for (const { ld, x, y } of lights) {
          const localT = clamp((t.decorAnim - ld.popDelay) / 0.55, 0, 1);
          if (localT <= 0.05) continue;
          const wx = t.x + x + swayShear * y;
          const wy = t.y + y;
          if (!isHero && this._isPointOccludedByFrontTree(wx, wy, t.y)) continue;

          const lAsset = this.assets.lights[ld.lightIdx % this.assets.lights.length];
          const [lr, lg, lb] = lAsset.glowRgb || [255, 196, 94];
          const { intensity: twinkle, spark } = starTwinkle(this.elapsed, ld.twinklePhase, ld.twinkleSpeed || 2.6);
          const haloR = (isHero ? 8.5 : 7.0) * u * ld.scale * (0.76 + 0.36 * twinkle);
          const alpha = n * sstep(0, 0.6, localT) * twinkle;

          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          this._drawGlow(ctx, this._glowSprite(`lightHalo|${lr},${lg},${lb}`, [
            [0, 'rgba(255, 250, 224, 0.95)'],
            [0.42, `rgba(${lr}, ${lg}, ${lb}, 0.68)`],
            [1, `rgba(${lr}, ${lg}, ${lb}, 0)`]
          ], 0.05), wx, wy, haloR, alpha * 0.78);

          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = clamp(alpha * 0.95, 0, 1);
          const dw = lAsset.w * pxScale * ld.scale * LIGHT_SCALE;
          const dh = lAsset.h * pxScale * ld.scale * LIGHT_SCALE;
          ctx.translate(wx, wy);
          if (ld.flipX) ctx.scale(-1, 1);
          ctx.drawImage(lAsset.img, -dw * 0.5, -dh * 0.5, dw, dh);

          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = clamp(alpha * 0.90, 0, 1);
          ctx.fillStyle = 'rgba(255, 253, 240, 0.92)';
          ctx.beginPath();
          ctx.arc(0, 0, 1.35 * u * ld.scale, 0, TAU);
          ctx.fill();

          if (spark > 0.45) {
            const ray = (1.8 + 2.8 * (spark - 0.45) / 0.55) * u * ld.scale;
            ctx.globalAlpha = clamp(n * sstep(0, 0.6, localT) * ((spark - 0.45) / 0.55) * 0.82, 0, 1);
            ctx.strokeStyle = 'rgba(255, 252, 232, 0.95)';
            ctx.lineWidth = 0.75 * u;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-ray, 0);
            ctx.lineTo(ray, 0);
            ctx.moveTo(0, -ray);
            ctx.lineTo(0, ray);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 2) Glowing Star at apex
        const starT = clamp(((t.starAnim || 0) - (t.starPopDelay || 0.05)) / 0.6, 0, 1);
        if (starT > 0.05) {
          const wx = t.x + starX + swayShear * starY;
          const wy = t.y + starY;
          if (isHero || !this._isPointOccludedByFrontTree(wx, wy, t.y)) {
            const sAsset = this.assets.stars[t.starIdx % this.assets.stars.length];
            const [sr, sg, sb] = sAsset.glowRgb || [255, 212, 82];
            const { intensity: twinkle } = starTwinkle(this.elapsed, t.starPhase || 0, 1.9);
            const haloR = (isHero ? 16 : 13) * u * (t.starScale || 0.9) * (0.82 + 0.28 * twinkle);
            const alpha = n * sstep(0, 0.6, starT) * twinkle;

            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            this._drawGlow(ctx, this._glowSprite(`starHalo|${sr},${sg},${sb}`, [
              [0, `rgba(${sr}, ${sg}, ${sb}, 1)`],
              [0.55, `rgba(${sr}, ${sg}, ${sb}, 0.40)`],
              [1, `rgba(${sr}, ${sg}, ${sb}, 0)`]
            ], 0.06), wx, wy, haloR, alpha * 0.62);

            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = alpha * 0.94;
            const sw = sAsset.w * pxScale * (t.starScale || 0.9);
            const sh = sAsset.h * pxScale * (t.starScale || 0.9);
            ctx.drawImage(sAsset.img, wx - sw * 0.5, wy - sh * 0.5, sw, sh);
            ctx.restore();
          }
        }
      };

      if (this.heartTree) drawTreeGlow(this.heartTree, true);
      for (const t of this.trees) {
        if (t.treeType === 'christmas') drawTreeGlow(t, false);
      }
    }

    // Guiding faint glow on the heart grass as the player approaches (across all seasons),
    // and gentle warm glow after Christmas is triggered
    if (this.heart) {
      const hx = this.heart.x;
      const hy = this.heart.y - 18 * u;
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 2.4 + this.heart.glowPhase);
      if (this.christmas.phase === 'idle' && this.seasonProgress >= 0.80) {
        const distHeart = this._distToHeart();
        const guideProx = sstep(420 * u, 105 * u, distHeart);
        if (guideProx > 0.01) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = guideProx * (0.14 + 0.12 * pulse) * (0.75 + 0.50 * n);
          const hR = (14 + 14 * guideProx + 4 * pulse) * u;
          const hg = ctx.createRadialGradient(hx, hy, 1 * u, hx, hy, hR);
          hg.addColorStop(0, '#ffb8c2');
          hg.addColorStop(1, 'rgba(255, 200, 176, 0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(hx, hy, hR, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      } else if (n > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = n * (0.30 + 0.18 * pulse);
        const hR = (22 + pulse * 6) * u;
        const hg = ctx.createRadialGradient(hx, hy, 1 * u, hx, hy, hR);
        hg.addColorStop(0, '#ff9aa8');
        hg.addColorStop(1, 'rgba(255, 130, 148, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(hx, hy, hR, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    if (this.sparkles.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.sparkles.length; i++) {
        const sp = this.sparkles[i];
        const t = sp.life / sp.max;
        ctx.globalAlpha = (1 - sstep(0.35, 1, t)) * 0.85;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r * (1 - t * 0.45), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawWatercolorPaper(ctx, printMode = false) {
    if (!this.paperTiles) {
      this.paperTiles = createWatercolorPaperTiles(256);
    }
    let pats = this._paperPatterns.get(ctx);
    if (!pats) {
      pats = {
        overlayPat: ctx.createPattern(this.paperTiles.overlayTile, 'repeat'),
        multiplyPat: ctx.createPattern(this.paperTiles.multiplyTile, 'repeat')
      };
      this._paperPatterns.set(ctx, pats);
    }
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = printMode ? 0.34 : 0.30;
    ctx.fillStyle = pats.overlayPat;
    ctx.fillRect(0, 0, this.width, this.height);

    if (printMode) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = pats.multiplyPat;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    ctx.restore();
  }

  _render() {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (cw <= 0 || ch <= 0) return;

    if (!this._artCanvas) {
      this._artCanvas = document.createElement('canvas');
      this._artCtx = this._artCanvas.getContext('2d');
      this._alphaCanvas = document.createElement('canvas');
      this._alphaCtx = this._alphaCanvas.getContext('2d');
    }
    if (this._artCanvas.width !== cw || this._artCanvas.height !== ch) {
      this._artCanvas.width = cw;
      this._artCanvas.height = ch;
      this._alphaCanvas.width = cw;
      this._alphaCanvas.height = ch;
    }

    const aCtx = this._artCtx;
    const alCtx = this._alphaCtx;

    // 1. Draw painted daytime layers (masked ground + trees + blanket + couple) into _artCanvas
    aCtx.save();
    aCtx.setTransform(1, 0, 0, 1, 0, 0);
    aCtx.clearRect(0, 0, cw, ch);
    aCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    aCtx.imageSmoothingEnabled = true;
    aCtx.imageSmoothingQuality = 'medium';
    this._drawSceneContent(aCtx, false, null, true);
    aCtx.restore();

    // 2. Snapshot exact watercolor alpha before paper/night compositing
    alCtx.save();
    alCtx.setTransform(1, 0, 0, 1, 0, 0);
    alCtx.clearRect(0, 0, cw, ch);
    alCtx.drawImage(this._artCanvas, 0, 0);
    alCtx.restore();

    // 3. Premultiply semi-transparent watercolor edges against card paper #f6f2e8
    aCtx.save();
    aCtx.setTransform(1, 0, 0, 1, 0, 0);
    aCtx.globalCompositeOperation = 'destination-over';
    aCtx.fillStyle = '#f6f2e8';
    aCtx.fillRect(0, 0, cw, ch);
    aCtx.restore();

    // 4. Apply night atmosphere, Christmas light pixel illumination & watercolor paper grain strictly to artwork
    aCtx.save();
    aCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._drawNightAtmosphere(aCtx);
    this._drawChristmasLightIllumination(aCtx);
    this._drawWatercolorPaper(aCtx);
    aCtx.restore();

    // 5. Restore original organic watercolor alpha so surrounding card paper stays spotless
    aCtx.save();
    aCtx.setTransform(1, 0, 0, 1, 0, 0);
    aCtx.globalCompositeOperation = 'destination-in';
    aCtx.drawImage(this._alphaCanvas, 0, 0);
    aCtx.restore();

    // 6. Composite onto transparent main canvas + draw emissive stars, lights, sparkles & snow
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(this._artCanvas, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    this._drawNightEmissive(ctx);
    ctx.restore();
  }

  /**
   * Adaptive resolution: if the CPU-side render cost stays above budget while the scene is
   * animating, step the canvas DPR down (min 0.75). Only CSS size layout is untouched, so
   * nothing is rebuilt - just the backing store shrinks.
   */
  _adaptQuality(renderMs, isCalmIdle) {
    if (isCalmIdle) return;
    const a = this._renderMsAvg == null ? renderMs : this._renderMsAvg * 0.92 + renderMs * 0.08;
    this._renderMsAvg = a;
    this._renderMsFrames = (this._renderMsFrames || 0) + 1;
    if (this._renderMsFrames < 90 || a < 13 || this.dpr <= 0.76) return;
    this._dprCap = Math.max(0.75, this.dpr - 0.25);
    this._renderMsAvg = null;
    this._renderMsFrames = 0;
    this.dpr = this._dprCap;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    // _render() re-sizes _artCanvas / _alphaCanvas to match on its next call.
  }

  _tick(now) {
    if (this.destroyed) return;
    const dt = clamp((now - this.last) / 1000, 0.001, 0.05);
    this.last = now;
    this._update(dt);

    const isCalmIdle =
      !this.blanket.dragging &&
      this.couple.state === 'lying' &&
      this.dog.state === 'lying' &&
      this.christmas.phase === 'idle' &&
      this.christmas.nightAmount <= 0.005 &&
      this.soilSpecks.length === 0 &&
      this.sparkles.length === 0 &&
      this.snowflakes.length === 0 &&
      this.trees.every((t) => Math.abs(t.growVel) < 0.02);

    if (!isCalmIdle || now - this._lastRenderAt >= 50) {
      const t0 = performance.now();
      this._render();
      this._adaptQuality(performance.now() - t0, isCalmIdle);
      this._lastRenderAt = now;
    }
    this.raf = (this._docVisible && this._inView) ? requestAnimationFrame(this._tick) : 0;
  }
}
