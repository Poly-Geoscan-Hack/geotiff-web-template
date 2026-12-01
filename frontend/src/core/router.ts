// [1.-2] 3 маршрута: COG-клиент, малый файл-клиент, бэкенд (gdal_translate).
import { InspectedGeoTiff } from './inspect';
import { computeMinMax, ElevationGrid, ElevationLayerInfo } from './styleSpec';

export interface RouteLoadOptions {
  dirIndex: number;
  maxDimension?: number;
}

export interface RouteLoadResult {
  grid: ElevationGrid;
  layerInfo: ElevationLayerInfo;
  routeUsed: 'cog-client' | 'small-client' | 'large-client-resampled';
}

export async function loadElevationGridFromInspected(
  inspected: InspectedGeoTiff,
  options: RouteLoadOptions
): Promise<RouteLoadResult> {
  const maxDimension = options.maxDimension ?? 512;
  const layerIndex = Math.max(0, Math.min(inspected.images.length - 1, options.dirIndex - 1));
  const image = inspected.images[layerIndex];
  const layerInfo =
    inspected.layers[layerIndex] ?? {
      id: `GTIFF_DIR:${layerIndex + 1}`,
      label: `GTIFF_DIR:${layerIndex + 1}`,
      dirIndex: layerIndex + 1,
    };

  const srcWidth = image.getWidth();
  const srcHeight = image.getHeight();

  // Считаем целевые размеры сетки, чтобы на хакатоне всё рендерилось бодро
  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const targetWidth = Math.max(2, Math.round(srcWidth * scale));
  const targetHeight = Math.max(2, Math.round(srcHeight * scale));

  const rasters = await image.readRasters({
    width: targetWidth,
    height: targetHeight,
    interleave: false,
  });

  const rawBand = Array.isArray(rasters)
    ? (rasters[0] as ArrayLike<number>)
    : (rasters as ArrayLike<number>);

  const heights = new Float32Array(targetWidth * targetHeight);
  for (let i = 0; i < heights.length; i++) {
    heights[i] = Number(rawBand[i] ?? Number.NaN);
  }

  const rawNoData = image.getGDALNoData();
  const noDataValue =
    typeof rawNoData === 'number' && Number.isFinite(rawNoData)
      ? rawNoData
      : inspected.defaultNoDataValue;

  const { min, max } = computeMinMax(heights, noDataValue, layerInfo.min, layerInfo.max);

  const imgBbox = image.getBoundingBox();
  const bbox: [number, number, number, number] =
    imgBbox &&
    imgBbox.length >= 4 &&
    Math.abs(imgBbox[0]) <= 180 &&
    Math.abs(imgBbox[2]) <= 180 &&
    Math.abs(imgBbox[1]) <= 90 &&
    Math.abs(imgBbox[3]) <= 90
      ? [imgBbox[0], imgBbox[1], imgBbox[2], imgBbox[3]]
      : inspected.bbox;

  const routeUsed: RouteLoadResult['routeUsed'] = inspected.isLikelyCog
    ? 'cog-client'
    : inspected.isLargeFile || targetWidth < srcWidth || targetHeight < srcHeight
      ? 'large-client-resampled'
      : 'small-client';

  return {
    grid: {
      width: targetWidth,
      height: targetHeight,
      heights,
      bbox,
      noDataValue,
      min,
      max,
      layerId: layerInfo.id,
      layerLabel: layerInfo.label,
    },
    layerInfo,
    routeUsed,
  };
}