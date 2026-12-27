import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { FlossColor, PatternPaletteEntry } from '../types';
import { TOTAL_SYMBOLS } from '../data/symbols';
import { SymbolIcon } from './SymbolIcon';
import { getContrastColor } from '../utils/colorUtils';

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
  onClose: () => void;
  onGenerate: (colorId: number, threshold: number, strands: 1 | 2 | 3, replaceExisting: boolean) => void;
}

export const AutoBackstitchModal: React.FC<AutoBackstitchModalProps> = ({
  isOpen,
  palette,
  defaultColorId,
  onClose,
  onGenerate,
}) => {
  const [threshold, setThreshold] = useState(55);
  const [strands, setStrands] = useState<1 | 2 | 3>(1);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [colorId, setColorId] = useState(defaultColorId);

  useEffect(() => {
    if (isOpen && palette.length > 0) {
      const exists = palette.some((p) => p.id === defaultColorId);
      setColorId(exists ? defaultColorId : palette[0].id);
    }
  }, [isOpen, defaultColorId, palette]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-sm bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#181C21] dark:text-[#E6EDF3]">
            Авто-бэкстич по контурам
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530]">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="space-y-3">
          <label className="block text-xs text-slate-600 dark:text-slate-300">
            Цвет контура
            <select
              value={colorId}
              onChange={(e) => setColorId(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-900 dark:text-slate-100"
            >
              {palette.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.brand} {p.code} — {p.name}
                </option>
              ))}
            </select>
          </label>

          <div>
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300 mb-1">
              <span>Порог контрастности</span>
              <span className="font-mono tabular-nums">{threshold}</span>
            </div>
            <input
              type="range"
              min={15}
              max={140}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
              <span>Больше линий</span>
              <span>Только резкие края</span>
            </div>
          </div>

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
              onGenerate(colorId, threshold, strands, replaceExisting);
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
