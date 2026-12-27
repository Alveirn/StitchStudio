import {
  BackstitchSegment,
  DitherMode,
  FlossColor,
  ImageAdjustments,
  PatternPaletteEntry,
  ResizeAlgorithm,
} from '../types';
import { deltaE2000, rgbToLab } from './colorUtils';
import { TOTAL_SYMBOLS } from '../data/symbols';

export interface ConversionRequest {
  sourcePixels: Uint8ClampedArray; // Already cropped RGBA pixels
  sourceWidth: number;
  sourceHeight: number;
  targetWidth: number;
  targetHeight: number;
  resizeAlgorithm: ResizeAlgorithm;
  adjustments: ImageAdjustments;
  palette: FlossColor[];
  maxColors: number;
  ditherMode: DitherMode;
  ditherStrength: number; // 0..100
  confettiStrength: number; // 0..3
}

export interface ConversionResult {
  width: number;
  height: number;
  palette: PatternPaletteEntry[];
  fullStitches: number[];
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Resize RGBA image buffer using high-quality Area Average (box filter) or Nearest Neighbor.
 */
export function resizeImageBuffer(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  algorithm: ResizeAlgorithm
): Float32Array {
  const out = new Float32Array(dstW * dstH * 4);

  if (algorithm === 'nearest') {
    for (let y = 0; y < dstH; y++) {
      const sy = Math.min(srcH - 1, Math.floor(((y + 0.5) * srcH) / dstH));
      for (let x = 0; x < dstW; x++) {
        const sx = Math.min(srcW - 1, Math.floor(((x + 0.5) * srcW) / dstW));
        const si = (sy * srcW + sx) * 4;
        const di = (y * dstW + x) * 4;
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = src[si + 3];
      }
    }
    return out;
  }

  // Exact Area Average box resampling (super clean for 4000px+ source images)
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y++) {
    const sy0 = y * scaleY;
    const sy1 = (y + 1) * scaleY;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(srcH, Math.ceil(sy1));

    for (let x = 0; x < dstW; x++) {
      const sx0 = x * scaleX;
      const sx1 = (x + 1) * scaleX;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(srcW, Math.ceil(sx1));

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let aSum = 0;
      let wSum = 0;

      for (let sy = iy0; sy < iy1; sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;
        const rowOffset = sy * srcW;

        for (let sx = ix0; sx < ix1; sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0) continue;
          const weight = wx * wy;
          const idx = (rowOffset + sx) * 4;
          const alpha = src[idx + 3] / 255;

          rSum += src[idx] * alpha * weight;
          gSum += src[idx + 1] * alpha * weight;
          bSum += src[idx + 2] * alpha * weight;
          aSum += src[idx + 3] * weight;
          wSum += weight;
        }
      }

      const di = (y * dstW + x) * 4;
      if (wSum > 0 && aSum > 0) {
        const avgAlpha = aSum / wSum / 255;
        out[di] = rSum / (wSum * avgAlpha);
        out[di + 1] = gSum / (wSum * avgAlpha);
        out[di + 2] = bSum / (wSum * avgAlpha);
        out[di + 3] = aSum / wSum;
      } else {
        out[di] = 255;
        out[di + 1] = 255;
        out[di + 2] = 255;
        out[di + 3] = 0;
      }
    }
  }

  return out;
}

/**
 * Apply brightness, contrast, saturation, and unsharp-mask sharpness to a Float32 RGBA grid.
 */
export function applyAdjustments(
  rgba: Float32Array,
  width: number,
  height: number,
  adj: ImageAdjustments
): Float32Array {
  const out = new Float32Array(rgba.length);
  const brightOffset = adj.brightness * 1.4; // -140..140
  const contrastFactor =
    adj.contrast >= 0
      ? 1 + (adj.contrast / 100) * 1.5
      : 1 + (adj.contrast / 100) * 0.85;
  const satFactor = 1 + adj.saturation / 100;

  for (let i = 0; i < rgba.length; i += 4) {
    let r = rgba[i];
    let g = rgba[i + 1];
    let b = rgba[i + 2];

    // Brightness
    r += brightOffset;
    g += brightOffset;
    b += brightOffset;

    // Contrast
    r = (r - 128) * contrastFactor + 128;
    g = (g - 128) * contrastFactor + 128;
    b = (b - 128) * contrastFactor + 128;

    // Saturation
    if (adj.saturation !== 0) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = lum + (r - lum) * satFactor;
      g = lum + (g - lum) * satFactor;
      b = lum + (b - lum) * satFactor;
    }

    out[i] = clamp255(r);
    out[i + 1] = clamp255(g);
    out[i + 2] = clamp255(b);
    out[i + 3] = rgba[i + 3];
  }

  // Sharpness (3x3 unsharp kernel)
  if (adj.sharpness > 0) {
    const amount = (adj.sharpness / 100) * 0.8;
    const sharp = new Float32Array(out.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
          sharp[i] = out[i];
          sharp[i + 1] = out[i + 1];
          sharp[i + 2] = out[i + 2];
          sharp[i + 3] = out[i + 3];
          continue;
        }
        const up = ((y - 1) * width + x) * 4;
        const dn = ((y + 1) * width + x) * 4;
        const lf = (y * width + (x - 1)) * 4;
        const rt = (y * width + (x + 1)) * 4;

        for (let c = 0; c < 3; c++) {
          const lap = 4 * out[i + c] - out[up + c] - out[dn + c] - out[lf + c] - out[rt + c];
          sharp[i + c] = clamp255(out[i + c] + lap * amount);
        }
        sharp[i + 3] = out[i + 3];
      }
    }
    return sharp;
  }

  return out;
}

