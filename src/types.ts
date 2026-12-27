export type PaletteBrand = 'DMC' | 'Anchor' | 'Gamma' | 'Madeira' | 'Custom';

export interface FlossColor {
  brand: PaletteBrand;
  code: string;
  name: string;
  hex: string;
  r: number;
  g: number;
  b: number;
  lab: [number, number, number];
}

export interface PatternPaletteEntry {
  id: number; // Stable numeric ID (1..N; 0 = empty cell)
  brand: PaletteBrand;
  code: string;
  name: string;
  hex: string;
  r: number;
  g: number;
  b: number;
  symbolIndex: number; // Index into SYMBOLS array (0..103)
  visible: boolean;
  isBackstitchOnly?: boolean;
  defaultStrands: 1 | 2 | 3;
}

export type HalfStitchDir = 'none' | 'fwd' | 'back'; // fwd = '/', back = '\'

export interface BackstitchSegment {
  id: string;
  x1: number; // Grid units, step 0.5
  y1: number;
  x2: number;
  y2: number;
  colorId: number;
  strands: 1 | 2 | 3;
}

export interface FrenchKnot {
  id: string;
  x: number; // Grid units, step 0.5 (corners & cell centers)
  y: number;
  colorId: number;
}

export type ViewMode = 'stitches' | 'solid' | 'symbols' | 'color-symbols';

export type ToolType =
  | 'pan'
  | 'full'
  | 'half'
  | 'backstitch'
  | 'knot'
  | 'fill'
  | 'eyedropper'
  | 'eraser'
  | 'replace';

export type EraserMode = 'all' | 'stitches' | 'backstitch' | 'knots';

export type BrushShape = 'square' | 'circle';

export type ResizeAlgorithm = 'area-average' | 'nearest';

export type ConversionMode = 'artistic' | 'classic';

export type DitherMode = 'none' | 'bayer2x2' | 'floyd-steinberg' | 'atkinson';

export interface LayerVisibility {
  grid: boolean;
  fullStitches: boolean;
  halfStitches: boolean;
  backstitch: boolean;
  knots: boolean;
  underlay: boolean;
}

export interface CropRect {
  x: number; // Normalized 0..1
  y: number;
  w: number;
  h: number;
}

export interface ImageAdjustments {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  gamma: number; // 0.5..2.0 (1.0 = neutral)
  sharpness: number; // 0..100
}

export interface ConversionSettings {
  width: number;
  height: number;
  fabricCount: number; // 9, 11, 14, 16, 18, 20, 25, 28, 32
  fabricType: 'Aida' | 'Evenweave';
  mode: ConversionMode;
  resizeAlgorithm: ResizeAlgorithm;
  brand: PaletteBrand;
  maxColors: number; // 2..200
  dedupeFloss: boolean;
  bilateralStrength: number; // 0..100 (edge-preserving texture smoothing)
  ditherMode: DitherMode;
  ditherStrength: number; // 0..100
  confettiStrength: number; // 0..5 (max connected component size to absorb)
  adjustments: ImageAdjustments;
  crop: CropRect;
}

export interface PatternProject {
  version: number;
  title: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  width: number;
  height: number;
  fabricCount: number;
  fabricType: 'Aida' | 'Evenweave';
  defaultStrands: 1 | 2 | 3;
  brand: PaletteBrand;
  palette: PatternPaletteEntry[];
  // Flat arrays of length width * height
  // fullStitches[idx] = paletteEntry.id or 0 (empty)
  fullStitches: number[];
  // halfStitches[idx] = paletteEntry.id or 0 (empty)
  halfStitches: number[];
  // halfDirs[idx] = 0 (none), 1 ('/'), 2 ('\')
  halfDirs: number[];
  backstitch: BackstitchSegment[];
  knots: FrenchKnot[];
  sourceImageDataUrl?: string | null;
}

export interface ColorUsageStats {
  colorId: number;
  fullCount: number;
  halfCount: number;
  backstitchLength: number; // in grid cells
  knotCount: number;
  skeins: number;
  metersUsed: number;
}

export interface CanvasCountOption {
  count: number;
  type: 'Aida' | 'Evenweave';
  label: string;
  stitchesPerInch: number; // For evenweave over-2 stitching, effective stitches/inch = count/2
}

export const CANVAS_COUNT_OPTIONS: CanvasCountOption[] = [
  { count: 9, type: 'Aida', label: 'Aida 9', stitchesPerInch: 9 },
  { count: 11, type: 'Aida', label: 'Aida 11', stitchesPerInch: 11 },
  { count: 14, type: 'Aida', label: 'Aida 14', stitchesPerInch: 14 },
  { count: 16, type: 'Aida', label: 'Aida 16', stitchesPerInch: 16 },
  { count: 18, type: 'Aida', label: 'Aida 18', stitchesPerInch: 18 },
  { count: 20, type: 'Aida', label: 'Aida 20', stitchesPerInch: 20 },
  { count: 25, type: 'Evenweave', label: 'Равномерка 25 (через 2)', stitchesPerInch: 12.5 },
  { count: 28, type: 'Evenweave', label: 'Равномерка 28 (через 2)', stitchesPerInch: 14 },
  { count: 32, type: 'Evenweave', label: 'Равномерка 32 (через 2)', stitchesPerInch: 16 },
];

export function getStitchesPerInch(fabricCount: number, fabricType: 'Aida' | 'Evenweave'): number {
  return fabricType === 'Evenweave' ? fabricCount / 2 : fabricCount;
}

export function getPhysicalSizeCm(
  width: number,
  height: number,
  fabricCount: number,
  fabricType: 'Aida' | 'Evenweave'
): { widthCm: number; heightCm: number } {
  const spi = getStitchesPerInch(fabricCount, fabricType);
  return {
    widthCm: (width / spi) * 2.54,
    heightCm: (height / spi) * 2.54,
  };
}
