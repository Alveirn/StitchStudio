import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileCode2,
  FileImage,
  FileJson,
  FileText,
  FolderOpen,
  Grid,
  ImagePlus,
  Keyboard,
  Layers,
  Moon,
  Redo2,
  Sun,
  Undo2,
} from 'lucide-react';
import { LayerVisibility, ViewMode } from '../types';

interface TopBarProps {
  projectTitle: string;
  onTitleChange: (title: string) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenImport: () => void;
  onLoadDemo: () => void;
  onExportOXS: () => void;
  onExportBMPBundle: () => void;
  onExportPDF: () => void;
  onExportProjectJSON: () => void;
  onImportProjectJSON: (file: File) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenHotkeys: () => void;
  isExportingPDF: boolean;
}

const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'stitches', label: 'Стежки' },
  { id: 'solid', label: 'Блоки' },
  { id: 'symbols', label: 'Символы' },
  { id: 'color-symbols', label: 'Цвет + Симв.' },
];

export const TopBar: React.FC<TopBarProps> = ({
  projectTitle,
  onTitleChange,
  viewMode,
  onViewModeChange,
  layers,
  onToggleLayer,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenImport,
  onLoadDemo,
  onExportOXS,
  onExportBMPBundle,
  onExportPDF,
  onExportProjectJSON,
  onImportProjectJSON,
  theme,
  onToggleTheme,
  onOpenHotkeys,
  isExportingPDF,
}) => {
  const [exportOpen, setExportOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<HTMLDivElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (layersRef.current && !layersRef.current.contains(e.target as Node)) {
        setLayersOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const layerItems: { key: keyof LayerVisibility; label: string }[] = [
    { key: 'grid', label: 'Сетка и линейки' },
    { key: 'fullStitches', label: 'Полные кресты' },
    { key: 'halfStitches', label: 'Полукресты' },
    { key: 'backstitch', label: 'Бэкстич' },
    { key: 'knots', label: 'Французские узелки' },
    { key: 'underlay', label: 'Подложка оригинала' },
  ];

  return (
    <header className="h-12 shrink-0 flex items-center justify-between gap-3 px-3 bg-white dark:bg-[#161B22] border-b border-[#DDE1E6] dark:border-[#262D38] z-30">
      {/* Left: Brand & Project Title */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-[15px] font-bold tracking-tight text-[#0F766E] dark:text-[#14B8A6] whitespace-nowrap shrink-0">
          StitchStudio
        </span>
        <span className="text-slate-300 dark:text-slate-700 select-none">|</span>
        <input
          type="text"
          value={projectTitle}
          onChange={(e) => onTitleChange(e.target.value)}
          aria-label="Название схемы"
          className="bg-transparent text-sm font-medium text-[#181C21] dark:text-[#E6EDF3] border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-400 rounded px-1.5 py-0.5 outline-none w-36 xl:w-48 truncate"
        />
      </div>

      {/* Center: Display Mode Switcher + Layers + Undo/Redo */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden lg:flex items-center p-0.5 bg-slate-100 dark:bg-[#0E1116] border border-[#DDE1E6] dark:border-[#262D38] rounded-lg">
          {VIEW_MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => onViewModeChange(m.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === m.id
                  ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#14B8A6] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Layers dropdown */}
        <div className="relative" ref={layersRef}>
          <button
            onClick={() => setLayersOpen((o) => !o)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22] hover:bg-slate-50 dark:hover:bg-[#1E2530] text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Слои</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {layersOpen && (
            <div className="absolute right-0 mt-1.5 w-52 bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-lg shadow-xl p-1.5 z-50">
              {layerItems.map((item) => (
                <button
                  key={item.key}
                  onClick={() => onToggleLayer(item.key)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-left text-slate-700 dark:text-slate-200"
                >
                  <span>{item.label}</span>
                  <span
                    className={`w-3.5 h-3.5 rounded border flex items-center justify-center text-[10px] font-bold ${
                      layers[item.key]
                        ? 'bg-[#0F766E] dark:bg-[#14B8A6] border-[#0F766E] dark:border-[#14B8A6] text-white dark:text-slate-950'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {layers[item.key] ? '✓' : ''}
                  </span>
                </button>
              ))}
              <button
                onClick={() => onToggleLayer('grid')}
                className="hidden"
                aria-hidden="true"
              >
                <Grid />
              </button>
            </div>
          )}
        </div>

        {/* Undo / Redo */}
        <div className="flex items-center border border-[#DDE1E6] dark:border-[#262D38] rounded-md overflow-hidden">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title="Отменить (Ctrl+Z)"
            className="p-1.5 hover:bg-slate-100 dark:hover:bg-[#1E2530] disabled:opacity-35 text-slate-700 dark:text-slate-200"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-[#DDE1E6] dark:bg-[#262D38]" />
          <button
            onClick={onRedo}
            disabled={!canRedo}
            title="Повторить (Ctrl+Y)"
            className="p-1.5 hover:bg-slate-100 dark:hover:bg-[#1E2530] disabled:opacity-35 text-slate-700 dark:text-slate-200"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Import, Demo, Export, Theme */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onLoadDemo}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22] hover:bg-slate-50 dark:hover:bg-[#1E2530] text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
        >
          Демо-схема
        </button>

        <button
          onClick={onOpenImport}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F766E] hover:bg-[#0D625B] dark:bg-[#14B8A6] dark:hover:bg-[#0D9488] text-white dark:text-slate-950 transition-colors whitespace-nowrap shrink-0"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>Загрузить фото</span>
        </button>

        <div className="relative" ref={exportRef}>
          <button
            onClick={() => setExportOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22] hover:bg-slate-50 dark:hover:bg-[#1E2530] text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExportingPDF ? 'PDF...' : 'Экспорт'}</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>

          {exportOpen && (
            <div className="absolute right-0 mt-1.5 w-64 bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-lg shadow-xl p-1.5 z-50">
              <button
                onClick={() => {
                  setExportOpen(false);
                  onExportOXS();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-left text-slate-800 dark:text-slate-100"
              >
                <FileCode2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <div>
                  <div className="font-semibold">Схема .OXS (XML)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Saga, WinStitch, FlossCross
                  </div>
                </div>
              </button>

              <button
                onClick={() => {
                  setExportOpen(false);
                  onExportBMPBundle();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-left text-slate-800 dark:text-slate-100"
              >
                <FileImage className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <div>
                  <div className="font-semibold">Pattern Maker (.BMP + CSV)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    24-bit 1 px = 1 крест и ключ
                  </div>
                </div>
              </button>

              <button
                onClick={() => {
                  setExportOpen(false);
                  onExportPDF();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-left text-slate-800 dark:text-slate-100"
              >
                <FileText className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <div>
                  <div className="font-semibold">Печатная схема .PDF</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    А4 листы с перекрытием 3 кл.
                  </div>
                </div>
              </button>

              <div className="my-1 border-t border-[#DDE1E6] dark:border-[#262D38]" />

              <button
                onClick={() => {
                  setExportOpen(false);
                  onExportProjectJSON();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-left text-slate-700 dark:text-slate-200"
              >
                <FileJson className="w-4 h-4 opacity-70 shrink-0" />
                <span>Сохранить проект (.json)</span>
              </button>

              <button
                onClick={() => {
                  setExportOpen(false);
                  jsonInputRef.current?.click();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-left text-slate-700 dark:text-slate-200"
              >
                <FolderOpen className="w-4 h-4 opacity-70 shrink-0" />
                <span>Открыть проект (.json)</span>
              </button>
            </div>
          )}
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportProjectJSON(f);
              e.target.value = '';
            }}
          />
        </div>

        <button
          onClick={onOpenHotkeys}
          title="Настройка горячих клавиш"
          aria-label="Настройка горячих клавиш"
          className="p-1.5 rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22] hover:bg-slate-50 dark:hover:bg-[#1E2530] text-slate-700 dark:text-slate-200 shrink-0"
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          aria-label="Переключить тему"
          className="p-1.5 rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22] hover:bg-slate-50 dark:hover:bg-[#1E2530] text-slate-700 dark:text-slate-200 shrink-0"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
      </div>
    </header>
  );
};
