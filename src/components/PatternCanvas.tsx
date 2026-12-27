import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackstitchSegment,
  BrushShape,
  EraserMode,
  LayerVisibility,
  PatternPaletteEntry,
  PatternProject,
  ToolType,
  ViewMode,
} from '../types';
import { drawSymbolOnCanvas } from '../data/symbols';
import { getContrastColor, shadeRgb } from '../utils/colorUtils';

interface PatternCanvasProps {
  project: PatternProject;
  viewMode: ViewMode;
  layers: LayerVisibility;
  activeTool: ToolType;
  selectedColorId: number;
  halfStitchDir: 1 | 2; // 1 = '/', 2 = '\'
  backstitchStrands: 1 | 2 | 3;
  eraserMode: EraserMode;
  brushSize: number;
  brushShape: BrushShape;
  eraserSize: number;
  eraserShape: BrushShape;
  highlightSelectedColor: boolean;
  underlayOpacity: number; // 0..100
  theme: 'light' | 'dark';
  zoom: number; // 0.1..16
  onZoomChange: (zoom: number) => void;
  fitRequestKey: number;
  onSelectColor: (colorId: number) => void;
  onUpdateStitches: (
    fullStitches: number[],
    halfStitches: number[],
    halfDirs: number[],
    pushUndo?: boolean
  ) => void;
  onAddBackstitch: (seg: BackstitchSegment) => void;
  onRemoveBackstitchById: (id: string) => void;
  onAddKnot: (x: number, y: number) => void;
  onRemoveKnotById: (id: string) => void;
  onReplaceColorGlobal: (fromColorId: number, toColorId: number) => void;
  onHoverCoord: (coord: { x: number; y: number } | null) => void;
  onToast: (msg: string) => void;
}

const BASE_CELL_PX = 20; // At zoom 1.0, each cell is 20px

function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function getBrushOffsets(size: number, shape: BrushShape): [number, number][] {
  const s = Math.max(1, Math.min(15, Math.round(size)));
  if (s === 1) return [[0, 0]];
  const start = -Math.floor((s - 1) / 2);
  const end = start + s - 1;
  const offsets: [number, number][] = [];

  if (shape === 'square') {
    for (let dy = start; dy <= end; dy++) {
      for (let dx = start; dx <= end; dx++) {
        offsets.push([dx, dy]);
      }
    }
    return offsets;
  }

  // Pixel-art friendly circle mask for every integer size 2..15
  const cx = (start + end) / 2;
  const cy = (start + end) / 2;
  const r = s === 3 ? 1.25 : s / 2 - 0.05;
  const rSq = r * r;
  for (let dy = start; dy <= end; dy++) {
    for (let dx = start; dx <= end; dx++) {
      const distSq = (dx - cx) * (dx - cx) + (dy - cy) * (dy - cy);
      if (distSq <= rSq) {
        offsets.push([dx, dy]);
      }
    }
  }
  return offsets;
}

