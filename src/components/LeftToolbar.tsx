import React from 'react';
import {
  CircleDot,
  Eraser,
  Eye,
  Hand,
  Image as ImageIcon,
  PaintBucket,
  PenTool,
  Pipette,
  Replace,
  Slash,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { EraserMode, ToolType } from '../types';

interface LeftToolbarProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  halfStitchDir: 1 | 2;
  onHalfStitchDirChange: (dir: 1 | 2) => void;
  backstitchStrands: 1 | 2 | 3;
  onBackstitchStrandsChange: (strands: 1 | 2 | 3) => void;
  eraserMode: EraserMode;
  onEraserModeChange: (mode: EraserMode) => void;
  highlightSelectedColor: boolean;
  onToggleHighlight: () => void;
  underlayEnabled: boolean;
  onToggleUnderlay: () => void;
  underlayOpacity: number;
  onUnderlayOpacityChange: (val: number) => void;
  hasSourceImage: boolean;
  onOpenAutoBackstitch: () => void;
  onCleanupConfetti: () => void;
}

const TOOLS: { id: ToolType; label: string; shortcut: string; icon: React.ReactNode }[] = [
  { id: 'pan', label: 'Перемещение холста', shortcut: 'Пробел', icon: <Hand className="w-4 h-4" /> },
  { id: 'full', label: 'Полный крест', shortcut: 'B', icon: <X className="w-4 h-4 stroke-[2.6]" /> },
  { id: 'half', label: 'Полукрест', shortcut: 'H', icon: <Slash className="w-4 h-4" /> },
  { id: 'backstitch', label: 'Бэкстич (нить)', shortcut: 'L', icon: <PenTool className="w-4 h-4" /> },
  { id: 'knot', label: 'Французский узелок', shortcut: 'K', icon: <CircleDot className="w-4 h-4" /> },
  { id: 'fill', label: 'Заливка', shortcut: 'G', icon: <PaintBucket className="w-4 h-4" /> },
  { id: 'eyedropper', label: 'Пипетка', shortcut: 'I', icon: <Pipette className="w-4 h-4" /> },
  { id: 'replace', label: 'Замена цвета по всей схеме', shortcut: 'R', icon: <Replace className="w-4 h-4" /> },
  { id: 'eraser', label: 'Ластик', shortcut: 'E', icon: <Eraser className="w-4 h-4" /> },
];

