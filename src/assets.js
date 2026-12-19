/**
 * Real hand-painted PNG asset loader for Christmas Forest Picnic.
 *
 * Conventions:
 * - All sprites (canopies, trunks, base_grass) share a unified bottom-center anchor (w/2, h).
 * - Full-resolution HTMLImageElement instances are kept intact so an offscreen 300 DPI
 *   half-A4 (A5) print render stays razor sharp.
 * - Canopies pre-bake a smooth 7-step green -> warm-yellow HSL color ramp for 60fps rendering.
 */

const ASSET_BASE = './assets';
const ASSET_VER = '38';

const LIGHT_GLOW_PALETTES = [
  { hex: '#f46a9b', rgb: [244, 106, 155] }, // Light_01: rose pink
  { hex: '#ff86c4', rgb: [255, 134, 196] }, // Light_02: blossom pink
  { hex: '#ff946c', rgb: [255, 148, 108] }, // Light_03: coral peach
  { hex: '#ffc45e', rgb: [255, 196, 94] }    // Light_04: golden apricot
];
const STAR_GLOW_PALETTE = { hex: '#ffd452', rgb: [255, 212, 82] };

const MANIFEST = {
  groundBg: 'ground_bg.webp',
  canopies: [
    'Canopy_main_01.webp',
    'Canopy_main_02.webp',
    'Canopy_main_03.webp',
    'Canopy_main_04.webp',
    'Canopy_main_05.webp',
    'Canopy_main_06.webp'
  ],
  trunks: [
    'Trunk_01.webp',
    'Trunk_02.webp',
    'Trunk_03.webp',
    'Trunk_04.webp',
    'Trunk_05.webp',
    'Trunk_06.webp'
  ],
  grasses: [
    'base_grass_01.webp',
    'base_grass_02.webp',
    'base_grass_03.webp',
    'base_grass_04.webp',
    'base_grass_05.webp',
    'base_grass_06.webp',
    'base_grass_07.webp',
    'base_grass_08.webp',
    'base_grass_09.webp'
  ],
  hearts: [
    'Heart_01.webp',
    'Heart_02.webp'
  ],
  cCanopies: [
    'C_Canopy_01.webp',
    'C_Canopy_02.webp',
    'C_Canopy_03.webp',
    'C_Canopy_04.webp',
    'C_Canopy_05.webp',
    'C_Canopy_06.webp'
  ],
  cTrunks: [
    'C_Trunk_01.webp',
    'C_Trunk_02.webp',
    'C_Trunk_03.webp',
    'C_Trunk_04.webp',
    'C_Trunk_05.webp',
    'C_Trunk_06.webp'
  ],
  stars: [
    'Star_01.webp',
    'Star_02.webp',
    'Star_03.webp',
    'Star_04.webp',
    'Star_05.webp'
  ],
  lights: [
    'Light_01.webp',
    'Light_02.webp',
    'Light_03.webp',
    'Light_04.webp'
  ]
};

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iy, seed = 0) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise2D(x, y, seed = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2D(ix, iy, seed);
  const n10 = hash2D(ix + 1, iy, seed);
  const n01 = hash2D(ix, iy + 1, seed);
  const n11 = hash2D(ix + 1, iy + 1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmNoise2D(x, y, seed = 0) {
  return (
    smoothNoise2D(x, y, seed) * 0.55 +
    smoothNoise2D(x * 2.07 + 13.1, y * 2.07 - 7.4, seed + 31) * 0.30 +
    smoothNoise2D(x * 4.19 - 5.3, y * 4.19 + 19.7, seed + 67) * 0.15
  );
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hue2rgb(p, q, t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 0.5) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
  ];
}

function lerpAngle(a, b, t) {
  let d = b - a;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  let res = a + d * t;
  if (res < 0) res += 1;
  if (res >= 1) res -= 1;
  return res;
}

function degDist(a, b) {
  let d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function transformSpringPixel(r, g, b, yNorm = 0.5) {
  let [h, s, l] = rgbToHsl(r, g, b);
  const hDeg = h * 360;

  // 1) Strictly gate Spring Pink Blossoms (~10% canopy tips only):
  // tight orange-red/peach + chromatic + bright + upper crown
  const topMask = 1 - sstep(0.28, 0.56, yNorm);
  const orangeTipDist = Math.min(degDist(hDeg, 12), degDist(hDeg, 355));
  const pinkW =
    topMask *
    sstep(0.24, 0.40, s) *
    sstep(0.56, 0.72, l) *
    (1 - sstep(16, 26, orangeTipDist));

  // 2) Split remaining foliage cleanly into two watercolor green poles:
  //    - Warm Pole: tender yellow-green (66°..76°) with warm sunlit tender-yellow (~52°..58°) highlights
  //    - Cool Pole: translucent cyan-green / deep blue-pine (128°..152°)
  const chromaMask = sstep(0.06, 0.18, s);
  const coolPoleW = sstep(62, 84, hDeg);
  const sunlitYellow = sstep(0.52, 0.74, l) * (1 - coolPoleW);

  const warmH = 66 + sstep(30, 68, hDeg) * 10 - sunlitYellow * 14;
  const warmS = Math.min(0.54, s * (0.86 + 0.18 * sunlitYellow) + 0.02 + 0.03 * sunlitYellow);
  const warmL = l + 0.045 * sstep(0.50, 0.78, l);

  const coolH = 128 + sstep(75, 145, hDeg) * 24;
  const coolS = Math.min(0.36, s * 0.86 + 0.02);
  const coolL = l - 0.045 * sstep(0.50, 0.18, l);

  const greenH = lerpAngle(warmH / 360, coolH / 360, coolPoleW);
  const greenS = warmS + (coolS - warmS) * coolPoleW;
  const greenL = warmL + (coolL - warmL) * coolPoleW;

  // Blend foliage toward the green poles, then apply gated pink tip accents
  let newH = lerpAngle(h, greenH, chromaMask * 0.92);
  let newS = s + (greenS - s) * chromaMask;
  let newL = l + (greenL - l) * chromaMask;

  if (pinkW > 0.001) {
    const pinkH = 350 / 360;
    const pinkS = Math.min(0.48, s * 0.82 + 0.03);
    const pinkL = Math.min(0.88, l + 0.04);
    newH = lerpAngle(newH, pinkH, pinkW);
    newS = newS + (pinkS - newS) * pinkW;
    newL = newL + (pinkL - newL) * pinkW;
  }

  // 3) Preserve dark value contrast & deepen cool ink-teal conifer shadows
  newL -= 0.045 * sstep(0.48, 0.16, newL);
  newL = Math.max(0.09, Math.min(0.94, newL));

  let [rr, gg, bb] = hslToRgb(newH, clamp01(newS), newL);
  const darkW = sstep(0.46, 0.14, newL);
  const coolAmt = darkW * 0.28;
  if (coolAmt > 0.001) {
    rr = Math.round(rr + (24 - rr) * coolAmt);
    gg = Math.round(gg + (58 - gg) * coolAmt);
    bb = Math.round(bb + (60 - bb) * coolAmt);
  }
  return [rr, gg, bb];
}

function transformSummerPixel(r, g, b, yNorm = 0.5) {
  let [h, s, l] = rgbToHsl(r, g, b);
  const hDeg = h * 360;
  const chromaMask = sstep(0.06, 0.18, s);

  // Sunlit upper canopy broadleaves vs backlit deep greens & conifer shadows
  const topSunMask = (1 - sstep(0.32, 0.72, yNorm)) * sstep(0.50, 0.72, l);
  const coolPoleW = sstep(64, 86, hDeg);

  // Warm pole: sunlit canopy tops shift toward warm translucent yellow-green (~72°..76°);
  // midtones stay lush true summer green (~88°..94°)
  const warmH = 92 - topSunMask * 20;
  const warmS = Math.min(0.52, s * (0.98 + 0.08 * topSunMask) + 0.03);
  const warmL = l + 0.08 * topSunMask - 0.04 * (1 - topSunMask) * sstep(0.62, 0.30, l);

  // Cool pole: deep greens & conifer shadows shift toward cyan-blue-green (130°..160°) & deepen
  const coolH = 128 + sstep(72, 145, hDeg) * 32;
  const coolS = Math.min(0.46, s * 1.05 + 0.03);
  const coolL = l - 0.10 * sstep(0.62, 0.20, l);

  // Keep only highest-chroma reddish berry spots; fold remaining orange/peach into lush olive-green
  const berryKeep = hDeg < 20 && s > 0.48 ? sstep(0.48, 0.66, s) : 0;
  const isOrange = chromaMask * (1 - sstep(18, 30, degDist(hDeg, 16))) * (1 - berryKeep);

  const greenH = lerpAngle(warmH / 360, coolH / 360, coolPoleW);
  const greenS = warmS + (coolS - warmS) * coolPoleW;
  const greenL = warmL + (coolL - warmL) * coolPoleW;

  let targetH = lerpAngle(greenH, 84 / 360, isOrange * 0.65);
  let targetS = greenS + (Math.min(0.46, s * 0.90 + 0.02) - greenS) * isOrange;
  let targetL = greenL + (l - 0.045 - greenL) * isOrange;

  let newH = lerpAngle(h, targetH, chromaMask * (1 - berryKeep * 0.85));
  let newS = s + (targetS - s) * chromaMask * (1 - berryKeep * 0.85);
  let newL = l + (targetL - l) * chromaMask * (1 - berryKeep * 0.85);

  // Curves: pull down bottom-left shadow curve & gently lift top highlights
  newL -= 0.05 * sstep(0.48, 0.14, newL);
  newL += 0.025 * sstep(0.66, 0.86, newL);
  newL = Math.max(0.07, Math.min(0.94, newL));

  let [rr, gg, bb] = hslToRgb(newH, clamp01(newS), newL);
  const darkW = sstep(0.44, 0.12, newL);
  const coolAmt = darkW * 0.28;
  if (coolAmt > 0.001) {
    rr = Math.round(rr + (20 - rr) * coolAmt);
    gg = Math.round(gg + (56 - gg) * coolAmt);
    bb = Math.round(bb + (58 - bb) * coolAmt);
  }
  return [rr, gg, bb];
}

function transformWinterPixel(r, g, b, isEvergreen = false) {
  let [h, s, l] = rgbToHsl(r, g, b);
  const hDeg = h * 360;

  const warmDist = Math.min(degDist(hDeg, 32), degDist(hDeg, 54));
  const warmW = sstep(0.06, 0.18, s) * (1 - sstep(22, 36, warmDist));
  const greenW = sstep(0.05, 0.16, s) * (1 - sstep(35, 58, degDist(hDeg, 120)));

  let newH = h;
  let newS = s;
  let newL = l;

  if (isEvergreen) {
    // Crisp moonlit ice-white / pale powder-blue on snow caps (e.g., S_Canopy)
    const snowMask = sstep(0.66, 0.78, l) * (1 - sstep(0.18, 0.30, s));
    if (snowMask > 0.001) {
      const iceH = 214 / 360;
      const iceS = Math.max(0.14, Math.min(0.24, s * 0.55 + 0.12));
      const iceL = Math.max(0.82, Math.min(0.95, l * 0.92 + 0.12));
      newH = lerpAngle(newH, iceH, snowMask * 0.92);
      newS = newS + (iceS - newS) * snowMask;
      newL = newL + (iceL - newL) * snowMask;
    }

    if (warmW > 0.001) {
      const frostH = 210 / 360;
      const frostS = Math.max(0.24, Math.min(0.34, s * 0.55 + 0.12));
      const frostL = clamp01(l * 0.92 + 0.06);
      const w = warmW * (1 - snowMask * 0.85);
      newH = lerpAngle(newH, frostH, w * 0.90);
      newS = newS + (frostS - newS) * w;
      newL = newL + (frostL - newL) * w;
    }

    if (greenW > 0.001) {
      const pineH = (174 + sstep(0.35, 0.65, l) * 14) / 360;
      const pineS = Math.max(0.30, Math.min(0.44, s * 0.78 + 0.16));
      const pineL = clamp01(l * 0.82 + 0.02);
      const w = greenW * (1 - warmW * 0.5) * (1 - snowMask * 0.85);
      newH = lerpAngle(newH, pineH, w * 0.92);
      newS = newS + (pineS - newS) * w;
      newL = newL + (pineL - newL) * w;
    }

    if (warmW <= 0.001 && greenW <= 0.001 && snowMask <= 0.001) {
      newH = lerpAngle(newH, 186 / 360, 0.82);
      newS = Math.max(0.26, Math.min(0.38, newS * 0.75 + 0.20));
      newL = clamp01(newL * 0.86 + 0.02);
    }
  } else {
    // Deciduous canopies: silver-periwinkle frost highlights + deep midnight slate-indigo cores
    if (warmW > 0.001) {
      const snowCapMask = sstep(0.40, 0.72, l);
      const mistH = (214 + snowCapMask * 4) / 360;
      const mistS = Math.max(0.12, Math.min(0.22, 0.22 - snowCapMask * 0.08));
      const mistL = clamp01(0.58 + snowCapMask * 0.28 + (l - 0.5) * 0.12);
      newH = lerpAngle(newH, mistH, warmW * 0.96);
      newS = newS + (mistS - newS) * warmW;
      newL = newL + (mistL - newL) * warmW;
    }

    if (greenW > 0.001) {
      const slateH = (212 + sstep(0.25, 0.65, l) * 6) / 360;
      const slateS = Math.max(0.16, Math.min(0.26, s * 0.52 + 0.10));
      const slateL = clamp01(l * 0.78 + 0.02);
      const w = greenW * (1 - warmW * 0.5);
      newH = lerpAngle(newH, slateH, w * 0.94);
      newS = newS + (slateS - newS) * w;
      newL = newL + (slateL - newL) * w;
    }

    // Deep shadow cores & neutral washes -> velvety midnight slate-indigo
    const coreW = Math.max(1 - Math.min(1, warmW + greenW), sstep(0.52, 0.20, l));
    if (coreW > 0.001) {
      const darkMask = sstep(0.54, 0.18, l);
      const coreH = (216 + darkMask * 4) / 360;
      const coreS = Math.max(0.18, Math.min(0.28, newS * 0.45 + 0.16));
      const coreL = darkMask > 0.15
        ? Math.max(0.13, Math.min(0.28, l * 0.76 + 0.03))
        : clamp01(l * 0.86 + 0.03);
      const w = coreW * 0.94;
      newH = lerpAngle(newH, coreH, w);
      newS = newS + (coreS - newS) * w;
      newL = newL + (coreL - newL) * w;
    }
  }

  newL = Math.max(0.13, Math.min(0.95, newL));

  let [rr, gg, bb] = hslToRgb(newH, clamp01(newS), newL);
  const darkW = sstep(0.48, 0.14, newL);
  const indigoAmt = darkW * 0.45;
  if (indigoAmt > 0.001) {
    const [sr, sg, sb] = isEvergreen ? [20, 48, 56] : [24, 38, 60];
    rr = Math.round(rr + (sr - rr) * indigoAmt);
    gg = Math.round(gg + (sg - gg) * indigoAmt);
    bb = Math.round(bb + (sb - bb) * indigoAmt);
  }

  // Subtle cool moonlit balance without crushing highlights
  rr = Math.round(Math.min(255, rr * 0.93));
  gg = Math.round(Math.min(255, gg * 0.97));
  bb = Math.round(Math.min(255, bb * 1.05));
  return [rr, gg, bb];
}

/**
 * Renders a canopy image along a 3-stage seasonal palette:
 * - 0.0: Spring (Spring.webp - tender yellow-green, pink blossoms, cyan-blue shadow lift)
 * - 0.5: Summer (Summer.webp - deep emerald & sunlit green, high-contrast shade)
 * - 1.0: Autumn (exact original Canopy_main_01..06 watercolor colors)
 */
export function tintCanopySeasonal(img, progress, maxW = 240) {
  const w = Math.min(img.naturalWidth || img.width, maxW);
  const h = Math.max(1, Math.round((w * (img.naturalHeight || img.height)) / Math.max(1, img.naturalWidth || img.width)));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const p = clamp01(progress);
  const doTint = p < 0.999;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = data[i + 3];
      if (a === 0) continue;

      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      const yNorm = y / Math.max(1, h - 1);
      const summerW = clamp01(1 - Math.abs(p - 0.5) * 2);

      if (doTint) {
        if (p <= 0.5) {
          const u = p * 2;
          const [sr, sg, sb] = transformSpringPixel(r, g, b, yNorm);
          if (u < 0.001) {
            r = sr; g = sg; b = sb;
          } else {
            const [mr, mg, mb] = transformSummerPixel(r, g, b, yNorm);
            r = Math.round(sr + (mr - sr) * u);
            g = Math.round(sg + (mg - sg) * u);
            b = Math.round(sb + (mb - sb) * u);
          }
        } else {
          const u = (p - 0.5) * 2;
          const [mr, mg, mb] = transformSummerPixel(r, g, b, yNorm);
          r = Math.round(mr + (r - mr) * u);
          g = Math.round(mg + (g - mg) * u);
          b = Math.round(mb + (b - mb) * u);
        }
      }

      // Summer watercolor clarity / pigment granulation + wet-edge crispness
      if (summerW > 0.05) {
        const grain = (smoothNoise2D(x * 0.28, y * 0.28, 313) - 0.5) * 14 * summerW;
        r = Math.max(0, Math.min(255, Math.round(r + grain)));
        g = Math.max(0, Math.min(255, Math.round(g + grain)));
        b = Math.max(0, Math.min(255, Math.round(b + grain)));
        if (a > 30 && a < 210) {
          const edgeBoost = Math.round((210 - a) * 0.06 * summerW);
          data[i + 3] = Math.min(255, a + edgeBoost);
        }
      }

      // Subtle dry-brush paper tooth along semi-transparent outer brush strokes
      if (a > 18 && a < 200) {
        const tooth = smoothNoise2D(x * 0.34, y * 0.34, 907);
        if (tooth > 0.62) {
          const edgeFactor = (200 - a) / 182;
          const toothAmt = ((tooth - 0.62) / 0.38) * edgeFactor;
          const blendPaper = toothAmt * 0.24;
          r = Math.round(r + (241 - r) * blendPaper);
          g = Math.round(g + (236 - g) * blendPaper);
          b = Math.round(b + (224 - b) * blendPaper);
          data[i + 3] = Math.max(0, Math.round(a * (1 - toothAmt * 0.16)));
        }
      }

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

export const tintCanopyToYellow = tintCanopySeasonal;

/**
 * Renders a winter frosted/snow-covered version of a canopy or grass sprite.
 */
export function tintCanopyWinter(img, maxW = 240, isEvergreen = false) {
  const w = Math.min(img.naturalWidth || img.width, maxW);
  const h = Math.max(1, Math.round((w * (img.naturalHeight || img.height)) / Math.max(1, img.naturalWidth || img.width)));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = data[i + 3];
      if (a === 0) continue;

      const [r, g, b] = transformWinterPixel(data[i], data[i + 1], data[i + 2], isEvergreen);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

/**
 * Renders a seasonal/winter graded version of ground_bg.png.
 * mode: 'spring' | 'summer' | 'winter' | 'autumn'
 */
export function tintGroundSeasonal(img, mode, maxW = 1024) {
  if (mode === 'autumn') return img;
  const w = Math.min(img.naturalWidth || img.width, maxW);
  const h = Math.max(1, Math.round((w * (img.naturalHeight || img.height)) / Math.max(1, img.naturalWidth || img.width)));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = data[i + 3];
      if (a === 0) continue;
      let [hVal, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
      const hDeg = hVal * 360;

      if (mode === 'spring') {
        // Lift slightly and shift warm patches gently toward fresh cool cyan-green airiness
        if (hDeg < 70 || hDeg > 330) {
          hVal = lerpAngle(hVal, 118 / 360, 0.42);
          s = Math.min(0.24, s * 0.72);
        } else {
          hVal = lerpAngle(hVal, 152 / 360, 0.35);
          s = Math.min(0.28, s * 0.92);
        }
        l = Math.min(0.92, l + 0.015);
      } else if (mode === 'summer') {
        // Clean moist cyan-grey / slate-blue mist ground (avoid all-green ground)
        const seBias = (x / Math.max(1, w) + y / Math.max(1, h)) * 0.5;
        const targetH = (168 + seBias * 24) / 360;
        if (hDeg < 65 || hDeg > 330) {
          hVal = lerpAngle(hVal, targetH, 0.72);
          s = Math.min(0.22, s * 0.68);
          l = clamp01(l * 0.98);
        } else {
          hVal = lerpAngle(hVal, targetH, 0.55 + seBias * 0.25);
          s = Math.min(0.26, s * 0.78);
          l = clamp01(l * 0.96);
        }
      } else if (mode === 'winter') {
        // Misty pale silver-periwinkle / cool slate-blue snowfield
        if (hDeg < 75 || hDeg > 325) {
          hVal = 214 / 360;
          s = Math.max(0.10, Math.min(0.18, s * 0.45 + 0.08));
          l = clamp01(l * 0.88 + 0.02);
        } else {
          hVal = lerpAngle(hVal, 214 / 360, 0.88);
          s = Math.max(0.12, Math.min(0.22, s * 0.62 + 0.08));
          l = clamp01(l * 0.86 + 0.01);
        }
      }

      let [rr, gg, bb] = hslToRgb(hVal, clamp01(s), clamp01(l));
      if (mode === 'summer') {
        const seBias = (x / Math.max(1, w) + y / Math.max(1, h)) * 0.5;
        rr = Math.max(0, Math.round(rr - (5 + seBias * 4)));
        gg = Math.min(255, Math.round(gg + (3 + seBias * 3)));
        bb = Math.min(255, Math.round(bb + (9 + seBias * 6)));
      } else if (mode === 'winter') {
        rr = Math.max(0, Math.round(rr - 5));
        gg = Math.min(255, Math.round(gg + 1));
        bb = Math.min(255, Math.round(bb + 11));
      }
      data[i] = rr;
      data[i + 1] = gg;
      data[i + 2] = bb;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

/**
 * Measures normalized transparent padding at top and bottom of an image
 * so vertically flipped sprites stay anchored at their visible bottom edge.
 */
function measureVerticalPad(img) {
  const sw = 64;
  const sh = Math.max(1, Math.round((sw * img.naturalHeight) / Math.max(1, img.naturalWidth)));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;

  let top = sh;
  let bot = -1;
  for (let y = 0; y < sh; y++) {
    const rowOff = y * sw * 4;
    for (let x = 0; x < sw; x++) {
      if (data[rowOff + x * 4 + 3] > 12) {
        if (y < top) top = y;
        if (y > bot) bot = y;
        break;
      }
    }
  }
  if (bot < top) return { topPadRatio: 0, botPadRatio: 0 };
  return {
    topPadRatio: top / sh,
    botPadRatio: (sh - 1 - bot) / sh
  };
}

/**
 * Samples a C-Canopy silhouette on a 64px-wide canvas to locate its apex
 * for Star placement and horizontal interior spans for scattered Light ornaments.
 */
function analyzeCanopyShape(img) {
  const sw = 64;
  const sh = Math.max(1, Math.round((sw * img.naturalHeight) / Math.max(1, img.naturalWidth)));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;

  let apexY = -1;
  let apexSumX = 0;
  let apexCount = 0;
  for (let y = 0; y < sh; y++) {
    const rowOff = y * sw * 4;
    for (let x = 0; x < sw; x++) {
      if (data[rowOff + x * 4 + 3] > 40) {
        if (apexY < 0) apexY = y;
        if (y <= apexY + 3) {
          apexSumX += x;
          apexCount++;
        }
      }
    }
    if (apexY >= 0 && y > apexY + 3) break;
  }

  const apexX = apexCount > 0 ? apexSumX / apexCount / sw : 0.5;
  const normApexY = apexY >= 0 ? apexY / sh : 0.02;

  const spans = [];
  const yStart = Math.floor(sh * 0.16);
  const yEnd = Math.floor(sh * 0.86);
  for (let y = yStart; y <= yEnd; y++) {
    const rowOff = y * sw * 4;
    let left = -1;
    let right = -1;
    for (let x = 0; x < sw; x++) {
      if (data[rowOff + x * 4 + 3] > 150) {
        if (left < 0) left = x;
        right = x;
      }
    }
    if (left >= 0 && right - left >= 6) {
      const spanW = right - left;
      const inset = spanW * 0.14;
      spans.push({
        vNorm: 1 - y / sh,
        left: (left + inset) / sw,
        right: (right - inset) / sw
      });
    }
  }

  return { apexX, apexY: normApexY, spans };
}

/**
 * Pre-bakes a discontinuous warm-paper watercolor reserve gap around a canopy
 * so overlapping canopies breathe naturally without looking like solid sticker borders.
 */
function createCanopyWhiteGap(img, seed = 0, maxW = 300) {
  const w = Math.min(img.naturalWidth || img.width, maxW);
  const h = Math.max(1, Math.round((w * (img.naturalHeight || img.height)) / Math.max(1, img.naturalWidth || img.width)));
  const pad = 0.07;
  const padX = Math.round(w * pad);
  const padY = Math.round(h * pad);
  const cw = w + padX * 2;
  const ch = h + padY * 2;

  const coreCanvas = document.createElement('canvas');
  coreCanvas.width = cw;
  coreCanvas.height = ch;
  const coreCtx = coreCanvas.getContext('2d');
  coreCtx.drawImage(img, padX, padY, w, h);
  const coreData = coreCtx.getImageData(0, 0, cw, ch).data;

  const dilateCanvas = document.createElement('canvas');
  dilateCanvas.width = cw;
  dilateCanvas.height = ch;
  const dCtx = dilateCanvas.getContext('2d');
  const rad = Math.max(3, w * 0.022);
  const biasX = -w * 0.010;
  const biasY = -h * 0.008;
  dCtx.globalAlpha = 0.55;
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    dCtx.drawImage(
      img,
      padX + biasX + Math.cos(a) * rad,
      padY + biasY + Math.sin(a) * rad,
      w,
      h
    );
  }
  const dilData = dCtx.getImageData(0, 0, cw, ch).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = cw;
  outCanvas.height = ch;
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(cw, ch);
  const outData = outImg.data;

  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const p4 = (y * cw + x) * 4;
      const dilA = dilData[p4 + 3] / 255;
      if (dilA <= 0.01) continue;
      const coreA = coreData[p4 + 3] / 255;
      const rim = clamp01(dilA * 1.35 - coreA * 0.45);
      if (rim <= 0.01) continue;

      const breakNoise = fbmNoise2D(x * 0.036, y * 0.036, seed * 43 + 11);
      const breakMask = sstep(0.36, 0.72, breakNoise);
      if (breakMask <= 0.01) continue;

      const toothMask = 0.58 + 0.42 * smoothNoise2D(x * 0.34, y * 0.34, seed * 43 + 17);
      const alpha = Math.round(clamp01(rim * breakMask * toothMask * 1.15) * 235);
      if (alpha <= 0) continue;

      outData[p4] = 241;
      outData[p4 + 1] = 236;
      outData[p4 + 2] = 224;
      outData[p4 + 3] = alpha;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return { canvas: outCanvas, pad };
}

/**
 * Pre-bakes a softened RGB-inverted sprite ('divideImg') and a warm paper cream
 * glaze ('glazeImg') so front trunks can use exact Divide (color-dodge) blending
 * without blowing out to harsh pure #ffffff.
 */
function createDivideTrunkSprites(img, seed = 0) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const divideCanvas = document.createElement('canvas');
  divideCanvas.width = w;
  divideCanvas.height = h;
  const dCtx = divideCanvas.getContext('2d');
  dCtx.drawImage(img, 0, 0, w, h);
  const dImg = dCtx.getImageData(0, 0, w, h);
  const dData = dImg.data;

  const glazeCanvas = document.createElement('canvas');
  glazeCanvas.width = w;
  glazeCanvas.height = h;
  const gCtx = glazeCanvas.getContext('2d');
  const gImg = gCtx.createImageData(w, h);
  const gData = gImg.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = dData[i + 3];
      if (a === 0) continue;

      dData[i] = Math.round((255 - dData[i]) * 0.88);
      dData[i + 1] = Math.round((255 - dData[i + 1]) * 0.86);
      dData[i + 2] = Math.round((255 - dData[i + 2]) * 0.82);

      const jitter = Math.round((smoothNoise2D(x * 0.16, y * 0.16, seed * 29 + 5) - 0.5) * 6);
      gData[i] = Math.max(232, Math.min(252, 244 + jitter));
      gData[i + 1] = Math.max(228, Math.min(249, 240 + jitter));
      gData[i + 2] = Math.max(218, Math.min(242, 230 + jitter));
      gData[i + 3] = a;
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  gCtx.putImageData(gImg, 0, 0);
  return { divideImg: divideCanvas, glazeImg: glazeCanvas };
}

/**
 * Generates irregular, soft-edged watercolor wash shadow sprites.
 */
export function createWatercolorShadowSprites(count = 6, w = 220, h = 110, baseRgb = [44, 58, 40]) {
  const sprites = [];
  for (let v = 0; v < count; v++) {
    const rng = mulberry32(8100 + v * 137);
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const lobeX = (rng() - 0.5) * 0.45;
    const lobeY = (rng() - 0.5) * 0.35;
    const tintR = baseRgb[0] + Math.round((rng() - 0.5) * 8);
    const tintG = baseRgb[1] + Math.round((rng() - 0.5) * 8);
    const tintB = baseRgb[2] + Math.round((rng() - 0.5) * 8);

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const data = img.data;

    for (let y = 0; y < h; y++) {
      const ny = (y / (h - 1)) * 2 - 1;
      for (let x = 0; x < w; x++) {
        const nx = (x / (w - 1)) * 2 - 1;
        const ang = Math.atan2(ny, nx);
        const rawDist = Math.hypot(nx, ny);
        const lobeDist = Math.hypot((nx - lobeX) * 1.25, (ny - lobeY) * 1.35);
        const baseDist = Math.min(rawDist, lobeDist * 0.92 + 0.10);

        const harmonic =
          0.13 * Math.cos(2 * ang + p1) +
          0.10 * Math.cos(3 * ang + p2) +
          0.07 * Math.cos(5 * ang + p3);
        const washNoise = (fbmNoise2D(x * 0.055, y * 0.065, v * 53 + 7) - 0.5) * 0.34;
        const warpedDist = baseDist / (0.78 + harmonic + washNoise);

        const edgeAlpha = sstep(1.0, 0.28, warpedDist);
        if (edgeAlpha <= 0.005) continue;

        const mottle = 0.72 + 0.38 * fbmNoise2D(x * 0.09 + 11, y * 0.09 - 4, v * 71 + 19);
        const wetRing = 1.0 + 0.16 * Math.exp(-Math.pow((warpedDist - 0.76) / 0.14, 2));
        const tooth = 0.80 + 0.25 * smoothNoise2D(x * 0.32, y * 0.32, v * 97 + 3);

        const alpha = Math.round(clamp01(edgeAlpha * mottle * wetRing * tooth) * 115);
        if (alpha <= 0) continue;

        const p4 = (y * w + x) * 4;
        data[p4] = tintR;
        data[p4 + 1] = tintG;
        data[p4 + 2] = tintB;
        data[p4 + 3] = alpha;
      }
    }

    ctx.putImageData(img, 0, 0);
    sprites.push(c);
  }
  return sprites;
}

/**
 * Generates a hand-painted translucent watercolor red plaid blanket sprite
 * with organic deckled edges, pigment granulation, wet-edge pooling, and soft plaid washes.
 */
export function createWatercolorBlanketSprite(w = 220, h = 156, warmNight = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const padX = 10;
  const padY = 10;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  const cornerR = 14;
  const seed = warmNight ? 419 : 317;

  // Base crimson/vermilion pigment
  const baseR = warmNight ? 214 : 196;
  const baseG = warmNight ? 66 : 64;
  const baseB = warmNight ? 64 : 66;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Signed distance to rounded rectangle in pixel space
      const lx = x - padX;
      const ly = y - padY;
      const qx = Math.max(0, Math.abs(lx - innerW * 0.5) - (innerW * 0.5 - cornerR));
      const qy = Math.max(0, Math.abs(ly - innerH * 0.5) - (innerH * 0.5 - cornerR));
      const distOut = Math.hypot(qx, qy) - cornerR;

      // Hand-painted organic edge wobble
      const edgeWobble = (fbmNoise2D(x * 0.055, y * 0.055, seed) - 0.5) * 4.5 +
        (smoothNoise2D(x * 0.22, y * 0.22, seed + 13) - 0.5) * 1.8;
      const d = distOut + edgeWobble;
      if (d > 2.2) continue;

      const edgeMask = sstep(2.2, -1.6, d);
      if (edgeMask <= 0.005) continue;

      // Watery lighter center + wet-edge pigment pooling along the outer border
      const nx = (lx / Math.max(1, innerW)) * 2 - 1;
      const ny = (ly / Math.max(1, innerH)) * 2 - 1;
      const radial = clamp01(Math.hypot(nx * 0.85, ny * 0.95));
      const wetEdge = Math.exp(-Math.pow((d + 3.2) / 3.2, 2)) * 0.22;
      const wash = fbmNoise2D(x * 0.038 + 5, y * 0.038 - 3, seed + 29);
      const gran = (smoothNoise2D(x * 0.34, y * 0.34, seed + 71) - 0.5) * 0.14;

      // Soft hand-painted plaid stripes
      const wx = lx + (fbmNoise2D(x * 0.04, y * 0.04, seed + 41) - 0.5) * 5;
      const wy = ly + (fbmNoise2D(x * 0.04, y * 0.04, seed + 59) - 0.5) * 5;
      const sxPhase = ((wx - 16) % 52 + 52) % 52;
      const syPhase = ((wy - 14) % 52 + 52) % 52;
      const stripeX = sstep(0, 3.5, sxPhase) * (1 - sstep(22, 25.5, sxPhase));
      const stripeY = sstep(0, 3.5, syPhase) * (1 - sstep(19, 22.5, syPhase));
      const plaidDark = stripeX * 0.16 + stripeY * 0.16 + stripeX * stripeY * 0.12;

      // Brighter watery center, richer pigment at edges and plaid intersections
      const lightLift = (1 - radial) * 0.14 + (wash - 0.5) * 0.16 + gran;
      const shade = 1 + lightLift - plaidDark - wetEdge * 0.75;

      let r = Math.round(clamp01((baseR / 255) * shade + lightLift * 0.08) * 255);
      let g = Math.round(clamp01((baseG / 255) * (shade * (1 - plaidDark * 0.45)) + lightLift * 0.06) * 255);
      let b = Math.round(clamp01((baseB / 255) * (shade * (1 - plaidDark * 0.35)) + lightLift * 0.06) * 255);

      // Subtle warm-paper tooth showing through
      const tooth = smoothNoise2D(x * 0.42, y * 0.42, seed + 83);
      const baseAlpha = 0.80 + 0.09 * wash + plaidDark * 0.18 + wetEdge * 0.25 - (tooth > 0.65 ? (tooth - 0.65) * 0.16 : 0);
      const alpha = Math.round(clamp01(edgeMask * baseAlpha) * 255);
      if (alpha <= 0) continue;

      const p4 = (y * w + x) * 4;
      data[p4] = r;
      data[p4 + 1] = g;
      data[p4 + 2] = b;
      data[p4 + 3] = alpha;
    }
  }

  ctx.putImageData(img, 0, 0);

  // Delicate hand-painted cream dashed border
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 242, 224, 0.46)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.roundRect(padX + 9, padY + 9, innerW - 18, innerH - 18, 9);
  ctx.stroke();
  ctx.restore();

  return c;
}

/**
 * Generates irregular watercolor cloud/wash alpha masks for canopy bloom regrowth.
 */
export function createWatercolorBloomMasks(count = 4, size = 160) {
  const masks = [];
  for (let v = 0; v < count; v++) {
    const rng = mulberry32(9400 + v * 193);
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;

    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
      const ny = (y / (size - 1)) * 2 - 1;
      for (let x = 0; x < size; x++) {
        const nx = (x / (size - 1)) * 2 - 1;
        const dist = Math.hypot(nx, ny);
        const ang = Math.atan2(ny, nx);

        const harmonic =
          0.11 * Math.cos(2 * ang + p1) +
          0.09 * Math.cos(3 * ang + p2) +
          0.06 * Math.cos(5 * ang + p3);
        const cloud = (fbmNoise2D(x * 0.055, y * 0.055, v * 61 + 23) - 0.5) * 0.40;
        const tooth = (smoothNoise2D(x * 0.28, y * 0.28, v * 89 + 31) - 0.5) * 0.14;

        const warped = dist / (0.72 + harmonic + cloud + tooth);
        const alpha = Math.round(sstep(0.98, 0.34, warped) * 255);
        if (alpha <= 0) continue;

        const p4 = (y * size + x) * 4;
        data[p4] = 255;
        data[p4 + 1] = 255;
        data[p4 + 2] = 255;
        data[p4 + 3] = alpha;
      }
    }

    ctx.putImageData(img, 0, 0);
    masks.push(c);
  }
  return masks;
}

