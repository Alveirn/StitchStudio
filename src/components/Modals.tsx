import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import { FlossColor, PatternPaletteEntry } from '../types';
import { TOTAL_SYMBOLS } from '../data/symbols';
import { SymbolIcon } from './SymbolIcon';
import { getContrastColor } from '../utils/colorUtils';
import {
  DEFAULT_HOTKEYS,
  HOTKEY_ITEMS,
  HotkeyActionId,
  HotkeysMap,
  eventToHotkey,
  formatHotkey,
} from '../utils/hotkeys';

interface SymbolPickerModalProps {
  isOpen: boolean;
  entry: PatternPaletteEntry | null;
  onClose: () => void;
  onSelect: (symbolIndex: number) => void;
}

export const SymbolPickerModal: React.FC<SymbolPickerModalProps> = ({
  isOpen,
  entry,
  onClose,
  onSelect,
}) => {
  if (!isOpen || !entry) return null;
  const fg = getContrastColor(entry.r, entry.g, entry.b);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-lg bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#DDE1E6] dark:border-[#262D38]">
          <div className="text-sm font-bold text-[#181C21] dark:text-[#E6EDF3]">
            Выбор символа для {entry.brand} {entry.code}
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530]">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>
        <div className="p-4 grid grid-cols-10 sm:grid-cols-13 gap-1.5 max-h-[60vh] overflow-y-auto">
          {Array.from({ length: TOTAL_SYMBOLS }).map((_, idx) => (
            <button
              key={idx}
              onClick={() => {
                onSelect(idx);
                onClose();
              }}
              className={`rounded border overflow-hidden transition-transform hover:scale-110 ${
                entry.symbolIndex === idx
                  ? 'border-[#0F766E] dark:border-[#14B8A6] ring-2 ring-teal-500'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <SymbolIcon symbolIndex={idx} size={30} bgColor={entry.hex} fgColor={fg} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

interface ThreadCatalogModalProps {
  isOpen: boolean;
  title: string;
  catalog: FlossColor[];
  onClose: () => void;
  onSelect: (floss: FlossColor) => void;
}

export const ThreadCatalogModal: React.FC<ThreadCatalogModalProps> = ({
  isOpen,
  title,
  catalog,
  onClose,
  onSelect,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.slice(0, 200);
    return catalog
      .filter(
        (c) =>
          c.code.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.hex.toLowerCase().includes(q)
      )
      .slice(0, 200);
  }, [catalog, query]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-md max-h-[82vh] flex flex-col bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#DDE1E6] dark:border-[#262D38]">
          <div className="text-sm font-bold text-[#181C21] dark:text-[#E6EDF3]">{title}</div>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530]">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>
        <div className="p-3 border-b border-[#DDE1E6] dark:border-[#262D38]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по номеру, названию или hex..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-900 dark:text-slate-100 outline-none focus:border-teal-600"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-[#EBEEF2] dark:divide-[#212731]">
          {filtered.map((floss) => (
            <button
              key={`${floss.brand}-${floss.code}`}
              onClick={() => {
                onSelect(floss);
                onClose();
              }}
              className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1C222C]"
            >
              <span
                className="w-7 h-7 rounded border border-black/15 shrink-0"
                style={{ backgroundColor: floss.hex }}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {floss.brand} {floss.code}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {floss.name}
                </div>
              </div>
              <span className="text-[11px] font-mono text-slate-400">{floss.hex}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

interface MergeColorModalProps {
  isOpen: boolean;
  source: PatternPaletteEntry | null;
  palette: PatternPaletteEntry[];
  onClose: () => void;
  onMerge: (sourceId: number, targetId: number) => void;
}

export const MergeColorModal: React.FC<MergeColorModalProps> = ({
  isOpen,
  source,
  palette,
  onClose,
  onMerge,
}) => {
  if (!isOpen || !source) return null;
  const targets = palette.filter((p) => p.id !== source.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-md max-h-[80vh] flex flex-col bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#DDE1E6] dark:border-[#262D38]">
          <div className="text-sm font-bold text-[#181C21] dark:text-[#E6EDF3]">
            Объединить {source.brand} {source.code} с цветом:
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530]">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-[#EBEEF2] dark:divide-[#212731]">
          {targets.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                onMerge(source.id, t.id);
                onClose();
              }}
              className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1C222C]"
            >
              <span
                className="w-6 h-6 rounded border border-black/15 shrink-0"
                style={{ backgroundColor: t.hex }}
              />
              <div className="min-w-0">
                <div className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {t.brand} {t.code}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t.name}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

interface DeleteColorModalProps {
  isOpen: boolean;
  entry: PatternPaletteEntry | null;
  onClose: () => void;
  onDeleteNearest: (id: number) => void;
  onDeleteErase: (id: number) => void;
}

export const DeleteColorModal: React.FC<DeleteColorModalProps> = ({
  isOpen,
  entry,
  onClose,
  onDeleteNearest,
  onDeleteErase,
}) => {
  if (!isOpen || !entry) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-sm bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#181C21] dark:text-[#E6EDF3]">
            Удалить {entry.brand} {entry.code}?
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530]">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Выберите, что сделать с существующими крестиками, бэкстичем и узелками этого цвета.
        </p>
        <div className="flex flex-col gap-2">
          <button
            onClick={() => {
              onDeleteNearest(entry.id);
              onClose();
            }}
            className="w-full py-2 text-xs font-semibold rounded-md bg-[#0F766E] hover:bg-[#0D625B] dark:bg-[#14B8A6] dark:hover:bg-[#0D9488] text-white dark:text-slate-950"
          >
            Заменить на ближайший по CIEDE2000
          </button>
          <button
            onClick={() => {
              onDeleteErase(entry.id);
              onClose();
            }}
            className="w-full py-2 text-xs font-semibold rounded-md border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            Стереть (оставить пустую канву)
          </button>
          <button
            onClick={onClose}
            className="w-full py-1.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
};

interface AutoBackstitchModalProps {
  isOpen: boolean;
  palette: PatternPaletteEntry[];
  defaultColorId: number;
  hasSourceImage: boolean;
  onClose: () => void;
  onGenerate: (
    colorId: number,
    threshold: number,
    strands: 1 | 2 | 3,
    replaceExisting: boolean,
    mode: 'source-vector' | 'grid-contours',
    minChainLength: number,
    style: 'dark-lines' | 'long-contours' | 'both',
    colorMode: 'adaptive' | 'fixed'
  ) => void;
}

export const AutoBackstitchModal: React.FC<AutoBackstitchModalProps> = ({
  isOpen,
  palette,
  defaultColorId,
  hasSourceImage,
  onClose,
  onGenerate,
}) => {
  const [mode, setMode] = useState<'source-vector' | 'grid-contours'>(
    hasSourceImage ? 'source-vector' : 'grid-contours'
  );
  const [style, setStyle] = useState<'dark-lines' | 'long-contours' | 'both'>('dark-lines');
  const [colorMode, setColorMode] = useState<'adaptive' | 'fixed'>('adaptive');
  const [threshold, setThreshold] = useState(58);
  const [minChainLength, setMinChainLength] = useState(14);
  const [strands, setStrands] = useState<1 | 2 | 3>(1);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [colorId, setColorId] = useState(defaultColorId);

  useEffect(() => {
    if (isOpen && palette.length > 0) {
      const exists = palette.some((p) => p.id === defaultColorId);
      setColorId(exists ? defaultColorId : palette[0].id);
      setMode(hasSourceImage ? 'source-vector' : 'grid-contours');
    }
  }, [isOpen, defaultColorId, palette, hasSourceImage]);

  if (!isOpen) return null;

  const findDarkPreset = () => {
    const sorted = palette
      .slice()
      .sort((a, b) => 0.299 * a.r + 0.587 * a.g + 0.114 * a.b - (0.299 * b.r + 0.587 * b.g + 0.114 * b.b));
    if (sorted[0]) setColorId(sorted[0].id);
  };

  const findGoldPreset = () => {
    const gold = palette.find((p) => p.code === '3821' || p.code === '3820' || p.code === '728' || p.code === '3822');
    if (gold) {
      setColorId(gold.id);
      return;
    }
    const warm = palette
      .slice()
      .sort((a, b) => (b.r * 1.1 + b.g * 0.9 - b.b) - (a.r * 1.1 + a.g * 0.9 - a.b));
    if (warm[0]) setColorId(warm[0].id);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-md bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#181C21] dark:text-[#E6EDF3]">
            Выделить тонкие линии в бэкстич
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530]">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="space-y-3">
          {hasSourceImage && (
            <>
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 dark:bg-[#0E1116] rounded-md">
                <button
                  onClick={() => setMode('source-vector')}
                  className={`py-1.5 px-2 text-[11px] font-medium rounded ${
                    mode === 'source-vector'
                      ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6] shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  По фото (вектор)
                </button>
                <button
                  onClick={() => setMode('grid-contours')}
                  className={`py-1.5 px-2 text-[11px] font-medium rounded ${
                    mode === 'grid-contours'
                      ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6] shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  По клеткам схемы
                </button>
              </div>

              {mode === 'source-vector' && (
                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Какие линии искать
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 dark:bg-[#0E1116] rounded-md">
                    {(
                      [
                        ['dark-lines', 'Ветки и штрихи'],
                        ['long-contours', 'Длинные края'],
                        ['both', 'Оба типа'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => setStyle(val)}
                        className={`py-1.5 px-1 text-[10.5px] font-medium rounded ${
                          style === val
                            ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6] shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-slate-600 dark:text-slate-300">Цвет нити</span>
              {mode === 'source-vector' && (
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    onClick={() => setColorMode('adaptive')}
                    className={
                      colorMode === 'adaptive'
                        ? 'font-semibold text-[#0F766E] dark:text-[#2DD4BF]'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }
                  >
                    Авто (по фото)
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <button
                    onClick={() => setColorMode('fixed')}
                    className={
                      colorMode === 'fixed'
                        ? 'font-semibold text-[#0F766E] dark:text-[#2DD4BF]'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }
                  >
                    Один цвет
                  </button>
                </div>
              )}
            </div>

            {colorMode === 'fixed' || mode === 'grid-contours' ? (
              <div className="space-y-1.5">
                <select
                  value={colorId}
                  onChange={(e) => setColorId(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-900 dark:text-slate-100"
                >
                  {palette.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand} {p.code} — {p.name}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    onClick={findDarkPreset}
                    className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 underline"
                  >
                    Тёмный
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <button
                    onClick={findGoldPreset}
                    className="text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    Золотой
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#0E1116] border border-[#DDE1E6] dark:border-[#262D38] rounded-md px-2.5 py-1.5">
                Цвет каждой линии подбирается по исходному фото и ближайшей нити CIEDE2000 (на светлых зонах без жёсткого чёрного).
              </p>
            )}
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300 mb-1">
              <span>Порог чувствительности</span>
              <span className="font-mono tabular-nums">{threshold}</span>
            </div>
            <input
              type="range"
              min={25}
              max={130}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
              <span>Больше деталей</span>
              <span>Только чёткие линии</span>
            </div>
          </div>

          {mode === 'source-vector' && (
            <div>
              <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300 mb-1">
                <span>Фильтр мелких штрихов (мин. длина)</span>
                <span className="font-mono tabular-nums">{minChainLength} px</span>
              </div>
              <input
                type="range"
                min={8}
                max={36}
                value={minChainLength}
                onChange={(e) => setMinChainLength(Number(e.target.value))}
                className="w-full"
              />
            </div>
          )}

          <div>
            <div className="text-xs text-slate-600 dark:text-slate-300 mb-1">
              Толщина нити (сложения)
            </div>
            <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 dark:bg-[#0E1116] rounded-md">
              {([1, 2, 3] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStrands(s)}
                  className={`py-1.5 text-xs font-mono font-semibold rounded ${
                    strands === s
                      ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6] shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
              className="accent-teal-600"
            />
            <span>Заменить существующие линии бэкстича</span>
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs rounded-md border border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-300"
          >
            Отмена
          </button>
          <button
            onClick={() => {
              onGenerate(
                colorId,
                threshold,
                strands,
                replaceExisting,
                mode,
                minChainLength,
                style,
                mode === 'source-vector' ? colorMode : 'fixed'
              );
              onClose();
            }}
            className="px-4 py-1.5 text-xs font-semibold rounded-md bg-[#0F766E] hover:bg-[#0D625B] dark:bg-[#14B8A6] dark:hover:bg-[#0D9488] text-white dark:text-slate-950"
          >
            Сгенерировать
          </button>
        </div>
      </div>
    </div>
  );
};

interface HotkeysModalProps {
  isOpen: boolean;
  hotkeys: HotkeysMap;
  onChangeHotkeys: (next: HotkeysMap) => void;
  onClose: () => void;
}

export const HotkeysModal: React.FC<HotkeysModalProps> = ({
  isOpen,
  hotkeys,
  onChangeHotkeys,
  onClose,
}) => {
  const [capturingId, setCapturingId] = useState<HotkeyActionId | null>(null);
  const [conflictNote, setConflictNote] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setCapturingId(null);
      setConflictNote(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!capturingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setCapturingId(null);
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        onChangeHotkeys({ ...hotkeys, [capturingId]: '' });
        setConflictNote(null);
        setCapturingId(null);
        return;
      }

      const combo = eventToHotkey(e);
      if (!combo) return;

      if (combo === 'Ctrl+KeyZ' || combo === 'Ctrl+KeyY' || combo === 'Ctrl+Shift+KeyZ') {
        setConflictNote('Сочетания Ctrl+Z / Ctrl+Y зарезервированы для отмены и повтора.');
        return;
      }

      const next: HotkeysMap = { ...hotkeys };
      let clearedLabel: string | null = null;
      for (const item of HOTKEY_ITEMS) {
        if (item.id !== capturingId && next[item.id] === combo) {
          next[item.id] = '';
          clearedLabel = item.label;
        }
      }
      next[capturingId] = combo;
      onChangeHotkeys(next);
      setConflictNote(
        clearedLabel
          ? `Клавиша ${formatHotkey(combo)} переназначена (снята с «${clearedLabel}»).`
          : null
      );
      setCapturingId(null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturingId, hotkeys, onChangeHotkeys]);

  if (!isOpen) return null;

  const toolItems = HOTKEY_ITEMS.filter((item) => item.group === 'tools');
  const viewItems = HOTKEY_ITEMS.filter((item) => item.group === 'view');

  const renderGroup = (title: string, items: typeof HOTKEY_ITEMS) => (
    <div className="space-y-1.5">
      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
        {title}
      </div>
      <div className="divide-y divide-[#EBEEF2] dark:divide-[#212731] rounded-lg border border-[#DDE1E6] dark:border-[#262D38] overflow-hidden">
        {items.map((item) => {
          const isCapturing = capturingId === item.id;
          const binding = hotkeys[item.id];
          return (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 px-3 py-2 bg-white dark:bg-[#161B22]"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                  {item.label}
                </div>
                {item.hint && (
                  <div className="text-[10.5px] text-slate-400 truncate">{item.hint}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setConflictNote(null);
                  setCapturingId(isCapturing ? null : item.id);
                }}
                className={`min-w-[88px] px-2.5 py-1 rounded-md border text-[11px] font-mono font-semibold text-center transition-colors cursor-pointer shrink-0 ${
                  isCapturing
                    ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/12 dark:bg-[#14B8A6]/18 text-[#0F766E] dark:text-[#2DD4BF]'
                    : binding
                      ? 'border-[#DDE1E6] dark:border-[#303946] bg-slate-50 dark:bg-[#0E1116] text-slate-800 dark:text-slate-200 hover:border-teal-500'
                      : 'border-dashed border-slate-300 dark:border-slate-700 text-slate-400 hover:border-slate-400'
                }`}
              >
                {isCapturing ? 'Нажмите...' : formatHotkey(binding)}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-lg max-h-[86vh] flex flex-col bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#DDE1E6] dark:border-[#262D38]">
          <div>
            <h3 className="text-sm font-bold text-[#181C21] dark:text-[#E6EDF3]">
              Настройка горячих клавиш
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Кликните по клавише и нажмите новую. Esc — отмена, Backspace — очистить.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530]"
          >
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {conflictNote && (
            <div className="px-3 py-2 rounded-md border border-amber-300/70 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-300">
              {conflictNote}
            </div>
          )}
          {renderGroup('Инструменты', toolItems)}
          {renderGroup('Вид и кисть', viewItems)}
          <div className="text-[11px] text-slate-400 px-1">
            Клавиши привязаны к физической позиции и работают в любой раскладке (EN/RU). Отмена/повтор: Ctrl+Z / Ctrl+Y.
          </div>
        </div>

        <div className="px-4 py-3 border-t border-[#DDE1E6] dark:border-[#262D38] flex items-center justify-between gap-2 bg-slate-50/60 dark:bg-[#0E1116]/60">
          <button
            type="button"
            onClick={() => {
              onChangeHotkeys({ ...DEFAULT_HOTKEYS });
              setConflictNote(null);
              setCapturingId(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2530]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Сбросить по умолчанию
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold rounded-md bg-[#0F766E] hover:bg-[#0D625B] dark:bg-[#14B8A6] dark:hover:bg-[#0D9488] text-white dark:text-slate-950"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