export const LeftToolbar: React.FC<LeftToolbarProps> = ({
  activeTool,
  onSelectTool,
  halfStitchDir,
  onHalfStitchDirChange,
  backstitchStrands,
  onBackstitchStrandsChange,
  eraserMode,
  onEraserModeChange,
  highlightSelectedColor,
  onToggleHighlight,
  underlayEnabled,
  onToggleUnderlay,
  underlayOpacity,
  onUnderlayOpacityChange,
  hasSourceImage,
  onOpenAutoBackstitch,
  onCleanupConfetti,
}) => {
  return (
    <aside className="w-14 xl:w-[196px] shrink-0 flex flex-col bg-white dark:bg-[#161B22] border-r border-[#DDE1E6] dark:border-[#262D38] overflow-y-auto select-none">
      {/* Main tools */}
      <div className="p-2 flex flex-col gap-0.5">
        <div className="hidden xl:block px-2 pt-1 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          Инструменты
        </div>
        {TOOLS.map((t) => {
          const active = activeTool === t.id;
          return (
            <button
              key={t.id}
              onClick={() => onSelectTool(t.id)}
              title={`${t.label} (${t.shortcut})`}
              className={`flex items-center justify-center xl:justify-start gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#0F766E]/12 dark:bg-[#14B8A6]/18 text-[#0F766E] dark:text-[#2DD4BF]'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2530]'
              }`}
            >
              <span className="shrink-0">{t.icon}</span>
              <span className="hidden xl:inline truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Contextual tool settings (desktop wide) */}
      <div className="hidden xl:block px-3 py-2.5 border-t border-[#DDE1E6] dark:border-[#262D38] space-y-3">
        {activeTool === 'half' && (
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Направление полукреста
            </div>
            <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 dark:bg-[#0E1116] rounded-md">
              <button
                onClick={() => onHalfStitchDirChange(1)}
                className={`py-1.5 text-xs font-mono font-bold rounded ${
                  halfStitchDir === 1
                    ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6] shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                /
              </button>
              <button
                onClick={() => onHalfStitchDirChange(2)}
                className={`py-1.5 text-xs font-mono font-bold rounded ${
                  halfStitchDir === 2
                    ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6] shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                \
              </button>
            </div>
          </div>
        )}

        {activeTool === 'backstitch' && (
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Толщина нити (сложения)
            </div>
            <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 dark:bg-[#0E1116] rounded-md">
              {([1, 2, 3] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => onBackstitchStrandsChange(s)}
                  className={`py-1.5 text-xs font-mono font-semibold rounded ${
                    backstitchStrands === s
                      ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6] shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-snug">
              Привязка к углам и серединам клеток (шаг 0.5).
            </p>
          </div>
        )}

        {activeTool === 'eraser' && (
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Цель ластика
            </div>
            <div className="flex flex-col gap-1">
              {(
                [
                  ['all', 'Всё'],
                  ['stitches', 'Только крестики'],
                  ['backstitch', 'Только бэкстич'],
                  ['knots', 'Только узелки'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => onEraserModeChange(val)}
                  className={`px-2 py-1 text-xs rounded text-left ${
                    eraserMode === val
                      ? 'bg-[#0F766E]/12 dark:bg-[#14B8A6]/18 text-[#0F766E] dark:text-[#2DD4BF] font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E2530]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Automation & View Helpers */}
      <div className="mt-auto p-2 border-t border-[#DDE1E6] dark:border-[#262D38] flex flex-col gap-1">
        <div className="hidden xl:block px-2 pt-0.5 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          Помощники
        </div>

        <button
          onClick={onOpenAutoBackstitch}
          title="Авто-бэкстич по контурам"
          className="flex items-center justify-center xl:justify-start gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530]"
        >
          <Wand2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span className="hidden xl:inline truncate">Авто-бэкстич</span>
        </button>

        <button
          onClick={onCleanupConfetti}
          title="Убрать одиночные крестики (конфетти)"
          className="flex items-center justify-center xl:justify-start gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530]"
        >
          <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span className="hidden xl:inline truncate">Чистка конфетти</span>
        </button>

        <button
          onClick={onToggleHighlight}
          title="Подсветка выбранного цвета"
          className={`flex items-center justify-center xl:justify-start gap-2 px-2.5 py-2 rounded-md text-xs font-medium transition-colors ${
            highlightSelectedColor
              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530]'
          }`}
        >
          <Eye className="w-4 h-4 shrink-0" />
          <span className="hidden xl:inline truncate">Подсветка цвета</span>
        </button>

        <button
          onClick={onToggleUnderlay}
          disabled={!hasSourceImage}
          title="Подложка исходного изображения"
          className={`flex items-center justify-center xl:justify-start gap-2 px-2.5 py-2 rounded-md text-xs font-medium transition-colors disabled:opacity-40 ${
            underlayEnabled && hasSourceImage
              ? 'bg-[#0F766E]/12 dark:bg-[#14B8A6]/18 text-[#0F766E] dark:text-[#2DD4BF]'
              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530]'
          }`}
        >
          <ImageIcon className="w-4 h-4 shrink-0" />
          <span className="hidden xl:inline truncate">Подложка</span>
        </button>

        {hasSourceImage && (
          <div className="hidden xl:block px-2 pt-1 pb-2">
            <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              <span>Прозрачность</span>
              <span className="font-mono tabular-nums">{underlayOpacity}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={underlayOpacity}
              onChange={(e) => onUnderlayOpacityChange(Number(e.target.value))}
              className="w-full"
            />
          </div>
        )}
      </div>
    </aside>
  );
};