// Retry transient network failures once before failing the whole scene.
async function loadImage(...args) {
  try {
    return await loadImageOnce(...args);
  } catch (err) {
    await new Promise((r) => setTimeout(r, 400));
    return loadImageOnce(...args);
  }
}

function loadImageOnce(
  filename,
  measurePad = false,
  bakeYellow = false,
  bakeDivide = false,
  bakeWhiteGap = false,
  seedIndex = 0,
  analyzeShape = false,
  glowColor = null,
  bakeWinter = false,
  winterEvergreen = false,
  winterMaxW = 240,
  glowRgb = null
) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      try {
        if (img.decode) await img.decode();
      } catch (_) {
        // Fallback if decode rejects after onload
      }
      const pad = measurePad ? measureVerticalPad(img) : { topPadRatio: 0, botPadRatio: 0 };
      let yellowSteps = null;
      if (bakeYellow) {
        yellowSteps = [];
        for (let k = 0; k <= 4; k++) {
          yellowSteps.push(tintCanopySeasonal(img, k / 4, 180));
        }
      }
      const winterImg = bakeWinter ? tintCanopyWinter(img, winterMaxW, winterEvergreen) : null;
      const divideSprites = bakeDivide ? createDivideTrunkSprites(img, seedIndex) : null;
      const whiteGap = bakeWhiteGap ? createCanopyWhiteGap(img, seedIndex, 200) : null;
      const shape = analyzeShape ? analyzeCanopyShape(img) : null;
      resolve({
        name: filename,
        img,
        w: img.naturalWidth,
        h: img.naturalHeight,
        topPadRatio: pad.topPadRatio,
        botPadRatio: pad.botPadRatio,
        yellowSteps,
        winterImg,
        divideImg: divideSprites ? divideSprites.divideImg : null,
        glazeImg: divideSprites ? divideSprites.glazeImg : null,
        whiteGap,
        shape,
        glowColor,
        glowRgb
      });
    };
    img.onerror = () => reject(new Error(`Failed to load asset: ${ASSET_BASE}/${filename}`));
    img.src = `${encodeURI(`${ASSET_BASE}/${filename}`)}?v=${ASSET_VER}`;
  });
}

