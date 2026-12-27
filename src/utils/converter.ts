import {
  BackstitchSegment,
  ConversionMode,
  DitherMode,
  FlossColor,
  FrenchKnot,
  ImageAdjustments,
  PatternPaletteEntry,
  ResizeAlgorithm,
} from '../types';
import { deltaE2000, labToRgb, rgbToLab } from './colorUtils';
import { TOTAL_SYMBOLS } from '../data/symbols';

export interface ConversionRequest {
  sourcePixels: Uint8ClampedArray; // Already cropped RGBA pixels
  sourceWidth: number;
  sourceHeight: number;
  targetWidth: number;
  targetHeight: number;
  mode: ConversionMode;
  resizeAlgorithm: ResizeAlgorithm;
  adjustments: ImageAdjustments;
  palette: FlossColor[];
  maxColors: number;
  dedupeFloss: boolean;
  bilateralStrength: number; // 0..100
  ditherMode: DitherMode;
  ditherStrength: number; // 0..100
  confettiStrength: number; // 0..5 (max connected component size to absorb)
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
 * Single exact Area Average box resampling pass.
 */
function areaAveragePass(
  src: Float32Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Float32Array {
  const out = new Float32Array(dstW * dstH * 4);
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
 * Smart step-down resampling: progressively halves dimensions using box averaging
 * before the final pass to preserve clean neutral hues and crisp thin silhouettes.
 */
export function resizeImageBuffer(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  algorithm: ResizeAlgorithm
): Float32Array {
  if (algorithm === 'nearest') {
    const out = new Float32Array(dstW * dstH * 4);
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

  let curBuf: Float32Array | Uint8ClampedArray = src;
  let curW = srcW;
  let curH = srcH;

  // Step-down halving for high-res photos (avoids single-pass aliasing & mush)
  while (curW > dstW * 2.2 && curH > dstH * 2.2) {
    const nextW = Math.max(dstW * 2, Math.floor(curW / 2));
    const nextH = Math.max(dstH * 2, Math.floor(curH / 2));
    curBuf = areaAveragePass(curBuf, curW, curH, nextW, nextH);
    curW = nextW;
    curH = nextH;
  }

  return areaAveragePass(curBuf, curW, curH, dstW, dstH);
}

/**
 * Apply brightness, contrast, saturation, gamma, and optional unsharp-mask sharpness.
 */
export function applyAdjustments(
  rgba: Float32Array,
  width: number,
  height: number,
  adj: ImageAdjustments
): Float32Array {
  const out = new Float32Array(rgba.length);
  const brightOffset = adj.brightness * 1.15;
  const contrastFactor =
    adj.contrast >= 0
      ? 1 + (adj.contrast / 100) * 1.35
      : 1 + (adj.contrast / 100) * 0.85;
  const satFactor = 1 + adj.saturation / 100;
  const invGamma = adj.gamma && adj.gamma > 0.1 ? 1 / adj.gamma : 1;

  for (let i = 0; i < rgba.length; i += 4) {
    let r = rgba[i];
    let g = rgba[i + 1];
    let b = rgba[i + 2];

    // Gamma correction
    if (Math.abs(invGamma - 1) > 0.005) {
      r = Math.pow(clamp255(r) / 255, invGamma) * 255;
      g = Math.pow(clamp255(g) / 255, invGamma) * 255;
      b = Math.pow(clamp255(b) / 255, invGamma) * 255;
    }

    // Brightness
    r += brightOffset;
    g += brightOffset;
    b += brightOffset;

    // Contrast
    r = (r - 128) * contrastFactor + 128;
    g = (g - 128) * contrastFactor + 128;
    b = (b - 128) * contrastFactor + 128;

    // Saturation (using Rec.709 perceptual luma coefficients)
    if (adj.saturation !== 0) {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = lum + (r - lum) * satFactor;
      g = lum + (g - lum) * satFactor;
      b = lum + (b - lum) * satFactor;
    }

    out[i] = clamp255(r);
    out[i + 1] = clamp255(g);
    out[i + 2] = clamp255(b);
    out[i + 3] = rgba[i + 3];
  }

  if (adj.sharpness > 0) {
    const amount = (adj.sharpness / 100) * 0.65;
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
 * Edge-Preserving Bilateral Filter in CIE Lab space.
 * Eliminates foil/photo/grain noise inside sky, moon, water, and birch bark
 * while keeping crisp edges around tree trunks, mountains, and leaves.
 */
export function applyBilateralFilterLab(
  rgba: Float32Array,
  width: number,
  height: number,
  strength: number // 0..100
): Float32Array {
  if (strength <= 0) return rgba;

  const total = width * height;
  let L = new Float32Array(total);
  let A = new Float32Array(total);
  let B = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const [l, a, b] = rgbToLab(rgba[p], rgba[p + 1], rgba[p + 2]);
    L[i] = l;
    A[i] = a;
    B[i] = b;
  }

  const s = strength / 100;
  const radius = s > 0.65 ? 3 : 2;
  const sigmaSpace = 1.1 + s * 1.8;
  const sigmaColor = 5.0 + s * 18.0; // Lab units — keeps real color boundaries sharp!
  const passes = s >= 0.5 ? 2 : 1;

  const inv2SpaceSq = 1 / (2 * sigmaSpace * sigmaSpace);
  const inv2ColorSq = 1 / (2 * sigmaColor * sigmaColor);

  // Precompute spatial Gaussian weights
  const winSize = radius * 2 + 1;
  const spatial = new Float32Array(winSize * winSize);
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      spatial[(dy + radius) * winSize + (dx + radius)] = Math.exp(
        -(dx * dx + dy * dy) * inv2SpaceSq
      );
    }
  }

  for (let pass = 0; pass < passes; pass++) {
    const nL = new Float32Array(total);
    const nA = new Float32Array(total);
    const nB = new Float32Array(total);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (rgba[idx * 4 + 3] < 40) {
          nL[idx] = L[idx];
          nA[idx] = A[idx];
          nB[idx] = B[idx];
          continue;
        }
        const cL = L[idx];
        const cA = A[idx];
        const cB = B[idx];

        let sumW = 0;
        let sumL = 0;
        let sumA = 0;
        let sumB = 0;

        for (let dy = -radius; dy <= radius; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          const rowOff = ny * width;
          const spRow = (dy + radius) * winSize;

          for (let dx = -radius; dx <= radius; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const nIdx = rowOff + nx;
            if (rgba[nIdx * 4 + 3] < 40) continue;

            const dL = L[nIdx] - cL;
            const dA = A[nIdx] - cA;
            const dB = B[nIdx] - cB;
            const distSq = dL * dL + dA * dA + dB * dB;

            const w = spatial[spRow + (dx + radius)] * Math.exp(-distSq * inv2ColorSq);
            sumW += w;
            sumL += L[nIdx] * w;
            sumA += A[nIdx] * w;
            sumB += B[nIdx] * w;
          }
        }

        if (sumW > 0) {
          nL[idx] = sumL / sumW;
          nA[idx] = sumA / sumW;
          nB[idx] = sumB / sumW;
        } else {
          nL[idx] = cL;
          nA[idx] = cA;
          nB[idx] = cB;
        }
      }
    }

    L = nL;
    A = nA;
    B = nB;
  }

  const out = new Float32Array(rgba.length);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (rgba[p + 3] < 40) {
      out[p] = rgba[p];
      out[p + 1] = rgba[p + 1];
      out[p + 2] = rgba[p + 2];
      out[p + 3] = rgba[p + 3];
    } else {
      const [r, g, b] = labToRgb(L[i], A[i], B[i]);
      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      out[p + 3] = rgba[p + 3];
    }
  }
  return out;
}

