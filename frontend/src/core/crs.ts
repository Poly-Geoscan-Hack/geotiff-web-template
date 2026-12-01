import proj4 from 'proj4';
import type { GeoTIFFImage } from 'geotiff';

export type BboxWgs84 = [number, number, number, number];

const FALLBACK_WGS84: BboxWgs84 = [30.2, 59.85, 30.5, 60.05];

const KNOWN_CRS_DEFS: Record<string, string> = {
  'EPSG:31276':
    '+proj=tmerc +lat_0=0 +lon_0=18 +k=0.9999 +x_0=6500000 +y_0=0 +ellps=bessel +towgs84=577.326,90.129,463.919,5.137,1.474,5.297,2.4232 +units=m +no_defs',
};

const proj4Fn =
  typeof proj4 === 'function'
    ? proj4
    : ((proj4 as unknown as { default?: typeof proj4 }).default ?? proj4);

function isValidLatLonBbox(b: [number, number, number, number]): boolean {
  const [w, s, e, n] = b;
  return (
    Number.isFinite(w) &&
    Number.isFinite(s) &&
    Number.isFinite(e) &&
    Number.isFinite(n) &&
    Math.abs(w) <= 180 &&
    Math.abs(e) <= 180 &&
    Math.abs(s) <= 90 &&
    Math.abs(n) <= 90 &&
    e > w &&
    n > s
  );
}

export function extractSourceCrs(image: GeoTIFFImage): string | null {
  const geoKeys = image.getGeoKeys?.() ?? {};

  const pcsCode = geoKeys.ProjectedCSTypeGeoKey;
  if (typeof pcsCode === 'number' && pcsCode > 0 && pcsCode !== 32767) {
    return `EPSG:${pcsCode}`;
  }

  const gcsCode = geoKeys.GeographicTypeGeoKey;
  if (typeof gcsCode === 'number' && gcsCode > 0 && gcsCode !== 32767) {
    return `EPSG:${gcsCode}`;
  }

  const fileDirectory = image.fileDirectory ?? {};
  const wkt =
    fileDirectory.GeoAsciiParams?.split('|').find((s: string) =>
      /(PROJCS|GEOGCS|PROJCRS|GEOGCRS)/i.test(s)
    ) ?? null;

  return wkt ? wkt.trim() : null;
}

function resolveProj4Source(srcCrs: string): string {
  const trimmed = srcCrs.trim();

  if (/(PROJCS|GEOGCS|PROJCRS|GEOGCRS|\+proj=)/i.test(trimmed)) {
    return trimmed;
  }

  if (KNOWN_CRS_DEFS[trimmed]) {
    return KNOWN_CRS_DEFS[trimmed];
  }

  const utmMatch = /^EPSG:(326|327)(0[1-9]|[1-5][0-9]|60)$/.exec(trimmed);
  if (utmMatch) {
    const hemi = utmMatch[1] === '326' ? '' : ' +south';
    const zone = Number(utmMatch[2]);
    return `+proj=utm +zone=${zone}${hemi} +datum=WGS84 +units=m +no_defs`;
  }

  return trimmed;
}

export function reprojectBboxToWgs84(
  rawBbox: number[],
  image: GeoTIFFImage,
  fallbackBbox: BboxWgs84 = FALLBACK_WGS84
): BboxWgs84 {
  if (!Array.isArray(rawBbox) || rawBbox.length < 4) {
    return fallbackBbox;
  }

  const [minX, minY, maxX, maxY] = rawBbox.map(Number);
  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(maxY)
  ) {
    return fallbackBbox;
  }

  const srcCrs = extractSourceCrs(image);
  const candidateDeg: BboxWgs84 = [minX, minY, maxX, maxY];

  if (
    (!srcCrs || srcCrs === 'EPSG:4326' || srcCrs === 'EPSG:4269') &&
    isValidLatLonBbox(candidateDeg)
  ) {
    return candidateDeg;
  }

  if (!srcCrs) {
    console.warn('[crs] CRS в тегах GeoTIFF не найден, bbox уже не в градусах:', rawBbox);
    return fallbackBbox;
  }

  try {
    const fromSpec = resolveProj4Source(srcCrs);
    const transform = proj4Fn(fromSpec, 'EPSG:4326');

    const steps = 8;
    const pts: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = minX + (maxX - minX) * t;
      pts.push([x, minY], [x, maxY]);
    }
    for (let j = 1; j < steps; j++) {
      const t = j / steps;
      const y = minY + (maxY - minY) * t;
      pts.push([minX, y], [maxX, y]);
    }

    let west = Infinity;
    let south = Infinity;
    let east = -Infinity;
    let north = -Infinity;

    for (const [x, y] of pts) {
      const [lon, lat] = transform.forward([x, y]);
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (lon < west) west = lon;
      if (lon > east) east = lon;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
    }

    const projected: BboxWgs84 = [west, south, east, north];
    if (!isValidLatLonBbox(projected)) {
      console.warn('[crs] Перепроецированный bbox вышел за пределы WGS84:', {
        srcCrs,
        projected,
      });
      return fallbackBbox;
    }

    return projected;
  } catch (err) {
    console.warn('[crs] Ошибка перепроецирования bbox:', { srcCrs, rawBbox, err });
    return fallbackBbox;
  }
}