export async function loadForestAssets() {
  const [
    groundBg,
    canopies,
    trunks,
    grasses,
    hearts,
    cCanopies,
    cTrunks,
    stars,
    lights
  ] = await Promise.all([
    loadImage(MANIFEST.groundBg, false, false, false, false, 0),
    Promise.all(MANIFEST.canopies.map((f, idx) => loadImage(f, true, true, false, true, idx + 1, false, null, true, false, 180))),
    Promise.all(MANIFEST.trunks.map((f, idx) => loadImage(f, true, false, true, false, idx + 1))),
    Promise.all(MANIFEST.grasses.map((f, idx) => loadImage(f, true, false, false, false, idx + 1, false, null, true, true, 120))),
    Promise.all(MANIFEST.hearts.map((f, idx) => loadImage(f, true, false, false, false, idx + 1))),
    Promise.all(MANIFEST.cCanopies.map((f, idx) => loadImage(f, true, false, false, true, idx + 101, true, null, true, true, 180))),
    Promise.all(MANIFEST.cTrunks.map((f, idx) => loadImage(f, true, false, false, false, idx + 101))),
    Promise.all(MANIFEST.stars.map((f, idx) => loadImage(f, false, false, false, false, idx + 201, false, STAR_GLOW_PALETTE.hex, false, false, 240, STAR_GLOW_PALETTE.rgb))),
    Promise.all(MANIFEST.lights.map((f, idx) => {
      const pal = LIGHT_GLOW_PALETTES[idx] || LIGHT_GLOW_PALETTES[3];
      return loadImage(f, false, false, false, false, idx + 301, false, pal.hex, false, false, 240, pal.rgb);
    }))
  ]);

  groundBg.springImg = tintGroundSeasonal(groundBg.img, 'spring', 640);
  groundBg.summerImg = tintGroundSeasonal(groundBg.img, 'summer', 640);
  groundBg.winterImg = tintGroundSeasonal(groundBg.img, 'winter', 640);

  const shadows = createWatercolorShadowSprites(6, 220, 110, [44, 58, 40]);
  const winterShadows = createWatercolorShadowSprites(6, 220, 110, [26, 44, 74]);
  const bloomMasks = createWatercolorBloomMasks(4, 160);
  const blanketImg = createWatercolorBlanketSprite(220, 156, false);
  const blanketNightImg = createWatercolorBlanketSprite(220, 156, true);

  return {
    groundBg,
    canopies,
    trunks,
    grasses,
    hearts,
    cCanopies,
    cTrunks,
    stars,
    lights,
    shadows,
    winterShadows,
    bloomMasks,
    blanketImg,
    blanketNightImg
  };
}

