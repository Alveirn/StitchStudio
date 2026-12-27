/**
 * 104 crisp, distinct vector symbols suitable for Canvas2D, SVG UI, and jsPDF vector charts.
 * Inspired by HobbyWare Pattern Maker for Cross Stitch symbol sets.
 */

export interface SymbolDef {
  id: number;
  char: string; // Compact fallback character for CSV/OXS exports
  name: string;
}

// 104 printable single-character identifiers for OXS/CSV keys
const EXPORT_CHARS = [
  '●', '○', '■', '□', '▲', '△', '▼', '▽', '◆', '◇',
  '★', '☆', '✚', '×', '╱', '╲', '═', '║', '◩', '◪',
  '◐', '◑', '◒', '◓', '◈', '◉', '◎', '▣', '▤', '▥',
  '▦', '▧', '▨', '▩', '▪', '▫', '◀', '▶', '◁', '▷',
  '♥', '♠', '♣', '♦', 'A', 'B', 'C', 'D', 'E', 'F',
  'G', 'H', 'K', 'L', 'M', 'N', 'P', 'R', 'S', 'T',
  'U', 'V', 'W', 'X', 'Y', 'Z', '2', '3', '4', '5',
  '6', '7', '8', '9', '=', '+', '#', '$', '%', '&',
  '@', '?', '!', '§', 'Ω', 'Δ', 'Π', 'Σ', 'Φ', 'Ψ',
  '∞', '≈', '≠', '≤', '≥', '⌂', '↕', '↔', '↑', '↓',
  '←', '→', '⬡', '⬢',
];

export const TOTAL_SYMBOLS = EXPORT_CHARS.length;

export function getSymbolChar(index: number): string {
  const safe = ((index % TOTAL_SYMBOLS) + TOTAL_SYMBOLS) % TOTAL_SYMBOLS;
  return EXPORT_CHARS[safe];
}

// Glyph-based indices starting at 44..101 (clean uppercase letters, digits, math & Greek)
const TEXT_GLYPHS: Record<number, string> = {
  44: 'A', 45: 'B', 46: 'C', 47: 'D', 48: 'E', 49: 'F',
  50: 'G', 51: 'H', 52: 'K', 53: 'L', 54: 'M', 55: 'N',
  56: 'P', 57: 'R', 58: 'S', 59: 'T', 60: 'U', 61: 'V',
  62: 'W', 63: 'X', 64: 'Y', 65: 'Z', 66: '2', 67: '3',
  68: '4', 69: '5', 70: '6', 71: '7', 72: '8', 73: '9',
  74: '=', 75: '+', 76: '#', 77: '$', 78: '%', 79: '&',
  80: '@', 81: '?', 82: '!', 83: '§', 84: 'Ω', 85: 'Δ',
  86: 'Π', 87: 'Σ', 88: 'Φ', 89: 'Ψ', 90: '∞', 91: '≈',
  92: '≠', 93: '≤', 94: '≥', 95: '⌂', 96: '↕', 97: '↔',
  98: '↑', 99: '↓', 100: '←', 101: '→',
};

/**
 * Draws a crisp vector symbol centered at (cx, cy) inside a square of size `size`.
 */