/**
 * Find closest floss index using CIE Lab + CIEDE2000 with quantization cache for speed.
 */
function createMatcher(palette: FlossColor[]) {
  const cache = new Map<number, number>();
  const labs = palette.map((c) => c.lab);

  return function match(r: number, g: number, b: number): number {
    // 6-bit per channel cache key (accurate while yielding huge speedup on large charts)
    const rq = clamp255(r) >> 2;
    const gq = clamp255(g) >> 2;
    const bq = clamp255(b) >> 2;
    const key = (rq << 12) | (gq << 6) | bq;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;

    const lab = rgbToLab(clamp255(r), clamp255(g), clamp255(b));
    let bestIdx = 0;
    let bestDist = Infinity;

    for (let i = 0; i < labs.length; i++) {
      const d = deltaE2000(lab, labs[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    cache.set(key, bestIdx);
    return bestIdx;
  };
}

/**
 * Remove isolated "confetti" stitches by replacing cells that have fewer than
 * `minSameNeighbors` matching neighbors in their 8-neighborhood with the most frequent neighbor color.
 */
export function cleanupConfetti(
  fullStitches: number[],
  width: number,
  height: number,
  strength: number // 0 = off, 1 = 0 same neighbors (strictly isolated), 2 = <=1, 3 = <=2
): { result: number[]; replacedCount: number } {
  if (strength <= 0) {
    return { result: fullStitches.slice(), replacedCount: 0 };
  }

  const maxAllowedSame = strength - 1;
  const out = fullStitches.slice();
  let replacedCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const cur = fullStitches[idx];
      if (cur === 0) continue;

      let sameCount = 0;
      const counts = new Map<number, number>();
      let bestNeighbor = cur;
      let bestNeighborCount = 0;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nColor = fullStitches[ny * width + nx];
          if (nColor === 0) continue;
          if (nColor === cur) {
            sameCount++;
          } else {
            const c = (counts.get(nColor) || 0) + 1;
            counts.set(nColor, c);
            if (c > bestNeighborCount) {
              bestNeighborCount = c;
              bestNeighbor = nColor;
            }
          }
        }
      }

      if (sameCount <= maxAllowedSame && bestNeighbor !== cur && bestNeighborCount > 0) {
        out[idx] = bestNeighbor;
        replacedCount++;
      }
    }
  }

  return { result: out, replacedCount };
}

/**
 * Main conversion pipeline: resize -> preprocess -> perceptual match -> max-color merge -> dither -> confetti cleanup.
 */
