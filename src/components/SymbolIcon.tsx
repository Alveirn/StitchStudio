import React, { useEffect, useRef } from 'react';
import { drawSymbolOnCanvas } from '../data/symbols';

interface SymbolIconProps {
  symbolIndex: number;
  size?: number;
  bgColor?: string;
  fgColor?: string;
  className?: string;
}

/**
 * Renders the exact same Canvas2D vector symbol used on the main PatternCanvas and PDF chart.
 */
export const SymbolIcon: React.FC<SymbolIconProps> = ({
  symbolIndex,
  size = 22,
  bgColor = '#FFFFFF',
  fgColor = '#111827',
  className = '',
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, size, size);
    drawSymbolOnCanvas(ctx, symbolIndex, size / 2, size / 2, size * 0.92, fgColor);
  }, [symbolIndex, size, bgColor, fgColor]);

  return (
    <canvas
      ref={ref}
      style={{ width: size, height: size }}
      className={`block shrink-0 ${className}`}
    />
  );
};
