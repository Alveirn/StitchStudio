import { jsPDF } from 'jspdf';
import { PatternProject, getPhysicalSizeCm } from '../types';
import { drawSymbolOnCanvas } from '../data/symbols';
import { computeProjectStats, getTotalSummary } from './stats';

/**
 * Renders a crisp Cyrillic/Unicode text line into a PNG data URL so jsPDF never produces mojibake.
 */
function renderTextToPng(
  text: string,
  fontSizePx: number,
  color: string,
  weight: 400 | 600 | 700 = 400,
  maxWidthPx?: number
): { dataUrl: string; widthMm: number; heightMm: number } {
  const scale = 3; // Crisp print resolution
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `${weight} ${fontSizePx * scale}px "Manrope", "Segoe UI", Arial, sans-serif`;
  ctx.font = font;
  const metrics = ctx.measureText(text);
  const measuredW = Math.ceil(metrics.width) + 8 * scale;
  const w = maxWidthPx ? Math.min(measuredW, maxWidthPx * scale) : measuredW;
  const h = Math.ceil(fontSizePx * 1.45 * scale);

  canvas.width = Math.max(2, w);
  canvas.height = Math.max(2, h);

  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 2 * scale, h / 2, w - 4 * scale);

  // Convert px (at 96dpi logical base) to mm
  const pxToMm = 25.4 / 96;
  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthMm: (canvas.width / scale) * pxToMm,
    heightMm: (canvas.height / scale) * pxToMm,
  };
}

function createSymbolSprite(symbolIndex: number, color: string, px = 64): string {
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d')!;
  drawSymbolOnCanvas(ctx, symbolIndex, px / 2, px / 2, px * 0.92, color);
  return canvas.toDataURL('image/png');
}