/**
 * Draws an asset anchored strictly at its bottom-center (drawW / 2, drawH),
 * supporting optional horizontal/vertical flips and optional pre-tinted sourceOverride.
 */
export function drawBottomCenter(ctx, asset, x, y, drawW, drawH, flipX = false, flipY = false, sourceOverride = null) {
  const src = sourceOverride || asset.img;
  if (!flipX && !flipY) {
    ctx.drawImage(src, x - drawW * 0.5, y - drawH, drawW, drawH);
    return;
  }
  const adjY = flipY ? y + drawH * ((asset.topPadRatio || 0) - (asset.botPadRatio || 0)) : y;
  ctx.save();
  ctx.translate(x, adjY - drawH * 0.5);
  ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  ctx.drawImage(src, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
  ctx.restore();
}

/**
 * Generates seamless 256x256 cold-press watercolor paper grain tiles
 * for full-canvas overlay + multiply compositing.
 */
export function createWatercolorPaperTiles(size = 256) {
  const rng = mulberry32(20261209);

  // Periodic multi-octave value noise heightfield
  const octaves = [
    { grid: 16, weight: 0.34 },
    { grid: 32, weight: 0.28 },
    { grid: 64, weight: 0.24 },
    { grid: 128, weight: 0.14 }
  ];

  const height = new Float32Array(size * size);
  for (const { grid, weight } of octaves) {
    const lattice = new Float32Array(grid * grid);
    for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
    const step = size / grid;

    for (let y = 0; y < size; y++) {
      const gy = y / step;
      const y0 = Math.floor(gy) % grid;
      const y1 = (y0 + 1) % grid;
      const ty = gy - Math.floor(gy);
      const sy = ty * ty * (3 - 2 * ty);

      for (let x = 0; x < size; x++) {
        const gx = x / step;
        const x0 = Math.floor(gx) % grid;
        const x1 = (x0 + 1) % grid;
        const tx = gx - Math.floor(gx);
        const sx = tx * tx * (3 - 2 * tx);

        const n00 = lattice[y0 * grid + x0];
        const n10 = lattice[y0 * grid + x1];
        const n01 = lattice[y1 * grid + x0];
        const n11 = lattice[y1 * grid + x1];

        const nx0 = n00 + (n10 - n00) * sx;
        const nx1 = n01 + (n11 - n01) * sx;
        height[y * size + x] += (nx0 + (nx1 - nx0) * sy) * weight;
      }
    }
  }

  const overlayTile = document.createElement('canvas');
  overlayTile.width = size;
  overlayTile.height = size;
  const oCtx = overlayTile.getContext('2d');
  const oImg = oCtx.createImageData(size, size);
  const oData = oImg.data;

  const multiplyTile = document.createElement('canvas');
  multiplyTile.width = size;
  multiplyTile.height = size;
  const mCtx = multiplyTile.getContext('2d');
  const mImg = mCtx.createImageData(size, size);
  const mData = mImg.data;

  for (let y = 0; y < size; y++) {
    const py = (y - 1 + size) % size;
    for (let x = 0; x < size; x++) {
      const px = (x - 1 + size) % size;
      const idx = y * size + x;
      const h = height[idx];
      const hPrev = height[py * size + px];
      const slope = h - hPrev; // Top-left directional tooth emboss
      const micro = (rng() - 0.5) * 0.16;

      // Overlay tile: neutral 128 base modulated by paper tooth
      const oVal = Math.max(0, Math.min(255, Math.round(128 + slope * 210 + (h - 0.5) * 58 + micro * 42)));
      const p4 = idx * 4;
      oData[p4] = oVal;
      oData[p4 + 1] = Math.max(0, oVal - 1);
      oData[p4 + 2] = Math.max(0, oVal - 3);
      oData[p4 + 3] = 255;

      // Multiply tile: bright white ridges, warm-taupe paper valleys
      const valley = Math.max(0, 0.58 - h) * 1.45;
      const speck = rng() < 0.04 ? (1 - rng()) * 14 : 0;
      const mBase = Math.max(222, Math.min(255, Math.round(255 - valley * 34 - speck)));
      mData[p4] = mBase;
      mData[p4 + 1] = Math.max(218, mBase - 2);
      mData[p4 + 2] = Math.max(210, mBase - 6);
      mData[p4 + 3] = 255;
    }
  }

  oCtx.putImageData(oImg, 0, 0);
  mCtx.putImageData(mImg, 0, 0);

  // Delicate wrapped cotton fibers on the overlay tile
  oCtx.lineCap = 'round';
  for (let i = 0; i < 95; i++) {
    const fx = rng() * size;
    const fy = rng() * size;
    const ang = rng() * Math.PI * 2;
    const len = 5 + rng() * 14;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    const light = rng() > 0.45;
    oCtx.strokeStyle = light ? 'rgba(255, 250, 240, 0.16)' : 'rgba(92, 82, 70, 0.14)';
    oCtx.lineWidth = 0.55 + rng() * 0.55;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        oCtx.beginPath();
        oCtx.moveTo(fx + ox, fy + oy);
        oCtx.lineTo(fx + ox + dx, fy + oy + dy);
        oCtx.stroke();
      }
    }
  }

  return { overlayTile, multiplyTile };
}