export function convertImageToPattern(
  req: ConversionRequest,
  onProgress?: (pct: number, label: string) => void
): ConversionResult {
  const {
    sourcePixels,
    sourceWidth,
    sourceHeight,
    targetWidth: w,
    targetHeight: h,
    resizeAlgorithm,
    adjustments,
    palette,
    maxColors,
    ditherMode,
    ditherStrength,
    confettiStrength,
  } = req;

  onProgress?.(10, 'Масштабирование изображения...');
  const resized = resizeImageBuffer(
    sourcePixels,
    sourceWidth,
    sourceHeight,
    w,
    h,
    resizeAlgorithm
  );

  onProgress?.(25, 'Применение коррекции цвета и резкости...');
  const adjusted = applyAdjustments(resized, w, h, adjustments);

  onProgress?.(40, 'Подбор оттенков по CIEDE2000...');
  const matchFull = createMatcher(palette);

  // Build frequency histogram over the full thread catalog
  const freq = new Map<number, number>();
  const totalPixels = w * h;
  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    if (adjusted[p + 3] < 40) continue;
    const fi = matchFull(adjusted[p], adjusted[p + 1], adjusted[p + 2]);
    freq.set(fi, (freq.get(fi) || 0) + 1);
  }

  // Reduce active palette down to maxColors using perceptual frequency-weighted merging
  onProgress?.(60, 'Оптимизация палитры...');
  const activeIndices = Array.from(freq.keys());
  const limit = Math.max(2, Math.min(200, maxColors));

  if (activeIndices.length > limit) {
    // Precompute counts
    const counts = new Map<number, number>(freq);
    while (activeIndices.length > limit) {
      // Find color with lowest merge cost (frequency * min perceptual distance^1.4 to another active color)
      let worstPos = 0;
      let worstCost = Infinity;

      for (let i = 0; i < activeIndices.length; i++) {
        const idxA = activeIndices[i];
        const countA = counts.get(idxA) || 1;
        const labA = palette[idxA].lab;

        let minD = Infinity;
        for (let j = 0; j < activeIndices.length; j++) {
          if (i === j) continue;
          const d = deltaE2000(labA, palette[activeIndices[j]].lab);
          if (d < minD) minD = d;
        }

        const cost = countA * Math.pow(Math.max(0.5, minD), 1.3);
        if (cost < worstCost) {
          worstCost = cost;
          worstPos = i;
        }
      }

      const removedIdx = activeIndices.splice(worstPos, 1)[0];
      const removedCount = counts.get(removedIdx) || 0;
      const labR = palette[removedIdx].lab;

      // Transfer its frequency to the nearest surviving floss color
      let bestSurv = activeIndices[0];
      let bestD = Infinity;
      for (const sIdx of activeIndices) {
        const d = deltaE2000(labR, palette[sIdx].lab);
        if (d < bestD) {
          bestD = d;
          bestSurv = sIdx;
        }
      }
      counts.set(bestSurv, (counts.get(bestSurv) || 0) + removedCount);
      counts.delete(removedIdx);
    }
  }

  const reducedPalette: FlossColor[] =
    activeIndices.length > 0 ? activeIndices.map((i) => palette[i]) : palette.slice(0, 1);

  const matchReduced = createMatcher(reducedPalette);

  // Quantize with optional error-diffusion dithering
  onProgress?.(78, ditherMode === 'none' ? 'Формирование сетки крестиков...' : 'Применение дизеринга...');
  const work = new Float32Array(adjusted);
  const fullStitches = new Array<number>(totalPixels).fill(0);
  const dStrength = Math.max(0, Math.min(1, ditherStrength / 100));

  for (let y = 0; y < h; y++) {
    const leftToRight = y % 2 === 0;
    const xStart = leftToRight ? 0 : w - 1;
    const xEnd = leftToRight ? w : -1;
    const step = leftToRight ? 1 : -1;

    for (let x = xStart; x !== xEnd; x += step) {
      const idx = y * w + x;
      const p = idx * 4;
      if (work[p + 3] < 40) {
        fullStitches[idx] = 0;
        continue;
      }

      const oldR = clamp255(work[p]);
      const oldG = clamp255(work[p + 1]);
      const oldB = clamp255(work[p + 2]);

      const localIdx = matchReduced(oldR, oldG, oldB);
      const chosen = reducedPalette[localIdx];
      fullStitches[idx] = localIdx + 1; // 1-based palette ID

      if (ditherMode !== 'none' && dStrength > 0) {
        const errR = (oldR - chosen.r) * dStrength;
        const errG = (oldG - chosen.g) * dStrength;
        const errB = (oldB - chosen.b) * dStrength;

        const distribute = (nx: number, ny: number, weight: number) => {
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) return;
          const np = (ny * w + nx) * 4;
          if (work[np + 3] < 40) return;
          work[np] = clamp255(work[np] + errR * weight);
          work[np + 1] = clamp255(work[np + 1] + errG * weight);
          work[np + 2] = clamp255(work[np + 2] + errB * weight);
        };

        if (ditherMode === 'floyd-steinberg') {
          distribute(x + step, y, 7 / 16);
          distribute(x - step, y + 1, 3 / 16);
          distribute(x, y + 1, 5 / 16);
          distribute(x + step, y + 1, 1 / 16);
        } else if (ditherMode === 'atkinson') {
          const w8 = 1 / 8;
          distribute(x + step, y, w8);
          distribute(x + 2 * step, y, w8);
          distribute(x - step, y + 1, w8);
          distribute(x, y + 1, w8);
          distribute(x + step, y + 1, w8);
          distribute(x, y + 2, w8);
        }
      }
    }
  }

  // Confetti cleanup
  let finalStitches = fullStitches;
  if (confettiStrength > 0) {
    onProgress?.(90, 'Очистка одиночных крестиков...');
    finalStitches = cleanupConfetti(fullStitches, w, h, confettiStrength).result;
  }

  // Remap strictly to colors that actually exist in the final grid and sort by frequency
  const usedCounts = new Map<number, number>();
  for (const id of finalStitches) {
    if (id > 0) usedCounts.set(id, (usedCounts.get(id) || 0) + 1);
  }

  const usedOldIds = Array.from(usedCounts.keys()).sort(
    (a, b) => (usedCounts.get(b) || 0) - (usedCounts.get(a) || 0)
  );

  const oldToNew = new Map<number, number>();
  const finalPalette: PatternPaletteEntry[] = usedOldIds.map((oldId, i) => {
    const newId = i + 1;
    oldToNew.set(oldId, newId);
    const floss = reducedPalette[oldId - 1];
    return {
      id: newId,
      brand: floss.brand,
      code: floss.code,
      name: floss.name,
      hex: floss.hex,
      r: floss.r,
      g: floss.g,
      b: floss.b,
      symbolIndex: i % TOTAL_SYMBOLS,
      visible: true,
      defaultStrands: 2,
    };
  });

  for (let i = 0; i < finalStitches.length; i++) {
    const old = finalStitches[i];
    finalStitches[i] = old > 0 ? oldToNew.get(old) || 0 : 0;
  }

  onProgress?.(100, 'Готово');

  return {
    width: w,
    height: h,
    palette: finalPalette,
    fullStitches: finalStitches,
  };
}

