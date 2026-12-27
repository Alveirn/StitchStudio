import React, { useEffect, useRef, useState } from 'react';
import {
  Crop,
  Lock,
  RotateCcw,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  CANVAS_COUNT_OPTIONS,
  ConversionSettings,
  CropRect,
  DitherMode,
  FlossColor,
  PaletteBrand,
  ResizeAlgorithm,
  getPhysicalSizeCm,
} from '../types';
import { getBrandCount, getBrandDisplayName, getPaletteByBrand } from '../data/palettes';
import { ConversionResult } from '../utils/converter';

export const DEMO_IMAGES = [
  {
    id: 'fox',
    title: 'Лис и ромашки',
    subtitle: 'Ботаническая иллюстрация',
    url: '/src/assets/images/demo_botanical_fox_1798387314168.jpg',
    recommendedWidth: 110,
    recommendedColors: 28,
  },
  {
    id: 'robin',
    title: 'Малиновка на яблоне',
    subtitle: 'Натюрморт и птица',
    url: '/src/assets/images/demo_robin_blossom_1798387313802.jpg',
    recommendedWidth: 100,
    recommendedColors: 26,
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
    underlayDataUrl: string
  ) => void;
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

  const [width, setWidth] = useState(100);
  const [height, setHeight] = useState(75);
  const [fabricIdx, setFabricIdx] = useState(1); // Aida 14 default
  const [resizeAlgorithm, setResizeAlgorithm] = useState<ResizeAlgorithm>('area-average');
  const [brand, setBrand] = useState<PaletteBrand>(initialBrand);
  const [maxColors, setMaxColors] = useState(28);
  const [ditherMode, setDitherMode] = useState<DitherMode>('floyd-steinberg');
  const [ditherStrength, setDitherStrength] = useState(30);
  const [confettiStrength, setConfettiStrength] = useState(1);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(8);
  const [saturation, setSaturation] = useState(10);
  const [sharpness, setSharpness] = useState(18);
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 1, h: 1 });

  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const paletteFileRef = useRef<HTMLInputElement>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const cropDragRef = useRef<{ startX: number; startY: number } | null>(null);
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    setBrand(initialBrand);
  }, [initialBrand]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  const loadImageFromUrl = (url: string, title: string, suggestedW?: number, suggestedColors?: number) => {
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

      const targetW = suggestedW || Math.min(120, Math.max(60, Math.round(img.naturalWidth >= img.naturalHeight ? 110 : 90)));
      const aspect = img.naturalWidth / img.naturalHeight;
      setWidth(targetW);
      setHeight(Math.max(10, Math.min(300, Math.round(targetW / aspect))));
      if (suggestedColors) setMaxColors(suggestedColors);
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

  const syncHeightFromCrop = (wVal: number, c: CropRect) => {
    if (!naturalSize.w || !naturalSize.h) return;
    const cropAspect = (naturalSize.w * c.w) / (naturalSize.h * c.h);
    setHeight(Math.max(10, Math.min(300, Math.round(wVal / cropAspect))));
  };

  const handleWidthChange = (val: number) => {
    const clamped = Math.max(10, Math.min(300, val));
    setWidth(clamped);
    if (lockAspect && naturalSize.w && naturalSize.h) {
      syncHeightFromCrop(clamped, crop);
    }
  };

  const handleHeightChange = (val: number) => {
    const clamped = Math.max(10, Math.min(300, val));
    setHeight(clamped);
    if (lockAspect && naturalSize.w && naturalSize.h) {
      const cropAspect = (naturalSize.w * crop.w) / (naturalSize.h * crop.h);
      setWidth(Math.max(10, Math.min(300, Math.round(clamped * cropAspect))));
    }
  };

  // Interactive crop drag on the image container
  const onCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = previewBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    cropDragRef.current = { startX: nx, startY: ny };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropDragRef.current || !previewBoxRef.current) return;
    const rect = previewBoxRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const sx = cropDragRef.current.startX;
    const sy = cropDragRef.current.startY;
    const x = Math.min(sx, nx);
    const y = Math.min(sy, ny);
    const w = Math.max(0.05, Math.abs(nx - sx));
    const h = Math.max(0.05, Math.abs(ny - sy));
    const nextCrop = { x, y, w: Math.min(1 - x, w), h: Math.min(1 - y, h) };
    setCrop(nextCrop);
    if (lockAspect) syncHeightFromCrop(width, nextCrop);
  };

  const onCropPointerUp = () => {
    cropDragRef.current = null;
  };

  const handleConvert = () => {
    if (!imageEl || !naturalSize.w || !naturalSize.h) return;
    setIsConverting(true);
    setProgress(5);
    setProgressLabel('Подготовка изображения...');
    setErrorMsg(null);

    try {
      const sx = Math.floor(crop.x * naturalSize.w);
      const sy = Math.floor(crop.y * naturalSize.h);
      const sw = Math.max(1, Math.floor(crop.w * naturalSize.w));
      const sh = Math.max(1, Math.floor(crop.h * naturalSize.h));

      // Cap intermediate extraction canvas at 1800px max edge for fast transfer while staying crystal sharp
      const maxExtract = 1800;
      const scale = Math.min(1, maxExtract / Math.max(sw, sh));
      const ew = Math.max(1, Math.round(sw * scale));
      const eh = Math.max(1, Math.round(sh * scale));

      const off = document.createElement('canvas');
      off.width = ew;
      off.height = eh;
      const ctx = off.getContext('2d')!;
      ctx.drawImage(imageEl, sx, sy, sw, sh, 0, 0, ew, eh);
      const imageData = ctx.getImageData(0, 0, ew, eh);

      // Prepare slim underlay image data URL (max 900px) for manual backstitch tracing
      const uScale = Math.min(1, 900 / Math.max(sw, sh));
      const uCanvas = document.createElement('canvas');
      uCanvas.width = Math.max(1, Math.round(sw * uScale));
      uCanvas.height = Math.max(1, Math.round(sh * uScale));
      uCanvas.getContext('2d')!.drawImage(imageEl, sx, sy, sw, sh, 0, 0, uCanvas.width, uCanvas.height);
      const underlayDataUrl = uCanvas.toDataURL('image/jpeg', 0.85);

      const fabric = CANVAS_COUNT_OPTIONS[fabricIdx];
      const settings: ConversionSettings = {
        width,
        height,
        fabricCount: fabric.count,
        fabricType: fabric.type,
        resizeAlgorithm,
        brand,
        maxColors,
        ditherMode,
        ditherStrength,
        confettiStrength,
        adjustments: { brightness, contrast, saturation, sharpness },
        crop,
      };

      const targetPalette = getPaletteByBrand(brand, customPalette);

      // Spawn Web Worker so UI never freezes even on 4000px+ photos!
      workerRef.current?.terminate();
      const worker = new Worker(
        new URL('../workers/converterWorker.ts', import.meta.url),
        { type: 'module' }
      );
      workerRef.current = worker;

      const jobId = Date.now();
      worker.onmessage = (e: MessageEvent) => {
        if (e.data.id !== jobId) return;
        if (e.data.type === 'progress') {
          setProgress(e.data.progress);
          setProgressLabel(e.data.label);
        } else if (e.data.type === 'result') {
          setIsConverting(false);
          worker.terminate();
          onComplete(e.data.result as ConversionResult, settings, imageTitle, underlayDataUrl);
          onClose();
        } else if (e.data.type === 'error') {
          setIsConverting(false);
          worker.terminate();
          setErrorMsg(e.data.error || 'Ошибка конвертации');
        }
      };

      worker.onerror = () => {
        setIsConverting(false);
        worker.terminate();
        setErrorMsg('Не удалось запустить фоновый поток конвертации.');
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
            resizeAlgorithm,
            adjustments: { brightness, contrast, saturation, sharpness },
            palette: targetPalette,
            maxColors,
            ditherMode,
            ditherStrength,
            confettiStrength,
          },
        },
        [imageData.data.buffer]
      );
    } catch (err) {
      setIsConverting(false);
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка подготовки изображения');
    }
  };

  if (!isOpen) return null;

  const fabric = CANVAS_COUNT_OPTIONS[fabricIdx];
  const phys = getPhysicalSizeCm(width, height, fabric.count, fabric.type);

  const previewFilter = `brightness(${100 + brightness * 0.65}%) contrast(${100 + contrast * 0.8}%) saturate(${100 + saturation}%)`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-white dark:bg-[#161B22] border border-[#DDE1E6] dark:border-[#262D38] rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DDE1E6] dark:border-[#262D38]">
          <div>
            <h2 className="text-base font-bold text-[#181C21] dark:text-[#E6EDF3]">
              Конвертация изображения в схему
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Поддержка файлов 4000+ px в фоновом потоке · подбор цветов по CIE Lab / CIEDE2000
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
          {/* Left: Drop zone / Crop Preview */}
          <div className="lg:col-span-7 p-5 flex flex-col gap-4 border-b lg:border-b-0 lg:border-r border-[#DDE1E6] dark:border-[#262D38] bg-slate-50/70 dark:bg-[#0E1116]">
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
                className={`flex-1 min-h-[260px] flex flex-col items-center justify-center p-8 rounded-xl border-2 border-dashed transition-colors ${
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
                  PNG, JPG, WEBP — любого разрешения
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
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <Crop className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>Потяните по фото, чтобы выделить фрагмент</span>
                    <span className="font-mono text-slate-400">
                      ({naturalSize.w}×{naturalSize.h} px)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        setCrop({ x: 0, y: 0, w: 1, h: 1 });
                        if (lockAspect) syncHeightFromCrop(width, { x: 0, y: 0, w: 1, h: 1 });
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-[#DDE1E6] dark:border-[#262D38] hover:bg-white dark:hover:bg-[#1E2530] text-slate-600 dark:text-slate-300"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Сброс кадра
                    </button>
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2 py-1 text-[11px] rounded border border-[#DDE1E6] dark:border-[#262D38] hover:bg-white dark:hover:bg-[#1E2530] text-slate-600 dark:text-slate-300"
                    >
                      Другое фото
                    </button>
                  </div>
                </div>

                {/* Interactive Crop Canvas Area */}
                <div className="flex-1 flex items-center justify-center bg-[#E2E6EC] dark:bg-[#090B0F] rounded-lg p-3 overflow-hidden min-h-[260px]">
                  <div
                    ref={previewBoxRef}
                    onPointerDown={onCropPointerDown}
                    onPointerMove={onCropPointerMove}
                    onPointerUp={onCropPointerUp}
                    className="relative inline-block cursor-crosshair select-none touch-none max-w-full"
                  >
                    <img
                      src={imageUrl}
                      alt={imageTitle}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      style={{ filter: previewFilter }}
                      className="block max-h-[340px] w-auto rounded-sm pointer-events-none"
                    />
                    {/* Crop overlay mask */}
                    {(crop.x > 0 || crop.y > 0 || crop.w < 1 || crop.h < 1) && (
                      <>
                        <div className="absolute inset-0 bg-black/45 pointer-events-none" />
                        <div
                          className="absolute border-2 border-teal-400 shadow-[0_0_0_1px_rgba(0,0,0,0.5)] pointer-events-none overflow-hidden"
                          style={{
                            left: `${crop.x * 100}%`,
                            top: `${crop.y * 100}%`,
                            width: `${crop.w * 100}%`,
                            height: `${crop.h * 100}%`,
                          }}
                        >
                          <img
                            src={imageUrl}
                            alt=""
                            draggable={false}
                            style={{
                              filter: previewFilter,
                              width: `${100 / crop.w}%`,
                              height: `${100 / crop.h}%`,
                              maxWidth: 'none',
                              transform: `translate(-${crop.x * 100}%, -${crop.y * 100}%)`,
                            }}
                            className="block"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Demo illustrations selector */}
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                Или попробуйте готовые демо-иллюстрации:
              </div>
              <div className="grid grid-cols-2 gap-2.5">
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
                    className={`flex items-center gap-2.5 p-2 rounded-lg border text-left transition-colors ${
                      imageUrl === demo.url
                        ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/8 dark:bg-[#14B8A6]/12'
                        : 'border-[#DDE1E6] dark:border-[#262D38] bg-white dark:bg-[#161B22] hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    <img
                      src={demo.url}
                      alt={demo.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {demo.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {demo.subtitle}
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

          {/* Right: Settings Panel */}
          <div className="lg:col-span-5 p-5 space-y-4">
            {/* Dimensions & Canvas */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Размер схемы и канва
              </h3>
              <div className="flex items-end gap-2">
                <label className="flex-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Ширина (кр.)
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={width}
                    onChange={(e) => handleWidthChange(Number(e.target.value))}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <button
                  onClick={() => setLockAspect((l) => !l)}
                  title={lockAspect ? 'Пропорции зафиксированы' : 'Свободные пропорции'}
                  className="p-2 mb-0.5 rounded-md border border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2530]"
                >
                  {lockAspect ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                </button>
                <label className="flex-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Высота (кр.)
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={height}
                    onChange={(e) => handleHeightChange(Number(e.target.value))}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2">
                <select
                  value={fabricIdx}
                  onChange={(e) => setFabricIdx(Number(e.target.value))}
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-[#DDE1E6] dark:border-[#262D38] bg-slate-50 dark:bg-[#0E1116] text-slate-800 dark:text-slate-100"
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

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setResizeAlgorithm('area-average')}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded-md border ${
                    resizeAlgorithm === 'area-average'
                      ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#2DD4BF]'
                      : 'border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Плавное усреднение
                </button>
                <button
                  onClick={() => setResizeAlgorithm('nearest')}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded-md border ${
                    resizeAlgorithm === 'nearest'
                      ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#2DD4BF]'
                      : 'border-[#DDE1E6] dark:border-[#262D38] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Nearest Neighbor
                </button>
              </div>
            </div>

            {/* Palette & Quantization */}
            <div className="pt-3 border-t border-[#DDE1E6] dark:border-[#262D38] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Палитра нитей и дизеринг
                </h3>
                <button
                  onClick={() => paletteFileRef.current?.click()}
                  className="text-[11px] font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                >
                  Импорт своей палитры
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

              <div>
                <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                  <span>Максимум цветов</span>
                  <span className="font-mono font-semibold tabular-nums">{maxColors}</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={200}
                  value={maxColors}
                  onChange={(e) => setMaxColors(Number(e.target.value))}
                  className="w-full"
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['none', 'Выкл'],
                    ['floyd-steinberg', 'Floyd-St.'],
                    ['atkinson', 'Atkinson'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setDitherMode(id)}
                    className={`py-1.5 text-[11px] font-medium rounded-md border ${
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
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-1">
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
                <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-1">
                  <span>Авточистка «конфетти»</span>
                  <span className="font-mono tabular-nums">
                    {confettiStrength === 0
                      ? 'Выкл'
                      : confettiStrength === 1
                        ? 'Одиночные'
                        : confettiStrength === 2
                          ? 'До 1 соседа'
                          : 'До 2 соседей'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3}
                  value={confettiStrength}
                  onChange={(e) => setConfettiStrength(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>

            {/* Preprocessing sliders */}
            <div className="pt-3 border-t border-[#DDE1E6] dark:border-[#262D38] space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Коррекция перед конвертацией
                </h3>
                <button
                  onClick={() => {
                    setBrightness(0);
                    setContrast(0);
                    setSaturation(0);
                    setSharpness(0);
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Сбросить
                </button>
              </div>
              {[
                { label: 'Яркость', val: brightness, set: setBrightness, min: -100, max: 100 },
                { label: 'Контраст', val: contrast, set: setContrast, min: -100, max: 100 },
                { label: 'Насыщенность', val: saturation, set: setSaturation, min: -100, max: 100 },
                { label: 'Резкость', val: sharpness, set: setSharpness, min: 0, max: 100 },
              ].map((s) => (
                <div key={s.label}>
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 mb-0.5">
                    <span>{s.label}</span>
                    <span className="font-mono tabular-nums">{s.val}</span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    value={s.val}
                    onChange={(e) => s.set(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#DDE1E6] dark:border-[#262D38] flex items-center justify-between gap-4 bg-white dark:bg-[#161B22]">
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
              onClick={handleConvert}
              disabled={!imageEl || isConverting}
              className="px-5 py-2 text-xs font-semibold rounded-md bg-[#0F766E] hover:bg-[#0D625B] dark:bg-[#14B8A6] dark:hover:bg-[#0D9488] text-white dark:text-slate-950 disabled:opacity-45 transition-colors"
            >
              {isConverting ? 'Конвертация...' : 'Создать схему'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
