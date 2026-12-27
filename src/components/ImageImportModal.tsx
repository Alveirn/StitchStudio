import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crop,
  Hand,
  Lock,
  Maximize2,
  RotateCcw,
  SplitSquareHorizontal,
  Unlock,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BackstitchSegment,
  CANVAS_COUNT_OPTIONS,
  ConversionMode,
  ConversionSettings,
  CropRect,
  DitherMode,
  FlossColor,
  FrenchKnot,
  PaletteBrand,
  ResizeAlgorithm,
  getPhysicalSizeCm,
} from '../types';
import { getBrandCount, getBrandDisplayName, getPaletteByBrand } from '../data/palettes';
import {
  BackstitchExtractStyle,
  ConversionResult,
  detectSparkleFrenchKnots,
  extractVectorBackstitchFromSource,
} from '../utils/converter';

export const DEMO_IMAGES = [
  {
    id: 'birches',
    title: 'Берёзы и луна',
    subtitle: 'Пейзаж с тонкими ветками',
    url: '/assets/aistudio/image_63d7f149.png',
    recommendedWidth: 140,
    recommendedColors: 22,
  },
  {
    id: 'fox',
    title: 'Лис и ромашки',
    subtitle: 'Ботаническая иллюстрация',
    url: '/src/assets/images/demo_botanical_fox_1798387314168.jpg',
    recommendedWidth: 140,
    recommendedColors: 26,
  },
  {
    id: 'robin',
    title: 'Малиновка на яблоне',
    subtitle: 'Птица и цветение',
    url: '/src/assets/images/demo_robin_blossom_1798387313802.jpg',
    recommendedWidth: 130,
    recommendedColors: 24,
  },
];

interface ImageImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialBrand: PaletteBrand;
  customPalette: FlossColor[];
  onImportCustomPalette: (file: File) => void;
  onComplete: (
    result: ConversionResult,
    settings: ConversionSettings,
    title: string,
    underlayDataUrl: string,
    initialBackstitch: BackstitchSegment[],
    initialKnots: FrenchKnot[]
  ) => void;
}

type PreviewTab = 'compare' | 'result' | 'crop';