/**
 * Deterministic PRNG (Mulberry32) so K-Means++ produces reproducible clean results.
 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface LabPoint {
  L: number;
  a: number;
  b: number;
}

/**
 * K-Means++ clustering strictly in CIE Lab space.
 * Produces smooth, harmonious flat color zones before matching to physical thread floss.
 */
function kMeansPlusPlusLab(
  pixelsLab: Float32Array,
  opaqueIndices: number[],
  k: number,
  maxIter = 16
): LabPoint[] {
  const n = opaqueIndices.length;
  if (n === 0) return [{ L: 100, a: 0, b: 0 }];
  const targetK = Math.min(k, n);

  // Sample up to 6000 representative pixels evenly for blazing fast convergence on 300x300
  const maxSamples = 6000;
  const stride = n > maxSamples ? n / maxSamples : 1;
  const samples: number[] = [];
  for (let i = 0; i < n; i += stride) {
    samples.push(opaqueIndices[Math.min(n - 1, Math.floor(i))]);
  }
  const m = samples.length;

  const rand = mulberry32(421337);
  const centroids: LabPoint[] = [];

  // 1. Pick first centroid from middle of distribution
  const firstIdx = samples[Math.floor(rand() * m)] * 3;
  centroids.push({
    L: pixelsLab[firstIdx],
    a: pixelsLab[firstIdx + 1],
    b: pixelsLab[firstIdx + 2],
  });

  // 2. K-Means++ distance-weighted initialization
  const minDists = new Float32Array(m).fill(Infinity);
  for (let c = 1; c < targetK; c++) {
    const lastC = centroids[c - 1];
    let totalWeight = 0;

    for (let i = 0; i < m; i++) {
      const p = samples[i] * 3;
      const dL = pixelsLab[p] - lastC.L;
      const dA = pixelsLab[p + 1] - lastC.a;
      const dB = pixelsLab[p + 2] - lastC.b;
      const d2 = dL * dL + dA * dA + dB * dB;
      if (d2 < minDists[i]) minDists[i] = d2;
      totalWeight += minDists[i];
    }

    if (totalWeight <= 1e-6) break;
    let r = rand() * totalWeight;
    let picked = samples[0];
    for (let i = 0; i < m; i++) {
      r -= minDists[i];
      if (r <= 0) {
        picked = samples[i];
        break;
      }
    }
    const p = picked * 3;
    centroids.push({
      L: pixelsLab[p],
      a: pixelsLab[p + 1],
      b: pixelsLab[p + 2],
    });
  }

  // 3. Lloyd iterations
  const assignments = new Int32Array(m);
  const sumL = new Float64Array(centroids.length);
  const sumA = new Float64Array(centroids.length);
  const sumB = new Float64Array(centroids.length);
  const counts = new Int32Array(centroids.length);

  for (let iter = 0; iter < maxIter; iter++) {
    sumL.fill(0);
    sumA.fill(0);
    sumB.fill(0);
    counts.fill(0);
    let changed = 0;

    for (let i = 0; i < m; i++) {
      const p = samples[i] * 3;
      const l = pixelsLab[p];
      const a = pixelsLab[p + 1];
      const b = pixelsLab[p + 2];

      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const cen = centroids[c];
        const dL = l - cen.L;
        const dA = a - cen.a;
        const dB = b - cen.b;
        const d2 = dL * dL + dA * dA + dB * dB;
        if (d2 < bestD) {
          bestD = d2;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed++;
      }
      sumL[bestC] += l;
      sumA[bestC] += a;
      sumB[bestC] += b;
      counts[bestC]++;
    }

    for (let c = 0; c < centroids.length; c++) {
      if (counts[c] > 0) {
        centroids[c] = {
          L: sumL[c] / counts[c],
          a: sumA[c] / counts[c],
          b: sumB[c] / counts[c],
        };
      }
    }

    if (iter > 2 && changed < m * 0.002) break;
  }

  return centroids.filter((_, i) => counts[i] > 0);
}

/**
 * Exact CIEDE2000 matcher (zero lossy bit-shifting).
 */