export function drawSymbolOnCanvas(
  ctx: CanvasRenderingContext2D,
  symbolIndex: number,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  const idx = ((symbolIndex % TOTAL_SYMBOLS) + TOTAL_SYMBOLS) % TOTAL_SYMBOLS;
  const r = size * 0.34;
  const lw = Math.max(0.8, size * 0.1);

  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // High-readability character glyphs for indexes 44..101
  if (TEXT_GLYPHS[idx]) {
    ctx.font = `700 ${Math.max(6, size * 0.68)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(TEXT_GLYPHS[idx], cx, cy + size * 0.03);
    ctx.restore();
    return;
  }

  switch (idx) {
    case 0: // Solid circle
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 1: // Hollow circle
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 2: // Solid square
      ctx.fillRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      break;
    case 3: // Hollow square
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      break;
    case 4: // Up triangle solid
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy + r * 0.85);
      ctx.lineTo(cx - r, cy + r * 0.85);
      ctx.closePath();
      ctx.fill();
      break;
    case 5: // Up triangle hollow
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy + r * 0.85);
      ctx.lineTo(cx - r, cy + r * 0.85);
      ctx.closePath();
      ctx.stroke();
      break;
    case 6: // Down triangle solid
      ctx.beginPath();
      ctx.moveTo(cx, cy + r);
      ctx.lineTo(cx + r, cy - r * 0.85);
      ctx.lineTo(cx - r, cy - r * 0.85);
      ctx.closePath();
      ctx.fill();
      break;
    case 7: // Down triangle hollow
      ctx.beginPath();
      ctx.moveTo(cx, cy + r);
      ctx.lineTo(cx + r, cy - r * 0.85);
      ctx.lineTo(cx - r, cy - r * 0.85);
      ctx.closePath();
      ctx.stroke();
      break;
    case 8: // Diamond solid
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();
      break;
    case 9: // Diamond hollow
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.stroke();
      break;
    case 10: // 5-point star solid
    case 11: { // 5-point star hollow
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? r * 1.08 : r * 0.48;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (idx === 10) ctx.fill();
      else ctx.stroke();
      break;
    }
    case 12: { // Bold plus
      const w = r * 0.55;
      ctx.fillRect(cx - r, cy - w / 2, r * 2, w);
      ctx.fillRect(cx - w / 2, cy - r, w, r * 2);
      break;
    }
    case 13: // Thick X
      ctx.lineWidth = lw * 1.35;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.85, cy - r * 0.85);
      ctx.lineTo(cx + r * 0.85, cy + r * 0.85);
      ctx.moveTo(cx + r * 0.85, cy - r * 0.85);
      ctx.lineTo(cx - r * 0.85, cy + r * 0.85);
      ctx.stroke();
      break;
    case 14: // Slash /
      ctx.lineWidth = lw * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.8, cy + r * 0.85);
      ctx.lineTo(cx + r * 0.8, cy - r * 0.85);
      ctx.stroke();
      break;
    case 15: // Backslash \
      ctx.lineWidth = lw * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.8, cy - r * 0.85);
      ctx.lineTo(cx + r * 0.8, cy + r * 0.85);
      ctx.stroke();
      break;
    case 16: // Double horizontal bars
      ctx.fillRect(cx - r, cy - r * 0.55, r * 2, r * 0.38);
      ctx.fillRect(cx - r, cy + r * 0.18, r * 2, r * 0.38);
      break;
    case 17: // Double vertical bars
      ctx.fillRect(cx - r * 0.55, cy - r, r * 0.38, r * 2);
      ctx.fillRect(cx + r * 0.18, cy - r, r * 0.38, r * 2);
      break;
    case 18: // Square upper-left half filled
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.9, cy - r * 0.9);
      ctx.lineTo(cx + r * 0.9, cy - r * 0.9);
      ctx.lineTo(cx - r * 0.9, cy + r * 0.9);
      ctx.closePath();
      ctx.fill();
      break;
    case 19: // Square lower-right half filled
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.9, cy + r * 0.9);
      ctx.lineTo(cx + r * 0.9, cy - r * 0.9);
      ctx.lineTo(cx - r * 0.9, cy + r * 0.9);
      ctx.closePath();
      ctx.fill();
      break;
    case 20: // Left half circle
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI / 2, (3 * Math.PI) / 2);
      ctx.fill();
      break;
    case 21: // Right half circle
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      break;
    case 22: // Bottom half circle
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI);
      ctx.fill();
      break;
    case 23: // Top half circle
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
      ctx.fill();
      break;
    case 24: // Diamond with inner diamond
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.45);
      ctx.lineTo(cx + r * 0.45, cy);
      ctx.lineTo(cx, cy + r * 0.45);
      ctx.lineTo(cx - r * 0.45, cy);
      ctx.closePath();
      ctx.fill();
      break;
    case 25: // Bullseye solid dot
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 26: // Double ring
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 27: // Square with inner dot
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      ctx.fillRect(cx - r * 0.38, cy - r * 0.38, r * 0.76, r * 0.76);
      break;
    case 28: // Square with horizontal line
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.9, cy);
      ctx.lineTo(cx + r * 0.9, cy);
      ctx.stroke();
      break;
    case 29: // Square with vertical line
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.9);
      ctx.lineTo(cx, cy + r * 0.9);
      ctx.stroke();
      break;
    case 30: // Square with plus
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.9, cy);
      ctx.lineTo(cx + r * 0.9, cy);
      ctx.moveTo(cx, cy - r * 0.9);
      ctx.lineTo(cx, cy + r * 0.9);
      ctx.stroke();
      break;
    case 31: // Square with diagonal /
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.9, cy + r * 0.9);
      ctx.lineTo(cx + r * 0.9, cy - r * 0.9);
      ctx.stroke();
      break;
    case 32: // Square with diagonal \
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.9, cy - r * 0.9);
      ctx.lineTo(cx + r * 0.9, cy + r * 0.9);
      ctx.stroke();
      break;
    case 33: // Square with X
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.9, cy - r * 0.9);
      ctx.lineTo(cx + r * 0.9, cy + r * 0.9);
      ctx.moveTo(cx + r * 0.9, cy - r * 0.9);
      ctx.lineTo(cx - r * 0.9, cy + r * 0.9);
      ctx.stroke();
      break;
    case 34: // Small solid square
      ctx.fillRect(cx - r * 0.55, cy - r * 0.55, r * 1.1, r * 1.1);
      break;
    case 35: // Small hollow square
      ctx.strokeRect(cx - r * 0.55, cy - r * 0.55, r * 1.1, r * 1.1);
      break;
    case 36: // Left triangle solid
      ctx.beginPath();
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r * 0.85, cy - r);
      ctx.lineTo(cx + r * 0.85, cy + r);
      ctx.closePath();
      ctx.fill();
      break;
    case 37: // Right triangle solid
      ctx.beginPath();
      ctx.moveTo(cx + r, cy);
      ctx.lineTo(cx - r * 0.85, cy - r);
      ctx.lineTo(cx - r * 0.85, cy + r);
      ctx.closePath();
      ctx.fill();
      break;
    case 38: // Left triangle hollow
      ctx.beginPath();
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r * 0.85, cy - r);
      ctx.lineTo(cx + r * 0.85, cy + r);
      ctx.closePath();
      ctx.stroke();
      break;
    case 39: // Right triangle hollow
      ctx.beginPath();
      ctx.moveTo(cx + r, cy);
      ctx.lineTo(cx - r * 0.85, cy - r);
      ctx.lineTo(cx - r * 0.85, cy + r);
      ctx.closePath();
      ctx.stroke();
      break;
    case 40: // Heart
      ctx.beginPath();
      ctx.moveTo(cx, cy + r * 0.9);
      ctx.bezierCurveTo(cx - r * 1.25, cy + r * 0.1, cx - r * 1.1, cy - r * 0.95, cx, cy - r * 0.35);
      ctx.bezierCurveTo(cx + r * 1.1, cy - r * 0.95, cx + r * 1.25, cy + r * 0.1, cx, cy + r * 0.9);
      ctx.fill();
      break;
    case 41: // Spade
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.bezierCurveTo(cx + r * 1.1, cy - r * 0.1, cx + r * 1.1, cy + r * 0.65, cx, cy + r * 0.3);
      ctx.bezierCurveTo(cx - r * 1.1, cy + r * 0.65, cx - r * 1.1, cy - r * 0.1, cx, cy - r);
      ctx.fill();
      ctx.fillRect(cx - r * 0.18, cy + r * 0.25, r * 0.36, r * 0.65);
      break;
    case 42: // Club
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.42, r * 0.42, 0, Math.PI * 2);
      ctx.arc(cx - r * 0.44, cy + r * 0.14, r * 0.42, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.44, cy + r * 0.14, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(cx - r * 0.18, cy + r * 0.25, r * 0.36, r * 0.65);
      break;
    case 43: // Diamond tall
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 1.05);
      ctx.lineTo(cx + r * 0.68, cy);
      ctx.lineTo(cx, cy + r * 1.05);
      ctx.lineTo(cx - r * 0.68, cy);
      ctx.closePath();
      ctx.fill();
      break;
    case 102: // Hexagon hollow
    case 103: { // Hexagon solid
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 - Math.PI / 2;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (idx === 103) ctx.fill();
      else ctx.stroke();
      break;
    }
    default:
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 2);
      ctx.fill();
  }

  ctx.restore();
}

export function getTextGlyph(symbolIndex: number): string | null {
  const idx = ((symbolIndex % TOTAL_SYMBOLS) + TOTAL_SYMBOLS) % TOTAL_SYMBOLS;
  return TEXT_GLYPHS[idx] ?? null;
}
