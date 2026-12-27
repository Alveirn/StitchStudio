import React, { useMemo, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Merge,
  PenTool,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ColorUsageStats,
  PaletteBrand,
  PatternPaletteEntry,
} from '../types';
import { getBrandCount, getBrandDisplayName } from '../data/palettes';
import { getContrastColor } from '../utils/colorUtils';
import { SymbolIcon } from './SymbolIcon';

interface RightPalettePanelProps {
  palette: PatternPaletteEntry[];
  stats: Map<number, ColorUsageStats>;
  selectedColorId: number;
  brand: PaletteBrand;
  customPaletteCount: number;
  onSelectColor: (id: number) => void;
  onToggleVisibility: (id: number) => void;
  onOpenSymbolPicker: (id: number) => void;
  onOpenChangeThread: (id: number) => void;
  onOpenMergeColor: (id: number) => void;
  onOpenDeleteColor: (id: number) => void;
  onToggleBackstitchOnly: (id: number) => void;
  onAddThread: () => void;
  onImportCustomPalette: (file: File) => void;
  onChangeBrandConvert: (brand: PaletteBrand) => void;
}

export const RightPalettePanel: React.FC<RightPalettePanelProps> = ({
  palette,
  stats,
  selectedColorId,
  brand,
  customPaletteCount,
  onSelectColor,
  onToggleVisibility,
  onOpenSymbolPicker,
  onOpenChangeThread,
  onOpenMergeColor,
  onOpenDeleteColor,
  onToggleBackstitchOnly,
  onAddThread,
  onImportCustomPalette,
  onChangeBrandConvert,
}) => {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'backstitch'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return palette.filter((entry) => {
      if (tab === 'backstitch') {
        const s = stats.get(entry.id);
        if (!entry.isBackstitchOnly && !(s && s.backstitchLength > 0)) return false;
      }
      if (!q) return true;
      return (
        entry.code.toLowerCase().includes(q) ||
        entry.name.toLowerCase().includes(q) ||
        entry.brand.toLowerCase().includes(q)
      );
    });
  }, [palette, stats, search, tab]);

  const totalSkeins = useMemo(() => {
    let t = 0;
    stats.forEach((s) => (t += s.skeins));
    return t;
  }, [stats]);

  const selectedEntry = palette.find((p) => p.id === selectedColorId) || null;

  return (
    <aside className="w-[300px] xl:w-[328px] shrink-0 flex flex-col bg-white dark:bg-[#161B22] border-l border-[#DDE1E6] dark:border-[#262D38] min-h-0">
      {/* Header & Brand Selection */}
      <div className="p-3 border-b border-[#DDE1E6] dark:border-[#262D38] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold text-[#181C21] dark:text-[#E6EDF3]">
              Палитра нитей
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {palette.length} цв. · ≈ {totalSkeins} мотков (8 м)
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={onAddThread}
              title="Добавить цвет из каталога"
              className="p-1.5 rounded-md border border-[#DDE1E6] dark:border-[#262D38] hover:bg-slate-100 dark:hover:bg-[#1E2530] text-slate-700 dark:text-slate-200"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              title="Импорт своей палитры (.csv / .json)"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-md border border-[#DDE1E6] dark:border-[#262D38] hover:bg-slate-100 dark:hover:bg-[#1E2530] text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <Upload className="w-3 h-3" />
              <span>Своя</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportCustomPalette(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Brand converter select */}
        <div className="space-y-1">
          <select
            value={brand}
            onChange={(e) => onChangeBrandConvert(e.target.value as PaletteBrand)}
            aria-label="Бренд палитры"
            className="w-full px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-800 dark:text-slate-100 outline-none focus:border-teal-600 dark:focus:border-teal-400"
          >
            <option value="DMC">{getBrandDisplayName('DMC')} ({getBrandCount('DMC')} цв.)</option>
            <option value="Anchor">{getBrandDisplayName('Anchor')} ({getBrandCount('Anchor')} цв.)</option>
            <option value="Gamma">{getBrandDisplayName('Gamma')} ({getBrandCount('Gamma')} цв.)</option>
            <option value="Madeira">{getBrandDisplayName('Madeira')} ({getBrandCount('Madeira')} цв.)</option>
            {customPaletteCount > 0 && (
              <option value="Custom">Своя палитра ({customPaletteCount} цв.)</option>
            )}
          </select>
          {(() => {
            const dbCount = brand === 'Custom' ? customPaletteCount : getBrandCount(brand);
            const incomplete = dbCount < 200;
            return (
              <div className={`text-[10.5px] leading-snug ${incomplete ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
                В базе {brand === 'Custom' ? 'своей палитры' : brand}: <span className="font-mono font-semibold tabular-nums">{dbCount}</span> цв.
                {incomplete && ' · неполная база, оттенки могут округляться сильнее.'}
              </div>
            );
          })()}
        </div>

        {/* Search & Tab */}
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Код или название..."
              className="w-full pl-7 pr-2 py-1 text-xs rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-800 dark:text-slate-100 outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>
          <div className="flex p-0.5 bg-slate-100 dark:bg-[#0E1116] rounded-md border border-[#DDE1E6] dark:border-[#262D38]">
            <button
              onClick={() => setTab('all')}
              className={`px-2 py-0.5 text-[11px] font-medium rounded ${
                tab === 'all'
                  ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Все
            </button>
            <button
              onClick={() => setTab('backstitch')}
              className={`px-2 py-0.5 text-[11px] font-medium rounded ${
                tab === 'backstitch'
                  ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Бэкстич
            </button>
          </div>
        </div>
      </div>

      {/* Selected Color Action Bar */}
      {selectedEntry && (
        <div className="px-3 py-2 bg-slate-50 dark:bg-[#0E1116] border-b border-[#DDE1E6] dark:border-[#262D38] flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-3.5 h-3.5 rounded-sm border border-black/15 shrink-0"
              style={{ backgroundColor: selectedEntry.hex }}
            />
            <span className="text-[11px] font-semibold font-mono text-slate-800 dark:text-slate-100 truncate">
              {selectedEntry.brand === 'Custom' ? selectedEntry.code : `${selectedEntry.brand} ${selectedEntry.code}`}
            </span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={() => onOpenChangeThread(selectedEntry.id)}
              title="Сменить номер нити"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#1E2530] text-slate-600 dark:text-slate-300"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onOpenMergeColor(selectedEntry.id)}
              title="Объединить с другим цветом"
              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#1E2530] text-slate-600 dark:text-slate-300"
            >
              <Merge className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onToggleBackstitchOnly(selectedEntry.id)}
              title="Добавить / убрать в списке бэкстича"
              className={`p-1 rounded hover:bg-slate-200 dark:hover:bg-[#1E2530] ${
                selectedEntry.isBackstitchOnly
                  ? 'text-[#0F766E] dark:text-[#14B8A6]'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onOpenDeleteColor(selectedEntry.id)}
              title="Удалить цвет"
              className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-900/30 text-rose-600 dark:text-rose-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Active Colors List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#EBEEF2] dark:divide-[#212731]">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {tab === 'backstitch'
              ? 'Нет нитей бэкстича. Нарисуйте линии или перенесите цвет иконкой пера.'
              : 'Цвета не найдены.'}
          </div>
        ) : (
          filtered.map((entry) => {
            const s = stats.get(entry.id);
            const active = entry.id === selectedColorId;
            const fg = getContrastColor(entry.r, entry.g, entry.b);

            return (
              <div
                key={entry.id}
                onClick={() => onSelectColor(entry.id)}
                className={`group flex items-center gap-2 px-2.5 py-2 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0F766E]/10 dark:bg-[#14B8A6]/15'
                    : 'hover:bg-slate-50 dark:hover:bg-[#1C222C]'
                } ${!entry.visible ? 'opacity-45' : ''}`}
              >
                {/* Clickable Symbol */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenSymbolPicker(entry.id);
                  }}
                  title="Сменить символ"
                  className="rounded border border-black/15 dark:border-white/15 overflow-hidden shrink-0 hover:ring-2 hover:ring-teal-500"
                >
                  <SymbolIcon
                    symbolIndex={entry.symbolIndex}
                    size={26}
                    bgColor={entry.hex}
                    fgColor={fg}
                  />
                </button>

                {/* Color info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold font-mono text-[#181C21] dark:text-[#E6EDF3] truncate">
                      {entry.brand === 'Custom' ? entry.code : `${entry.brand} ${entry.code}`}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                      {s?.skeins ?? 0} м.
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {entry.name}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500 flex items-center gap-1.5 mt-0.5">
                    <span>×{s?.fullCount ?? 0}</span>
                    {(s?.halfCount ?? 0) > 0 && <span>/{s?.halfCount}</span>}
                    {(s?.backstitchLength ?? 0) > 0 && (
                      <span>б/с {s?.backstitchLength.toFixed(1)}</span>
                    )}
                    {(s?.knotCount ?? 0) > 0 && <span>уз.{s?.knotCount}</span>}
                  </div>
                </div>

                {/* Quick visibility toggle */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleVisibility(entry.id);
                  }}
                  title={entry.visible ? 'Скрыть цвет' : 'Показать цвет'}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#262D38] shrink-0"
                >
                  {entry.visible ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
