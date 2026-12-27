import React, { useMemo } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { PatternPaletteEntry } from '../types';
import { rgbToLab } from '../utils/colorUtils';

interface BottomPaletteBarProps {
  palette: PatternPaletteEntry[];
  selectedColorId: number;
  onSelectColor: (colorId: number) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
}

/**
 * Convert sRGB (0..255) to HSL (h in 0..360, s/l in 0..1) for intuitive chromatic sorting.
 */
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;

  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;

  return [h * 360, s, l];
}

/**
 * Sort palette entries in smooth chromatic (color) order:
 * neutrals (white → gray → black) first, then chromatic colors ordered by hue bucket & lightness.
 */
function sortPaletteChromatically(entries: PatternPaletteEntry[]): PatternPaletteEntry[] {
  return entries
    .map((entry) => {
      const [h, s] = rgbToHsl(entry.r, entry.g, entry.b);
      const [L, a, b] = rgbToLab(entry.r, entry.g, entry.b);
      const chroma = Math.hypot(a, b);
      // Treat very low-chroma / low-saturation shades as neutrals (whites, grays, blacks)
      const isNeutral = chroma < 9 || s < 0.085 || L > 95 || L < 10;
      // Rotate hue slightly so reds start cleanly and transition red -> orange -> yellow -> green -> cyan -> blue -> violet
      const hueRotated = (h + 10) % 360;
      const hueBucket = Math.floor(hueRotated / 24);
      return { entry, isNeutral, hueBucket, hueRotated, L };
    })
    .sort((x, y) => {
      if (x.isNeutral !== y.isNeutral) return x.isNeutral ? -1 : 1;
      if (x.isNeutral && y.isNeutral) return y.L - x.L; // Light to dark for neutrals
      if (x.hueBucket !== y.hueBucket) return x.hueBucket - y.hueBucket;
      return y.L - x.L; // Light to dark inside each color family
    })
    .map((item) => item.entry);
}

export const BottomPaletteBar: React.FC<BottomPaletteBarProps> = ({
  palette,
  selectedColorId,
  onSelectColor,
  isOpen,
  onToggleOpen,
}) => {
  const sortedPalette = useMemo(() => sortPaletteChromatically(palette), [palette]);

  if (palette.length === 0) return null;

  return (
    <div className="shrink-0 bg-white dark:bg-[#161B22] border-t border-[#DDE1E6] dark:border-[#262D38] select-none">
      {/* Slim collapse/expand strip */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        title={isOpen ? 'Скрыть нижнюю палитру' : 'Показать нижнюю палитру'}
        className="w-full h-5 flex items-center justify-center gap-1.5 text-[10px] font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#1E2530] hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
      >
        {isOpen ? (
          <ChevronDown className="w-3.5 h-3.5" />
        ) : (
          <ChevronUp className="w-3.5 h-3.5" />
        )}
        <span className="leading-none">Палитра ({palette.length})</span>
      </button>

      {/* Pure color squares sorted chromatically */}
      {isOpen && (
        <div className="px-2.5 pb-2 pt-0.5 flex flex-wrap items-center gap-1 max-h-[82px] overflow-y-auto">
          {sortedPalette.map((entry) => {
            const isSelected = entry.id === selectedColorId;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => onSelectColor(entry.id)}
                title={`${entry.brand} ${entry.code} — ${entry.name}`}
                aria-label={`${entry.brand} ${entry.code}`}
                aria-pressed={isSelected}
                style={{ backgroundColor: entry.hex }}
                className={`w-6 h-6 shrink-0 rounded-[3px] transition-transform cursor-pointer border ${
                  isSelected
                    ? 'scale-110 z-10 border-white dark:border-[#0E1116] ring-2 ring-[#0F766E] dark:ring-[#2DD4BF] shadow-sm'
                    : 'border-black/20 dark:border-white/20 hover:scale-105'
                } ${!entry.visible ? 'opacity-30' : ''}`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