export const PatternCanvas: React.FC<PatternCanvasProps> = ({
  project,
  viewMode,
  layers,
  activeTool,
  selectedColorId,
  halfStitchDir,
  backstitchStrands,
  eraserMode,
  brushSize,
  brushShape,
  eraserSize,
  eraserShape,
  highlightSelectedColor,
  underlayOpacity,
  theme,
  zoom,
  onZoomChange,
  fitRequestKey,
  onSelectColor,
  onUpdateStitches,
  onAddBackstitch,
  onRemoveBackstitchById,
  onAddKnot,
  onRemoveKnotById,
  onReplaceColorGlobal,
  onHoverCoord,
  onToast,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [pan, setPan] = useState({ x: 48, y: 48 });
  const [isSpaceDown, setIsSpaceDown] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [bsStart, setBsStart] = useState<{ x: number; y: number } | null>(null);
  const [hoverSnap, setHoverSnap] = useState<{ x: number; y: number } | null>(null);
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);
  const [underlayImg, setUnderlayImg] = useState<HTMLImageElement | null>(null);

  const panDragRef = useRef<{ startX: number; startY: number; origPanX: number; origPanY: number } | null>(null);
  const lastPaintCellRef = useRef<{ x: number; y: number } | null>(null);
  const draftRef = useRef<{
    full: number[];
    half: number[];
    halfDirs: number[];
    dirty: boolean;
  } | null>(null);

  // ResizeObserver keeps canvas razor sharp at any viewport size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, Math.floor(entry.contentRect.width));
        const h = Math.max(100, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load optional source image underlay
  useEffect(() => {
    if (!project.sourceImageDataUrl) {
      setUnderlayImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setUnderlayImg(img);
    img.src = project.sourceImageDataUrl;
  }, [project.sourceImageDataUrl]);

  // Fit chart nicely inside viewport when project changes or Fit button pressed
  const fitToScreen = useCallback(() => {
    if (!size.width || !size.height) return;
    const pad = 76;
    const cellW = (size.width - pad) / project.width;
    const cellH = (size.height - pad) / project.height;
    const idealCell = Math.max(2, Math.min(28, Math.min(cellW, cellH)));
    const nextZoom = Math.max(0.1, Math.min(16, idealCell / BASE_CELL_PX));
    const totalW = project.width * BASE_CELL_PX * nextZoom;
    const totalH = project.height * BASE_CELL_PX * nextZoom;
    setPan({
      x: Math.round((size.width - totalW) / 2),
      y: Math.round((size.height - totalH) / 2),
    });
    onZoomChange(nextZoom);
  }, [size.width, size.height, project.width, project.height, onZoomChange]);

  const lastFitKeyRef = useRef(-1);
  useEffect(() => {
    if (fitRequestKey !== lastFitKeyRef.current) {
      lastFitKeyRef.current = fitRequestKey;
      fitToScreen();
    }
  }, [fitRequestKey, fitToScreen]);

  // Spacebar pan + Escape cancels active backstitch line
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space' && !e.repeat) {
        setIsSpaceDown(true);
        e.preventDefault();
      } else if (e.key === 'Escape') {
        setBsStart(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpaceDown(false);
        setIsPanning(false);
        panDragRef.current = null;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Build color lookup map
  const colorMapRef = useRef(new Map<number, PatternPaletteEntry>());
  useEffect(() => {
    const m = new Map<number, PatternPaletteEntry>();
    for (const entry of project.palette) m.set(entry.id, entry);
    colorMapRef.current = m;
  }, [project.palette]);

  // Coordinate conversions
  const cellPx = BASE_CELL_PX * zoom;

  const clientToGrid = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { gx: -1, gy: -1 };
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        gx: (sx - pan.x) / cellPx,
        gy: (sy - pan.y) / cellPx,
      };
    },
    [pan.x, pan.y, cellPx]
  );

  const snapHalf = (v: number, max: number) =>
    Math.max(0, Math.min(max, Math.round(v * 2) / 2));

  // Main render loop (only runs when visual dependencies change)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer drafting table backdrop
    ctx.fillStyle = theme === 'dark' ? '#0E1116' : '#E9ECF0';
    ctx.fillRect(0, 0, size.width, size.height);

    const boardW = project.width * cellPx;
    const boardH = project.height * cellPx;

    // Soft drop shadow around fabric board
    ctx.save();
    ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.12)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = viewMode === 'symbols' ? '#FFFFFF' : '#F8F5EE';
    ctx.fillRect(pan.x, pan.y, boardW, boardH);
    ctx.restore();

    // Subtle fabric Aida weave dots when zoomed in
    if (viewMode !== 'symbols' && cellPx >= 10) {
      ctx.fillStyle = 'rgba(120, 113, 108, 0.14)';
      const minX = Math.max(0, Math.floor(-pan.x / cellPx));
      const maxX = Math.min(project.width, Math.ceil((size.width - pan.x) / cellPx));
      const minY = Math.max(0, Math.floor(-pan.y / cellPx));
      const maxY = Math.min(project.height, Math.ceil((size.height - pan.y) / cellPx));
      const dotR = Math.max(0.8, cellPx * 0.055);
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          ctx.fillRect(pan.x + x * cellPx - dotR / 2, pan.y + y * cellPx - dotR / 2, dotR, dotR);
        }
      }
    }

    // Viewport-culled bounds
    const minX = Math.max(0, Math.floor(-pan.x / cellPx));
    const maxX = Math.min(project.width - 1, Math.ceil((size.width - pan.x) / cellPx));
    const minY = Math.max(0, Math.floor(-pan.y / cellPx));
    const maxY = Math.min(project.height - 1, Math.ceil((size.height - pan.y) / cellPx));

    const colorMap = new Map<number, PatternPaletteEntry>();
    for (const p of project.palette) colorMap.set(p.id, p);

    const activeFull = draftRef.current ? draftRef.current.full : project.fullStitches;
    const activeHalf = draftRef.current ? draftRef.current.half : project.halfStitches;
    const activeDirs = draftRef.current ? draftRef.current.halfDirs : project.halfDirs;

    // 1. FULL STITCHES
    if (layers.fullStitches) {
      for (let y = minY; y <= maxY; y++) {
        const py = pan.y + y * cellPx;
        const rowOff = y * project.width;
        for (let x = minX; x <= maxX; x++) {
          const cid = activeFull[rowOff + x];
          if (cid <= 0) continue;
          const entry = colorMap.get(cid);
          if (!entry || !entry.visible) continue;

          const px = pan.x + x * cellPx;
          const dimmed = highlightSelectedColor && selectedColorId > 0 && cid !== selectedColorId;
          ctx.globalAlpha = dimmed ? 0.16 : 1;

          if (viewMode === 'solid' || (viewMode === 'stitches' && cellPx < 5)) {
            ctx.fillStyle = entry.hex;
            ctx.fillRect(px, py, Math.ceil(cellPx + 0.3), Math.ceil(cellPx + 0.3));
          } else if (viewMode === 'stitches') {
            // Realistic crossed thread rendering (two layered rounded diagonal strands)
            const pad = cellPx * 0.12;
            const lw = Math.max(1.2, cellPx * 0.28);
            ctx.lineCap = 'round';

            // Under-leg: / (bottom-left to top-right) slightly darker
            ctx.strokeStyle = shadeRgb(entry.r, entry.g, entry.b, -0.14);
            ctx.lineWidth = lw;
            ctx.beginPath();
            ctx.moveTo(px + pad, py + cellPx - pad);
            ctx.lineTo(px + cellPx - pad, py + pad);
            ctx.stroke();

            // Subtle shadow under top leg
            if (cellPx >= 12) {
              ctx.strokeStyle = 'rgba(0,0,0,0.16)';
              ctx.lineWidth = lw * 1.04;
              ctx.beginPath();
              ctx.moveTo(px + pad + 0.5, py + pad + 0.8);
              ctx.lineTo(px + cellPx - pad + 0.5, py + cellPx - pad + 0.8);
              ctx.stroke();
            }

            // Over-leg: \ (top-left to bottom-right)
            ctx.strokeStyle = entry.hex;
            ctx.lineWidth = lw;
            ctx.beginPath();
            ctx.moveTo(px + pad, py + pad);
            ctx.lineTo(px + cellPx - pad, py + cellPx - pad);
            ctx.stroke();

            // Specular cotton sheen highlight
            if (cellPx >= 14) {
              ctx.strokeStyle = shadeRgb(entry.r, entry.g, entry.b, 0.22);
              ctx.lineWidth = Math.max(0.8, lw * 0.26);
              ctx.beginPath();
              ctx.moveTo(px + pad + lw * 0.12, py + pad - lw * 0.12);
              ctx.lineTo(px + cellPx - pad + lw * 0.12, py + cellPx - pad - lw * 0.12);
              ctx.stroke();
            }
          } else if (viewMode === 'symbols') {
            if (cellPx >= 7) {
              drawSymbolOnCanvas(
                ctx,
                entry.symbolIndex,
                px + cellPx / 2,
                py + cellPx / 2,
                cellPx * 0.88,
                '#111827'
              );
            } else {
              ctx.fillStyle = '#475569';
              ctx.fillRect(px + cellPx * 0.2, py + cellPx * 0.2, cellPx * 0.6, cellPx * 0.6);
            }
          } else if (viewMode === 'color-symbols') {
            ctx.fillStyle = entry.hex;
            ctx.fillRect(px, py, Math.ceil(cellPx + 0.3), Math.ceil(cellPx + 0.3));
            if (cellPx >= 8) {
              const fg = getContrastColor(entry.r, entry.g, entry.b);
              drawSymbolOnCanvas(
                ctx,
                entry.symbolIndex,
                px + cellPx / 2,
                py + cellPx / 2,
                cellPx * 0.84,
                fg
              );
            }
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    // 2. HALF STITCHES
    if (layers.halfStitches) {
      for (let y = minY; y <= maxY; y++) {
        const py = pan.y + y * cellPx;
        const rowOff = y * project.width;
        for (let x = minX; x <= maxX; x++) {
          const cid = activeHalf[rowOff + x];
          const dir = activeDirs[rowOff + x];
          if (cid <= 0 || dir <= 0) continue;
          const entry = colorMap.get(cid);
          if (!entry || !entry.visible) continue;

          const px = pan.x + x * cellPx;
          const dimmed = highlightSelectedColor && selectedColorId > 0 && cid !== selectedColorId;
          ctx.globalAlpha = dimmed ? 0.16 : 1;

          const pad = cellPx * 0.12;
          ctx.strokeStyle = viewMode === 'symbols' ? '#111827' : entry.hex;
          ctx.lineWidth = Math.max(1.2, cellPx * 0.26);
          ctx.lineCap = 'round';
          ctx.beginPath();
          if (dir === 1) {
            ctx.moveTo(px + pad, py + cellPx - pad);
            ctx.lineTo(px + cellPx - pad, py + pad);
          } else {
            ctx.moveTo(px + pad, py + pad);
            ctx.lineTo(px + cellPx - pad, py + cellPx - pad);
          }
          ctx.stroke();

          if ((viewMode === 'symbols' || viewMode === 'color-symbols') && cellPx >= 11) {
            const fg =
              viewMode === 'symbols' ? '#111827' : getContrastColor(entry.r, entry.g, entry.b);
            drawSymbolOnCanvas(
              ctx,
              entry.symbolIndex,
              px + cellPx * (dir === 1 ? 0.28 : 0.72),
              py + cellPx * 0.28,
              cellPx * 0.44,
              fg
            );
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    // 3. TRANSLUCENT SOURCE IMAGE UNDERLAY (for easy backstitch tracing)
    if (layers.underlay && underlayImg && underlayOpacity > 0) {
      ctx.save();
      ctx.globalAlpha = underlayOpacity / 100;
      ctx.drawImage(underlayImg, pan.x, pan.y, boardW, boardH);
      ctx.restore();
    }

    // 4. GRID (thin every 1 cell, bold every 10 cells)
    if (layers.grid) {
      const gx0 = Math.max(0, Math.floor(-pan.x / cellPx));
      const gx1 = Math.min(project.width, Math.ceil((size.width - pan.x) / cellPx));
      const gy0 = Math.max(0, Math.floor(-pan.y / cellPx));
      const gy1 = Math.min(project.height, Math.ceil((size.height - pan.y) / cellPx));

      if (cellPx >= 6) {
        ctx.strokeStyle =
          viewMode === 'symbols' ? 'rgba(15,23,42,0.22)' : 'rgba(15,23,42,0.16)';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        for (let x = gx0; x <= gx1; x++) {
          if (x % 10 === 0) continue;
          const sx = Math.round(pan.x + x * cellPx) + 0.5;
          ctx.moveTo(sx, pan.y + gy0 * cellPx);
          ctx.lineTo(sx, pan.y + gy1 * cellPx);
        }
        for (let y = gy0; y <= gy1; y++) {
          if (y % 10 === 0) continue;
          const sy = Math.round(pan.y + y * cellPx) + 0.5;
          ctx.moveTo(pan.x + gx0 * cellPx, sy);
          ctx.lineTo(pan.x + gx1 * cellPx, sy);
        }
        ctx.stroke();
      }

      // Bold 10x10 grid lines
      ctx.strokeStyle =
        viewMode === 'symbols' ? 'rgba(15,23,42,0.72)' : 'rgba(15,23,42,0.52)';
      ctx.lineWidth = cellPx >= 8 ? 1.5 : 1.0;
      ctx.beginPath();
      for (let x = gx0; x <= gx1; x++) {
        if (x % 10 !== 0) continue;
        const sx = Math.round(pan.x + x * cellPx) + 0.5;
        ctx.moveTo(sx, pan.y);
        ctx.lineTo(sx, pan.y + boardH);
      }
      for (let y = gy0; y <= gy1; y++) {
        if (y % 10 !== 0) continue;
        const sy = Math.round(pan.y + y * cellPx) + 0.5;
        ctx.moveTo(pan.x, sy);
        ctx.lineTo(pan.x + boardW, sy);
      }
      ctx.stroke();

      // Axis rulers (every 10 cells)
      if (cellPx >= 4) {
        const step = cellPx >= 9 ? 10 : cellPx >= 4.5 ? 20 : 50;
        ctx.fillStyle = theme === 'dark' ? '#94A3B8' : '#475569';
        ctx.font = '600 10px "JetBrains Mono", monospace';

        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (let x = 0; x <= project.width; x += step) {
          const sx = pan.x + x * cellPx;
          if (sx < -20 || sx > size.width + 20) continue;
          ctx.fillText(String(x), sx, Math.max(12, pan.y - 5));
        }

        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let y = 0; y <= project.height; y += step) {
          const sy = pan.y + y * cellPx;
          if (sy < -10 || sy > size.height + 10) continue;
          ctx.fillText(String(y), Math.max(24, pan.x - 6), sy);
        }
      }
    }

    // 5. BACKSTITCH SEGMENTS
    if (layers.backstitch && project.backstitch.length > 0) {
      ctx.lineCap = 'round';
      for (const seg of project.backstitch) {
        const entry = colorMap.get(seg.colorId);
        if (!entry || !entry.visible) continue;
        const dimmed =
          highlightSelectedColor && selectedColorId > 0 && seg.colorId !== selectedColorId;
        ctx.globalAlpha = dimmed ? 0.16 : 1;

        const sx1 = pan.x + seg.x1 * cellPx;
        const sy1 = pan.y + seg.y1 * cellPx;
        const sx2 = pan.x + seg.x2 * cellPx;
        const sy2 = pan.y + seg.y2 * cellPx;

        // Crisp stroke width; subtle halo only in symbol overlay mode for legibility
        const lw = Math.max(1.0, cellPx * 0.08 * seg.strands);
        if (viewMode === 'color-symbols') {
          ctx.strokeStyle =
            getContrastColor(entry.r, entry.g, entry.b) === '#FFFFFF'
              ? 'rgba(255,255,255,0.45)'
              : 'rgba(0,0,0,0.28)';
          ctx.lineWidth = lw + 1.0;
          ctx.beginPath();
          ctx.moveTo(sx1, sy1);
          ctx.lineTo(sx2, sy2);
          ctx.stroke();
        }

        ctx.strokeStyle = entry.hex;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 6. FRENCH KNOTS
    if (layers.knots && project.knots.length > 0) {
      for (const knot of project.knots) {
        const entry = colorMap.get(knot.colorId);
        if (!entry || !entry.visible) continue;
        const dimmed =
          highlightSelectedColor && selectedColorId > 0 && knot.colorId !== selectedColorId;
        ctx.globalAlpha = dimmed ? 0.18 : 1;

        const kx = pan.x + knot.x * cellPx;
        const ky = pan.y + knot.y * cellPx;
        const kr = Math.max(2.2, cellPx * 0.22);

        ctx.fillStyle = entry.hex;
        ctx.strokeStyle = getContrastColor(entry.r, entry.g, entry.b);
        ctx.lineWidth = Math.max(1, kr * 0.28);
        ctx.beginPath();
        ctx.arc(kx, ky, kr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 7. LIVE TOOL OVERLAY (Backstitch rubber band & 0.5-cell snap marker)
    if (activeTool === 'backstitch' || activeTool === 'knot') {
      if (hoverSnap) {
        const hx = pan.x + hoverSnap.x * cellPx;
        const hy = pan.y + hoverSnap.y * cellPx;
        ctx.save();
        ctx.strokeStyle = '#0F766E';
        ctx.fillStyle = '#14B8A6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hx, hy, Math.max(3.5, Math.min(7, cellPx * 0.18)), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      if (activeTool === 'backstitch' && bsStart && hoverSnap) {
        const entry = colorMap.get(selectedColorId);
        ctx.save();
        ctx.strokeStyle = entry?.hex || '#0F766E';
        ctx.lineWidth = Math.max(2, cellPx * 0.095 * backstitchStrands);
        ctx.setLineDash([6, 4]);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pan.x + bsStart.x * cellPx, pan.y + bsStart.y * cellPx);
        ctx.lineTo(pan.x + hoverSnap.x * cellPx, pan.y + hoverSnap.y * cellPx);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7b. LIVE BRUSH / ERASER FOOTPRINT PREVIEW
    const showBrushPreview =
      hoverCell &&
      !isPanning &&
      !isSpaceDown &&
      (activeTool === 'full' ||
        activeTool === 'half' ||
        (activeTool === 'eraser' && (eraserMode === 'all' || eraserMode === 'stitches')));

    if (showBrushPreview && hoverCell) {
      const isEraser = activeTool === 'eraser';
      const activeSize = isEraser ? eraserSize : brushSize;
      const activeShape = isEraser ? eraserShape : brushShape;
      const offsets = getBrushOffsets(activeSize, activeShape);
      const offsetSet = new Set(offsets.map(([dx, dy]) => `${dx},${dy}`));
      const entry = colorMap.get(selectedColorId);

      ctx.save();
      for (const [dx, dy] of offsets) {
        const cx = hoverCell.x + dx;
        const cy = hoverCell.y + dy;
        if (cx < 0 || cy < 0 || cx >= project.width || cy >= project.height) continue;
        const px = pan.x + cx * cellPx;
        const py = pan.y + cy * cellPx;
        if (isEraser) {
          ctx.fillStyle = 'rgba(225, 29, 72, 0.20)';
        } else {
          ctx.fillStyle = entry ? entry.hex : '#0F766E';
          ctx.globalAlpha = 0.42;
        }
        ctx.fillRect(px, py, Math.ceil(cellPx), Math.ceil(cellPx));
        ctx.globalAlpha = 1;
      }

      // Crisp outer contour around the brush footprint only (no messy inner cell grid)
      ctx.strokeStyle = isEraser ? '#E11D48' : theme === 'dark' ? '#2DD4BF' : '#0F766E';
      ctx.lineWidth = Math.max(1.25, Math.min(2.2, cellPx * 0.08));
      if (isEraser) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (const [dx, dy] of offsets) {
        const cx = hoverCell.x + dx;
        const cy = hoverCell.y + dy;
        if (cx < 0 || cy < 0 || cx >= project.width || cy >= project.height) continue;
        const px = pan.x + cx * cellPx;
        const py = pan.y + cy * cellPx;
        if (!offsetSet.has(`${dx},${dy - 1}`)) {
          ctx.moveTo(px, py);
          ctx.lineTo(px + cellPx, py);
        }
        if (!offsetSet.has(`${dx},${dy + 1}`)) {
          ctx.moveTo(px, py + cellPx);
          ctx.lineTo(px + cellPx, py + cellPx);
        }
        if (!offsetSet.has(`${dx - 1},${dy}`)) {
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + cellPx);
        }
        if (!offsetSet.has(`${dx + 1},${dy}`)) {
          ctx.moveTo(px + cellPx, py);
          ctx.lineTo(px + cellPx, py + cellPx);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Outer frame border
    ctx.strokeStyle = theme === 'dark' ? '#475569' : '#64748B';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pan.x, pan.y, boardW, boardH);
  }, [
    project,
    viewMode,
    layers,
    theme,
    size,
    pan,
    cellPx,
    activeTool,
    selectedColorId,
    backstitchStrands,
    eraserMode,
    brushSize,
    brushShape,
    eraserSize,
    eraserShape,
    highlightSelectedColor,
    underlayImg,
    underlayOpacity,
    bsStart,
    hoverSnap,
    hoverCell,
    isPanning,
    isSpaceDown,
  ]);

  // Apply flood fill (iterative BFS — safe on 300x300)
  const runFloodFill = (startX: number, startY: number) => {
    const w = project.width;
    const h = project.height;
    const targetColor = project.fullStitches[startY * w + startX];
    if (targetColor === selectedColorId) return;

    const nextFull = project.fullStitches.slice();
    const visited = new Uint8Array(w * h);
    const queue: number[] = [startY * w + startX];
    visited[startY * w + startX] = 1;

    let head = 0;
    while (head < queue.length) {
      const idx = queue[head++];
      nextFull[idx] = selectedColorId;
      const x = idx % w;
      const y = (idx - x) / w;

      if (x > 0 && !visited[idx - 1] && nextFull[idx - 1] === targetColor) {
        visited[idx - 1] = 1;
        queue.push(idx - 1);
      }
      if (x < w - 1 && !visited[idx + 1] && nextFull[idx + 1] === targetColor) {
        visited[idx + 1] = 1;
        queue.push(idx + 1);
      }
      if (y > 0 && !visited[idx - w] && nextFull[idx - w] === targetColor) {
        visited[idx - w] = 1;
        queue.push(idx - w);
      }
      if (y < h - 1 && !visited[idx + w] && nextFull[idx + w] === targetColor) {
        visited[idx + w] = 1;
        queue.push(idx + w);
      }
    }

    onUpdateStitches(nextFull, project.halfStitches, project.halfDirs, true);
  };

  // Paint brush footprint (square/circle of configurable size) into draftRef
  const paintCell = (centerX: number, centerY: number) => {
    if (!draftRef.current) {
      draftRef.current = {
        full: project.fullStitches.slice(),
        half: project.halfStitches.slice(),
        halfDirs: project.halfDirs.slice(),
        dirty: false,
      };
    }
    const d = draftRef.current;
    const isEraser = activeTool === 'eraser';
    const offsets = getBrushOffsets(
      isEraser ? eraserSize : brushSize,
      isEraser ? eraserShape : brushShape
    );

    for (const [dx, dy] of offsets) {
      const x = centerX + dx;
      const y = centerY + dy;
      if (x < 0 || y < 0 || x >= project.width || y >= project.height) continue;
      const idx = y * project.width + x;

      if (activeTool === 'full') {
        if (d.full[idx] !== selectedColorId) {
          d.full[idx] = selectedColorId;
          d.dirty = true;
        }
      } else if (activeTool === 'half') {
        if (d.half[idx] !== selectedColorId || d.halfDirs[idx] !== halfStitchDir) {
          d.half[idx] = selectedColorId;
          d.halfDirs[idx] = halfStitchDir;
          d.dirty = true;
        }
      } else if (isEraser && (eraserMode === 'all' || eraserMode === 'stitches')) {
        if (d.full[idx] !== 0 || d.half[idx] !== 0) {
          d.full[idx] = 0;
          d.half[idx] = 0;
          d.halfDirs[idx] = 0;
          d.dirty = true;
        }
      }
    }
  };

  // Bresenham line interpolation so fast brush strokes stay continuous
  const paintLine = (x0: number, y0: number, x1: number, y1: number) => {
    let cx = x0;
    let cy = y0;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      paintCell(cx, cy);
      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        cx += sx;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
      }
    }
  };

  const eraseNearestVector = (gx: number, gy: number) => {
    const hitTol = Math.max(0.35, 10 / cellPx);
    if (eraserMode === 'all' || eraserMode === 'knots') {
      let bestKnotId: string | null = null;
      let bestDist = hitTol;
      for (const knot of project.knots) {
        const d = Math.hypot(gx - knot.x, gy - knot.y);
        if (d < bestDist) {
          bestDist = d;
          bestKnotId = knot.id;
        }
      }
      if (bestKnotId) {
        onRemoveKnotById(bestKnotId);
        return true;
      }
    }

    if (eraserMode === 'all' || eraserMode === 'backstitch') {
      let bestSegId: string | null = null;
      let bestDist = hitTol;
      for (const seg of project.backstitch) {
        const d = distPointToSegment(gx, gy, seg.x1, seg.y1, seg.x2, seg.y2);
        if (d < bestDist) {
          bestDist = d;
          bestSegId = seg.id;
        }
      }
      if (bestSegId) {
        onRemoveBackstitchById(bestSegId);
        return true;
      }
    }
    return false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const gx = (mx - pan.x) / cellPx;
    const gy = (my - pan.y) / cellPx;

    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextZoom = Math.max(0.1, Math.min(16, zoom * factor));
    const nextCell = BASE_CELL_PX * nextZoom;

    setPan({
      x: mx - gx * nextCell,
      y: my - gy * nextCell,
    });
    onZoomChange(nextZoom);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Middle mouse, Space+Click, or Hand tool => pan
    if (e.button === 1 || isSpaceDown || activeTool === 'pan') {
      e.preventDefault();
      setIsPanning(true);
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (e.button === 2) {
      setBsStart(null);
      return;
    }

    const { gx, gy } = clientToGrid(e.clientX, e.clientY);
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);

    if (activeTool === 'backstitch') {
      const sx = snapHalf(gx, project.width);
      const sy = snapHalf(gy, project.height);
      if (!bsStart) {
        setBsStart({ x: sx, y: sy });
      } else {
        if (bsStart.x !== sx || bsStart.y !== sy) {
          onAddBackstitch({
            id: `bs-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            x1: bsStart.x,
            y1: bsStart.y,
            x2: sx,
            y2: sy,
            colorId: selectedColorId,
            strands: backstitchStrands,
          });
        }
        // Continue chain smoothly from new endpoint
        setBsStart({ x: sx, y: sy });
      }
      return;
    }

    if (activeTool === 'knot') {
      const sx = snapHalf(gx, project.width);
      const sy = snapHalf(gy, project.height);
      onAddKnot(sx, sy);
      return;
    }

    if (ix < 0 || iy < 0 || ix >= project.width || iy >= project.height) return;

    if (activeTool === 'eyedropper') {
      const idx = iy * project.width + ix;
      const cid = project.fullStitches[idx] || project.halfStitches[idx];
      if (cid > 0) {
        onSelectColor(cid);
        const entry = colorMapRef.current.get(cid);
        if (entry) onToast(`Выбран цвет: ${entry.brand} ${entry.code}`);
      }
      return;
    }

    if (activeTool === 'fill') {
      runFloodFill(ix, iy);
      return;
    }

    if (activeTool === 'replace') {
      const idx = iy * project.width + ix;
      const fromId = project.fullStitches[idx];
      if (fromId > 0 && fromId !== selectedColorId) {
        onReplaceColorGlobal(fromId, selectedColorId);
      }
      return;
    }

    if (activeTool === 'eraser' && (eraserMode === 'backstitch' || eraserMode === 'knots')) {
      eraseNearestVector(gx, gy);
      return;
    }

    if (activeTool === 'eraser' && eraserMode === 'all' && eraserSize === 1) {
      if (eraseNearestVector(gx, gy)) return;
    }

    // Continuous brush tools (full / half / eraser stitches)
    setIsDrawing(true);
    lastPaintCellRef.current = { x: ix, y: iy };
    paintCell(ix, iy);
    if (draftRef.current?.dirty) {
      onUpdateStitches(
        draftRef.current.full.slice(),
        draftRef.current.half.slice(),
        draftRef.current.halfDirs.slice(),
        false
      );
    }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanning && panDragRef.current) {
      setPan({
        x: panDragRef.current.origPanX + (e.clientX - panDragRef.current.startX),
        y: panDragRef.current.origPanY + (e.clientY - panDragRef.current.startY),
      });
      return;
    }

    const { gx, gy } = clientToGrid(e.clientX, e.clientY);
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    if (ix >= 0 && iy >= 0 && ix < project.width && iy < project.height) {
      onHoverCoord({ x: ix + 1, y: iy + 1 });
      setHoverCell((prev) => (prev && prev.x === ix && prev.y === iy ? prev : { x: ix, y: iy }));
    } else {
      onHoverCoord(null);
      if (hoverCell) setHoverCell(null);
    }

    if (activeTool === 'backstitch' || activeTool === 'knot') {
      setHoverSnap({
        x: snapHalf(gx, project.width),
        y: snapHalf(gy, project.height),
      });
    } else if (hoverSnap) {
      setHoverSnap(null);
    }

    if (isDrawing) {
      const prev = lastPaintCellRef.current;
      if (prev) paintLine(prev.x, prev.y, ix, iy);
      else paintCell(ix, iy);
      lastPaintCellRef.current = { x: ix, y: iy };
      if (draftRef.current?.dirty) {
        onUpdateStitches(
          draftRef.current.full.slice(),
          draftRef.current.half.slice(),
          draftRef.current.halfDirs.slice(),
          false
        );
      }
    }
  };

  const handlePointerUp = () => {
    if (isPanning) {
      setIsPanning(false);
      panDragRef.current = null;
    }
    if (isDrawing) {
      setIsDrawing(false);
      lastPaintCellRef.current = null;
      if (draftRef.current && draftRef.current.dirty) {
        const d = draftRef.current;
        draftRef.current = null;
        onUpdateStitches(d.full, d.half, d.halfDirs, true);
      } else {
        draftRef.current = null;
      }
    }
  };

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : isSpaceDown || activeTool === 'pan'
      ? 'cursor-grab'
      : activeTool === 'eyedropper' || activeTool === 'backstitch' || activeTool === 'knot'
        ? 'cursor-crosshair'
        : 'cursor-crosshair';

  return (
    <div
      ref={containerRef}
      className="relative flex-1 min-w-0 min-h-0 overflow-hidden select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className={`block w-full h-full touch-none ${cursorClass}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          onHoverCoord(null);
          setHoverSnap(null);
          setHoverCell(null);
          if (isDrawing) handlePointerUp();
        }}
      />
      {activeTool === 'backstitch' && bsStart && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-slate-900/90 dark:bg-slate-100/95 text-white dark:text-slate-900 text-xs font-medium shadow-md pointer-events-none">
          Точка начала ({bsStart.x}, {bsStart.y}) — кликните конечную точку · Esc или ПКМ для сброса
        </div>
      )}
    </div>
  );
};
