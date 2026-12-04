// [2.-3] Отрисовка слоя высот на canvas, nodata в прозрачность, шкала высот.
import { ElevationGrid, isValidHeight, PaletteId, StyleSpec } from '../core/styleSpec';
import { computeHillshade } from './hillshade';

function samplePalette(t: number, palette: PaletteId): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));

  if (palette === 'grayscale') {
    const v = Math.round(clamped * 255);
    return [v, v, v];
  }

  if (palette === 'viridis') {
    // Плавная аппроксимация viridis: тёмно-фиолетовый -> сине-зелёный -> жёлтый
    const r = Math.round(68 + clamped * (253 - 68) * Math.pow(clamped, 0.4));
    const g = Math.round(1 + Math.sin(clamped * Math.PI * 0.75) * 195 + clamped * 55);
    const b = Math.round(84 + Math.sin(clamped * Math.PI) * 75 - clamped * 50);
    return [
      Math.max(0, Math.min(255, r)),
      Math.max(0, Math.min(255, g)),
      Math.max(0, Math.min(255, b)),
    ];
  }

  // 'terrain': низкие значения — тёмно-зелёные/оливковые, середина — песочные/коричневые, верх — светлые
  const stops: Array<[number, [number, number, number]]> = [
    [0.0, [34, 78, 56]],
    [0.35, [96, 138, 72]],
    [0.7, [186, 152, 98]],
    [1.0, [242, 238, 228]],
  ];

  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const k = (clamped - t0) / Math.max(1e-6, t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * k),
        Math.round(c0[1] + (c1[1] - c0[1]) * k),
        Math.round(c0[2] + (c1[2] - c0[2]) * k),
      ];
    }
  }

  return stops[stops.length - 1][1];
}

export function renderElevationToCanvas(
  grid: ElevationGrid,
  style: StyleSpec,
  targetCanvas?: HTMLCanvasElement
): HTMLCanvasElement {
  const { width, height, heights, noDataValue } = grid;
  const canvas = targetCanvas ?? document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Не удалось получить 2D-контекст canvas');
  }

  const imgData = ctx.createImageData(width, height);
  const data = imgData.data;

  const range = Math.max(1e-6, style.max - style.min);
  const shades = style.useHillshade
    ? computeHillshade(heights, width, height, noDataValue ?? null, // ТУТ !!
         {
        azimuthDeg: style.azimuthDeg,
        altitudeDeg: style.altitudeDeg,
        zFactor: style.verticalScale,
      })
    : null;

  for (let i = 0; i < width * height; i++) {
    const px = i * 4;
    const raw = Number(heights[i]);

    if (!isValidHeight(raw, noDataValue)) {
      data[px] = 0;
      data[px + 1] = 0;
      data[px + 2] = 0;
      data[px + 3] = 0; // прозрачный nodata без серых рамок
      continue;
    }

    const norm = (raw - style.min) / range;
    let [r, g, b] = samplePalette(norm, style.palette);

    if (shades && Number.isFinite(shades[i])) {
      // Мягкое смешивание теней, чтобы не уходить в глухой чёрный
      const shadeFactor = 0.35 + 0.65 * shades[i];
      const mix = Math.max(0, Math.min(1, style.hillshadeStrength));
      const mult = 1 * (1 - mix) + shadeFactor * mix;
      r = Math.max(0, Math.min(255, Math.round(r * mult)));
      g = Math.max(0, Math.min(255, Math.round(g * mult)));
      b = Math.max(0, Math.min(255, Math.round(b * mult)));
    }

    data[px] = r;
    data[px + 1] = g;
    data[px + 2] = b;
    data[px + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}