/**
 * Generates an organic half-resolution watercolor deckle-edge alpha mask
 * for ground_bg.png so outer tree canopies can protrude naturally into
 * the surrounding warm card paper.
 */
export function createWatercolorEdgeMask(width, height, insets, seed = 42) {
  const mw = Math.max(2, Math.round(width * 0.5));
  const mh = Math.max(2, Math.round(height * 0.5));
  const inL = (insets.left || 0) * 0.5;
  const inR = (insets.right || 0) * 0.5;
  const inT = (insets.top || 0) * 0.5;
  const inB = (insets.bottom || 0) * 0.5;

  const c = document.createElement('canvas');
  c.width = mw;
  c.height = mh;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(mw, mh);
  const data = img.data;

  const rightEdge = mw - 1 - inR;
  const bottomEdge = mh - 1 - inB;
  const cornerR = 12;

  for (let y = 0; y < mh; y++) {
    if (y < 3 || y > mh - 4) continue;
    const dT = y - inT;
    const dB = bottomEdge - y;

    for (let x = 0; x < mw; x++) {
      if (x < 3 || x > mw - 4) continue;
      const dL = x - inL;
      const dR = rightEdge - x;

      let dMin = Math.min(dL, dR, dT, dB);
      // Gentle corner rounding where two inset edges meet
      const cx = Math.min(dL, dR);
      const cy = Math.min(dT, dB);
      if (cx < cornerR && cy < cornerR) {
        const dx = cornerR - cx;
        const dy = cornerR - cy;
        dMin = Math.min(dMin, cornerR - Math.hypot(dx, dy));
      }

      if (dMin < -20) continue;

      let alpha;
      if (dMin > 20) {
        alpha = 255;
      } else {
        const fbm = (fbmNoise2D(x * 0.024, y * 0.024, seed) - 0.5) * 22;
        const swell = (smoothNoise2D(x * 0.08, y * 0.08, seed + 19) - 0.5) * 9;
        const warpedD = dMin + fbm + swell;
        let a = sstep(-7, 8, warpedD);
        if (a <= 0.004) continue;
        if (a < 0.995) {
          const tooth = 0.62 + 0.38 * smoothNoise2D(x * 0.38, y * 0.38, seed + 53);
          a = clamp01(a * tooth + (a > 0.4 ? 0.08 : 0));
        }
        alpha = Math.round(a * 255);
      }

      if (alpha <= 0) continue;
      const p4 = (y * mw + x) * 4;
      data[p4] = 255;
      data[p4 + 1] = 255;
      data[p4 + 2] = 255;
      data[p4 + 3] = alpha;
    }
  }

  ctx.putImageData(img, 0, 0);
  return c;
}
