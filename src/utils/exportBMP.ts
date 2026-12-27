import { PatternProject } from '../types';
import { getSymbolChar } from '../data/symbols';
import { computeProjectStats } from './stats';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Encodes an uncompressed 24-bit BMP image strictly 1 pixel = 1 stitch.
 * Ideal for HobbyWare Pattern Maker "File -> Import Images".
 */
export function buildUncompressed24BitBMP(project: PatternProject): ArrayBuffer {
  const width = project.width;
  const height = project.height;
  // Each BMP scanline must be padded to a multiple of 4 bytes
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelDataSize = rowStride * height;
  const headerSize = 54; // 14-byte file header + 40-byte BITMAPINFOHEADER
  const fileSize = headerSize + pixelDataSize;

  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);

  // BITMAPFILEHEADER (14 bytes)
  view.setUint8(0, 0x42); // 'B'
  view.setUint8(1, 0x4d); // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint32(10, headerSize, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true); // biSize
  view.setInt32(18, width, true); // biWidth
  view.setInt32(22, height, true); // biHeight (positive = bottom-up)
  view.setUint16(26, 1, true); // biPlanes
  view.setUint16(28, 24, true); // biBitCount
  view.setUint32(30, 0, true); // biCompression = BI_RGB (uncompressed)
  view.setUint32(34, pixelDataSize, true); // biSizeImage
  view.setInt32(38, 2835, true); // biXPelsPerMeter (~72 DPI)
  view.setInt32(42, 2835, true); // biYPelsPerMeter
  view.setUint32(46, 0, true);
  view.setUint32(50, 0, true);

  const colorMap = new Map(project.palette.map((c) => [c.id, c]));
  const bytes = new Uint8Array(buffer);

  // Empty cell defaults to pure white canvas (255, 255, 255)
  for (let y = 0; y < height; y++) {
    // BMP rows are stored bottom-to-top
    const bmpRow = height - 1 - y;
    const rowOffset = headerSize + bmpRow * rowStride;

    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const cid = project.fullStitches[idx] || project.halfStitches[idx] || 0;
      const entry = cid > 0 ? colorMap.get(cid) : undefined;
      const pxOffset = rowOffset + x * 3;
      if (entry) {
        bytes[pxOffset] = entry.b;
        bytes[pxOffset + 1] = entry.g;
        bytes[pxOffset + 2] = entry.r;
      } else {
        bytes[pxOffset] = 255;
        bytes[pxOffset + 1] = 255;
        bytes[pxOffset + 2] = 255;
      }
    }
  }

  return buffer;
}

/**
 * Generates semicolon-delimited CSV thread key with UTF-8 BOM for Pattern Maker / Excel.
 */
export function buildPaletteKeyCSV(project: PatternProject): string {
  const stats = computeProjectStats(project);
  const header = 'code;name;hex;symbol;full_stitches;half_stitches;backstitch_len;knots;skeins';
  const rows = project.palette.map((entry) => {
    const s = stats.get(entry.id);
    const code = entry.brand === 'Custom' ? entry.code : `${entry.brand} ${entry.code}`;
    const symbol = getSymbolChar(entry.symbolIndex);
    const cleanName = entry.name.replace(/;/g, ',');
    return [
      code,
      cleanName,
      entry.hex,
      symbol,
      s?.fullCount ?? 0,
      s?.halfCount ?? 0,
      (s?.backstitchLength ?? 0).toFixed(1),
      s?.knotCount ?? 0,
      s?.skeins ?? 0,
    ].join(';');
  });

  return '\uFEFF' + [header, ...rows].join('\r\n');
}

export function exportPatternMakerBMP(project: PatternProject): void {
  const safeName = project.title.replace(/[^\wа-яА-ЯёЁ\-]+/g, '_').replace(/^_+|_+$/g, '') || 'pattern';
  const bmpBuffer = buildUncompressed24BitBMP(project);
  downloadBlob(new Blob([bmpBuffer], { type: 'image/bmp' }), `${safeName}_PM_1px.bmp`);
}

export function exportPaletteKeyCSV(project: PatternProject): void {
  const safeName = project.title.replace(/[^\wа-яА-ЯёЁ\-]+/g, '_').replace(/^_+|_+$/g, '') || 'pattern';
  const csv = buildPaletteKeyCSV(project);
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${safeName}_key.csv`);
}

export function exportPatternMakerBundle(project: PatternProject): void {
  exportPatternMakerBMP(project);
  setTimeout(() => exportPaletteKeyCSV(project), 250);
}
