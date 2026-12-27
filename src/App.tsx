import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Circle, Maximize2, Square, ZoomIn, ZoomOut } from 'lucide-react';
import {
  BackstitchSegment,
  BrushShape,
  ConversionSettings,
  EraserMode,
  FlossColor,
  FrenchKnot,
  LayerVisibility,
  PaletteBrand,
  PatternPaletteEntry,
  PatternProject,
  ToolType,
  ViewMode,
  getPhysicalSizeCm,
} from './types';
import { getPaletteByBrand, parseCustomPaletteFile } from './data/palettes';
import { TOTAL_SYMBOLS } from './data/symbols';
import { deltaE2000, rgbToLab } from './utils/colorUtils';
import {
  ConversionResult,
  cleanupConfetti,
  detectSparkleFrenchKnots,
  extractVectorBackstitchFromSource,
  generateAutoBackstitch,
} from './utils/converter';
import { computeProjectStats, getTotalSummary } from './utils/stats';
import { exportProjectToOXS } from './utils/exportOXS';
import { exportPatternMakerBundle } from './utils/exportBMP';
import { exportProjectToPDF } from './utils/exportPDF';
import {
  loadAutosaveProject,
  loadThemePreference,
  saveAutosaveProject,
  saveThemePreference,
} from './utils/storage';
import { TopBar } from './components/TopBar';
import { LeftToolbar } from './components/LeftToolbar';
import { RightPalettePanel } from './components/RightPalettePanel';
import { BottomPaletteBar } from './components/BottomPaletteBar';
import { PatternCanvas } from './components/PatternCanvas';
import { DEMO_IMAGES, ImageImportModal } from './components/ImageImportModal';
import {
  AutoBackstitchModal,
  DeleteColorModal,
  HotkeysModal,
  MergeColorModal,
  SymbolPickerModal,
  ThreadCatalogModal,
} from './components/Modals';
import { HotkeysMap, eventToHotkey, loadHotkeys, saveHotkeys } from './utils/hotkeys';

const MAX_HISTORY = 60;

interface HistorySnapshot {
  palette: PatternPaletteEntry[];
  fullStitches: number[];
  halfStitches: number[];
  halfDirs: number[];
  backstitch: BackstitchSegment[];
  knots: FrenchKnot[];
}

function createEmptyProject(): PatternProject {
  const w = 80;
  const h = 60;
  const dmc = getPaletteByBrand('DMC', []);
  const seedCodes = ['310', 'BLANC', '321', '725', '699', '797', '921', '898'];
  const palette: PatternPaletteEntry[] = seedCodes
    .map((code) => dmc.find((c) => c.code === code))
    .filter((c): c is FlossColor => Boolean(c))
    .map((c, i) => ({
      id: i + 1,
      brand: c.brand,
      code: c.code,
      name: c.name,
      hex: c.hex,
      r: c.r,
      g: c.g,
      b: c.b,
      symbolIndex: i,
      visible: true,
      defaultStrands: 2,
    }));

  return {
    version: 1,
    title: 'Новая схема',
    author: 'StitchStudio',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    width: w,
    height: h,
    fabricCount: 14,
    fabricType: 'Aida',
    defaultStrands: 2,
    brand: 'DMC',
    palette,
    fullStitches: new Array(w * h).fill(0),
    halfStitches: new Array(w * h).fill(0),
    halfDirs: new Array(w * h).fill(0),
    backstitch: [],
    knots: [],
    sourceImageDataUrl: null,
  };
}

function snapshotOf(p: PatternProject): HistorySnapshot {
  return {
    palette: p.palette.map((x) => ({ ...x })),
    fullStitches: p.fullStitches.slice(),
    halfStitches: p.halfStitches.slice(),
    halfDirs: p.halfDirs.slice(),
    backstitch: p.backstitch.map((x) => ({ ...x })),
    knots: p.knots.map((x) => ({ ...x })),
  };
}

function findDarkestColorId(palette: PatternPaletteEntry[]): number {
  if (palette.length === 0) return 1;
  let best = palette[0];
  let bestLum = Infinity;
  for (const p of palette) {
    const lum = 0.299 * p.r + 0.587 * p.g + 0.114 * p.b;
    if (lum < bestLum) {
      bestLum = lum;
      best = p;
    }
  }
  return best.id;
}