function createPreviewPng(project: PatternProject): string {
  const maxDim = 900;
  const cell = Math.max(2, Math.floor(maxDim / Math.max(project.width, project.height)));
  const canvas = document.createElement('canvas');
  canvas.width = project.width * cell;
  canvas.height = project.height * cell;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F7F5F0';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const colorMap = new Map(project.palette.map((c) => [c.id, c]));

  for (let y = 0; y < project.height; y++) {
    for (let x = 0; x < project.width; x++) {
      const cid = project.fullStitches[y * project.width + x];
      if (cid > 0) {
        const entry = colorMap.get(cid);
        if (entry) {
          ctx.fillStyle = entry.hex;
          ctx.fillRect(x * cell, y * cell, cell, cell);
        }
      }
      const hid = project.halfStitches[y * project.width + x];
      const hdir = project.halfDirs[y * project.width + x];
      if (hid > 0 && hdir > 0) {
        const entry = colorMap.get(hid);
        if (entry) {
          ctx.strokeStyle = entry.hex;
          ctx.lineWidth = Math.max(1, cell * 0.55);
          ctx.beginPath();
          if (hdir === 1) {
            ctx.moveTo(x * cell, (y + 1) * cell);
            ctx.lineTo((x + 1) * cell, y * cell);
          } else {
            ctx.moveTo(x * cell, y * cell);
            ctx.lineTo((x + 1) * cell, (y + 1) * cell);
          }
          ctx.stroke();
        }
      }
    }
  }

  for (const seg of project.backstitch) {
    const entry = colorMap.get(seg.colorId);
    if (!entry) continue;
    ctx.strokeStyle = entry.hex;
    ctx.lineWidth = Math.max(1, (cell * 0.14) * seg.strands);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(seg.x1 * cell, seg.y1 * cell);
    ctx.lineTo(seg.x2 * cell, seg.y2 * cell);
    ctx.stroke();
  }

  for (const knot of project.knots) {
    const entry = colorMap.get(knot.colorId);
    if (!entry) continue;
    ctx.fillStyle = entry.hex;
    ctx.beginPath();
    ctx.arc(knot.x * cell, knot.y * cell, Math.max(1.5, cell * 0.24), 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas.toDataURL('image/png');
}

/**
 * Export multi-page printable A4 PDF chart:
 * - Cover page with preview & specs
 * - Symbol chart tiled into A4 sheets with 3-cell overlap, 10x10 bold grid, axis rulers, backstitch & knots
 * - Complete thread legend table with swatch, symbol, counts, and skeins
 */
export async function exportProjectToPDF(project: PatternProject): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 14;
  const stats = computeProjectStats(project);
  const summary = getTotalSummary(stats);
  const phys = getPhysicalSizeCm(
    project.width,
    project.height,
    project.fabricCount,
    project.fabricType
  );
  const colorMap = new Map(project.palette.map((c) => [c.id, c]));

  // Cache symbol PNG sprites (black on white for symbol chart)
  const symbolSprites = new Map<number, string>();
  for (const entry of project.palette) {
    if (!symbolSprites.has(entry.symbolIndex)) {
      symbolSprites.set(entry.symbolIndex, createSymbolSprite(entry.symbolIndex, '#111827', 64));
    }
  }

  const drawText = (
    text: string,
    x: number,
    y: number,
    fontSizePx: number,
    color = '#181C21',
    weight: 400 | 600 | 700 = 400,
    maxWidthMm?: number
  ) => {
    const maxPx = maxWidthMm ? (maxWidthMm * 96) / 25.4 : undefined;
    const png = renderTextToPng(text, fontSizePx, color, weight, maxPx);
    doc.addImage(png.dataUrl, 'PNG', x, y, png.widthMm, png.heightMm);
    return png.heightMm;
  };

  // --- PAGE 1: COVER PAGE ---
  doc.setFillColor(248, 250, 252);
  doc.rect(0, 0, pageW, 44, 'F');
  doc.setDrawColor(221, 225, 230);
  doc.line(0, 44, pageW, 44);

  drawText('StitchStudio', margin, 12, 13, '#0F766E', 700);
  drawText(project.title || 'Схема для вышивания', margin, 21, 24, '#111827', 700, pageW - margin * 2);

  // Preview image
  const previewUrl = createPreviewPng(project);
  const maxPrevW = pageW - margin * 2;
  const maxPrevH = 148;
  const ratio = project.width / project.height;
  let prevW = maxPrevW;
  let prevH = prevW / ratio;
  if (prevH > maxPrevH) {
    prevH = maxPrevH;
    prevW = prevH * ratio;
  }
  const prevX = (pageW - prevW) / 2;
  const prevY = 58;
  doc.setDrawColor(203, 213, 225);
  doc.rect(prevX - 1, prevY - 1, prevW + 2, prevH + 2);
  doc.addImage(previewUrl, 'PNG', prevX, prevY, prevW, prevH);

  // Specs block below preview
  const specY = Math.max(prevY + prevH + 14, 216);
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, specY - 4, pageW - margin, specY - 4);

  const fabricLabel = `${project.fabricType === 'Evenweave' ? 'Равномерка' : 'Aida'} ${project.fabricCount}`;
  const infoLines = [
    `Размер схемы: ${project.width} × ${project.height} крестиков`,
    `Размер готовой работы: ${phys.widthCm.toFixed(1)} × ${phys.heightCm.toFixed(1)} см (${fabricLabel})`,
    `Цветов в схеме: ${summary.activeColors} · Палитра: ${project.brand}`,
    `Полных крестиков: ${summary.full.toLocaleString('ru-RU')} · Полукрестов: ${summary.half.toLocaleString('ru-RU')}`,
    `Бэкстич: ${summary.backstitchLen.toFixed(1)} кл. · Французских узелков: ${summary.knots}`,
    `Всего мотков (по 8 м, в ${project.defaultStrands} нити): ≈ ${summary.skeins}`,
  ];
  let cy = specY;
  for (const line of infoLines) {
    drawText(line, margin, cy, 12.5, '#334155', 400, pageW - margin * 2);
    cy += 8;
  }

  // --- TILED SYMBOL CHART PAGES (3-cell overlap) ---
  const cellMm = 3.2; // Comfortable printable cross-stitch cell size
  const rulerW = 8;
  const headerH = 14;
  const availW = pageW - margin * 2 - rulerW;
  const availH = pageH - margin * 2 - headerH - rulerW;
  const colsPerPage = Math.max(15, Math.floor(availW / cellMm));
  const rowsPerPage = Math.max(20, Math.floor(availH / cellMm));
  const overlap = 3;

  const stepX = Math.max(1, colsPerPage - overlap);
  const stepY = Math.max(1, rowsPerPage - overlap);

  const pageCols = Math.ceil(Math.max(1, project.width - overlap) / stepX);
  const pageRows = Math.ceil(Math.max(1, project.height - overlap) / stepY);
  const totalChartPages = pageCols * pageRows;

  let pageNum = 0;
  for (let pr = 0; pr < pageRows; pr++) {
    for (let pc = 0; pc < pageCols; pc++) {
      pageNum++;
      doc.addPage();

      const startX = pc * stepX;
      const startY = pr * stepY;
      const endX = Math.min(project.width, startX + colsPerPage);
      const endY = Math.min(project.height, startY + rowsPerPage);
      const drawCols = endX - startX;
      const drawRows = endY - startY;

      const ox = margin + rulerW;
      const oy = margin + headerH + rulerW;

      drawText(
        `${project.title} — Лист ${pageNum} из ${totalChartPages} (ряд ${pr + 1}, колонка ${pc + 1})`,
        margin,
        margin - 1,
        11.5,
        '#111827',
        600
      );
      drawText(
        `Клетки X: ${startX + 1}–${endX}, Y: ${startY + 1}–${endY} · Перекрытие 3 клетки`,
        margin,
        margin + 5.5,
        9.5,
        '#64748B',
        400
      );

      // Subtle grey shading on 3-cell overlap strips (when not first col/row)
      doc.setFillColor(241, 245, 249);
      if (pc > 0) {
        doc.rect(ox, oy, Math.min(overlap, drawCols) * cellMm, drawRows * cellMm, 'F');
      }
      if (pr > 0) {
        doc.rect(ox, oy, drawCols * cellMm, Math.min(overlap, drawRows) * cellMm, 'F');
      }

      // Draw symbols for full & half stitches
      for (let gy = startY; gy < endY; gy++) {
        for (let gx = startX; gx < endX; gx++) {
          const cid = project.fullStitches[gy * project.width + gx];
          const px = ox + (gx - startX) * cellMm;
          const py = oy + (gy - startY) * cellMm;

          if (cid > 0) {
            const entry = colorMap.get(cid);
            if (entry) {
              const sprite = symbolSprites.get(entry.symbolIndex);
              if (sprite) {
                doc.addImage(
                  sprite,
                  'PNG',
                  px + cellMm * 0.08,
                  py + cellMm * 0.08,
                  cellMm * 0.84,
                  cellMm * 0.84
                );
              }
            }
          }

          const hid = project.halfStitches[gy * project.width + gx];
          const hdir = project.halfDirs[gy * project.width + gx];
          if (hid > 0 && hdir > 0) {
            const entry = colorMap.get(hid);
            if (entry) {
              doc.setDrawColor(entry.r, entry.g, entry.b);
              doc.setLineWidth(0.35);
              if (hdir === 1) {
                doc.line(px + 0.3, py + cellMm - 0.3, px + cellMm - 0.3, py + 0.3);
              } else {
                doc.line(px + 0.3, py + 0.3, px + cellMm - 0.3, py + cellMm - 0.3);
              }
            }
          }
        }
      }

      // Grid lines (thin every 1, bold every 10)
      for (let gx = startX; gx <= endX; gx++) {
        const xPos = ox + (gx - startX) * cellMm;
        const isMajor = gx % 10 === 0;
        doc.setDrawColor(isMajor ? 30 : 203, isMajor ? 41 : 213, isMajor ? 59 : 225);
        doc.setLineWidth(isMajor ? 0.38 : 0.12);
        doc.line(xPos, oy, xPos, oy + drawRows * cellMm);

        if (isMajor && gx > 0) {
          doc.setFontSize(6.5);
          doc.setTextColor(51, 65, 85);
          doc.text(String(gx), xPos, oy - 1.6, { align: 'center' });
        }
      }

      for (let gy = startY; gy <= endY; gy++) {
        const yPos = oy + (gy - startY) * cellMm;
        const isMajor = gy % 10 === 0;
        doc.setDrawColor(isMajor ? 30 : 203, isMajor ? 41 : 213, isMajor ? 59 : 225);
        doc.setLineWidth(isMajor ? 0.38 : 0.12);
        doc.line(ox, yPos, ox + drawCols * cellMm, yPos);

        if (isMajor && gy > 0) {
          doc.setFontSize(6.5);
          doc.setTextColor(51, 65, 85);
          doc.text(String(gy), ox - 1.6, yPos + 0.8, { align: 'right' });
        }
      }

      // Overlay vector backstitch segments clipped to tile
      for (const seg of project.backstitch) {
        if (
          Math.max(seg.x1, seg.x2) < startX ||
          Math.min(seg.x1, seg.x2) > endX ||
          Math.max(seg.y1, seg.y2) < startY ||
          Math.min(seg.y1, seg.y2) > endY
        ) {
          continue;
        }
        const entry = colorMap.get(seg.colorId);
        if (!entry) continue;
        doc.setDrawColor(entry.r, entry.g, entry.b);
        doc.setLineWidth(0.32 + seg.strands * 0.18);
        doc.setLineCap('round');
        const sx1 = ox + (Math.max(startX, Math.min(endX, seg.x1)) - startX) * cellMm;
        const sy1 = oy + (Math.max(startY, Math.min(endY, seg.y1)) - startY) * cellMm;
        const sx2 = ox + (Math.max(startX, Math.min(endX, seg.x2)) - startX) * cellMm;
        const sy2 = oy + (Math.max(startY, Math.min(endY, seg.y2)) - startY) * cellMm;
        doc.line(sx1, sy1, sx2, sy2);
      }

      // Overlay French knots
      for (const knot of project.knots) {
        if (knot.x < startX || knot.x > endX || knot.y < startY || knot.y > endY) continue;
        const entry = colorMap.get(knot.colorId);
        if (!entry) continue;
        doc.setFillColor(entry.r, entry.g, entry.b);
        doc.setDrawColor(255, 255, 255);
        doc.setLineWidth(0.2);
        doc.circle(
          ox + (knot.x - startX) * cellMm,
          oy + (knot.y - startY) * cellMm,
          cellMm * 0.25,
          'FD'
        );
      }
    }
  }

  // --- LEGEND / KEY TABLE PAGES ---
  doc.addPage();
  drawText('Ключ схемы и расход нитей', margin, margin, 18, '#111827', 700);
  drawText(
    `Расчёт для стандартного мотка 8 м (6 сложений) · ${project.brand} · ${fabricLabel}`,
    margin,
    margin + 8,
    10.5,
    '#64748B',
    400
  );

  let rowY = margin + 20;
  const drawTableHeader = (y: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, pageW - margin * 2, 8, 'F');
    drawText('Зн.', margin + 2, y + 1.2, 9.5, '#334155', 600);
    drawText('Цвет', margin + 12, y + 1.2, 9.5, '#334155', 600);
    drawText('Код / Название', margin + 26, y + 1.2, 9.5, '#334155', 600);
    drawText('Крест', margin + 106, y + 1.2, 9.5, '#334155', 600);
    drawText('П/кр.', margin + 124, y + 1.2, 9.5, '#334155', 600);
    drawText('Бэкстич', margin + 140, y + 1.2, 9.5, '#334155', 600);
    drawText('Узел', margin + 158, y + 1.2, 9.5, '#334155', 600);
    drawText('Мотки', margin + 170, y + 1.2, 9.5, '#334155', 600);
    return y + 9;
  };

  rowY = drawTableHeader(rowY);

  for (const entry of project.palette) {
    if (rowY > pageH - margin - 10) {
      doc.addPage();
      rowY = drawTableHeader(margin);
    }

    const s = stats.get(entry.id);
    const sprite = symbolSprites.get(entry.symbolIndex);
    if (sprite) {
      doc.addImage(sprite, 'PNG', margin + 2, rowY + 0.8, 5.2, 5.2);
    }

    doc.setFillColor(entry.r, entry.g, entry.b);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.15);
    doc.rect(margin + 12.5, rowY + 1, 7.5, 4.8, 'FD');

    const codeLabel =
      entry.brand === 'Custom' ? entry.code : `${entry.brand} ${entry.code}`;
    drawText(`${codeLabel} — ${entry.name}`, margin + 26, rowY + 0.9, 9, '#111827', 400, 78);

    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(String(s?.fullCount ?? 0), margin + 118, rowY + 4.5, { align: 'right' });
    doc.text(String(s?.halfCount ?? 0), margin + 135, rowY + 4.5, { align: 'right' });
    doc.text((s?.backstitchLength ?? 0).toFixed(1), margin + 153, rowY + 4.5, { align: 'right' });
    doc.text(String(s?.knotCount ?? 0), margin + 166, rowY + 4.5, { align: 'right' });
    doc.text(String(s?.skeins ?? 0), margin + 180, rowY + 4.5, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.12);
    doc.line(margin, rowY + 6.9, pageW - margin, rowY + 6.9);
    rowY += 7.2;
  }

  const safeName = project.title.replace(/[^\wа-яА-ЯёЁ\-]+/g, '_').replace(/^_+|_+$/g, '') || 'pattern';
  doc.save(`${safeName}_chart.pdf`);
}