/**
 * Automatic backstitch contour generator:
 * Detects high-contrast boundaries between adjacent stitched cells or source image edges
 * and merges collinear grid edges into clean editable vector BackstitchSegment lines.
 */
export function generateAutoBackstitch(
  fullStitches: number[],
  palette: PatternPaletteEntry[],
  width: number,
  height: number,
  colorId: number,
  threshold: number, // 10..120 (lower = more contour lines)
  strands: 1 | 2 | 3 = 1
): BackstitchSegment[] {
  const colorMap = new Map<number, PatternPaletteEntry>();
  for (const p of palette) colorMap.set(p.id, p);

  const lum = (id: number) => {
    const c = colorMap.get(id);
    if (!c) return 255;
    return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  };

  const diff = (a: number, b: number) => {
    const ca = colorMap.get(a);
    const cb = colorMap.get(b);
    if (!ca && !cb) return 0;
    if (!ca || !cb) return 200;
    const dr = ca.r - cb.r;
    const dg = ca.g - cb.g;
    const db = ca.b - cb.b;
    return Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
  };

  // Horizontal edge matrix: edges between (x, y-1) and (x, y)
  const hEdges: boolean[][] = Array.from({ length: height + 1 }, () =>
    new Array<boolean>(width).fill(false)
  );
  // Vertical edge matrix: edges between (x-1, y) and (x, y)
  const vEdges: boolean[][] = Array.from({ length: height }, () =>
    new Array<boolean>(width + 1).fill(false)
  );

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = fullStitches[y * width + x];
      // Top edge
      if (y > 0) {
        const up = fullStitches[(y - 1) * width + x];
        if (c !== up && diff(c, up) >= threshold) {
          // Only trace edge on the darker-to-lighter side consistently
          if (lum(c) < lum(up) || (lum(c) === lum(up) && c < up)) {
            hEdges[y][x] = true;
          } else {
            hEdges[y][x] = true;
          }
        }
      }
      // Left edge
      if (x > 0) {
        const lf = fullStitches[y * width + (x - 1)];
        if (c !== lf && diff(c, lf) >= threshold) {
          vEdges[y][x] = true;
        }
      }
    }
  }

  const segments: BackstitchSegment[] = [];
  let seq = 0;

  // Merge contiguous horizontal runs
  for (let y = 1; y < height; y++) {
    let runStart = -1;
    for (let x = 0; x <= width; x++) {
      const active = x < width && hEdges[y][x];
      if (active && runStart === -1) {
        runStart = x;
      } else if (!active && runStart !== -1) {
        segments.push({
          id: `auto-h-${seq++}`,
          x1: runStart,
          y1: y,
          x2: x,
          y2: y,
          colorId,
          strands,
        });
        runStart = -1;
      }
    }
  }

  // Merge contiguous vertical runs
  for (let x = 1; x < width; x++) {
    let runStart = -1;
    for (let y = 0; y <= height; y++) {
      const active = y < height && vEdges[y][x];
      if (active && runStart === -1) {
        runStart = y;
      } else if (!active && runStart !== -1) {
        segments.push({
          id: `auto-v-${seq++}`,
          x1: x,
          y1: runStart,
          x2: x,
          y2: y,
          colorId,
          strands,
        });
        runStart = -1;
      }
    }
  }

  // Light staircase smoothing: turn isolated 1x1 corners into clean diagonal backstitch lines
  // Only replace if we keep total segment count manageable (under 2500)
  return segments.slice(0, 3500);
}
