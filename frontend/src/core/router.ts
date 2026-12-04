// [1.-2] 3 маршрута: COG-клиент, малый файл-клиент, бэкенд (gdal_translate).
import { fromBlob, GeoTIFFImage } from 'geotiff';
import { InspectedGeoTiff } from './inspect';
import { reprojectBboxToWgs84 } from './crs';
import {
  ElevationGrid,
  ElevationLayerInfo,
  LayerKind,
} from './styleSpec';

export interface LoadElevationOptions {
  dirIndex?: number;
  maxDimension?: number;
}

export interface LoadedElevationResult {
  grid: ElevationGrid;
  layerInfo?: ElevationLayerInfo;
  routeUsed: string;
}

const FALLBACK_BBOX: [number, number, number, number] = [30.2, 59.85, 30.5, 60.05];

function isFiniteBbox4(bbox: unknown): bbox is [number, number, number, number] {
  return (
    Array.isArray(bbox) &&
    bbox.length >= 4 &&
    Number.isFinite(Number(bbox[0])) &&
    Number.isFinite(Number(bbox[1])) &&
    Number.isFinite(Number(bbox[2])) &&
    Number.isFinite(Number(bbox[3]))
  );
}

function resolveSafeBbox(
  image: GeoTIFFImage,
  inspectedBbox: unknown
): [number, number, number, number] {
  let candidate: unknown;

  try {
    candidate = image.getBoundingBox();
  } catch {
    candidate = undefined;
  }

  const rawBbox = isFiniteBbox4(candidate)
    ? candidate
    : isFiniteBbox4(inspectedBbox)
      ? inspectedBbox
      : FALLBACK_BBOX;

  const minX = Number(rawBbox[0]);
  const minY = Number(rawBbox[1]);
  const maxX = Number(rawBbox[2]);
  const maxY = Number(rawBbox[3]);

  const isDeg =
    Math.abs(minX) <= 180 &&
    Math.abs(maxX) <= 180 &&
    Math.abs(minY) <= 90 &&
    Math.abs(maxY) <= 90;

  return isDeg ? [minX, minY, maxX, maxY] : FALLBACK_BBOX;
}

function normalizeNodataValue(
  raw: number,
  nodataTag: number | null,
  bandCount: number,
  unitType?: string
): boolean {
  if (!Number.isFinite(raw)) return true;
  if (nodataTag !== null && Number.isFinite(nodataTag) && raw === nodataTag) {
    return true;
  }
  if (
    raw === -9999 ||
    raw === -32768 ||
    raw === 32767 ||
    raw === -3.4028234663852886e38 ||
    raw <= -1e30
  ) {
    return true;
  }
  void bandCount;
  void unitType;
  return false;
}

function detectLayerKind(
  samplesPerPixel: number,
  unitType?: string,
  xmlMin?: number,
  xmlMax?: number
): LayerKind {
  const hasMetreUnit =
    typeof unitType === 'string' && /met(er|re)s?/i.test(unitType.trim());

  if (samplesPerPixel >= 3 && !hasMetreUnit) {
    return 'imagery';
  }

  if (
    samplesPerPixel >= 3 &&
    hasMetreUnit &&
    typeof xmlMin === 'number' &&
    typeof xmlMax === 'number' &&
    xmlMin >= 0 &&
    xmlMax <= 255
  ) {
    return 'imagery';
  }

  return 'elevation';
}

function toRgbUint8(arr: ArrayLike<number>): Uint8ClampedArray {
  const out = new Uint8ClampedArray(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    out[i] = Number.isFinite(v) ? v : 0;
  }
  return out;
}

function sampleGridNearest(
  srcBand: ArrayLike<number>,
  srcWidth: number,
  srcHeight: number,
  outWidth: number,
  outHeight: number
): Float32Array {
  const out = new Float32Array(outWidth * outHeight);
  if (!srcBand || srcBand.length === 0) {
    out.fill(Number.NaN);
    return out;
  }

  const xRatio = srcWidth / outWidth;
  const yRatio = srcHeight / outHeight;

  for (let y = 0; y < outHeight; y++) {
    const sy = Math.min(srcHeight - 1, Math.floor(y * yRatio));
    const srcRow = sy * srcWidth;
    const dstRow = y * outWidth;
    for (let x = 0; x < outWidth; x++) {
      const sx = Math.min(srcWidth - 1, Math.floor(x * xRatio));
      const val = srcBand[srcRow + sx];
      out[dstRow + x] = val === undefined ? Number.NaN : Number(val);
    }
  }

  return out;
}

