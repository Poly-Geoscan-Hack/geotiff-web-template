// [1.-4] Авто-растяжка по min/max/статам, шкала высот, hillshade, nodata, scale/offset.
export type PaletteId = 'terrain' | 'grayscale' | 'viridis';
export type LayerKind = 'elevation' | 'imagery';

export interface ElevationLayerInfo {
  id: string;
  dirIndex: number;
  label: string;
  kind?: LayerKind;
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
  /** bbox в градусах WGS84 [west, south, east, north] */
  bbox: [number, number, number, number];
  /** Высоты в метрах (для elevation) или опорные значения (для imagery). NaN = nodata */
  heights: Float32Array;
  /** Опциональные каналы RGB(A) в 0..255 для многоканальных изображений */
  bands?: {
    r: Uint8ClampedArray;
    g: Uint8ClampedArray;
    b: Uint8ClampedArray;
    a?: Uint8ClampedArray;
  };
  kind?: LayerKind;
  noDataValue?: number;
  layerLabel: string;
}

export interface StyleSpec {
  kind: LayerKind;
  enable3D: boolean;
  useColorScale: boolean;
  min: number;
  max: number;
  useHillshade: boolean;
  hillshadeStrength: number;
  azimuthDeg: number;
  altitudeDeg: number;
  verticalScale: number;
  palette: PaletteId;
}
export function isValidHeight(value: number, nodata?: number | null): boolean {
  if (!Number.isFinite(value)) return false;
  if (nodata !== undefined && nodata !== null && Number.isFinite(nodata) && value === nodata) {
    return false;
  }
  if (
    value === -9999 ||
    value === -32768 ||
    value === 32767 ||
    value <= -1e30
  ) {
    return false;
  }
  return true;
}

export function computeMinMax(
  values: ArrayLike<number>,
  nodata?: number | null,
  fallbackMin?: number,
  fallbackMax?: number
): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;

  for (let i = 0; i < values.length; i++) {
    const v = Number(values[i]);
    if (!Number.isFinite(v)) continue;
    if (nodata !== undefined && nodata !== null && Number.isFinite(nodata) && v === nodata) {
      continue;
    }
    if (v < min) min = v;
    if (v > max) max = v;
  }

  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) {
    const hasFallback =
      typeof fallbackMin === 'number' &&
      typeof fallbackMax === 'number' &&
      Number.isFinite(fallbackMin) &&
      Number.isFinite(fallbackMax) &&
      fallbackMax > fallbackMin;

    return hasFallback
      ? { min: fallbackMin!, max: fallbackMax! }
      : { min: 0, max: 100 };
  }

  return { min, max };
}

export function createDefaultStyleSpec(
  grid: ElevationGrid,
  layerInfo?: ElevationLayerInfo
): StyleSpec {
  const kind: LayerKind = grid.kind ?? layerInfo?.kind ?? 'elevation';
  const hasXmlRange =
    typeof layerInfo?.min === 'number' &&
    typeof layerInfo?.max === 'number' &&
    Number.isFinite(layerInfo.min) &&
    Number.isFinite(layerInfo.max) &&
    layerInfo.max > layerInfo.min;

  const computed = hasXmlRange
    ? { min: layerInfo!.min!, max: layerInfo!.max! }

    : computeMinMax(
        grid.heights,
        grid.noDataValue ?? null,
        layerInfo?.min,
        layerInfo?.max
    );
  if (kind === 'imagery') {
    return {
      kind: 'imagery',
      enable3D: false,
      useColorScale: false,
      min: 0,
      max: 255,
      useHillshade: false,
      hillshadeStrength: 0,
      azimuthDeg: 315,
      altitudeDeg: 40,
      verticalScale: 1.0,
      palette: 'grayscale',
    };
  }

  return {
    kind: 'elevation',
    enable3D: false,
    useColorScale: false, // По умолчанию — тенистое изображение без навязанной цветовой шкалы
    min: computed.min,
    max: computed.max,
    useHillshade: true,
    hillshadeStrength: 0.8,
    azimuthDeg: 315,
    altitudeDeg: 40,
    verticalScale: 1.5,
    palette: 'terrain',
  };
}