function findBrightWarmColorId(palette: PatternPaletteEntry[]): number {
  if (palette.length === 0) return 1;
  const preferred = palette.find((p) =>
    ['3822', '744', '3823', 'ECRU', '712', '3078'].includes(p.code)
  );
  if (preferred) return preferred.id;
  let best = palette[0];
  let bestLum = -1;
  for (const p of palette) {
    const lum = 0.299 * p.r + 0.587 * p.g + 0.114 * p.b;
    if (lum > bestLum) {
      bestLum = lum;
      best = p;
    }
  }
  return best.id;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Не удалось загрузить изображение'));
    img.src = src;
  });
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());
  const [project, setProject] = useState<PatternProject>(() => createEmptyProject());
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);

  const [historyPast, setHistoryPast] = useState<HistorySnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<HistorySnapshot[]>([]);

  const [viewMode, setViewMode] = useState<ViewMode>('stitches');
  const [layers, setLayers] = useState<LayerVisibility>({
    grid: true,
    fullStitches: true,
    halfStitches: true,
    backstitch: true,
    knots: true,
    underlay: false,
  });

  const [activeTool, setActiveTool] = useState<ToolType>('full');
  const [selectedColorId, setSelectedColorId] = useState(1);
  const [halfStitchDir, setHalfStitchDir] = useState<1 | 2>(1);
  const [backstitchStrands, setBackstitchStrands] = useState<1 | 2 | 3>(1);
  const [eraserMode, setEraserMode] = useState<EraserMode>('all');
  const [brushSize, setBrushSize] = useState(1);
  const [brushShape, setBrushShape] = useState<BrushShape>('square');
  const [eraserSize, setEraserSize] = useState(1);
  const [eraserShape, setEraserShape] = useState<BrushShape>('square');
  const [bottomPaletteOpen, setBottomPaletteOpen] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('stitchstudio:bottomPaletteOpen');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [highlightSelectedColor, setHighlightSelectedColor] = useState(false);
  const [underlayOpacity, setUnderlayOpacity] = useState(40);
  const [zoom, setZoom] = useState(0.5);
  const [fitRequestKey, setFitRequestKey] = useState(0);
  const [hoverCoord, setHoverCoord] = useState<{ x: number; y: number } | null>(null);

  const [customPalette, setCustomPalette] = useState<FlossColor[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [isExportingPDF, setIsExportingPDF] = useState(false);

  // Modals
  const [importOpen, setImportOpen] = useState(false);
  const [symbolPickerId, setSymbolPickerId] = useState<number | null>(null);
  const [changeThreadId, setChangeThreadId] = useState<number | null>(null);
  const [addThreadOpen, setAddThreadOpen] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState<number | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [autoBsOpen, setAutoBsOpen] = useState(false);
  const [hotkeysOpen, setHotkeysOpen] = useState(false);
  const [hotkeys, setHotkeys] = useState<HotkeysMap>(() => loadHotkeys());

  const toastTimerRef = useRef<number | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const bootedRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Apply Tailwind v4 class-based dark mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveThemePreference(theme);
  }, [theme]);

  useEffect(() => {
    saveHotkeys(hotkeys);
  }, [hotkeys]);

  useEffect(() => {
    try {
      window.localStorage.setItem('stitchstudio:bottomPaletteOpen', bottomPaletteOpen ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [bottomPaletteOpen]);

  // Helper to convert one of the bundled demo images in Web Worker
  const loadDemoIllustration = useCallback(
    (demoIdx = 0) => {
      const demo = DEMO_IMAGES[demoIdx % DEMO_IMAGES.length];
      setIsLoadingDemo(true);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const w = demo.recommendedWidth;
        const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
        const maxExtract = 1200;
        const sc = Math.min(1, maxExtract / Math.max(img.naturalWidth, img.naturalHeight));
        const ew = Math.round(img.naturalWidth * sc);
        const eh = Math.round(img.naturalHeight * sc);

        const off = document.createElement('canvas');
        off.width = ew;
        off.height = eh;
        const ctx = off.getContext('2d')!;
        ctx.drawImage(img, 0, 0, ew, eh);
        const imageData = ctx.getImageData(0, 0, ew, eh);

        const uSc = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight));
        const uCanvas = document.createElement('canvas');
        uCanvas.width = Math.round(img.naturalWidth * uSc);
        uCanvas.height = Math.round(img.naturalHeight * uSc);
        uCanvas.getContext('2d')!.drawImage(img, 0, 0, uCanvas.width, uCanvas.height);
        const underlayDataUrl = uCanvas.toDataURL('image/jpeg', 0.85);

        const worker = new Worker(
          new URL('./workers/converterWorker.ts', import.meta.url),
          { type: 'module' }
        );
        worker.onmessage = (e: MessageEvent) => {
          if (e.data.type === 'result') {
            const res = e.data.result as ConversionResult;
            const total = res.width * res.height;
            const nextProj: PatternProject = {
              version: 1,
              title: demo.title,
              author: 'StitchStudio',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              width: res.width,
              height: res.height,
              fabricCount: 14,
              fabricType: 'Aida',
              defaultStrands: 2,
              brand: 'DMC',
              palette: res.palette,
              fullStitches: res.fullStitches,
              halfStitches: new Array(total).fill(0),
              halfDirs: new Array(total).fill(0),
              backstitch: [],
              knots: [],
              sourceImageDataUrl: underlayDataUrl,
            };
            setProject(nextProj);
            setSelectedColorId(res.palette[0]?.id || 1);
            setHistoryPast([]);
            setHistoryFuture([]);
            setFitRequestKey((k) => k + 1);
            setIsLoadingDemo(false);
            showToast(`Загружена демо-схема «${demo.title}» (${res.width}×${res.height}, ${res.palette.length} цв.)`);
            worker.terminate();
          } else if (e.data.type === 'error') {
            setIsLoadingDemo(false);
            showToast('Не удалось обработать демо-изображение');
            worker.terminate();
          }
        };
        worker.onerror = () => {
          setIsLoadingDemo(false);
          worker.terminate();
        };
        worker.postMessage(
          {
            id: 1,
            payload: {
              sourcePixels: imageData.data,
              sourceWidth: ew,
              sourceHeight: eh,
              targetWidth: w,
              targetHeight: h,
              mode: 'artistic',
              resizeAlgorithm: 'area-average',
              adjustments: { brightness: 0, contrast: 0, saturation: 0, gamma: 1.0, sharpness: 0 },
              palette: getPaletteByBrand('DMC', []),
              maxColors: demo.recommendedColors,
              dedupeFloss: true,
              bilateralStrength: 55,
              ditherMode: 'none',
              ditherStrength: 0,
              confettiStrength: 2,
            },
          },
          [imageData.data.buffer]
        );
      };
      img.onerror = () => {
        setIsLoadingDemo(false);
      };
      img.src = demo.url;
    },
    [showToast]
  );

  // Restore autosave on startup or load demo botanical fox immediately
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    loadAutosaveProject().then((saved) => {
      if (saved && saved.palette.length > 0 && saved.fullStitches.some((v) => v > 0)) {
        setProject(saved);
        setSelectedColorId(saved.palette[0].id);
        setFitRequestKey((k) => k + 1);
      } else {
        loadDemoIllustration(0);
      }
    });
  }, [loadDemoIllustration]);

  // Debounced autosave to IndexedDB
  useEffect(() => {
    if (!bootedRef.current) return;
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      saveAutosaveProject(project);
    }, 900);
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [project]);

  const pushHistory = useCallback((curr: PatternProject) => {
    setHistoryPast((prev) => {
      const next = [...prev, snapshotOf(curr)];
      return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
    });
    setHistoryFuture([]);
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setProject((curr) => {
        setHistoryFuture((f) => [snapshotOf(curr), ...f.slice(0, MAX_HISTORY - 1)]);
        return { ...curr, ...last, updatedAt: new Date().toISOString() };
      });
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((prev) => {
      if (prev.length === 0) return prev;
      const nextSnap = prev[0];
      setProject((curr) => {
        setHistoryPast((p) => [...p.slice(-(MAX_HISTORY - 1)), snapshotOf(curr)]);
        return { ...curr, ...nextSnap, updatedAt: new Date().toISOString() };
      });
      return prev.slice(1);
    });
  }, []);

  // Keyboard shortcuts (configurable & layout-independent via event.code)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (hotkeysOpen) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.code === 'KeyY' || (e.shiftKey && e.code === 'KeyZ'))
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (importOpen) return;

      const combo = eventToHotkey(e);
      if (!combo) return;

      if (hotkeys.toolPan && combo === hotkeys.toolPan) {
        e.preventDefault();
        setActiveTool('pan');
      } else if (hotkeys.toolFull && combo === hotkeys.toolFull) {
        e.preventDefault();
        setActiveTool('full');
      } else if (hotkeys.toolHalf && combo === hotkeys.toolHalf) {
        e.preventDefault();
        setActiveTool('half');
      } else if (hotkeys.toolBackstitch && combo === hotkeys.toolBackstitch) {
        e.preventDefault();
        setActiveTool('backstitch');
      } else if (hotkeys.toolKnot && combo === hotkeys.toolKnot) {
        e.preventDefault();
        setActiveTool('knot');
      } else if (hotkeys.toolFill && combo === hotkeys.toolFill) {
        e.preventDefault();
        setActiveTool('fill');
      } else if (hotkeys.toolEyedropper && combo === hotkeys.toolEyedropper) {
        e.preventDefault();
        setActiveTool('eyedropper');
      } else if (hotkeys.toolReplace && combo === hotkeys.toolReplace) {
        e.preventDefault();
        setActiveTool('replace');
      } else if (hotkeys.toolEraser && combo === hotkeys.toolEraser) {
        e.preventDefault();
        setActiveTool('eraser');
      } else if (hotkeys.toggleUnderlay && combo === hotkeys.toggleUnderlay) {
        e.preventDefault();
        if (!project.sourceImageDataUrl) {
          showToast('Подложка доступна после загрузки изображения');
          return;
        }
        setLayers((l) => {
          const next = !l.underlay;
          return { ...l, underlay: next };
        });
      } else if (hotkeys.toggleHighlight && combo === hotkeys.toggleHighlight) {
        e.preventDefault();
        setHighlightSelectedColor((h) => !h);
      } else if (hotkeys.toggleGrid && combo === hotkeys.toggleGrid) {
        e.preventDefault();
        setLayers((l) => ({ ...l, grid: !l.grid }));
      } else if (hotkeys.toggleBottomPalette && combo === hotkeys.toggleBottomPalette) {
        e.preventDefault();
        setBottomPaletteOpen((v) => !v);
      } else if (hotkeys.brushSmaller && combo === hotkeys.brushSmaller) {
        e.preventDefault();
        if (activeTool === 'eraser') setEraserSize((s) => Math.max(1, s - 1));
        else setBrushSize((s) => Math.max(1, s - 1));
      } else if (hotkeys.brushLarger && combo === hotkeys.brushLarger) {
        e.preventDefault();
        if (activeTool === 'eraser') setEraserSize((s) => Math.min(15, s + 1));
        else setBrushSize((s) => Math.min(15, s + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    handleUndo,
    handleRedo,
    activeTool,
    hotkeys,
    hotkeysOpen,
    importOpen,
    project.sourceImageDataUrl,
    showToast,
  ]);

  // Usage stats & totals
  const stats = useMemo(() => computeProjectStats(project), [project]);
  const summary = useMemo(() => getTotalSummary(stats), [stats]);
  const physicalSize = useMemo(
    () =>
      getPhysicalSizeCm(
        project.width,
        project.height,
        project.fabricCount,
        project.fabricType
      ),
    [project.width, project.height, project.fabricCount, project.fabricType]
  );

  // Handlers for canvas edits
  const draftBackupRef = useRef<HistorySnapshot | null>(null);
  const handleUpdateStitches = useCallback(
    (fullStitches: number[], halfStitches: number[], halfDirs: number[], commitUndo = true) => {
      setProject((curr) => {
        if (!commitUndo) {
          if (!draftBackupRef.current) draftBackupRef.current = snapshotOf(curr);
          return { ...curr, fullStitches, halfStitches, halfDirs };
        }
        const snap = draftBackupRef.current || snapshotOf(curr);
        draftBackupRef.current = null;
        setHistoryPast((p) => {
          const n = [...p, snap];
          return n.length > MAX_HISTORY ? n.slice(n.length - MAX_HISTORY) : n;
        });
        setHistoryFuture([]);
        return {
          ...curr,
          fullStitches,
          halfStitches,
          halfDirs,
          updatedAt: new Date().toISOString(),
        };
      });
    },
    []
  );

  const handleAddBackstitch = useCallback(
    (seg: BackstitchSegment) => {
      setProject((curr) => {
        pushHistory(curr);
        return {
          ...curr,
          backstitch: [...curr.backstitch, seg],
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [pushHistory]
  );

  const handleRemoveBackstitchById = useCallback(
    (id: string) => {
      setProject((curr) => {
        pushHistory(curr);
        return {
          ...curr,
          backstitch: curr.backstitch.filter((s) => s.id !== id),
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [pushHistory]
  );

  const handleAddKnot = useCallback(
    (x: number, y: number) => {
      setProject((curr) => {
        pushHistory(curr);
        return {
          ...curr,
          knots: [
            ...curr.knots,
            {
              id: `k-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              x,
              y,
              colorId: selectedColorId,
            },
          ],
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [pushHistory, selectedColorId]
  );

  const handleRemoveKnotById = useCallback(
    (id: string) => {
      setProject((curr) => {
        pushHistory(curr);
        return {
          ...curr,
          knots: curr.knots.filter((k) => k.id !== id),
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [pushHistory]
  );

  const handleReplaceColorGlobal = useCallback(
    (fromId: number, toId: number) => {
      setProject((curr) => {
        pushHistory(curr);
        const full = curr.fullStitches.map((v) => (v === fromId ? toId : v));
        const half = curr.halfStitches.map((v) => (v === fromId ? toId : v));
        const bs = curr.backstitch.map((s) => (s.colorId === fromId ? { ...s, colorId: toId } : s));
        const knots = curr.knots.map((k) => (k.colorId === fromId ? { ...k, colorId: toId } : k));
        return {
          ...curr,
          fullStitches: full,
          halfStitches: half,
          backstitch: bs,
          knots,
          updatedAt: new Date().toISOString(),
        };
      });
      showToast('Цвет заменён по всей схеме');
    },
    [pushHistory, showToast]
  );

  const handleImportComplete = (
    res: ConversionResult,
    settings: ConversionSettings,
    title: string,
    underlayDataUrl: string,
    initialBackstitch: BackstitchSegment[],
    initialKnots: FrenchKnot[]
  ) => {
    const total = res.width * res.height;
    const nextProject: PatternProject = {
      version: 1,
      title,
      author: 'StitchStudio',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      width: res.width,
      height: res.height,
      fabricCount: settings.fabricCount,
      fabricType: settings.fabricType,
      defaultStrands: 2,
      brand: settings.brand,
      palette: res.palette,
      fullStitches: res.fullStitches,
      halfStitches: new Array(total).fill(0),
      halfDirs: new Array(total).fill(0),
      backstitch: initialBackstitch,
      knots: initialKnots,
      sourceImageDataUrl: underlayDataUrl,
    };
    setProject(nextProject);
    setSelectedColorId(res.palette[0]?.id || 1);
    setHistoryPast([]);
    setHistoryFuture([]);
    setFitRequestKey((k) => k + 1);
    const extras: string[] = [];
    if (initialBackstitch.length > 0) extras.push(`бэкстич: ${initialBackstitch.length}`);
    if (initialKnots.length > 0) extras.push(`узелки: ${initialKnots.length}`);
    showToast(
      `Схема «${title}» создана (${res.width}×${res.height}, ${res.palette.length} цв.${extras.length ? ', ' + extras.join(', ') : ''})`
    );
  };

  const handleImportCustomPalette = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseCustomPaletteFile(file.name, String(reader.result || ''));
        setCustomPalette(parsed);
        showToast(`Импортирована своя палитра: ${parsed.length} цветов`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Ошибка чтения файла палитры');
      }
    };
    reader.readAsText(file);
  };

  const handleConvertPaletteBrand = (newBrand: PaletteBrand) => {
    const catalog = getPaletteByBrand(newBrand, customPalette);
    setProject((curr) => {
      pushHistory(curr);
      const nextPalette = curr.palette.map((entry) => {
        const lab = rgbToLab(entry.r, entry.g, entry.b);
        let best = catalog[0];
        let bestD = Infinity;
        for (const cand of catalog) {
          const d = deltaE2000(lab, cand.lab);
          if (d < bestD) {
            bestD = d;
            best = cand;
          }
        }
        return {
          ...entry,
          brand: best.brand,
          code: best.code,
          name: best.name,
          hex: best.hex,
          r: best.r,
          g: best.g,
          b: best.b,
        };
      });
      return {
        ...curr,
        brand: newBrand,
        palette: nextPalette,
        updatedAt: new Date().toISOString(),
      };
    });
    showToast(`Палитра переведена в ${newBrand} по CIEDE2000`);
  };

  const handleCleanupConfettiAction = () => {
    const { result, replacedCount } = cleanupConfetti(
      project.fullStitches,
      project.width,
      project.height,
      2
    );
    if (replacedCount === 0) {
      showToast('Мелких групп (≤ 2 кр.) не найдено');
      return;
    }
    pushHistory(project);
    setProject((curr) => ({
      ...curr,
      fullStitches: result,
      updatedAt: new Date().toISOString(),
    }));
    showToast(`Поглощено мелких крестиков конфетти: ${replacedCount}`);
  };

  const handleAutoBackstitch = async (
    colorId: number,
    threshold: number,
    strands: 1 | 2 | 3,
    replaceExisting: boolean,
    mode: 'source-vector' | 'grid-contours',
    minChainLength: number,
    style: 'dark-lines' | 'long-contours' | 'both',
    colorMode: 'adaptive' | 'fixed'
  ) => {
    let generated: BackstitchSegment[] = [];
    if (mode === 'source-vector' && project.sourceImageDataUrl) {
      try {
        const srcImg = await loadImageElement(project.sourceImageDataUrl);
        generated = extractVectorBackstitchFromSource(
          srcImg,
          project.width,
          project.height,
          project.palette,
          {
            threshold,
            minChainLength,
            strands,
            style,
            colorMode,
            fixedColorId: colorId,
            maxSegments: 420,
          }
        );
      } catch {
        generated = generateAutoBackstitch(
          project.fullStitches,
          project.palette,
          project.width,
          project.height,
          colorId,
          threshold,
          strands
        );
      }
    } else {
      generated = generateAutoBackstitch(
        project.fullStitches,
        project.palette,
        project.width,
        project.height,
        colorId,
        threshold,
        strands
      );
    }
    pushHistory(project);
    setProject((curr) => ({
      ...curr,
      backstitch: replaceExisting ? generated : [...curr.backstitch, ...generated],
      updatedAt: new Date().toISOString(),
    }));
    setLayers((l) => ({ ...l, backstitch: true }));
    showToast(
      generated.length > 0
        ? `Сгенерировано чистых линий бэкстича: ${generated.length}`
        : 'Подходящих длинных линий не найдено — попробуйте снизить порог или мин. длину'
    );
  };

  const handleDetectSparkleKnots = async () => {
    if (!project.sourceImageDataUrl) {
      showToast('Сначала загрузите изображение для анализа бликов');
      return;
    }
    try {
      const srcImg = await loadImageElement(project.sourceImageDataUrl);
      const brightId = findBrightWarmColorId(project.palette);
      const detected = detectSparkleFrenchKnots(
        srcImg,
        project.width,
        project.height,
        brightId,
        46,
        1.6
      );
      if (detected.length === 0) {
        showToast('Мелких светлых точек на тёмном фоне не найдено');
        return;
      }
      pushHistory(project);
      setProject((curr) => ({
        ...curr,
        knots: detected,
        updatedAt: new Date().toISOString(),
      }));
      setLayers((l) => ({ ...l, knots: true }));
      showToast(`Добавлено французских узелков: ${detected.length}`);
    } catch {
      showToast('Не удалось проанализировать точки для узелков');
    }
  };

  const handleClearAllBackstitch = useCallback(() => {
    if (project.backstitch.length === 0) return;
    const count = project.backstitch.length;
    pushHistory(project);
    setProject((curr) => ({
      ...curr,
      backstitch: [],
      updatedAt: new Date().toISOString(),
    }));
    showToast(`Удалены все бэкстичи (${count})`);
  }, [project, pushHistory, showToast]);

  const handleClearAllKnots = useCallback(() => {
    if (project.knots.length === 0) return;
    const count = project.knots.length;
    pushHistory(project);
    setProject((curr) => ({
      ...curr,
      knots: [],
      updatedAt: new Date().toISOString(),
    }));
    showToast(`Удалены все точки (${count})`);
  }, [project, pushHistory, showToast]);

  const handleMergeColors = (sourceId: number, targetId: number) => {
    setProject((curr) => {
      pushHistory(curr);
      const nextPalette = curr.palette.filter((p) => p.id !== sourceId);
      return {
        ...curr,
        palette: nextPalette,
        fullStitches: curr.fullStitches.map((v) => (v === sourceId ? targetId : v)),
        halfStitches: curr.halfStitches.map((v) => (v === sourceId ? targetId : v)),
        backstitch: curr.backstitch.map((s) =>
          s.colorId === sourceId ? { ...s, colorId: targetId } : s
        ),
        knots: curr.knots.map((k) => (k.colorId === sourceId ? { ...k, colorId: targetId } : k)),
        updatedAt: new Date().toISOString(),
      };
    });
    if (selectedColorId === sourceId) setSelectedColorId(targetId);
    showToast('Цвета объединены');
  };

  const handleDeleteNearest = (id: number) => {
    const entry = project.palette.find((p) => p.id === id);
    const others = project.palette.filter((p) => p.id !== id);
    if (!entry || others.length === 0) return;

    const lab = rgbToLab(entry.r, entry.g, entry.b);
    let best = others[0];
    let bestD = Infinity;
    for (const o of others) {
      const d = deltaE2000(lab, rgbToLab(o.r, o.g, o.b));
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    handleMergeColors(id, best.id);
  };

  const handleDeleteErase = (id: number) => {
    setProject((curr) => {
      pushHistory(curr);
      const nextPalette = curr.palette.filter((p) => p.id !== id);
      return {
        ...curr,
        palette: nextPalette,
        fullStitches: curr.fullStitches.map((v) => (v === id ? 0 : v)),
        halfStitches: curr.halfStitches.map((v, i) => (v === id ? 0 : curr.halfStitches[i])),
        halfDirs: curr.halfDirs.map((d, i) => (curr.halfStitches[i] === id ? 0 : d)),
        backstitch: curr.backstitch.filter((s) => s.colorId !== id),
        knots: curr.knots.filter((k) => k.colorId !== id),
        updatedAt: new Date().toISOString(),
      };
    });
    if (selectedColorId === id) {
      const fallback = project.palette.find((p) => p.id !== id);
      setSelectedColorId(fallback?.id || 0);
    }
    showToast('Цвет удалён со схемы');
  };

  const handleChangeThreadEntry = (entryId: number, floss: FlossColor) => {
    setProject((curr) => {
      pushHistory(curr);
      return {
        ...curr,
        palette: curr.palette.map((p) =>
          p.id === entryId
            ? { ...p, brand: floss.brand, code: floss.code, name: floss.name, hex: floss.hex, r: floss.r, g: floss.g, b: floss.b }
            : p
        ),
        updatedAt: new Date().toISOString(),
      };
    });
    showToast(`Заменено на ${floss.brand} ${floss.code}`);
  };

  const handleAddThreadEntry = (floss: FlossColor) => {
    const maxId = project.palette.reduce((m, p) => Math.max(m, p.id), 0);
    const usedSymbols = new Set(project.palette.map((p) => p.symbolIndex));
    let sym = 0;
    while (usedSymbols.has(sym) && sym < TOTAL_SYMBOLS) sym++;
    const nextId = maxId + 1;
    pushHistory(project);
    setProject((curr) => ({
      ...curr,
      palette: [
        ...curr.palette,
        {
          id: nextId,
          brand: floss.brand,
          code: floss.code,
          name: floss.name,
          hex: floss.hex,
          r: floss.r,
          g: floss.g,
          b: floss.b,
          symbolIndex: sym % TOTAL_SYMBOLS,
          visible: true,
          defaultStrands: curr.defaultStrands,
        },
      ],
      updatedAt: new Date().toISOString(),
    }));
    setSelectedColorId(nextId);
    showToast(`Добавлен цвет ${floss.brand} ${floss.code}`);
  };

  const handleExportProjectJSON = () => {
    const safeName =
      project.title.replace(/[^\wа-яА-ЯёЁ\-]+/g, '_').replace(/^_+|_+$/g, '') || 'pattern';
    const blob = new Blob([JSON.stringify(project)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Проект сохранён в .json');
  };

  const handleImportProjectJSON = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as PatternProject;
        if (!parsed.width || !parsed.height || !Array.isArray(parsed.fullStitches)) {
          throw new Error('Некорректный формат файла проекта');
        }
        setProject(parsed);
        setSelectedColorId(parsed.palette[0]?.id || 1);
        setHistoryPast([]);
        setHistoryFuture([]);
        setFitRequestKey((k) => k + 1);
        showToast(`Открыт проект «${parsed.title}»`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Ошибка открытия проекта');
      }
    };
    reader.readAsText(file);
  };

  const handleExportPDF = async () => {
    setIsExportingPDF(true);
    try {
      await exportProjectToPDF(project);
      showToast('Печатная схема PDF готова');
    } catch {
      showToast('Ошибка генерации PDF');
    } finally {
      setIsExportingPDF(false);
    }
  };

  const catalog = useMemo(
    () => getPaletteByBrand(project.brand, customPalette),
    [project.brand, customPalette]
  );

  const symbolPickerEntry = project.palette.find((p) => p.id === symbolPickerId) || null;
  const mergeSourceEntry = project.palette.find((p) => p.id === mergeSourceId) || null;
  const deleteTargetEntry = project.palette.find((p) => p.id === deleteTargetId) || null;
  const darkestColorId = useMemo(() => findDarkestColorId(project.palette), [project.palette]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F1F3F5] dark:bg-[#0E1116] text-[#181C21] dark:text-[#E6EDF3]">
      {/* Top Studio Bar */}
      <TopBar
        projectTitle={project.title}
        onTitleChange={(t) => setProject((p) => ({ ...p, title: t }))}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        layers={layers}
        onToggleLayer={(key) => setLayers((l) => ({ ...l, [key]: !l[key] }))}
        canUndo={historyPast.length > 0}
        canRedo={historyFuture.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenImport={() => setImportOpen(true)}
        onLoadDemo={() => {
          const curIdx = DEMO_IMAGES.findIndex((d) => d.title === project.title);
          const nextDemo = curIdx >= 0 ? (curIdx + 1) % DEMO_IMAGES.length : 0;
          loadDemoIllustration(nextDemo);
        }}
        onExportOXS={() => {
          exportProjectToOXS(project);
          showToast('Экспортировано в Open Cross Stitch (.oxs)');
        }}
        onExportBMPBundle={() => {
          exportPatternMakerBundle(project);
          showToast('Экспортирован 24-bit BMP (1px = 1 кр.) и ключ CSV');
        }}
        onExportPDF={handleExportPDF}
        onExportProjectJSON={handleExportProjectJSON}
        onImportProjectJSON={handleImportProjectJSON}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenHotkeys={() => setHotkeysOpen(true)}
        isExportingPDF={isExportingPDF}
      />

      {/* Mobile / Narrow Screen ViewMode Strip */}
      <div className="lg:hidden flex items-center justify-center gap-1 px-2 py-1 bg-white dark:bg-[#161B22] border-b border-[#DDE1E6] dark:border-[#262D38]">
        {(
          [
            ['stitches', 'Стежки'],
            ['solid', 'Блоки'],
            ['symbols', 'Символы'],
            ['color-symbols', 'Цвет + Симв.'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setViewMode(id)}
            className={`px-2.5 py-1 text-[11px] font-medium rounded ${
              viewMode === id
                ? 'bg-[#0F766E]/15 dark:bg-[#14B8A6]/20 text-[#0F766E] dark:text-[#2DD4BF]'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main 3-Column Studio Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <LeftToolbar
          activeTool={activeTool}
          onSelectTool={setActiveTool}
          halfStitchDir={halfStitchDir}
          onHalfStitchDirChange={setHalfStitchDir}
          backstitchStrands={backstitchStrands}
          onBackstitchStrandsChange={setBackstitchStrands}
          eraserMode={eraserMode}
          onEraserModeChange={setEraserMode}
          brushSize={brushSize}
          onBrushSizeChange={setBrushSize}
          brushShape={brushShape}
          onBrushShapeChange={setBrushShape}
          eraserSize={eraserSize}
          onEraserSizeChange={setEraserSize}
          eraserShape={eraserShape}
          onEraserShapeChange={setEraserShape}
          highlightSelectedColor={highlightSelectedColor}
          onToggleHighlight={() => setHighlightSelectedColor((h) => !h)}
          underlayEnabled={layers.underlay}
          onToggleUnderlay={() => setLayers((l) => ({ ...l, underlay: !l.underlay }))}
          underlayOpacity={underlayOpacity}
          onUnderlayOpacityChange={setUnderlayOpacity}
          hasSourceImage={Boolean(project.sourceImageDataUrl)}
          backstitchCount={project.backstitch.length}
          knotsCount={project.knots.length}
          onOpenAutoBackstitch={() => setAutoBsOpen(true)}
          onDetectSparkleKnots={handleDetectSparkleKnots}
          onClearAllBackstitch={handleClearAllBackstitch}
          onClearAllKnots={handleClearAllKnots}
          onCleanupConfetti={handleCleanupConfettiAction}
          hotkeys={hotkeys}
        />

        {/* Central Canvas Viewport */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col relative">
          <PatternCanvas
            project={project}
            viewMode={viewMode}
            layers={layers}
            activeTool={activeTool}
            selectedColorId={selectedColorId}
            halfStitchDir={halfStitchDir}
            backstitchStrands={backstitchStrands}
            eraserMode={eraserMode}
            brushSize={brushSize}
            brushShape={brushShape}
            eraserSize={eraserSize}
            eraserShape={eraserShape}
            highlightSelectedColor={highlightSelectedColor}
            underlayOpacity={underlayOpacity}
            theme={theme}
            zoom={zoom}
            onZoomChange={setZoom}
            fitRequestKey={fitRequestKey}
            onSelectColor={setSelectedColorId}
            onUpdateStitches={handleUpdateStitches}
            onAddBackstitch={handleAddBackstitch}
            onRemoveBackstitchById={handleRemoveBackstitchById}
            onAddKnot={handleAddKnot}
            onRemoveKnotById={handleRemoveKnotById}
            onReplaceColorGlobal={handleReplaceColorGlobal}
            onHoverCoord={setHoverCoord}
            onToast={showToast}
          />

          {/* Compact brush controls for narrow screens where LeftToolbar hides inline options */}
          {(activeTool === 'full' ||
            activeTool === 'half' ||
            (activeTool === 'eraser' && (eraserMode === 'all' || eraserMode === 'stitches'))) && (
            <div className="xl:hidden absolute top-2.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white/95 dark:bg-[#161B22]/95 border border-[#DDE1E6] dark:border-[#262D38] shadow-md text-[11px]">
              <button
                type="button"
                onClick={() =>
                  activeTool === 'eraser'
                    ? setEraserShape((s) => (s === 'square' ? 'circle' : 'square'))
                    : setBrushShape((s) => (s === 'square' ? 'circle' : 'square'))
                }
                title="Форма кисти"
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-[#0F766E] dark:text-[#2DD4BF]"
              >
                {(activeTool === 'eraser' ? eraserShape : brushShape) === 'square' ? (
                  <Square className="w-3.5 h-3.5" />
                ) : (
                  <Circle className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                type="range"
                min={1}
                max={15}
                value={activeTool === 'eraser' ? eraserSize : brushSize}
                onChange={(e) =>
                  activeTool === 'eraser'
                    ? setEraserSize(Number(e.target.value))
                    : setBrushSize(Number(e.target.value))
                }
                className="w-20"
                aria-label="Размер кисти"
              />
              <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200 w-9 text-right">
                {activeTool === 'eraser' ? `${eraserSize}×${eraserSize}` : `${brushSize}×${brushSize}`}
              </span>
            </div>
          )}

          {isLoadingDemo && (
            <div className="absolute inset-0 bg-black/35 backdrop-blur-[2px] flex items-center justify-center z-20">
              <div className="px-5 py-3 rounded-lg bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] shadow-xl text-xs font-medium text-slate-700 dark:text-slate-200">
                Подготовка демо-схемы по CIEDE2000...
              </div>
            </div>
          )}

          {/* Collapsible Bottom Chromatic Palette Bar (color squares only) */}
          <BottomPaletteBar
            palette={project.palette}
            selectedColorId={selectedColorId}
            onSelectColor={setSelectedColorId}
            isOpen={bottomPaletteOpen}
            onToggleOpen={() => setBottomPaletteOpen((v) => !v)}
          />

          {/* Clean Factual Studio Bottom Bar */}
          <footer className="h-8 shrink-0 flex items-center justify-between gap-3 px-3 bg-white dark:bg-[#161B22] border-t border-[#DDE1E6] dark:border-[#262D38] text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-3 truncate">
              <span>
                {project.width}×{project.height} кр.
              </span>
              <span className="opacity-40">·</span>
              <span>
                {physicalSize.widthCm.toFixed(1)}×{physicalSize.heightCm.toFixed(1)} см
              </span>
              <span className="hidden sm:inline opacity-40">·</span>
              <span className="hidden sm:inline">
                {project.fabricType === 'Evenweave' ? 'Равномерка' : 'Aida'} {project.fabricCount}
              </span>
              <span className="hidden md:inline opacity-40">·</span>
              <span className="hidden md:inline">
                Кр: {summary.full.toLocaleString('ru-RU')}
              </span>
              {hoverCoord && (
                <>
                  <span className="opacity-40">·</span>
                  <span className="text-[#0F766E] dark:text-[#2DD4BF]">
                    X:{hoverCoord.x} Y:{hoverCoord.y}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setZoom((z) => Math.max(0.1, z / 1.25))}
                title="Уменьшить"
                className="p-0.5 hover:text-slate-900 dark:hover:text-white"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={10}
                max={1600}
                value={Math.round(zoom * 100)}
                onChange={(e) => setZoom(Number(e.target.value) / 100)}
                className="w-20"
                aria-label="Масштаб"
              />
              <span className="w-10 text-right">{Math.round(zoom * 100)}%</span>
              <button
                onClick={() => setZoom((z) => Math.min(16, z * 1.25))}
                title="Увеличить"
                className="p-0.5 hover:text-slate-900 dark:hover:text-white"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setFitRequestKey((k) => k + 1)}
                title="Вписать в экран"
                className="p-0.5 ml-1 hover:text-slate-900 dark:hover:text-white"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </footer>
        </main>

        <RightPalettePanel
          palette={project.palette}
          stats={stats}
          selectedColorId={selectedColorId}
          brand={project.brand}
          customPaletteCount={customPalette.length}
          onSelectColor={setSelectedColorId}
          onToggleVisibility={(id) =>
            setProject((curr) => ({
              ...curr,
              palette: curr.palette.map((p) => (p.id === id ? { ...p, visible: !p.visible } : p)),
            }))
          }
          onOpenSymbolPicker={setSymbolPickerId}
          onOpenChangeThread={setChangeThreadId}
          onOpenMergeColor={setMergeSourceId}
          onOpenDeleteColor={setDeleteTargetId}
          onToggleBackstitchOnly={(id) =>
            setProject((curr) => ({
              ...curr,
              palette: curr.palette.map((p) =>
                p.id === id ? { ...p, isBackstitchOnly: !p.isBackstitchOnly } : p
              ),
            }))
          }
          onAddThread={() => setAddThreadOpen(true)}
          onImportCustomPalette={handleImportCustomPalette}
          onChangeBrandConvert={handleConvertPaletteBrand}
        />
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shadow-xl pointer-events-none">
          {toast}
        </div>
      )}

      {/* Modals */}
      <ImageImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        initialBrand={project.brand}
        customPalette={customPalette}
        onImportCustomPalette={handleImportCustomPalette}
        onComplete={handleImportComplete}
      />

      <SymbolPickerModal
        isOpen={symbolPickerId !== null}
        entry={symbolPickerEntry}
        onClose={() => setSymbolPickerId(null)}
        onSelect={(symIdx) => {
          if (symbolPickerId === null) return;
          pushHistory(project);
          setProject((curr) => ({
            ...curr,
            palette: curr.palette.map((p) =>
              p.id === symbolPickerId ? { ...p, symbolIndex: symIdx } : p
            ),
          }));
        }}
      />

      <ThreadCatalogModal
        isOpen={changeThreadId !== null}
        title="Сменить номер нити"
        catalog={catalog}
        onClose={() => setChangeThreadId(null)}
        onSelect={(floss) => {
          if (changeThreadId !== null) handleChangeThreadEntry(changeThreadId, floss);
        }}
      />

      <ThreadCatalogModal
        isOpen={addThreadOpen}
        title="Добавить цвет в палитру"
        catalog={catalog}
        onClose={() => setAddThreadOpen(false)}
        onSelect={handleAddThreadEntry}
      />

      <MergeColorModal
        isOpen={mergeSourceId !== null}
        source={mergeSourceEntry}
        palette={project.palette}
        onClose={() => setMergeSourceId(null)}
        onMerge={handleMergeColors}
      />

      <DeleteColorModal
        isOpen={deleteTargetId !== null}
        entry={deleteTargetEntry}
        onClose={() => setDeleteTargetId(null)}
        onDeleteNearest={handleDeleteNearest}
        onDeleteErase={handleDeleteErase}
      />

      <AutoBackstitchModal
        isOpen={autoBsOpen}
        palette={project.palette}
        defaultColorId={darkestColorId}
        hasSourceImage={Boolean(project.sourceImageDataUrl)}
        onClose={() => setAutoBsOpen(false)}
        onGenerate={handleAutoBackstitch}
      />

      <HotkeysModal
        isOpen={hotkeysOpen}
        hotkeys={hotkeys}
        onChangeHotkeys={setHotkeys}
        onClose={() => setHotkeysOpen(false)}
      />
    </div>
  );
}
