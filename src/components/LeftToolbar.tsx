import React from 'react';
import {
  Circle,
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
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { BrushShape, EraserMode, ToolType } from '../types';
import { HotkeyActionId, HotkeysMap, formatHotkey } from '../utils/hotkeys';

interface LeftToolbarProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  halfStitchDir: 1 | 2;
  onHalfStitchDirChange: (dir: 1 | 2) => void;
  backstitchStrands: 1 | 2 | 3;
  onBackstitchStrandsChange: (strands: 1 | 2 | 3) => void;
  eraserMode: EraserMode;
  onEraserModeChange: (mode: EraserMode) => void;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  brushShape: BrushShape;
  onBrushShapeChange: (shape: BrushShape) => void;
  eraserSize: number;
  onEraserSizeChange: (size: number) => void;
  eraserShape: BrushShape;
  onEraserShapeChange: (shape: BrushShape) => void;
  highlightSelectedColor: boolean;
  onToggleHighlight: () => void;
  underlayEnabled: boolean;
  onToggleUnderlay: () => void;
  underlayOpacity: number;
  onUnderlayOpacityChange: (val: number) => void;
  hasSourceImage: boolean;
  backstitchCount: number;
  knotsCount: number;
  onOpenAutoBackstitch: () => void;
  onDetectSparkleKnots: () => void;
  onClearAllBackstitch: () => void;
  onClearAllKnots: () => void;
  onCleanupConfetti: () => void;
  hotkeys: HotkeysMap;
}

const BRUSH_PRESETS = [1, 2, 3, 4, 5];

interface BrushControlsProps {
  label: string;
  size: number;
  shape: BrushShape;
  onSizeChange: (size: number) => void;
  onShapeChange: (shape: BrushShape) => void;
}