function findNearestFlossExact(
  lab: [number, number, number],
  palette: FlossColor[],
  excluded?: Set<number>
): { index: number; distance: number } {
  let bestIdx = -1;
  let bestDist = Infinity;

  for (let i = 0; i < palette.length; i++) {
    if (excluded && excluded.has(i)) continue;
    const d = deltaE2000(lab, palette[i].lab);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return { index: bestIdx, distance: bestDist };
}

/**
 * Flood-Fill Connected Component Despeckle:
 * Finds all 4-connected regions of identical stitch color whose size is <= maxClusterSize
 * and absorbs each tiny group into the most frequent neighboring color touching its perimeter.
 */
export function cleanupConfetti(
  fullStitches: number[],
  width: number,
  height: number,
  maxClusterSize: number // 0 = off, 1..5 = absorb any connected group of <= N stitches
): { result: number[]; replacedCount: number } {
  if (maxClusterSize <= 0) {
    return { result: fullStitches.slice(), replacedCount: 0 };
  }

  const out = fullStitches.slice();
  const total = width * height;
  let replacedCount = 0;

  // Run up to 2 passes so nested isolated specks resolve cleanly
  const passes = maxClusterSize >= 2 ? 2 : 1;
  for (let pass = 0; pass < passes; pass++) {
    const visited = new Uint8Array(total);
    let passChanged = 0;

    for (let start = 0; start < total; start++) {
      if (visited[start]) continue;
      const color = out[start];
      if (color === 0) {
        visited[start] = 1;
        continue;
      }

      // BFS component (capped tracking slightly past maxClusterSize for speed!)
      const comp: number[] = [start];
      visited[start] = 1;
      let head = 0;
      let isSmall = true;

      while (head < comp.length) {
        const idx = comp[head++];
        const x = idx % width;
        const y = (idx - x) / width;

        const neighbors = [
          x > 0 ? idx - 1 : -1,
          x < width - 1 ? idx + 1 : -1,
          y > 0 ? idx - width : -1,
          y < height - 1 ? idx + width : -1,
        ];

        for (const n of neighbors) {
          if (n < 0 || visited[n]) continue;
          if (out[n] === color) {
            visited[n] = 1;
            comp.push(n);
            if (comp.length > maxClusterSize) {
              isSmall = false;
            }
          }
        }
      }

      if (isSmall && comp.length <= maxClusterSize) {
        const borderCounts = new Map<number, number>();
        for (const idx of comp) {
          const x = idx % width;
          const y = (idx - x) / width;
          const nList = [
            x > 0 ? idx - 1 : -1,
            x < width - 1 ? idx + 1 : -1,
            y > 0 ? idx - width : -1,
            y < height - 1 ? idx + width : -1,
          ];
          for (const n of nList) {
            if (n < 0) continue;
            const nc = out[n];
            if (nc !== 0 && nc !== color) {
              borderCounts.set(nc, (borderCounts.get(nc) || 0) + 1);
            }
          }
        }

        let bestColor = 0;
        let bestCount = 0;
        borderCounts.forEach((cnt, cid) => {
          if (cnt > bestCount) {
            bestCount = cnt;
            bestColor = cid;
          }
        });

        if (bestColor > 0) {
          for (const idx of comp) {
            out[idx] = bestColor;
          }
          passChanged += comp.length;
        }
      }
    }

    replacedCount += passChanged;
    if (passChanged === 0) break;
  }

  return { result: out, replacedCount };
}

const BAYER_2X2 = [
  [-0.375, 0.125],
  [0.375, -0.125],
];

/**
 * Main multi-stage conversion pipeline.
 * In 'artistic' mode: Step-down resize -> Adjustments (with Gamma) -> Bilateral Lab filter
 *   -> K-Means++ in CIE Lab -> CIEDE2000 centroid mapping (with optional deduplication)
 *   -> Optional clean Bayer 2x2 / Floyd-Steinberg -> Flood-Fill Despeckle.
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
    mode,
    resizeAlgorithm,
    adjustments,
    palette,
    maxColors,
    dedupeFloss,
    bilateralStrength,
    ditherMode,
    ditherStrength,
    confettiStrength,
  } = req;

  const totalPixels = w * h;
  const limit = Math.max(2, Math.min(200, maxColors));

  onProgress?.(10, 'Пошаговое масштабирование...');
  const resized = resizeImageBuffer(
    sourcePixels,
    sourceWidth,
    sourceHeight,
    w,
    h,
    resizeAlgorithm
  );

  onProgress?.(22, 'Коррекция гаммы, контраста и насыщенности...');
  const adjusted = applyAdjustments(resized, w, h, adjustments);

  let working = adjusted;
  if (mode === 'artistic' && bilateralStrength > 0) {
    onProgress?.(36, 'Билатеральное сглаживание фактуры...');
    working = applyBilateralFilterLab(adjusted, w, h, bilateralStrength);
  }

  // Convert working image to CIE Lab
  const pixelsLab = new Float32Array(totalPixels * 3);
  const opaqueIndices: number[] = [];
  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    if (working[p + 3] < 40) continue;
    const [L, a, b] = rgbToLab(working[p], working[p + 1], working[p + 2]);
    pixelsLab[i * 3] = L;
    pixelsLab[i * 3 + 1] = a;
    pixelsLab[i * 3 + 2] = b;
    opaqueIndices.push(i);
  }

  let selectedFloss: FlossColor[] = [];

  if (mode === 'artistic') {
    // 1. K-Means++ clustering in CIE Lab FIRST -> clean flat color areas
    onProgress?.(55, `Кластеризация K-Means++ в CIE Lab (${limit} цв.)...`);
    const centroids = kMeansPlusPlusLab(pixelsLab, opaqueIndices, limit, 16);

    // 2. Match each cluster centroid to closest physical thread color via exact CIEDE2000
    onProgress?.(70, 'Подбор нитей для центроидов по CIEDE2000...');
    const usedCatalogIndices = new Set<number>();
    const chosenIndices: number[] = [];

    for (const cen of centroids) {
      const labTuple: [number, number, number] = [cen.L, cen.a, cen.b];
      if (dedupeFloss) {
        const direct = findNearestFlossExact(labTuple, palette);
        if (!usedCatalogIndices.has(direct.index)) {
          usedCatalogIndices.add(direct.index);
          chosenIndices.push(direct.index);
        } else {
          const alt = findNearestFlossExact(labTuple, palette, usedCatalogIndices);
          if (alt.index >= 0 && alt.distance < 10) {
            usedCatalogIndices.add(alt.index);
            chosenIndices.push(alt.index);
          }
        }
      } else {
        const direct = findNearestFlossExact(labTuple, palette);
        if (!usedCatalogIndices.has(direct.index)) {
          usedCatalogIndices.add(direct.index);
          chosenIndices.push(direct.index);
        }
      }
    }

    selectedFloss =
      chosenIndices.length > 0 ? chosenIndices.map((i) => palette[i]) : palette.slice(0, 1);
  } else {
    // Classic direct-pixel matching mode (kept as an optional legacy choice)
    onProgress?.(50, 'Прямой подбор нитей по CIEDE2000...');
    const freq = new Map<number, number>();
    const cache = new Map<number, number>();
    for (const i of opaqueIndices) {
      const p = i * 4;
      const key = ((working[p] >> 2) << 12) | ((working[p + 1] >> 2) << 6) | (working[p + 2] >> 2);
      let fi = cache.get(key);
      if (fi === undefined) {
        fi = findNearestFlossExact(
          [pixelsLab[i * 3], pixelsLab[i * 3 + 1], pixelsLab[i * 3 + 2]],
          palette
        ).index;
        cache.set(key, fi);
      }
      freq.set(fi, (freq.get(fi) || 0) + 1);
    }

    const active = Array.from(freq.keys());
    const counts = new Map<number, number>(freq);
    while (active.length > limit) {
      let worstPos = 0;
      let worstCost = Infinity;
      for (let i = 0; i < active.length; i++) {
        const idxA = active[i];
        const countA = counts.get(idxA) || 1;
        let minD = Infinity;
        for (let j = 0; j < active.length; j++) {
          if (i === j) continue;
          const d = deltaE2000(palette[idxA].lab, palette[active[j]].lab);
          if (d < minD) minD = d;
        }
        const cost = countA * Math.pow(Math.max(0.5, minD), 1.3);
        if (cost < worstCost) {
          worstCost = cost;
          worstPos = i;
        }
      }
      const rem = active.splice(worstPos, 1)[0];
      const remCnt = counts.get(rem) || 0;
      let bestSurv = active[0];
      let bestD = Infinity;
      for (const sIdx of active) {
        const d = deltaE2000(palette[rem].lab, palette[sIdx].lab);
        if (d < bestD) {
          bestD = d;
          bestSurv = sIdx;
        }
      }
      counts.set(bestSurv, (counts.get(bestSurv) || 0) + remCnt);
      counts.delete(rem);
    }
    selectedFloss = active.length > 0 ? active.map((i) => palette[i]) : palette.slice(0, 1);
  }

  // Final stitch assignment using CIE Lab + CIEDE2000
  onProgress?.(82, 'Распределение крестиков по палитре...');
  const fullStitches = new Array<number>(totalPixels).fill(0);
  const dStrength = Math.max(0, Math.min(1, ditherStrength / 100));

  if (ditherMode === 'none' || dStrength === 0) {
    for (const i of opaqueIndices) {
      const labTuple: [number, number, number] = [
        pixelsLab[i * 3],
        pixelsLab[i * 3 + 1],
        pixelsLab[i * 3 + 2],
      ];
      const best = findNearestFlossExact(labTuple, selectedFloss).index;
      fullStitches[i] = best + 1;
    }
  } else if (ditherMode === 'bayer2x2') {
    // Neat ordered Bayer 2x2 dithering in lightness — zero chaotic confetti!
    const lScale = 14 * dStrength;
    for (const i of opaqueIndices) {
      const x = i % w;
      const y = (i - x) / w;
      const bias = BAYER_2X2[y & 1][x & 1] * lScale;
      const labTuple: [number, number, number] = [
        Math.max(0, Math.min(100, pixelsLab[i * 3] + bias)),
        pixelsLab[i * 3 + 1],
        pixelsLab[i * 3 + 2],
      ];
      const best = findNearestFlossExact(labTuple, selectedFloss).index;
      fullStitches[i] = best + 1;
    }
  } else {
    // Error-diffusion (Floyd-Steinberg or Atkinson) in sRGB space
    const errBuf = new Float32Array(working);
    for (let y = 0; y < h; y++) {
      const l2r = y % 2 === 0;
      const x0 = l2r ? 0 : w - 1;
      const x1 = l2r ? w : -1;
      const step = l2r ? 1 : -1;

      for (let x = x0; x !== x1; x += step) {
        const idx = y * w + x;
        const p = idx * 4;
        if (errBuf[p + 3] < 40) continue;

        const r = clamp255(errBuf[p]);
        const g = clamp255(errBuf[p + 1]);
        const b = clamp255(errBuf[p + 2]);
        const bestIdx = findNearestFlossExact(rgbToLab(r, g, b), selectedFloss).index;
        const chosen = selectedFloss[bestIdx];
        fullStitches[idx] = bestIdx + 1;

        const eR = (r - chosen.r) * dStrength;
        const eG = (g - chosen.g) * dStrength;
        const eB = (b - chosen.b) * dStrength;

        const push = (nx: number, ny: number, wt: number) => {
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) return;
          const np = (ny * w + nx) * 4;
          if (errBuf[np + 3] < 40) return;
          errBuf[np] = clamp255(errBuf[np] + eR * wt);
          errBuf[np + 1] = clamp255(errBuf[np + 1] + eG * wt);
          errBuf[np + 2] = clamp255(errBuf[np + 2] + eB * wt);
        };

        if (ditherMode === 'floyd-steinberg') {
          push(x + step, y, 7 / 16);
          push(x - step, y + 1, 3 / 16);
          push(x, y + 1, 5 / 16);
          push(x + step, y + 1, 1 / 16);
        } else {
          const wt = 1 / 8;
          push(x + step, y, wt);
          push(x + 2 * step, y, wt);
          push(x - step, y + 1, wt);
          push(x, y + 1, wt);
          push(x + step, y + 1, wt);
          push(x, y + 2, wt);
        }
      }
    }
  }

  // Aggressive flood-fill despeckle
  let finalStitches = fullStitches;
  if (confettiStrength > 0) {
    onProgress?.(92, `Чистка групп до ${confettiStrength} кр....`);
    finalStitches = cleanupConfetti(fullStitches, w, h, confettiStrength).result;
  }

  // Sort active palette by stitch frequency
  const usedCounts = new Map<number, number>();
  for (const id of finalStitches) {
    if (id > 0) usedCounts.set(id, (usedCounts.get(id) || 0) + 1);
  }

  const sortedOldIds = Array.from(usedCounts.keys()).sort(
    (a, b) => (usedCounts.get(b) || 0) - (usedCounts.get(a) || 0)
  );

  const oldToNew = new Map<number, number>();
  const finalPalette: PatternPaletteEntry[] = sortedOldIds.map((oldId, i) => {
    const newId = i + 1;
    oldToNew.set(oldId, newId);
    const f = selectedFloss[oldId - 1];
    return {
      id: newId,
      brand: f.brand,
      code: f.code,
      name: f.name,
      hex: f.hex,
      r: f.r,
      g: f.g,
      b: f.b,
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
 * Douglas-Peucker polyline simplification.
 */
function douglasPeucker(
  pts: Array<{ x: number; y: number }>,
  epsilon: number
): Array<{ x: number; y: number }> {
  if (pts.length <= 2) return pts;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const lenSq = dx * dx + dy * dy;

  let maxDist = -1;
  let splitIdx = 1;

  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    let dist: number;
    if (lenSq === 0) {
      dist = Math.hypot(p.x - first.x, p.y - first.y);
    } else {
      const t = Math.max(0, Math.min(1, ((p.x - first.x) * dx + (p.y - first.y) * dy) / lenSq));
      dist = Math.hypot(p.x - (first.x + t * dx), p.y - (first.y + t * dy));
    }
    if (dist > maxDist) {
      maxDist = dist;
      splitIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = douglasPeucker(pts.slice(0, splitIdx + 1), epsilon);
    const right = douglasPeucker(pts.slice(splitIdx), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function snapToHalf(v: number, max: number): number {
  return Math.max(0, Math.min(max, Math.round(v * 2) / 2));
}

export type BackstitchExtractStyle = 'dark-lines' | 'long-contours' | 'both';

export interface BackstitchExtractOptions {
  threshold?: number; // 20..120 (sensitivity)
  minChainLength?: number; // minimum connected pixels (default 14 for clean long lines)
  strands?: 1 | 2 | 3;
  style?: BackstitchExtractStyle;
  colorMode?: 'adaptive' | 'fixed';
  fixedColorId?: number; // used when colorMode === 'fixed'
  maxSegments?: number;
}

/**
 * Extract clean, artistic vector backstitch lines directly from the HIGH-RESOLUTION source image.
 * Key improvements over naive Sobel:
 * 1. Strong separable Gaussian pre-blur kills foil/paper/water grain completely.
 * 2. 'dark-lines' mode specifically finds thin dark linear valleys (branches, twigs, ink lines)
 *    darker than BOTH perpendicular sides — skips flat moon/sky edges & bark blobs!
 * 3. 'long-contours' mode uses Sobel + NMS with strict length filtering to capture only major clean ridges.
 * 4. Tangent-guided chain tracing eliminates random jagged V-ticks and zigzags.
 * 5. 'adaptive' color mode samples the real RGB color along each polyline and matches it to
 *    the closest thread in the active palette via CIEDE2000 (dark lines on trunks, gold on bright ridges!).
 */
export function extractVectorBackstitchFromSource(
  sourceImage: HTMLImageElement,
  gridWidth: number,
  gridHeight: number,
  palette: PatternPaletteEntry[],
  options: BackstitchExtractOptions = {}
): BackstitchSegment[] {
  const {
    threshold = 55,
    minChainLength = 14,
    strands = 1,
    style = 'dark-lines',
    colorMode = 'adaptive',
    fixedColorId = palette[0]?.id || 1,
    maxSegments = 420,
  } = options;

  // Working resolution ~2x grid (capped at 420px max edge for crisp smooth tracing)
  const scale = Math.min(2, 420 / Math.max(gridWidth, gridHeight));
  const aw = Math.max(40, Math.round(gridWidth * scale));
  const ah = Math.max(40, Math.round(gridHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = aw;
  canvas.height = ah;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(sourceImage, 0, 0, aw, ah);
  const rgba = ctx.getImageData(0, 0, aw, ah).data;

  // Luminance buffer
  const rawGray = new Float32Array(aw * ah);
  for (let i = 0; i < aw * ah; i++) {
    rawGray[i] =
      0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
  }

  // Two light Gaussian passes for smooth noise-free gradients (kills foil speckles)
  const blurPass = (src: Float32Array): Float32Array => {
    const out = new Float32Array(aw * ah);
    for (let y = 1; y < ah - 1; y++) {
      for (let x = 1; x < aw - 1; x++) {
        const i = y * aw + x;
        out[i] =
          (src[i - aw - 1] + 2 * src[i - aw] + src[i - aw + 1] +
            2 * src[i - 1] + 4 * src[i] + 2 * src[i + 1] +
            src[i + aw - 1] + 2 * src[i + aw] + src[i + aw + 1]) /
          16;
      }
    }
    return out;
  };
  const gray = blurPass(blurPass(rawGray));
  const lightGray = blurPass(rawGray); // preserves razor-thin dark branches

  // Edge response map & orientation map
  const response = new Float32Array(aw * ah);
  const edges = new Uint8Array(aw * ah);

  // Threshold scaling
  const ridgeMin = Math.max(8, threshold * 0.36); // darker than both sides by >= ridgeMin luminance
  const sobelMin = Math.max(28, threshold * 1.15);

  // Helper: 1px thin dark ridge detector (branches, twigs, ink strokes)
  if (style === 'dark-lines' || style === 'both') {
    const offsets: Array<[number, number]> = [
      [1, 0],   // horizontal cross-section (vertical branch)
      [0, 1],   // vertical cross-section (horizontal branch)
      [1, 1],   // diagonal cross-section
      [1, -1],  // anti-diagonal cross-section
    ];
    for (let y = 3; y < ah - 3; y++) {
      for (let x = 3; x < aw - 3; x++) {
        const i = y * aw + x;
        const c = lightGray[i];
        // Ignore very dark background interiors (deep hills/shadows) so we don't draw noise inside dark areas
        if (c > 175) continue;

        let bestScore = 0;
        let isLocalMin = false;
        for (const [dx, dy] of offsets) {
          // Sample at radius 2 and 3 perpendicular to branch
          const a1 = lightGray[(y + dy * 2) * aw + (x + dx * 2)];
          const b1 = lightGray[(y - dy * 2) * aw + (x - dx * 2)];
          const a2 = lightGray[(y + dy * 3) * aw + (x + dx * 3)];
          const b2 = lightGray[(y - dy * 3) * aw + (x - dx * 3)];
          const sideA = Math.max(a1, a2);
          const sideB = Math.max(b1, b2);

          // Must be significantly darker than BOTH sides (true thin line, NOT a one-sided edge!)
          const diffA = sideA - c;
          const diffB = sideB - c;
          const score = Math.min(diffA, diffB);

          if (score >= ridgeMin && score > bestScore) {
            // Check 1px ridge minimum so thick blobs/bark patches are ignored
            const n1 = lightGray[(y + dy) * aw + (x + dx)];
            const n2 = lightGray[(y - dy) * aw + (x - dx)];
            if (c <= n1 + 2 && c <= n2 + 2) {
              bestScore = score;
              isLocalMin = true;
            }
          }
        }
        if (isLocalMin && bestScore >= ridgeMin) {
          response[i] = bestScore;
          edges[i] = 1;
        }
      }
    }
  }

  // Long crisp contours (Sobel + NMS)
  if (style === 'long-contours' || style === 'both') {
    const mag = new Float32Array(aw * ah);
    const dir = new Float32Array(aw * ah);
    for (let y = 1; y < ah - 1; y++) {
      for (let x = 1; x < aw - 1; x++) {
        const i = y * aw + x;
        const gx =
          -gray[i - aw - 1] + gray[i - aw + 1] -
          2 * gray[i - 1] + 2 * gray[i + 1] -
          gray[i + aw - 1] + gray[i + aw + 1];
        const gy =
          -gray[i - aw - 1] - 2 * gray[i - aw] - gray[i - aw + 1] +
          gray[i + aw - 1] + 2 * gray[i + aw] + gray[i + aw + 1];
        mag[i] = Math.hypot(gx, gy);
        dir[i] = Math.atan2(gy, gx);
      }
    }
    for (let y = 2; y < ah - 2; y++) {
      for (let x = 2; x < aw - 2; x++) {
        const i = y * aw + x;
        const m = mag[i];
        if (m < sobelMin) continue;
        let angle = (dir[i] * 180) / Math.PI;
        if (angle < 0) angle += 180;
        let m1 = 0;
        let m2 = 0;
        if (angle < 22.5 || angle >= 157.5) {
          m1 = mag[i - 1];
          m2 = mag[i + 1];
        } else if (angle < 67.5) {
          m1 = mag[i - aw + 1];
          m2 = mag[i + aw - 1];
        } else if (angle < 112.5) {
          m1 = mag[i - aw];
          m2 = mag[i + aw];
        } else {
          m1 = mag[i - aw - 1];
          m2 = mag[i + aw + 1];
        }
        if (m >= m1 && m >= m2) {
          edges[i] = 1;
          response[i] = Math.max(response[i], m * 0.5);
        }
      }
    }
  }

  // Precompute palette Lab entries for fast adaptive per-polyline thread matching
  const palLab = palette.map((p) => ({
    id: p.id,
    lab: rgbToLab(p.r, p.g, p.b),
    lum: 0.2126 * p.r + 0.7152 * p.g + 0.0722 * p.b,
  }));

  const pickFlossForColor = (r: number, g: number, b: number): number => {
    if (palLab.length === 0) return fixedColorId;
    const lab = rgbToLab(r, g, b);
    let bestId = palLab[0].id;
    let bestD = Infinity;
    for (const p of palLab) {
      const d = deltaE2000(lab, p.lab);
      if (d < bestD) {
        bestD = d;
        bestId = p.id;
      }
    }
    return bestId;
  };

  // Tangent-guided chain tracing (produces smooth flowing lines instead of scattered V-ticks!)
  const visited = new Uint8Array(aw * ah);
  const dirs: Array<[number, number]> = [
    [-1, -1], [0, -1], [1, -1],
    [-1, 0],           [1, 0],
    [-1, 1],  [0, 1],  [1, 1],
  ];

  interface TracedChain {
    pts: Array<{ x: number; y: number }>;
    avgScore: number;
    lengthPx: number;
  }

  const chains: TracedChain[] = [];
  const traceFrom = (
    sx: number,
    sy: number,
    initDx: number,
    initDy: number,
    allowInitialAny: boolean
  ): Array<{ x: number; y: number }> => {
    const pts: Array<{ x: number; y: number }> = [];
    let cx = sx;
    let cy = sy;
    let vx = initDx;
    let vy = initDy;

    while (pts.length < 400) {
      let bestScore = -999;
      let nextX = -1;
      let nextY = -1;
      let nextDx = 0;
      let nextDy = 0;

      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx <= 1 || ny <= 1 || nx >= aw - 2 || ny >= ah - 2) continue;
        const ni = ny * aw + nx;
        if (!edges[ni] || visited[ni]) continue;

        const len = Math.hypot(dx, dy);
        const ndx = dx / len;
        const ndy = dy / len;

        if (!allowInitialAny || pts.length >= 2) {
          const dot = ndx * vx + ndy * vy;
          // Reject sharp jagged reversals (> ~70 degrees)
          if (dot < 0.34) continue;
          const score = dot * 10 + response[ni] * 0.04;
          if (score > bestScore) {
            bestScore = score;
            nextX = nx;
            nextY = ny;
            nextDx = ndx;
            nextDy = ndy;
          }
        } else {
          const score = response[ni];
          if (score > bestScore) {
            bestScore = score;
            nextX = nx;
            nextY = ny;
            nextDx = ndx;
            nextDy = ndy;
          }
        }
      }

      if (nextX < 0) break;
      visited[nextY * aw + nextX] = 1;
      pts.push({ x: nextX, y: nextY });
      // Smooth running tangent vector
      vx = pts.length === 1 ? nextDx : vx * 0.6 + nextDx * 0.4;
      vy = pts.length === 1 ? nextDy : vy * 0.6 + nextDy * 0.4;
      const vLen = Math.hypot(vx, vy) || 1;
      vx /= vLen;
      vy /= vLen;
      cx = nextX;
      cy = nextY;
    }
    return pts;
  };

  for (let y = 2; y < ah - 2; y++) {
    for (let x = 2; x < aw - 2; x++) {
      const start = y * aw + x;
      if (!edges[start] || visited[start]) continue;
      visited[start] = 1;

      const forward = traceFrom(x, y, 0, 0, true);
      let back: Array<{ x: number; y: number }> = [];
      if (forward.length > 0) {
        const dx = x - forward[0].x;
        const dy = y - forward[0].y;
        const len = Math.hypot(dx, dy) || 1;
        back = traceFrom(x, y, dx / len, dy / len, false);
      }

      const fullPts = back.reverse().concat([{ x, y }], forward);
      if (fullPts.length < minChainLength) continue;

      let scoreSum = 0;
      let lengthPx = 0;
      for (let i = 0; i < fullPts.length; i++) {
        const p = fullPts[i];
        scoreSum += response[p.y * aw + p.x];
        if (i > 0) {
          lengthPx += Math.hypot(p.x - fullPts[i - 1].x, p.y - fullPts[i - 1].y);
        }
      }
      chains.push({
        pts: fullPts,
        avgScore: scoreSum / fullPts.length,
        lengthPx,
      });
    }
  }

  // Keep only the strongest, longest, cleanest curves (eliminates clutter completely!)
  chains.sort((a, b) => b.lengthPx * Math.sqrt(b.avgScore) - a.lengthPx * Math.sqrt(a.avgScore));

  const segments: BackstitchSegment[] = [];
  const seenKeys = new Set<string>();
  const sxToGrid = gridWidth / aw;
  const syToGrid = gridHeight / ah;
  const epsilon = Math.max(1.1, 1.05 * (aw / gridWidth)); // smoother long vectors
  let seq = 0;

  for (const chain of chains) {
    if (segments.length >= maxSegments) break;

    const simplified = douglasPeucker(chain.pts, epsilon);
    if (simplified.length < 2) continue;

    // Determine thread color for this polyline
    let segColorId = fixedColorId;
    if (colorMode === 'adaptive' && palette.length > 0) {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let bgLumSum = 0;
      let n = 0;

      for (let i = 0; i < chain.pts.length; i += 2) {
        const p = chain.pts[i];
        const idx = (p.y * aw + p.x) * 4;
        rSum += rgba[idx];
        gSum += rgba[idx + 1];
        bSum += rgba[idx + 2];
        // Sample brightness slightly off the line to detect light background (like moon!)
        const sampleOffset = Math.min(aw - 1, p.x + 3);
        const sIdx = p.y * aw + sampleOffset;
        bgLumSum += rawGray[sIdx];
        n++;
      }
      const avgR = rSum / Math.max(1, n);
      const avgG = gSum / Math.max(1, n);
      const avgB = bSum / Math.max(1, n);
      const lineLum = 0.2126 * avgR + 0.7152 * avgG + 0.0722 * avgB;
      const bgLum = bgLumSum / Math.max(1, n);

      // Gentle adaptive contrast: match actual sampled hue & slightly deepen/brighten
      // so lines on warm gold/cream stay warm brown/amber instead of harsh pure black!
      let targetR = avgR;
      let targetG = avgG;
      let targetB = avgB;
      if (bgLum > 160 && lineLum > 95) {
        // On bright zones (moon, cream bark), softly deepen the line's own hue by ~28%
        targetR = avgR * 0.72;
        targetG = avgG * 0.7;
        targetB = avgB * 0.68;
      } else if (bgLum < 80 && lineLum < 120) {
        // On dark zones (slate mountains), gently lift warm ridges so they read subtly
        targetR = Math.min(255, avgR * 1.18);
        targetG = Math.min(255, avgG * 1.15);
        targetB = Math.min(255, avgB * 1.1);
      }

      segColorId = pickFlossForColor(targetR, targetG, targetB);
    }

    for (let i = 0; i < simplified.length - 1; i++) {
      if (segments.length >= maxSegments) break;
      const x1 = snapToHalf(simplified[i].x * sxToGrid, gridWidth);
      const y1 = snapToHalf(simplified[i].y * syToGrid, gridHeight);
      const x2 = snapToHalf(simplified[i + 1].x * sxToGrid, gridWidth);
      const y2 = snapToHalf(simplified[i + 1].y * syToGrid, gridHeight);
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      if (segLen < 0.9) continue; // drop tiny sub-cell clutter ticks

      const key =
        x1 < x2 || (x1 === x2 && y1 < y2)
          ? `${x1},${y1}-${x2},${y2}`
          : `${x2},${y2}-${x1},${y1}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      segments.push({
        id: `vec-bs-${seq++}`,
        x1,
        y1,
        x2,
        y2,
        colorId: segColorId,
        strands,
      });
    }
  }

  return segments;
}

/**
 * Detect isolated small bright highlights (1-2px sparkles/dots on dark backgrounds)
 * and convert them into French knots snapped to 0.5-cell coordinates.
 */
export function detectSparkleFrenchKnots(
  sourceImage: HTMLImageElement,
  gridWidth: number,
  gridHeight: number,
  colorId: number,
  minContrast = 45, // Brightness delta above local ring average
  minSpacingCells = 1.5
): FrenchKnot[] {
  const scale = Math.min(2, 420 / Math.max(gridWidth, gridHeight));
  const aw = Math.max(32, Math.round(gridWidth * scale));
  const ah = Math.max(32, Math.round(gridHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = aw;
  canvas.height = ah;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(sourceImage, 0, 0, aw, ah);
  const rgba = ctx.getImageData(0, 0, aw, ah).data;

  const lum = new Float32Array(aw * ah);
  for (let i = 0; i < aw * ah; i++) {
    lum[i] = 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
  }

  const candidates: Array<{ x: number; y: number; score: number }> = [];
  const rad = 3;

  for (let y = rad; y < ah - rad; y++) {
    for (let x = rad; x < aw - rad; x++) {
      const cLum = lum[y * aw + x];
      if (cLum < 120) continue; // Only genuinely bright dots

      // Average brightness of surrounding ring (distance 2..3)
      let ringSum = 0;
      let ringCount = 0;
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const dist = Math.hypot(dx, dy);
          if (dist < 1.8 || dist > 3.2) continue;
          ringSum += lum[(y + dy) * aw + (x + dx)];
          ringCount++;
        }
      }

      const ringAvg = ringSum / Math.max(1, ringCount);
      if (ringAvg > 105) continue; // Must sit on a dark background (grass, forest, night sky)

      const contrast = cLum - ringAvg;
      if (contrast >= minContrast) {
        // Must be a local maximum
        let isMax = true;
        for (let dy = -1; dy <= 1 && isMax; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (lum[(y + dy) * aw + (x + dx)] > cLum) {
              isMax = false;
              break;
            }
          }
        }
        if (isMax) {
          candidates.push({
            x: snapToHalf((x * gridWidth) / aw, gridWidth),
            y: snapToHalf((y * gridHeight) / ah, gridHeight),
            score: contrast,
          });
        }
      }
    }
  }

  // Sort strongest sparkles first and enforce minimum spacing
  candidates.sort((a, b) => b.score - a.score);
  const knots: FrenchKnot[] = [];
  for (const cand of candidates) {
    if (knots.length >= 450) break;
    let tooClose = false;
    for (const k of knots) {
      if (Math.hypot(cand.x - k.x, cand.y - k.y) < minSpacingCells) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      knots.push({
        id: `auto-knot-${knots.length}`,
        x: cand.x,
        y: cand.y,
        colorId,
      });
    }
  }

  return knots;
}

/**
 * Fallback stitched-cell contour backstitch (used when no source image is attached).
 */
export function generateAutoBackstitch(
  fullStitches: number[],
  palette: PatternPaletteEntry[],
  width: number,
  height: number,
  colorId: number,
  threshold: number,
  strands: 1 | 2 | 3 = 1
): BackstitchSegment[] {
  const colorMap = new Map<number, PatternPaletteEntry>();
  for (const p of palette) colorMap.set(p.id, p);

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

  const hEdges: boolean[][] = Array.from({ length: height + 1 }, () =>
    new Array<boolean>(width).fill(false)
  );
  const vEdges: boolean[][] = Array.from({ length: height }, () =>
    new Array<boolean>(width + 1).fill(false)
  );

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = fullStitches[y * width + x];
      if (y > 0) {
        const up = fullStitches[(y - 1) * width + x];
        if (c !== up && diff(c, up) >= threshold) hEdges[y][x] = true;
      }
      if (x > 0) {
        const lf = fullStitches[y * width + (x - 1)];
        if (c !== lf && diff(c, lf) >= threshold) vEdges[y][x] = true;
      }
    }
  }

  const segments: BackstitchSegment[] = [];
  let seq = 0;

  for (let y = 1; y < height; y++) {
    let runStart = -1;
    for (let x = 0; x <= width; x++) {
      const active = x < width && hEdges[y][x];
      if (active && runStart === -1) runStart = x;
      else if (!active && runStart !== -1) {
        segments.push({ id: `auto-h-${seq++}`, x1: runStart, y1: y, x2: x, y2: y, colorId, strands });
        runStart = -1;
      }
    }
  }

  for (let x = 1; x < width; x++) {
    let runStart = -1;
    for (let y = 0; y <= height; y++) {
      const active = y < height && vEdges[y][x];
      if (active && runStart === -1) runStart = y;
      else if (!active && runStart !== -1) {
        segments.push({ id: `auto-v-${seq++}`, x1: x, y1: runStart, x2: x, y2: y, colorId, strands });
        runStart = -1;
      }
    }
  }

  return segments.slice(0, 3000);
}
