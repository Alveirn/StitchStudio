import { ColorUsageStats, PatternProject, getStitchesPerInch } from '../types';

const SKEIN_LENGTH_METERS = 8; // Standard 6-strand embroidery skein = 8m
const SKEIN_STRANDS = 6;
const WASTE_FACTOR = 1.25; // Realistic tail & travel allowance (+25%)

/**
 * Compute per-color stitch counts, backstitch length, knot counts, and required skeins.
 */
export function computeProjectStats(project: PatternProject): Map<number, ColorUsageStats> {
  const stats = new Map<number, ColorUsageStats>();

  for (const entry of project.palette) {
    stats.set(entry.id, {
      colorId: entry.id,
      fullCount: 0,
      halfCount: 0,
      backstitchLength: 0,
      knotCount: 0,
      skeins: 0,
      metersUsed: 0,
    });
  }

  for (let i = 0; i < project.fullStitches.length; i++) {
    const cid = project.fullStitches[i];
    if (cid > 0) {
      const s = stats.get(cid);
      if (s) s.fullCount++;
    }
  }

  for (let i = 0; i < project.halfStitches.length; i++) {
    const cid = project.halfStitches[i];
    if (cid > 0 && project.halfDirs[i] > 0) {
      const s = stats.get(cid);
      if (s) s.halfCount++;
    }
  }

  for (const seg of project.backstitch) {
    const s = stats.get(seg.colorId);
    if (s) {
      const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
      s.backstitchLength += len;
    }
  }

  for (const knot of project.knots) {
    const s = stats.get(knot.colorId);
    if (s) s.knotCount++;
  }

  // Calculate meters and skeins based on canvas count and default strands
  const spi = getStitchesPerInch(project.fabricCount, project.fabricType);
  const cellLengthMeters = 0.0254 / spi;

  // Approximate thread consumed per stitch in meters (per 1 strand)
  // Full cross = ~2 * sqrt(2) front + ~2 back = ~4.83 cell lengths
  const fullStitchFactor = 4.85;
  // Half stitch = ~sqrt(2) front + ~1 back = ~2.41 cell lengths
  const halfStitchFactor = 2.45;
  // Backstitch = ~2 cell lengths per unit length (front + back)
  const backstitchFactor = 2.05;
  // French knot = ~1.8 cell lengths
  const knotFactor = 1.8;

  for (const entry of project.palette) {
    const s = stats.get(entry.id);
    if (!s) continue;

    const strands = entry.defaultStrands || project.defaultStrands || 2;
    const strandRatio = strands / SKEIN_STRANDS; // Fraction of a 6-strand skein used per meter

    const singleStrandMeters =
      (s.fullCount * fullStitchFactor +
        s.halfCount * halfStitchFactor +
        s.backstitchLength * backstitchFactor +
        s.knotCount * knotFactor) *
      cellLengthMeters *
      WASTE_FACTOR;

    // Meters of full 6-strand skein equivalent
    const skeinMeters = singleStrandMeters * strandRatio;
    s.metersUsed = singleStrandMeters;
    s.skeins =
      singleStrandMeters > 0 ? Math.max(1, Math.ceil(skeinMeters / SKEIN_LENGTH_METERS)) : 0;
  }

  return stats;
}

export function getTotalSummary(stats: Map<number, ColorUsageStats>) {
  let full = 0;
  let half = 0;
  let backstitchLen = 0;
  let knots = 0;
  let skeins = 0;
  let activeColors = 0;

  stats.forEach((s) => {
    full += s.fullCount;
    half += s.halfCount;
    backstitchLen += s.backstitchLength;
    knots += s.knotCount;
    skeins += s.skeins;
    if (s.fullCount > 0 || s.halfCount > 0 || s.backstitchLength > 0 || s.knotCount > 0) {
      activeColors++;
    }
  });

  return { full, half, backstitchLen, knots, skeins, activeColors };
}