export async function loadElevationGridFromInspected(
  inspected: InspectedGeoTiff,
  options: LoadElevationOptions = {}
): Promise<LoadedElevationResult> {
  const maxDimension = options.maxDimension ?? 512;
  const layerInfo =
    inspected.layers.find((l) => l.dirIndex === options.dirIndex) ??
    inspected.layers[0];
  const unitType = (
    layerInfo as (ElevationLayerInfo & { unitType?: string }) | undefined
  )?.unitType;

  const tiff = await fromBlob(inspected.file);

  const imageCount = await tiff.getImageCount();
  const targetIndex = Math.max(
    0,
    Math.min(imageCount - 1, (layerInfo?.dirIndex ?? 1) - 1)
  );
  const image: GeoTIFFImage = await tiff.getImage(targetIndex);

  const srcWidth = image.getWidth();
  const srcHeight = image.getHeight();
  const samplesPerPixel = image.getSamplesPerPixel();
  const nodataTag = image.getGDALNoData();

  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const outWidth = Math.max(1, Math.round(srcWidth * scale));
  const outHeight = Math.max(1, Math.round(srcHeight * scale));

  const kind = detectLayerKind(
    samplesPerPixel,
    unitType,
    layerInfo?.min,
    layerInfo?.max
  );

  let rasters: unknown;
  try {
    rasters = await image.readRasters({ interleave: false });
  } catch (err) {
    console.error('[router] Ошибка readRasters:', {
      targetIndex,
      srcWidth,
      srcHeight,
      samplesPerPixel,
      compression: image.fileDirectory?.Compression,
      err,
    });
    throw err;
  }

  const rasterList = Array.isArray(rasters) ? rasters : [rasters];
  const pixelCount = outWidth * outHeight;
  const values = new Float32Array(pixelCount);

  let bands: ElevationGrid['bands'] | undefined;

  if (kind === 'imagery' && samplesPerPixel >= 3) {
    const raw0 = rasterList[0] as ArrayLike<number> | undefined;
    const raw1 = rasterList[1] as ArrayLike<number> | undefined;
    const raw2 = rasterList[2] as ArrayLike<number> | undefined;
    const raw3 =
      samplesPerPixel >= 4
        ? (rasterList[3] as ArrayLike<number> | undefined)
        : undefined;

    if (!raw0 || !raw1 || !raw2) {
      throw new Error(
        `Недостаточно каналов в readRasters: ожидалось >= 3, получено ${rasterList.length}`
      );
    }

    const b0 = sampleGridNearest(raw0, srcWidth, srcHeight, outWidth, outHeight);
    const b1 = sampleGridNearest(raw1, srcWidth, srcHeight, outWidth, outHeight);
    const b2 = sampleGridNearest(raw2, srcWidth, srcHeight, outWidth, outHeight);
    const b3 = raw3
      ? sampleGridNearest(raw3, srcWidth, srcHeight, outWidth, outHeight)
      : undefined;

    const r = toRgbUint8(b0);
    const g = toRgbUint8(b1);
    const b = toRgbUint8(b2);
    const a = b3 ? toRgbUint8(b3) : undefined;

    bands = { r, g, b, a };

    for (let i = 0; i < pixelCount; i++) {
      const alpha = a ? a[i] : 255;
      const isNoData =
        alpha === 0 ||
        (nodataTag !== null &&
          Number.isFinite(nodataTag) &&
          Number(b0[i]) === nodataTag &&
          Number(b1[i]) === nodataTag &&
          Number(b2[i]) === nodataTag);

      if (isNoData) {
        values[i] = Number.NaN;
      } else {
        values[i] = (r[i] + g[i] + b[i]) / 3;
      }
    }
  } else {
    const raw0 = rasterList[0] as ArrayLike<number> | undefined;
    if (!raw0) {
      throw new Error('Канал 0 в readRasters отсутствует (undefined)');
    }

    const rawAlpha =
      samplesPerPixel >= 4
        ? (rasterList[samplesPerPixel - 1] as ArrayLike<number> | undefined)
        : undefined;

    const band0 = sampleGridNearest(raw0, srcWidth, srcHeight, outWidth, outHeight);
    const alphaBand = rawAlpha
      ? sampleGridNearest(rawAlpha, srcWidth, srcHeight, outWidth, outHeight)
      : undefined;

    for (let i = 0; i < pixelCount; i++) {
      const raw = Number(band0[i]);
      const alpha = alphaBand ? Number(alphaBand[i]) : 255;
      if (
        alpha === 0 ||
        normalizeNodataValue(raw, nodataTag, samplesPerPixel, unitType)
      ) {
        values[i] = Number.NaN;
      } else {
        values[i] = raw;
      }
    }
  }

  let candidateBbox: unknown;
  try {
    candidateBbox = image.getBoundingBox();
  } catch {
    candidateBbox = undefined;
  }

  const rawBbox: number[] = isFiniteBbox4(candidateBbox)
    ? Array.from(candidateBbox)
    : isFiniteBbox4((inspected as { bbox?: unknown }).bbox)
      ? Array.from((inspected as { bbox: number[] }).bbox)
      : FALLBACK_BBOX;

  const bbox = reprojectBboxToWgs84(rawBbox, image, FALLBACK_BBOX);

  const grid: ElevationGrid = {
    width: outWidth,
    height: outHeight,
    bbox,
    heights: values,
    bands,
    kind,
    noDataValue: nodataTag ?? undefined,
    layerLabel: layerInfo?.label ?? `IFD #${targetIndex + 1}`,
  };

  return {
    grid,
    layerInfo,
    routeUsed: `${kind === 'imagery' ? 'IMAGERY' : 'DEM'} · IFD#${targetIndex + 1}`,
  };
}