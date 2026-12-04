// [1.-1] Метаданные, флаги (COG, isLarge, isDem), список слоёв/поднаборов высот и статистика из XML/TIFF.
import { fromArrayBuffer, GeoTIFF, GeoTIFFImage } from 'geotiff';
import { computeMinMax, ElevationLayerInfo } from './styleSpec';

export interface InspectedGeoTiff {
  file: File;
  fileName: string;
  fileSizeBytes: number;
  isLikelyCog: boolean;
  isLargeFile: boolean;
  tiff: GeoTIFF;
  images: GeoTIFFImage[];
  layers: ElevationLayerInfo[];
  bbox: [number, number, number, number];
  defaultNoDataValue: number | null;
}

interface XmlBandStats {
  min?: number;
  max?: number;
  mean?: number;
  stddev?: number;
  validPercent?: number;
  approximate?: boolean;
}

/**
 * Парсит GDAL PAM (.aux.xml) и возвращает словарь: номер/имя subdataset -> статистика.
 */
export function parseAuxXmlStats(xmlText: string): Map<string, XmlBandStats> {
  const result = new Map<string, XmlBandStats>();
  if (!xmlText.trim()) return result;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const subdatasets = Array.from(doc.getElementsByTagName('Subdataset'));

    const parseMdiMap = (parent: Element): XmlBandStats => {
      const stats: XmlBandStats = {};
      const mdis = Array.from(parent.getElementsByTagName('MDI'));
      for (const mdi of mdis) {
        const key = mdi.getAttribute('key') ?? '';
        const valText = (mdi.textContent ?? '').trim();
        const num = Number(valText);

        if (key === 'STATISTICS_MINIMUM' && Number.isFinite(num)) stats.min = num;
        else if (key === 'STATISTICS_MAXIMUM' && Number.isFinite(num)) stats.max = num;
        else if (key === 'STATISTICS_MEAN' && Number.isFinite(num)) stats.mean = num;
        else if (key === 'STATISTICS_STDDEV' && Number.isFinite(num)) stats.stddev = num;
        else if (key === 'STATISTICS_VALID_PERCENT' && Number.isFinite(num)) stats.validPercent = num;
        else if (key === 'STATISTICS_APPROXIMATE') stats.approximate = valText.toUpperCase() === 'YES';
      }
      return stats;
    };

    for (let idx = 0; idx < subdatasets.length; idx++) {
      const sd = subdatasets[idx];
      const sdName = sd.getAttribute('name') ?? `DIR:${idx + 1}`;
      const band = sd.getElementsByTagName('PAMRasterBand')[0];
      const stats = band ? parseMdiMap(band) : parseMdiMap(sd);
      result.set(sdName, stats);
      result.set(String(idx + 1), stats);
    }

    // Если Subdataset нет, пробуем взять статистику напрямую из первого PAMRasterBand
    if (subdatasets.length === 0) {
      const band = doc.getElementsByTagName('PAMRasterBand')[0];
      if (band) {
        result.set('1', parseMdiMap(band));
      }
    }
  } catch {
    // Если XML кривой — молча игнорируем и посчитаем статистику по пикселям
  }

  return result;
}

function normalizeBbox(rawBbox: number[] | undefined): [number, number, number, number] {
  if (!rawBbox || rawBbox.length < 4) {
    // Fallback-координаты (например, центр в районе СПб / тестовый прямоугольник)
    return [30.25, 59.9, 30.35, 59.96];
  }
  const [w, s, e, n] = rawBbox;
  // Грубая проверка: если координаты явно не в градусах (например, метры EPSG:3857 / UTM)
  if (Math.abs(w) > 180 || Math.abs(e) > 180 || Math.abs(s) > 90 || Math.abs(n) > 90) {
    return [30.25, 59.9, 30.35, 59.96];
  }
  return [w, s, e, n];
}

export async function inspectGeoTiff(
  tiffFile: File,
  auxXmlText?: string
): Promise<InspectedGeoTiff> {
  const arrayBuffer = await tiffFile.arrayBuffer();
  const tiff = await fromArrayBuffer(arrayBuffer);
  const imageCount = await tiff.getImageCount();

  const images: GeoTIFFImage[] = [];
  for (let i = 0; i < imageCount; i++) {
    images.push(await tiff.getImage(i));
  }

  const firstImage = images[0];
  const bbox = normalizeBbox(firstImage?.getBoundingBox());
  const rawNoData = firstImage?.getGDALNoData();
  const defaultNoDataValue =
    typeof rawNoData === 'number' && Number.isFinite(rawNoData) ? rawNoData : null;

  const xmlMap = parseAuxXmlStats(auxXmlText ?? '');
  const layers: ElevationLayerInfo[] = [];

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const dirIndex = i + 1;
    const layerId = `GTIFF_DIR:${dirIndex}`;

    // Ищем статистику в XML по ключу DIR или порядковому номеру
    let xmlStat: XmlBandStats | undefined = xmlMap.get(String(dirIndex));
    if (!xmlStat) {
      for (const [key, val] of xmlMap.entries()) {
        if (key.includes(`GTIFF_DIR:${dirIndex}:`)) {
          xmlStat = val;
          break;
        }
      }
    }

    let min = xmlStat?.min;
    let max = xmlStat?.max;

    // Если в XML нет min/max — быстро посчитаем по первому каналу
    if (typeof min !== 'number' || typeof max !== 'number' || max <= min) {
      const rasters = await img.readRasters({ interleave: false });
      const firstBand = Array.isArray(rasters) ? (rasters[0] as ArrayLike<number>) : (rasters as ArrayLike<number>);
      const imgNoData = img.getGDALNoData() ?? defaultNoDataValue;
      const computed = computeMinMax(firstBand, imgNoData, min, max);
      min = computed.min;
      max = computed.max;
    }

    const validSuffix =
      typeof xmlStat?.validPercent === 'number' ? ` · valid ${xmlStat.validPercent.toFixed(1)}%` : '';
    const rangeSuffix =
      typeof min === 'number' && typeof max === 'number'
        ? ` [${min.toFixed(1)}..${max.toFixed(1)}m]`
        : '';

    layers.push({
      id: layerId,
      label: `${layerId}${rangeSuffix}${validSuffix}`,
      dirIndex,
      min,
      max,
      mean: xmlStat?.mean,
      stddev: xmlStat?.stddev,
      validPercent: xmlStat?.validPercent,
      approximate: xmlStat?.approximate,
    });
  }

  const fileSizeBytes = tiffFile.size;
  const isLargeFile = fileSizeBytes > 80 * 1024 * 1024; // > 80 МБ
  const isLikelyCog = firstImage?.isTiled ?? false;
  return {
    file: tiffFile,
    fileName: tiffFile.name,
    fileSizeBytes,
    isLikelyCog,
    isLargeFile,
    tiff,
    images,
    layers,
    bbox,
    defaultNoDataValue,
  };
}