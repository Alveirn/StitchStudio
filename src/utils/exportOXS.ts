import { PatternProject, getStitchesPerInch } from '../types';
import { getSymbolChar } from '../data/symbols';

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates an Open Cross Stitch XML (.oxs) file compatible with Cross Stitch Saga,
 * WinStitch, MacStitch, FlossCross, and Embroiderly.
 */
export function buildOXSString(project: PatternProject): string {
  const spi = getStitchesPerInch(project.fabricCount, project.fabricType);
  const lines: string[] = [];

  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<chart>');
  lines.push(
    '  <format comments01="Created with StitchStudio — Open Cross Stitch Format" comments02="Compatible with Cross Stitch Saga, WinStitch, MacStitch, FlossCross" />'
  );
  lines.push(
    `  <properties oxsversion="1.0" software="StitchStudio" software_version="1.0" chartheight="${project.height}" chartwidth="${project.width}" charttitle="${escapeXml(project.title)}" author="${escapeXml(project.author || 'StitchStudio')}" copyright="" instructions="" stitchesperinch="${spi}" palettecount="${project.palette.length + 1}" />`
  );

  // Palette mapping: index 0 is canvas background, 1..N are project palette entries
  const idToPalIndex = new Map<number, number>();
  lines.push('  <palette>');
  lines.push(
    '    <palette_item index="0" number="cloth" name="Canvas" color="F7F4EC" strands="2" bsstrands="1" symbol="" />'
  );

  project.palette.forEach((entry, i) => {
    const palIndex = i + 1;
    idToPalIndex.set(entry.id, palIndex);
    const hexClean = entry.hex.replace(/^#/, '').toUpperCase();
    const codeLabel =
      entry.brand === 'DMC' || entry.brand === 'Custom'
        ? entry.code
        : `${entry.brand} ${entry.code}`;
    const symbolChar = escapeXml(getSymbolChar(entry.symbolIndex));
    lines.push(
      `    <palette_item index="${palIndex}" number="${escapeXml(codeLabel)}" name="${escapeXml(entry.name)}" color="${hexClean}" strands="${entry.defaultStrands || project.defaultStrands}" bsstrands="1" symbol="${symbolChar}" blendcolor="nil" />`
    );
  });
  lines.push('  </palette>');

  // Full stitches
  lines.push('  <fullstitches>');
  const w = project.width;
  const h = project.height;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cid = project.fullStitches[y * w + x];
      if (cid > 0) {
        const pi = idToPalIndex.get(cid);
        if (pi !== undefined) {
          lines.push(`    <stitch x="${x}" y="${y}" palindex="${pi}" />`);
        }
      }
    }
  }
  lines.push('  </fullstitches>');

  // Half stitches (partstitches)
  lines.push('  <partstitches>');
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const cid = project.halfStitches[idx];
      const dir = project.halfDirs[idx];
      if (cid > 0 && dir > 0) {
        const pi = idToPalIndex.get(cid);
        if (pi !== undefined) {
          // OXS convention: direction 1 = bottom-left to top-right (/), 2 = top-left to bottom-right (\)
          lines.push(
            `    <partstitch x="${x}" y="${y}" palindex1="${pi}" palindex2="0" direction="${dir === 1 ? 1 : 2}" />`
          );
        }
      }
    }
  }
  lines.push('  </partstitches>');

  // Backstitch segments
  lines.push('  <backstitches>');
  for (const seg of project.backstitch) {
    const pi = idToPalIndex.get(seg.colorId);
    if (pi !== undefined) {
      lines.push(
        `    <backstitch x1="${seg.x1}" y1="${seg.y1}" x2="${seg.x2}" y2="${seg.y2}" palindex="${pi}" strands="${seg.strands}" objecttype="backstitch" />`
      );
    }
  }
  lines.push('  </backstitches>');

  // French knots
  lines.push('  <ornaments_inc_knots_and_beads>');
  for (const knot of project.knots) {
    const pi = idToPalIndex.get(knot.colorId);
    if (pi !== undefined) {
      lines.push(
        `    <object x1="${knot.x}" y1="${knot.y}" palindex="${pi}" objecttype="knot" />`
      );
    }
  }
  lines.push('  </ornaments_inc_knots_and_beads>');

  lines.push('</chart>');
  return lines.join('\n');
}

export function exportProjectToOXS(project: PatternProject): void {
  const xml = buildOXSString(project);
  const safeName = project.title.replace(/[^\wа-яА-ЯёЁ\-]+/g, '_').replace(/^_+|_+$/g, '') || 'pattern';
  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
  downloadBlob(blob, `${safeName}.oxs`);
}