function renderResultToCanvas(
  res: ConversionResult,
  canvas: HTMLCanvasElement,
  backstitch: BackstitchSegment[] = [],
  knots: FrenchKnot[] = []
) {
  const scale = Math.max(2, Math.min(6, Math.floor(680 / Math.max(res.width, res.height))));
  canvas.width = res.width * scale;
  canvas.height = res.height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F7F5F0';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const colorMap = new Map(res.palette.map((c) => [c.id, c.hex]));
  for (let y = 0; y < res.height; y++) {
    const rowOff = y * res.width;
    for (let x = 0; x < res.width; x++) {
      const cid = res.fullStitches[rowOff + x];
      if (cid <= 0) continue;
      const hex = colorMap.get(cid);
      if (hex) {
        ctx.fillStyle = hex;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
  }

  // Draw live vector backstitch overlay (exact match to main PatternCanvas!)
  if (backstitch.length > 0) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const seg of backstitch) {
      const hex = colorMap.get(seg.colorId);
      if (!hex) continue;
      ctx.strokeStyle = hex;
      ctx.lineWidth = Math.max(1.0, scale * 0.22 * seg.strands);
      ctx.beginPath();
      ctx.moveTo(seg.x1 * scale, seg.y1 * scale);
      ctx.lineTo(seg.x2 * scale, seg.y2 * scale);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw live French knots overlay
  if (knots.length > 0) {
    ctx.save();
    for (const knot of knots) {
      const hex = colorMap.get(knot.colorId);
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(knot.x * scale, knot.y * scale, Math.max(1.6, scale * 0.35), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

export const ImageImportModal: React.FC<ImageImportModalProps> = ({
  isOpen,
  onClose,
  initialBrand,
  customPalette,
  onImportCustomPalette,
  onComplete,
}) => {
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageTitle, setImageTitle] = useState('Новая схема');
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 });
  const [lockAspect, setLockAspect] = useState(true);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('compare');
  const [splitPct, setSplitPct] = useState(50);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewPan, setPreviewPan] = useState({ x: 0, y: 0 });
  const [previewPanMode, setPreviewPanMode] = useState(false);
  const [previewIsPanning, setPreviewIsPanning] = useState(false);

  // Clean artistic defaults
  const [mode, setMode] = useState<ConversionMode>('artistic');
  const MIN_STITCH_SIZE = 20;
  const MAX_STITCH_SIZE = 300;
  const [width, setWidth] = useState(140);
  const [height, setHeight] = useState(140);
  const [widthInput, setWidthInput] = useState('140');
  const [heightInput, setHeightInput] = useState('140');
  const [fabricIdx, setFabricIdx] = useState(() => {
    const idx = CANVAS_COUNT_OPTIONS.findIndex((opt) => opt.type === 'Aida' && opt.count === 14);
    return idx >= 0 ? idx : 0;
  }); // Aida 14
  const [resizeAlgorithm, setResizeAlgorithm] = useState<ResizeAlgorithm>('area-average');
  const [brand, setBrand] = useState<PaletteBrand>(initialBrand);
  const [maxColors, setMaxColors] = useState(24);
  const [dedupeFloss, setDedupeFloss] = useState(true);
  const [bilateralStrength, setBilateralStrength] = useState(55);
  const [ditherMode, setDitherMode] = useState<DitherMode>('none');
  const [ditherStrength, setDitherStrength] = useState(25);
  const [confettiStrength, setConfettiStrength] = useState(2);

  // Neutral defaults so creams stay creamy and dark greens stay green!
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [saturation, setSaturation] = useState(0);
  const [gamma, setGamma] = useState(1.0);
  const [sharpness, setSharpness] = useState(0);
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 1, h: 1 });

  const [autoBackstitch, setAutoBackstitch] = useState(false);
  const [bsStyle, setBsStyle] = useState<BackstitchExtractStyle>('dark-lines');
  const [bsThreshold, setBsThreshold] = useState(60);
  const [bsMinLen, setBsMinLen] = useState(14);
  const [autoKnots, setAutoKnots] = useState(false);

  const [liveResult, setLiveResult] = useState<ConversionResult | null>(null);
  const [previewBackstitch, setPreviewBackstitch] = useState<BackstitchSegment[]>([]);
  const [previewKnots, setPreviewKnots] = useState<FrenchKnot[]>([]);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const paletteFileRef = useRef<HTMLInputElement>(null);
  const cropBoxRef = useRef<HTMLDivElement>(null);
  const compareBoxRef = useRef<HTMLDivElement>(null);
  const previewViewportRef = useRef<HTMLDivElement>(null);
  const resultCanvasRef = useRef<HTMLCanvasElement>(null);
  const origCropCanvasRef = useRef<HTMLCanvasElement>(null);
  const cropDragRef = useRef<{ startX: number; startY: number } | null>(null);
  const splitDragRef = useRef(false);
  const previewPanDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const jobIdRef = useRef(0);

  useEffect(() => {
    setBrand(initialBrand);
  }, [initialBrand]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    };
  }, []);

  const loadImageFromUrl = (
    url: string,
    title: string,
    suggestedW?: number,
    suggestedColors?: number
  ) => {
    setErrorMsg(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setImageEl(img);
      setImageUrl(url);
      setImageTitle(title);
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      const newCrop = { x: 0, y: 0, w: 1, h: 1 };
      setCrop(newCrop);

      const targetW =
        suggestedW ||
        Math.min(160, Math.max(110, img.naturalWidth >= img.naturalHeight ? 150 : 140));
      const aspect = img.naturalWidth / img.naturalHeight;
      const targetH = Math.max(MIN_STITCH_SIZE, Math.min(MAX_STITCH_SIZE, Math.round(targetW / aspect)));
      setWidth(targetW);
      setWidthInput(String(targetW));
      setHeight(targetH);
      setHeightInput(String(targetH));
      if (suggestedColors) setMaxColors(suggestedColors);
      setPreviewTab('compare');
      setPreviewZoom(1);
      setPreviewPan({ x: 0, y: 0 });
      setPreviewPanMode(false);
    };
    img.onerror = () => setErrorMsg('Не удалось загрузить изображение. Попробуйте другой файл.');
    img.src = url;
  };

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Поддерживаются только изображения PNG, JPG и WEBP.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
        loadImageFromUrl(reader.result, cleanTitle);
      }
    };
    reader.readAsDataURL(file);
  };

  const parseStitchSize = (raw: string): number => {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return NaN;
    return Number(trimmed);
  };

  const isValidStitchSize = (num: number): boolean =>
    Number.isInteger(num) && num >= MIN_STITCH_SIZE && num <= MAX_STITCH_SIZE;

  const widthNum = parseStitchSize(widthInput);
  const heightNum = parseStitchSize(heightInput);
  const isWidthValid = isValidStitchSize(widthNum);
  const isHeightValid = isValidStitchSize(heightNum);

  const syncHeightFromCrop = (wVal: number, c: CropRect) => {
    if (!naturalSize.w || !naturalSize.h) return;
    const cropAspect = (naturalSize.w * c.w) / (naturalSize.h * c.h);
    const nextH = Math.max(
      MIN_STITCH_SIZE,
      Math.min(MAX_STITCH_SIZE, Math.round(wVal / cropAspect))
    );
    setHeight(nextH);
    setHeightInput(String(nextH));
  };

  const handleWidthInputChange = (raw: string) => {
    setWidthInput(raw);
    const num = parseStitchSize(raw);
    if (!isValidStitchSize(num)) return;
    setWidth(num);
    if (lockAspect && naturalSize.w && naturalSize.h) {
      syncHeightFromCrop(num, crop);
    }
  };

  const handleHeightInputChange = (raw: string) => {
    setHeightInput(raw);
    const num = parseStitchSize(raw);
    if (!isValidStitchSize(num)) return;
    setHeight(num);
    if (lockAspect && naturalSize.w && naturalSize.h) {
      const cropAspect = (naturalSize.w * crop.w) / (naturalSize.h * crop.h);
      const nextW = Math.max(
        MIN_STITCH_SIZE,
        Math.min(MAX_STITCH_SIZE, Math.round(num * cropAspect))
      );
      setWidth(nextW);
      setWidthInput(String(nextW));
    }
  };

  const commitWidthInput = () => {
    const num = parseStitchSize(widthInput);
    const clamped = Number.isNaN(num)
      ? width
      : Math.max(MIN_STITCH_SIZE, Math.min(MAX_STITCH_SIZE, num));
    setWidth(clamped);
    setWidthInput(String(clamped));
    if (lockAspect && naturalSize.w && naturalSize.h) {
      syncHeightFromCrop(clamped, crop);
    }
  };

  const commitHeightInput = () => {
    const num = parseStitchSize(heightInput);
    const clamped = Number.isNaN(num)
      ? height
      : Math.max(MIN_STITCH_SIZE, Math.min(MAX_STITCH_SIZE, num));
    setHeight(clamped);
    setHeightInput(String(clamped));
    if (lockAspect && naturalSize.w && naturalSize.h) {
      const cropAspect = (naturalSize.w * crop.w) / (naturalSize.h * crop.h);
      const nextW = Math.max(
        MIN_STITCH_SIZE,
        Math.min(MAX_STITCH_SIZE, Math.round(clamped * cropAspect))
      );
      setWidth(nextW);
      setWidthInput(String(nextW));
    }
  };

  // Draw cropped original onto helper canvas for pixel-accurate Before/After compare
  useEffect(() => {
    if (!imageEl || !origCropCanvasRef.current) return;
    const sx = Math.floor(crop.x * naturalSize.w);
    const sy = Math.floor(crop.y * naturalSize.h);
    const sw = Math.max(1, Math.floor(crop.w * naturalSize.w));
    const sh = Math.max(1, Math.floor(crop.h * naturalSize.h));
    const scale = Math.min(1, 640 / Math.max(sw, sh));
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    const c = origCropCanvasRef.current;
    c.width = dw;
    c.height = dh;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(imageEl, sx, sy, sw, sh, 0, 0, dw, dh);
  }, [imageEl, crop, naturalSize, previewTab]);

  // Build cropped source canvas helper for vector extraction
  const computeVectorOverlays = useCallback(
    (res: ConversionResult): { backstitch: BackstitchSegment[]; knots: FrenchKnot[] } => {
      if (!imageEl || (!autoBackstitch && !autoKnots)) {
        return { backstitch: [], knots: [] };
      }
      const sx = Math.floor(crop.x * naturalSize.w);
      const sy = Math.floor(crop.y * naturalSize.h);
      const sw = Math.max(1, Math.floor(crop.w * naturalSize.w));
      const sh = Math.max(1, Math.floor(crop.h * naturalSize.h));

      const tmp = document.createElement('canvas');
      const sc = Math.min(1, 900 / Math.max(sw, sh));
      tmp.width = Math.max(40, Math.round(sw * sc));
      tmp.height = Math.max(40, Math.round(sh * sc));
      tmp.getContext('2d')!.drawImage(imageEl, sx, sy, sw, sh, 0, 0, tmp.width, tmp.height);

      // Wrap canvas inside a lightweight HTMLImageElement-compatible object via synchronous drawImage?
      // CanvasImageSource works directly for ImageData, or create synchronous Image proxy:
      const srcProxy = tmp as unknown as HTMLImageElement;

      let bs: BackstitchSegment[] = [];
      let knots: FrenchKnot[] = [];

      if (autoBackstitch) {
        bs = extractVectorBackstitchFromSource(srcProxy, res.width, res.height, res.palette, {
          threshold: bsThreshold,
          minChainLength: bsMinLen,
          strands: 1,
          style: bsStyle,
          colorMode: 'adaptive',
          maxSegments: 360,
        });
      }

      if (autoKnots) {
        const bright =
          res.palette.find((p) => ['3822', '744', '3823', 'ECRU', '712', '3078'].includes(p.code)) ||
          res.palette
            .slice()
            .sort((a, b) => 0.299 * b.r + 0.587 * b.g + 0.114 * b.b - (0.299 * a.r + 0.587 * a.g + 0.114 * a.b))[0];
        if (bright) {
          knots = detectSparkleFrenchKnots(srcProxy, res.width, res.height, bright.id, 46, 1.7);
        }
      }

      return { backstitch: bs, knots };
    },
    [imageEl, crop, naturalSize, autoBackstitch, autoKnots, bsThreshold, bsMinLen, bsStyle]
  );

  // Recompute preview overlays live whenever backstitch/knots checkboxes or sliders change
  useEffect(() => {
    if (!liveResult || !imageEl) {
      setPreviewBackstitch([]);
      setPreviewKnots([]);
      return;
    }
    const { backstitch, knots } = computeVectorOverlays(liveResult);
    setPreviewBackstitch(backstitch);
    setPreviewKnots(knots);
  }, [liveResult, imageEl, computeVectorOverlays]);

  // Draw live result (+ backstitch & knots!) onto result canvas whenever updated
  useEffect(() => {
    if (!liveResult || !resultCanvasRef.current) return;
    renderResultToCanvas(liveResult, resultCanvasRef.current, previewBackstitch, previewKnots);
  }, [liveResult, previewBackstitch, previewKnots, previewTab]);

  // Helper to run Web Worker conversion (shared between live preview and final apply)
  const runWorkerJob = useCallback(
    (
      isFinal: boolean,
      onSuccess: (res: ConversionResult, underlayUrl: string) => void
    ) => {
      if (!imageEl || !naturalSize.w || !naturalSize.h) return;
      const sx = Math.floor(crop.x * naturalSize.w);
      const sy = Math.floor(crop.y * naturalSize.h);
      const sw = Math.max(1, Math.floor(crop.w * naturalSize.w));
      const sh = Math.max(1, Math.floor(crop.h * naturalSize.h));

      const maxExtract = isFinal ? 1600 : 720;
      const scale = Math.min(1, maxExtract / Math.max(sw, sh));
      const ew = Math.max(1, Math.round(sw * scale));
      const eh = Math.max(1, Math.round(sh * scale));

      const off = document.createElement('canvas');
      off.width = ew;
      off.height = eh;
      const ctx = off.getContext('2d')!;
      ctx.drawImage(imageEl, sx, sy, sw, sh, 0, 0, ew, eh);
      const imageData = ctx.getImageData(0, 0, ew, eh);

      let underlayDataUrl = '';
      if (isFinal) {
        const uScale = Math.min(1, 1000 / Math.max(sw, sh));
        const uCanvas = document.createElement('canvas');
        uCanvas.width = Math.max(1, Math.round(sw * uScale));
        uCanvas.height = Math.max(1, Math.round(sh * uScale));
        uCanvas.getContext('2d')!.drawImage(imageEl, sx, sy, sw, sh, 0, 0, uCanvas.width, uCanvas.height);
        underlayDataUrl = uCanvas.toDataURL('image/jpeg', 0.88);
      }

      const targetPalette = getPaletteByBrand(brand, customPalette);
      const jobId = ++jobIdRef.current;

      workerRef.current?.terminate();
      const worker = new Worker(
        new URL('../workers/converterWorker.ts', import.meta.url),
        { type: 'module' }
      );
      workerRef.current = worker;

      if (isFinal) {
        setIsConverting(true);
        setProgress(5);
        setProgressLabel('Запуск конвертации...');
      } else {
        setIsPreviewing(true);
      }

      worker.onmessage = (e: MessageEvent) => {
        if (e.data.id !== jobId) return;
        if (e.data.type === 'progress') {
          if (isFinal) {
            setProgress(e.data.progress);
            setProgressLabel(e.data.label);
          }
        } else if (e.data.type === 'result') {
          if (isFinal) setIsConverting(false);
          else setIsPreviewing(false);
          worker.terminate();
          onSuccess(e.data.result as ConversionResult, underlayDataUrl);
        } else if (e.data.type === 'error') {
          if (isFinal) setIsConverting(false);
          else setIsPreviewing(false);
          worker.terminate();
          setErrorMsg(e.data.error || 'Ошибка конвертации');
        }
      };

      worker.onerror = () => {
        if (isFinal) setIsConverting(false);
        else setIsPreviewing(false);
        worker.terminate();
      };

      worker.postMessage(
        {
          id: jobId,
          payload: {
            sourcePixels: imageData.data,
            sourceWidth: ew,
            sourceHeight: eh,
            targetWidth: width,
            targetHeight: height,
            mode,
            resizeAlgorithm,
            adjustments: { brightness, contrast, saturation, gamma, sharpness },
            palette: targetPalette,
            maxColors,
            dedupeFloss,
            bilateralStrength,
            ditherMode,
            ditherStrength,
            confettiStrength,
          },
        },
        [imageData.data.buffer]
      );
    },
    [
      imageEl,
      naturalSize,
      crop,
      brand,
      customPalette,
      width,
      height,
      mode,
      resizeAlgorithm,
      brightness,
      contrast,
      saturation,
      gamma,
      sharpness,
      maxColors,
      dedupeFloss,
      bilateralStrength,
      ditherMode,
      ditherStrength,
      confettiStrength,
    ]
  );

  // Debounced live preview recalculation when any parameter changes
  useEffect(() => {
    if (!isOpen || !imageEl) return;
    if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    previewTimerRef.current = window.setTimeout(() => {
      runWorkerJob(false, (res) => {
        setLiveResult(res);
      });
    }, 260);
    return () => {
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    };
  }, [isOpen, imageEl, runWorkerJob]);

  // Interactive crop drag
  const onCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = cropBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    cropDragRef.current = { startX: nx, startY: ny };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropDragRef.current || !cropBoxRef.current) return;
    const rect = cropBoxRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const sx = cropDragRef.current.startX;
    const sy = cropDragRef.current.startY;
    const x = Math.min(sx, nx);
    const y = Math.min(sy, ny);
    const w = Math.max(0.08, Math.abs(nx - sx));
    const h = Math.max(0.08, Math.abs(ny - sy));
    const nextCrop = { x, y, w: Math.min(1 - x, w), h: Math.min(1 - y, h) };
    setCrop(nextCrop);
    if (lockAspect) syncHeightFromCrop(width, nextCrop);
  };

  // Interactive Before/After split slider drag
  const updateSplit = (clientX: number) => {
    const box = compareBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(0, Math.min(100, pct)));
  };

  const resetPreviewView = useCallback(() => {
    setPreviewZoom(1);
    setPreviewPan({ x: 0, y: 0 });
    setPreviewPanMode(false);
  }, []);

  const stepPreviewZoom = useCallback((factor: number) => {
    setPreviewZoom((prev) => {
      const next = Math.max(0.5, Math.min(8, Number((prev * factor).toFixed(3))));
      if (next <= 1) setPreviewPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  // Non-passive wheel zoom centered toward cursor inside preview viewport
  useEffect(() => {
    const el = previewViewportRef.current;
    if (!el || previewTab === 'crop' || !imageUrl) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - (rect.left + rect.width / 2);
      const cy = e.clientY - (rect.top + rect.height / 2);
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;

      setPreviewZoom((prevZoom) => {
        const nextZoom = Math.max(0.5, Math.min(8, prevZoom * factor));
        if (nextZoom <= 1) {
          setPreviewPan({ x: 0, y: 0 });
        } else {
          const ratio = nextZoom / prevZoom;
          setPreviewPan((p) => ({
            x: cx - (cx - p.x) * ratio,
            y: cy - (cy - p.y) * ratio,
          }));
        }
        return nextZoom;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [previewTab, imageUrl]);

  const handleApplyConvert = () => {
    if (!imageEl) return;
    runWorkerJob(true, (res, underlayDataUrl) => {
      const fabric = CANVAS_COUNT_OPTIONS[fabricIdx];
      const settings: ConversionSettings = {
        width,
        height,
        fabricCount: fabric.count,
        fabricType: fabric.type,
        mode,
        resizeAlgorithm,
        brand,
        maxColors,
        dedupeFloss,
        bilateralStrength,
        ditherMode,
        ditherStrength,
        confettiStrength,
        adjustments: { brightness, contrast, saturation, gamma, sharpness },
        crop,
      };
      const overlays = computeVectorOverlays(res);
      onComplete(res, settings, imageTitle, underlayDataUrl, overlays.backstitch, overlays.knots);
      onClose();
    });
  };

  if (!isOpen) return null;

  const fabric = CANVAS_COUNT_OPTIONS[fabricIdx];
  const phys = getPhysicalSizeCm(width, height, fabric.count, fabric.type);
  const dbCount = brand === 'Custom' ? customPalette.length : getBrandCount(brand);
  const isDbIncomplete = dbCount < 200;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-[2px]">
      <div className="w-full max-w-6xl max-h-[94vh] flex flex-col bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#DDE1E6] dark:border-[#262D38]">
          <div>
            <h2 className="text-base font-bold text-[#181C21] dark:text-[#E6EDF3]">
              Конвертация изображения в схему
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              sRGB (γ=2.4) → XYZ D65 → CIE Lab → K-Means++ → CIEDE2000 · в базе {brand}: {dbCount} цв.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-[#1E2530] text-slate-500 dark:text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Live Preview / Before-After Compare / Crop */}
          <div className="lg:col-span-7 p-4 sm:p-5 flex flex-col gap-3 border-b lg:border-b-0 lg:border-r border-[#DDE1E6] dark:border-[#262D38] bg-slate-50/70 dark:bg-[#0E1116]">
            {!imageUrl ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleFile(f);
                }}
                className={`flex-1 min-h-[280px] flex flex-col items-center justify-center p-8 rounded-xl border-2 border-dashed transition-colors ${
                  isDraggingFile
                    ? 'border-[#0F766E] bg-teal-500/10'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#161B22]'
                }`}
              >
                <Upload className="w-8 h-8 text-teal-600 dark:text-teal-400 mb-3" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-1">
                  Перетащите изображение сюда
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  PNG, JPG, WEBP — любого разрешения (4000+ px)
                </p>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F766E] hover:bg-[#0D625B] dark:bg-[#14B8A6] dark:hover:bg-[#0D9488] text-white dark:text-slate-950"
                >
                  Выбрать файл на устройстве
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 flex-1">
                {/* Preview Tab Controls */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center p-0.5 bg-slate-200/70 dark:bg-[#161B22] rounded-lg border border-[#DDE1E6] dark:border-[#262D38]">
                    <button
                      onClick={() => setPreviewTab('compare')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md ${
                        previewTab === 'compare'
                          ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#2DD4BF] shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <SplitSquareHorizontal className="w-3.5 h-3.5" />
                      До / После
                    </button>
                    <button
                      onClick={() => setPreviewTab('result')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                        previewTab === 'result'
                          ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#2DD4BF] shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Схема ({liveResult ? `${liveResult.palette.length} цв.${previewBackstitch.length ? ` · ${previewBackstitch.length} лин.` : ''}` : '…'})
                    </button>
                    <button
                      onClick={() => setPreviewTab('crop')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md ${
                        previewTab === 'crop'
                          ? 'bg-white dark:bg-[#1E2530] text-[#0F766E] dark:text-[#2DD4BF] shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Crop className="w-3.5 h-3.5" />
                      Кадрирование
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {isPreviewing && (
                      <span className="text-[11px] font-medium text-[#0F766E] dark:text-[#2DD4BF]">
                        Пересчёт...
                      </span>
                    )}
                    {previewTab !== 'crop' && (
                      <div className="flex items-center gap-0.5 px-1 py-0.5 rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22]">
                        <button
                          type="button"
                          onClick={() => stepPreviewZoom(1 / 1.25)}
                          title="Уменьшить превью"
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-slate-600 dark:text-slate-300"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={resetPreviewView}
                          title="Сбросить масштаб превью (100%)"
                          className="px-1 min-w-[40px] text-[10.5px] font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0F766E] dark:hover:text-[#2DD4BF]"
                        >
                          {Math.round(previewZoom * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() => stepPreviewZoom(1.25)}
                          title="Увеличить превью"
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-slate-600 dark:text-slate-300"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewPanMode((m) => !m)}
                          title={previewPanMode ? 'Выключить режим перемещения' : 'Перемещать превью мышью'}
                          className={`p-1 rounded transition-colors ${
                            previewPanMode
                              ? 'bg-[#0F766E]/15 dark:bg-[#14B8A6]/20 text-[#0F766E] dark:text-[#2DD4BF]'
                              : 'hover:bg-slate-100 dark:hover:bg-[#1E2530] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Hand className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={resetPreviewView}
                          title="Вписать превью"
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#1E2530] text-slate-600 dark:text-slate-300"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 text-[11px] font-medium rounded border border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22] hover:bg-slate-50 dark:hover:bg-[#1E2530] text-slate-600 dark:text-slate-300"
                    >
                      Другое фото
                    </button>
                  </div>
                </div>

                {/* Preview Canvas Area */}
                <div
                  ref={previewViewportRef}
                  onPointerDown={(e) => {
                    if (previewTab === 'crop') return;
                    const wantPan =
                      e.button === 1 ||
                      previewPanMode ||
                      e.altKey ||
                      e.shiftKey ||
                      (previewTab === 'result' && previewZoom > 1);
                    if (wantPan) {
                      e.preventDefault();
                      setPreviewIsPanning(true);
                      previewPanDragRef.current = {
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: previewPan.x,
                        origY: previewPan.y,
                      };
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (previewIsPanning && previewPanDragRef.current) {
                      setPreviewPan({
                        x: previewPanDragRef.current.origX + (e.clientX - previewPanDragRef.current.startX),
                        y: previewPanDragRef.current.origY + (e.clientY - previewPanDragRef.current.startY),
                      });
                    }
                  }}
                  onPointerUp={() => {
                    if (previewIsPanning) {
                      setPreviewIsPanning(false);
                      previewPanDragRef.current = null;
                    }
                  }}
                  className={`flex-1 flex items-center justify-center bg-[#E2E6EC] dark:bg-[#090B0F] rounded-lg p-3 overflow-hidden min-h-[340px] lg:min-h-[420px] relative select-none ${
                    previewTab !== 'crop' && (previewIsPanning ? 'cursor-grabbing' : previewPanMode || (previewTab === 'result' && previewZoom > 1) ? 'cursor-grab' : '')
                  }`}
                >
                  {previewTab === 'crop' ? (
                    <div className="flex flex-col items-center gap-2">
                      <div
                        ref={cropBoxRef}
                        onPointerDown={onCropPointerDown}
                        onPointerMove={onCropPointerMove}
                        onPointerUp={() => (cropDragRef.current = null)}
                        className="relative inline-block cursor-crosshair select-none touch-none max-w-full"
                      >
                        <img
                          src={imageUrl}
                          alt={imageTitle}
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="block max-h-[380px] w-auto rounded-sm pointer-events-none"
                        />
                        {(crop.x > 0 || crop.y > 0 || crop.w < 1 || crop.h < 1) && (
                          <>
                            <div className="absolute inset-0 bg-black/45 pointer-events-none" />
                            <div
                              className="absolute border-2 border-teal-400 pointer-events-none overflow-hidden"
                              style={{
                                left: `${crop.x * 100}%`,
                                top: `${crop.y * 100}%`,
                                width: `${crop.w * 100}%`,
                                height: `${crop.h * 100}%`,
                              }}
                            />
                          </>
                        )}
                      </div>
                      <button
                        onClick={() => {
                          setCrop({ x: 0, y: 0, w: 1, h: 1 });
                          if (lockAspect) syncHeightFromCrop(width, { x: 0, y: 0, w: 1, h: 1 });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded border border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22] text-slate-600 dark:text-slate-300"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Сбросить кадр
                      </button>
                    </div>
                  ) : (
                    <div
                      style={{
                        transform: `translate(${previewPan.x}px, ${previewPan.y}px) scale(${previewZoom})`,
                        transformOrigin: 'center center',
                      }}
                      className="will-change-transform"
                    >
                      <div
                        ref={compareBoxRef}
                        onPointerDown={(e) => {
                          if (
                            previewTab !== 'compare' ||
                            previewPanMode ||
                            e.button === 1 ||
                            e.altKey ||
                            e.shiftKey
                          ) {
                            return;
                          }
                          e.stopPropagation();
                          splitDragRef.current = true;
                          updateSplit(e.clientX);
                          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                          if (previewTab === 'compare' && splitDragRef.current) {
                            e.stopPropagation();
                            updateSplit(e.clientX);
                          }
                        }}
                        onPointerUp={() => (splitDragRef.current = false)}
                        className={`relative inline-block max-w-full rounded-sm overflow-hidden shadow-md select-none ${
                          previewTab === 'compare' && !previewPanMode
                            ? 'cursor-ew-resize touch-none'
                            : ''
                        }`}
                      >
                        {/* Bottom layer: converted live pattern */}
                        <canvas
                          ref={resultCanvasRef}
                          className="block max-h-[400px] w-auto h-auto [image-rendering:pixelated]"
                        />

                        {/* Top clipped layer: original image for honest Before/After split */}
                        {previewTab === 'compare' && (
                          <>
                            <div
                              className="absolute inset-0 overflow-hidden pointer-events-none"
                              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                            >
                              <canvas
                                ref={origCropCanvasRef}
                                className="block w-full h-full object-cover"
                              />
                            </div>
                            {/* Divider line (kept visually crisp at any zoom) */}
                            <div
                              className="absolute top-0 bottom-0 bg-white shadow-[0_0_6px_rgba(0,0,0,0.65)] pointer-events-none"
                              style={{
                                left: `${splitPct}%`,
                                width: `${Math.max(0.5, 2 / previewZoom)}px`,
                              }}
                            >
                              <div
                                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-white text-slate-900 shadow-md flex items-center justify-center text-[10px] font-bold"
                                style={{ transform: `translate(-50%, -50%) scale(${Math.min(1, 1 / previewZoom)})` }}
                              >
                                ↔
                              </div>
                            </div>
                            <span
                              className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px] font-medium pointer-events-none origin-top-left"
                              style={{ transform: `scale(${Math.min(1, 1 / previewZoom)})` }}
                            >
                              Оригинал
                            </span>
                            <span
                              className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px] font-medium pointer-events-none origin-top-right"
                              style={{ transform: `scale(${Math.min(1, 1 / previewZoom)})` }}
                            >
                              Схема
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Demo illustrations */}
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                Готовые примеры для проверки:
              </div>
              <div className="grid grid-cols-3 gap-2">
                {DEMO_IMAGES.map((demo) => (
                  <button
                    key={demo.id}
                    onClick={() =>
                      loadImageFromUrl(
                        demo.url,
                        demo.title,
                        demo.recommendedWidth,
                        demo.recommendedColors
                      )
                    }
                    className={`flex items-center gap-2 p-1.5 rounded-lg border text-left transition-colors ${
                      imageUrl === demo.url
                        ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/8 dark:bg-[#14B8A6]/12'
                        : 'border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22] hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    <img
                      src={demo.url}
                      alt={demo.title}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {demo.title}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {demo.recommendedWidth} кр.
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
          </div>

          {/* Right: Multi-stage Pipeline Settings */}
          <div className="lg:col-span-5 p-4 sm:p-5 space-y-3.5 overflow-y-auto">
            {/* Pipeline Mode */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Режим конвертации
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setMode('artistic')}
                  className={`px-2 py-2 text-[11px] font-semibold rounded-md border text-center leading-tight ${
                    mode === 'artistic'
                      ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#2DD4BF]'
                      : 'border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Художественная схема
                  <span className="block text-[10px] font-normal opacity-75">гладкие зоны</span>
                </button>
                <button
                  onClick={() => setMode('classic')}
                  className={`px-2 py-2 text-[11px] font-medium rounded-md border text-center leading-tight ${
                    mode === 'classic'
                      ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#2DD4BF]'
                      : 'border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Классический
                  <span className="block text-[10px] font-normal opacity-75">попиксельно</span>
                </button>
              </div>
            </div>

            {/* Dimensions & Canvas */}
            <div className="pt-2.5 border-t border-[#DDE1E6] dark:border-[#262D38] space-y-2">
              <div className="flex items-end gap-2">
                <label
                  className={`flex-1 text-[11px] ${
                    isWidthValid
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-rose-600 dark:text-rose-400 font-medium'
                  }`}
                >
                  Ширина (кр.)
                  <input
                    type="number"
                    min={MIN_STITCH_SIZE}
                    max={MAX_STITCH_SIZE}
                    value={widthInput}
                    onChange={(e) => handleWidthInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitWidthInput();
                      }
                    }}
                    aria-invalid={!isWidthValid}
                    className={`mt-1 w-full px-2 py-1 text-xs font-mono rounded-md border bg-slate-50 dark:bg-[#0E1116] outline-none transition-colors ${
                      isWidthValid
                        ? 'border-[#DDE1E6] dark:border-[#262D38] text-slate-900 dark:text-slate-100 focus:border-[#0F766E] dark:focus:border-[#14B8A6]'
                        : 'border-rose-500 dark:border-rose-500 text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/25 focus:border-rose-600'
                    }`}
                  />
                </label>
                <button
                  onClick={() => setLockAspect((l) => !l)}
                  title={lockAspect ? 'Пропорции зафиксированы' : 'Свободные пропорции'}
                  className="p-1.5 mb-0.5 rounded-md border border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-300"
                >
                  {lockAspect ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                </button>
                <label
                  className={`flex-1 text-[11px] ${
                    isHeightValid
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-rose-600 dark:text-rose-400 font-medium'
                  }`}
                >
                  Высота (кр.)
                  <input
                    type="number"
                    min={MIN_STITCH_SIZE}
                    max={MAX_STITCH_SIZE}
                    value={heightInput}
                    onChange={(e) => handleHeightInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitHeightInput();
                      }
                    }}
                    aria-invalid={!isHeightValid}
                    className={`mt-1 w-full px-2 py-1 text-xs font-mono rounded-md border bg-slate-50 dark:bg-[#0E1116] outline-none transition-colors ${
                      isHeightValid
                        ? 'border-[#DDE1E6] dark:border-[#262D38] text-slate-900 dark:text-slate-100 focus:border-[#0F766E] dark:focus:border-[#14B8A6]'
                        : 'border-rose-500 dark:border-rose-500 text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/25 focus:border-rose-600'
                    }`}
                  />
                </label>
              </div>
              {(!isWidthValid || !isHeightValid) && (
                <p className="text-[10.5px] text-rose-600 dark:text-rose-400 leading-snug">
                  Допустимый размер: от {MIN_STITCH_SIZE} до {MAX_STITCH_SIZE} кр. Нажмите Enter для автоподгонки.
                </p>
              )}
              <div className="flex items-center justify-between gap-2">
                <select
                  value={fabricIdx}
                  onChange={(e) => setFabricIdx(Number(e.target.value))}
                  className="flex-1 px-2 py-1 text-xs rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-800 dark:text-slate-100"
                >
                  {CANVAS_COUNT_OPTIONS.map((opt, idx) => (
                    <option key={opt.label} value={idx}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <span className="text-xs font-mono tabular-nums text-[#0F766E] dark:text-[#2DD4BF] font-semibold whitespace-nowrap">
                  {phys.widthCm.toFixed(1)} × {phys.heightCm.toFixed(1)} см
                </span>
              </div>
            </div>

            {/* Palette & Real Database Count */}
            <div className="pt-2.5 border-t border-[#DDE1E6] dark:border-[#262D38] space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Палитра и кластеризация
                </h3>
                <button
                  onClick={() => paletteFileRef.current?.click()}
                  className="text-[11px] font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                >
                  Импорт своей
                </button>
                <input
                  ref={paletteFileRef}
                  type="file"
                  accept=".csv,.json,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      onImportCustomPalette(f);
                      setBrand('Custom');
                    }
                    e.target.value = '';
                  }}
                />
              </div>

              <select
                value={brand}
                onChange={(e) => setBrand(e.target.value as PaletteBrand)}
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-800 dark:text-slate-100"
              >
                <option value="DMC">{getBrandDisplayName('DMC')} ({getBrandCount('DMC')} цв.)</option>
                <option value="Anchor">{getBrandDisplayName('Anchor')} ({getBrandCount('Anchor')} цв.)</option>
                <option value="Gamma">{getBrandDisplayName('Gamma')} ({getBrandCount('Gamma')} цв.)</option>
                <option value="Madeira">{getBrandDisplayName('Madeira')} ({getBrandCount('Madeira')} цв.)</option>
                {customPalette.length > 0 && (
                  <option value="Custom">Своя палитра ({customPalette.length} цв.)</option>
                )}
              </select>

              <div className={`text-[10.5px] leading-snug ${isDbIncomplete ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
                В базе {brand === 'Custom' ? 'своей палитры' : brand}:{' '}
                <span className="font-mono font-semibold tabular-nums">{dbCount}</span> цветов
                {isDbIncomplete && ' · неполная база, рекомендуем DMC (489 цв.) или загрузку полного CSV.'}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-0.5">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-0.5">
                    <span>Цветов</span>
                    <span className="font-mono font-semibold tabular-nums">{maxColors}</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={100}
                    value={maxColors}
                    onChange={(e) => setMaxColors(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                {mode === 'artistic' && (
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-0.5">
                      <span>Сглаживание фактуры</span>
                      <span className="font-mono tabular-nums">{bilateralStrength}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={bilateralStrength}
                      onChange={(e) => setBilateralStrength(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dedupeFloss}
                    onChange={(e) => setDedupeFloss(e.target.checked)}
                    className="accent-teal-600"
                  />
                  <span>Без дубликатов нитей</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setResizeAlgorithm('area-average')}
                    className={`px-1.5 py-0.5 rounded border text-[10px] ${
                      resizeAlgorithm === 'area-average'
                        ? 'border-teal-600 text-teal-700 dark:text-teal-300'
                        : 'border-[#DDE1E6] dark:border-[#262D38] text-slate-500'
                    }`}
                  >
                    Area
                  </button>
                  <button
                    onClick={() => setResizeAlgorithm('nearest')}
                    className={`px-1.5 py-0.5 rounded border text-[10px] ${
                      resizeAlgorithm === 'nearest'
                        ? 'border-teal-600 text-teal-700 dark:text-teal-300'
                        : 'border-[#DDE1E6] dark:border-[#262D38] text-slate-500'
                    }`}
                  >
                    Pixel
                  </button>
                </div>
              </div>

              {/* Dithering */}
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['none', 'Без дизеринга'],
                    ['bayer2x2', 'Bayer 2×2'],
                    ['floyd-steinberg', 'Floyd-St.'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setDitherMode(id)}
                    className={`py-1 text-[10.5px] font-medium rounded-md border ${
                      ditherMode === id
                        ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#2DD4BF]'
                        : 'border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {ditherMode !== 'none' && (
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-0.5">
                    <span>Сила дизеринга</span>
                    <span className="font-mono tabular-nums">{ditherStrength}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={ditherStrength}
                    onChange={(e) => setDitherStrength(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              )}

              <div>
                <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-0.5">
                  <span>Чистка конфетти (группы ≤ N кр.)</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {confettiStrength === 0 ? 'Выкл' : `≤ ${confettiStrength} кр.`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={5}
                  value={confettiStrength}
                  onChange={(e) => setConfettiStrength(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>

            {/* Live Color Adjustments (Gamma / Saturation / Contrast / Brightness) */}
            <div className="pt-2.5 border-t border-[#DDE1E6] dark:border-[#262D38] space-y-1.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Цветокоррекция (живое превью)
                </h3>
                <button
                  onClick={() => {
                    setBrightness(0);
                    setContrast(0);
                    setSaturation(0);
                    setGamma(1.0);
                    setSharpness(0);
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Сбросить
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                <div>
                  <div className="flex justify-between text-[10.5px] text-slate-600 dark:text-slate-300">
                    <span>Насыщенность</span>
                    <span className="font-mono tabular-nums">{saturation}</span>
                  </div>
                  <input
                    type="range"
                    min={-80}
                    max={60}
                    value={saturation}
                    onChange={(e) => setSaturation(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] text-slate-600 dark:text-slate-300">
                    <span>Контраст</span>
                    <span className="font-mono tabular-nums">{contrast}</span>
                  </div>
                  <input
                    type="range"
                    min={-60}
                    max={60}
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] text-slate-600 dark:text-slate-300">
                    <span>Гамма</span>
                    <span className="font-mono tabular-nums">{gamma.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={180}
                    value={Math.round(gamma * 100)}
                    onChange={(e) => setGamma(Number(e.target.value) / 100)}
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10.5px] text-slate-600 dark:text-slate-300">
                    <span>Яркость</span>
                    <span className="font-mono tabular-nums">{brightness}</span>
                  </div>
                  <input
                    type="range"
                    min={-60}
                    max={60}
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            {/* Automatic Vector Detail Separation */}
            <div className="pt-2.5 border-t border-[#DDE1E6] dark:border-[#262D38] space-y-2">
              <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                Отделение тонких деталей (отображается на превью)
              </div>
              <div className="flex flex-col gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoBackstitch}
                    onChange={(e) => setAutoBackstitch(e.target.checked)}
                    className="accent-teal-600"
                  />
                  <span>
                    Векторный бэкстич (адаптивный цвет){' '}
                    {autoBackstitch && (
                      <span className="font-mono text-[#0F766E] dark:text-[#2DD4BF]">
                        ({previewBackstitch.length})
                      </span>
                    )}
                  </span>
                </label>

                {autoBackstitch && (
                  <div className="pl-5 space-y-1.5">
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['dark-lines', 'Ветки'],
                          ['long-contours', 'Края'],
                          ['both', 'Оба'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          onClick={() => setBsStyle(val)}
                          className={`py-0.5 text-[10px] font-medium rounded border ${
                            bsStyle === val
                              ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/10 text-[#0F766E] dark:text-[#2DD4BF]'
                              : 'border-[#DDE1E6] dark:border-[#262D38] text-slate-500'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>Порог</span>
                          <span className="font-mono tabular-nums">{bsThreshold}</span>
                        </div>
                        <input
                          type="range"
                          min={25}
                          max={120}
                          value={bsThreshold}
                          onChange={(e) => setBsThreshold(Number(e.target.value))}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>Мин. длина</span>
                          <span className="font-mono tabular-nums">{bsMinLen}</span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={36}
                          value={bsMinLen}
                          onChange={(e) => setBsMinLen(Number(e.target.value))}
                          className="w-full"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoKnots}
                    onChange={(e) => setAutoKnots(e.target.checked)}
                    className="accent-teal-600"
                  />
                  <span>
                    Светлые точки → фрузелки{' '}
                    {autoKnots && (
                      <span className="font-mono text-[#0F766E] dark:text-[#2DD4BF]">
                        ({previewKnots.length})
                      </span>
                    )}
                  </span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#DDE1E6] dark:border-[#262D38] flex items-center justify-between gap-4 bg-white dark:bg-[#161B22]">
          <div className="flex-1 min-w-0">
            {errorMsg && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
            )}
            {isConverting && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>{progressLabel}</span>
                  <span className="font-mono tabular-nums">{progress}%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F766E] dark:bg-[#14B8A6] transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-md border border-[#DDE1E6] dark:border-[#262D38] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2530]"
            >
              Отмена
            </button>
            <button
              onClick={handleApplyConvert}
              disabled={!imageEl || isConverting || !isWidthValid || !isHeightValid}
              className="px-5 py-2 text-xs font-semibold rounded-md bg-[#0F766E] hover:bg-[#0D625B] dark:bg-[#14B8A6] dark:hover:bg-[#0D9488] text-white dark:text-slate-950 disabled:opacity-45 transition-colors"
            >
              {isConverting ? 'Обработка...' : 'Создать схему'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