const BrushControls: React.FC<BrushControlsProps> = ({
  label,
  size,
  shape,
  onSizeChange,
  onShapeChange,
}) => (
  <div className="space-y-2">
    <div className="flex items-center justify-between text-[11px]">
      <span className="font-semibold text-slate-500 dark:text-slate-400">{label}</span>
      <span className="font-mono font-semibold tabular-nums text-[#0F766E] dark:text-[#2DD4BF]">
        {size}×{size}
      </span>
    </div>

    {/* Shape toggle */}
    <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 dark:bg-[#0E1116] rounded-md">
      <button
        type="button"
        onClick={() => onShapeChange('square')}
        title="Квадратная кисть"
        className={`flex items-center justify-center gap-1 py-1 text-[11px] font-medium rounded transition-colors ${
          shape === 'square'
            ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#2DD4BF] shadow-xs'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        <Square className="w-3 h-3" />
        <span>Квадрат</span>
      </button>
      <button
        type="button"
        onClick={() => onShapeChange('circle')}
        title="Круглая кисть"
        className={`flex items-center justify-center gap-1 py-1 text-[11px] font-medium rounded transition-colors ${
          shape === 'circle'
            ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#2DD4BF] shadow-xs'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        <Circle className="w-3 h-3" />
        <span>Круг</span>
      </button>
    </div>

    {/* Quick size presets */}
    <div className="grid grid-cols-5 gap-1">
      {BRUSH_PRESETS.map((preset) => (
        <button
          key={preset}
          type="button"
          onClick={() => onSizeChange(preset)}
          title={`${preset}×${preset}`}
          className={`py-1 text-[10.5px] font-mono font-semibold rounded border transition-colors ${
            size === preset
              ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/12 dark:bg-[#14B8A6]/18 text-[#0F766E] dark:text-[#2DD4BF]'
              : 'border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E2530]'
          }`}
        >
          {preset}
        </button>
      ))}
    </div>

    {/* Continuous slider up to 15x15 */}
    <input
      type="range"
      min={1}
      max={15}
      value={size}
      onChange={(e) => onSizeChange(Number(e.target.value))}
      className="w-full"
      aria-label={`${label}: ${size}×${size}`}
    />
  </div>
);

const TOOLS: { id: ToolType; label: string; actionId: HotkeyActionId; icon: React.ReactNode }[] = [
  { id: 'pan', label: 'Перемещение холста', actionId: 'toolPan', icon: <Hand className="w-4 h-4" /> },
  { id: 'full', label: 'Полный крест', actionId: 'toolFull', icon: <X className="w-4 h-4 stroke-[2.6]" /> },
  { id: 'half', label: 'Полукрест', actionId: 'toolHalf', icon: <Slash className="w-4 h-4" /> },
  { id: 'backstitch', label: 'Бэкстич (нить)', actionId: 'toolBackstitch', icon: <PenTool className="w-4 h-4" /> },
  { id: 'knot', label: 'Французский узелок', actionId: 'toolKnot', icon: <CircleDot className="w-4 h-4" /> },
  { id: 'fill', label: 'Заливка', actionId: 'toolFill', icon: <PaintBucket className="w-4 h-4" /> },
  { id: 'eyedropper', label: 'Пипетка', actionId: 'toolEyedropper', icon: <Pipette className="w-4 h-4" /> },
  { id: 'replace', label: 'Замена цвета по всей схеме', actionId: 'toolReplace', icon: <Replace className="w-4 h-4" /> },
  { id: 'eraser', label: 'Ластик', actionId: 'toolEraser', icon: <Eraser className="w-4 h-4" /> },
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
  brushSize,
  onBrushSizeChange,
  brushShape,
  onBrushShapeChange,
  eraserSize,
  onEraserSizeChange,
  eraserShape,
  onEraserShapeChange,
  highlightSelectedColor,
  onToggleHighlight,
  underlayEnabled,
  onToggleUnderlay,
  underlayOpacity,
  onUnderlayOpacityChange,
  hasSourceImage,
  backstitchCount,
  knotsCount,
  onOpenAutoBackstitch,
  onDetectSparkleKnots,
  onClearAllBackstitch,
  onClearAllKnots,
  onCleanupConfetti,
  hotkeys,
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
          const hk = hotkeys[t.actionId];
          const hkLabel = hk ? formatHotkey(hk) : '';
          return (
            <button
              key={t.id}
              onClick={() => onSelectTool(t.id)}
              title={hkLabel ? `${t.label} (${hkLabel})` : t.label}
              className={`flex items-center justify-center xl:justify-between gap-2 px-2.5 py-2 rounded-md text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#0F766E]/12 dark:bg-[#14B8A6]/18 text-[#0F766E] dark:text-[#2DD4BF]'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2530]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="shrink-0">{t.icon}</span>
                <span className="hidden xl:inline truncate">{t.label}</span>
              </span>
              {hkLabel && (
                <span className="hidden xl:inline text-[10px] font-mono opacity-45 shrink-0">
                  {hkLabel}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Contextual tool settings (desktop wide) */}
      <div className="hidden xl:block px-3 py-2.5 border-t border-[#DDE1E6] dark:border-[#262D38] space-y-3">
        {activeTool === 'full' && (
          <BrushControls
            label="Размер крестика"
            size={brushSize}
            shape={brushShape}
            onSizeChange={onBrushSizeChange}
            onShapeChange={onBrushShapeChange}
          />
        )}

        {activeTool === 'half' && (
          <div className="space-y-3">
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
            <BrushControls
              label="Размер кисти"
              size={brushSize}
              shape={brushShape}
              onSizeChange={onBrushSizeChange}
              onShapeChange={onBrushShapeChange}
            />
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
          <div className="space-y-3">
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
            {(eraserMode === 'all' || eraserMode === 'stitches') && (
              <BrushControls
                label="Размер ластика"
                size={eraserSize}
                shape={eraserShape}
                onSizeChange={onEraserSizeChange}
                onShapeChange={onEraserShapeChange}
              />
            )}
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
          title="Выделить тонкие линии в бэкстич"
          className="flex items-center justify-center xl:justify-start gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530]"
        >
          <Wand2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span className="hidden xl:inline truncate">Линии → бэкстич</span>
        </button>

        <button
          onClick={onDetectSparkleKnots}
          disabled={!hasSourceImage}
          title="Мелкие светлые точки → французские узелки"
          className="flex items-center justify-center xl:justify-start gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530] disabled:opacity-40"
        >
          <CircleDot className="w-4 h-4 text-amber-500 shrink-0" />
          <span className="hidden xl:inline truncate">Точки → фрузелки</span>
        </button>

        <button
          onClick={onClearAllBackstitch}
          disabled={backstitchCount === 0}
          title={`Удалить все бэкстичи (${backstitchCount})`}
          className="flex items-center justify-center xl:justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-700 dark:disabled:hover:text-slate-200 transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline truncate">Удалить бэкстичи</span>
          </span>
          {backstitchCount > 0 && (
            <span className="hidden xl:inline font-mono text-[10px] tabular-nums opacity-75">
              {backstitchCount}
            </span>
          )}
        </button>

        <button
          onClick={onClearAllKnots}
          disabled={knotsCount === 0}
          title={`Удалить все точки / французские узелки (${knotsCount})`}
          className="flex items-center justify-center xl:justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-700 dark:disabled:hover:text-slate-200 transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline truncate">Удалить все точки</span>
          </span>
          {knotsCount > 0 && (
            <span className="hidden xl:inline font-mono text-[10px] tabular-nums opacity-75">
              {knotsCount}
            </span>
          )}
        </button>

        <button
          onClick={onCleanupConfetti}
          title="Поглотить мелкие группы крестиков (конфетти)"
          className="flex items-center justify-center xl:justify-start gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530]"
        >
          <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span className="hidden xl:inline truncate">Чистка конфетти</span>
        </button>

        <button
          onClick={onToggleHighlight}
          title={
            hotkeys.toggleHighlight
              ? `Подсветка выбранного цвета (${formatHotkey(hotkeys.toggleHighlight)})`
              : 'Подсветка выбранного цвета'
          }
          className={`flex items-center justify-center xl:justify-between gap-2 px-2.5 py-2 rounded-md text-xs font-medium transition-colors ${
            highlightSelectedColor
              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530]'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Eye className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline truncate">Подсветка цвета</span>
          </span>
          {hotkeys.toggleHighlight && (
            <span className="hidden xl:inline text-[10px] font-mono opacity-45 shrink-0">
              {formatHotkey(hotkeys.toggleHighlight)}
            </span>
          )}
        </button>

        <button
          onClick={onToggleUnderlay}
          disabled={!hasSourceImage}
          title={
            hotkeys.toggleUnderlay
              ? `Подложка исходного изображения (${formatHotkey(hotkeys.toggleUnderlay)})`
              : 'Подложка исходного изображения'
          }
          className={`flex items-center justify-center xl:justify-between gap-2 px-2.5 py-2 rounded-md text-xs font-medium transition-colors disabled:opacity-40 ${
            underlayEnabled && hasSourceImage
              ? 'bg-[#0F766E]/12 dark:bg-[#14B8A6]/18 text-[#0F766E] dark:text-[#2DD4BF]'
              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530]'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <ImageIcon className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline truncate">Подложка</span>
          </span>
          {hotkeys.toggleUnderlay && (
            <span className="hidden xl:inline text-[10px] font-mono opacity-45 shrink-0">
              {formatHotkey(hotkeys.toggleUnderlay)}
            </span>
          )}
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
