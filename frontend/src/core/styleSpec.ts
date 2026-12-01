// [1.-4] Авто-растяжка по min/max/статам, шкала высот, hillshade, nodata, scale/offset.
export type PaletteId = 'terrain' | 'grayscale' | 'viridis';

export interface ElevationLayerInfo {
  id: string;
  label: string;
  dirIndex: number;
  min?: number;
  max?: number;
  mean?: number;
  stddev?: number;
  validPercent?: number;
  approximate?: boolean;
}

export interface ElevationGrid {
  width: number;
  height: number;
  /** Массив высот длиной width * height (строки сверху вниз: north -> south) */
  heights: Float32Array;
  /** [west, south, east, north] в градусах WGS84 */
  bbox: [number, number, number, number];
  noDataValue: number | null;
  min: number;
  max: number;
  layerId: string;
  layerLabel: string;
}

export interface StyleSpec {
  min: number;
  max: number;
  useHillshade: boolean;
  hillshadeStrength: number; // 0..1
  azimuthDeg: number;
  altitudeDeg: number;
  verticalScale: number;
  palette: PaletteId;
}

export function isValidHeight(value: number, noDataValue: number | null): boolean {
  if (!Number.isFinite(value)) return false;
  if (noDataValue !== null && Math.abs(value - noDataValue) < 1e-6) return false;
  if (value < -1000 || value > 10000) return false;
  return true;
}

export function computeMinMax(
  heights: ArrayLike<number>,
  noDataValue: number | null,
  hintMin?: number,
  hintMax?: number
): { min: number; max: number } {
  if (
    typeof hintMin === 'number' &&
    typeof hintMax === 'number' &&
    Number.isFinite(hintMin) &&
    Number.isFinite(hintMax) &&
    hintMax > hintMin
  ) {
    return { min: hintMin, max: hintMax };
  }

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < heights.length; i++) {
    const v = Number(heights[i]);
    if (!isValidHeight(v, noDataValue)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }

  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return { min: 0, max: 100 };
  }
  return { min, max };
}

export function createDefaultStyleSpec(
  grid: Pick<ElevationGrid, 'min' | 'max'>,
  layerInfo?: ElevationLayerInfo
): StyleSpec {
  const { min, max } = computeMinMax(
    [],
    null,
    layerInfo?.min ?? grid.min,
    layerInfo?.max ?? grid.max
  );

  return {
    min,
    max,
    useHillshade: true,
    hillshadeStrength: 0.75,
    azimuthDeg: 315,
    altitudeDeg: 40,
    verticalScale: 1.5,
    palette: 'terrain',
  };
}