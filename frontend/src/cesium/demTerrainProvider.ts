// [2.-2] 3D-рельеф в CesiumJS из массива высот с безопасной обработкой nodata.
import * as Cesium from 'cesium';
import { ElevationGrid, isValidHeight } from '../core/styleSpec';

export interface DemTerrainOptions {
  verticalScale?: number;
  fallbackHeight?: number;
}

export class DemTerrainProvider implements Cesium.TerrainProvider {
  public readonly errorEvent = new Cesium.Event();
  public readonly availability = undefined;
  public readonly credit: Cesium.Credit;
  public readonly hasWaterMask = false;
  public readonly hasVertexNormals = false;

  private readonly _tilingScheme: Cesium.GeographicTilingScheme;
  private readonly _width: number;
  private readonly _height: number;
  private readonly _cleanHeights: Float32Array;
  private readonly _bbox: [number, number, number, number];
  private readonly _verticalScale: number;
  private readonly _fallbackHeight: number;
  private readonly _minLonRad: number;
  private readonly _maxLonRad: number;
  private readonly _minLatRad: number;
  private readonly _maxLatRad: number;

  constructor(grid: ElevationGrid, options: DemTerrainOptions = {}) {
    this._tilingScheme = new Cesium.GeographicTilingScheme();
    this._width = grid.width;
    this._height = grid.height;
    this._bbox = grid.bbox;
    this._verticalScale = options.verticalScale ?? 1.5;
    this._fallbackHeight = options.fallbackHeight ?? 0;

    const [west, south, east, north] = grid.bbox;
    this._minLonRad = Cesium.Math.toRadians(west);
    this._maxLonRad = Cesium.Math.toRadians(east);
    this._minLatRad = Cesium.Math.toRadians(south);
    this._maxLatRad = Cesium.Math.toRadians(north);

    this.credit = new Cesium.Credit(grid.layerLabel || 'GeoTIFF DEM');
    this._cleanHeights = this._sanitizeHeights(
      grid.heights,

      grid.noDataValue ?? null, // ТУТ!!

      
      this._fallbackHeight
    );
  }

  private _sanitizeHeights(
    raw: Float32Array,
    noDataValue: number | null,
    fallback: number
  ): Float32Array {
    const out = new Float32Array(raw.length);

    let lastValid = fallback;
    for (let i = 0; i < raw.length; i++) {
      const v = Number(raw[i]);
      if (isValidHeight(v, noDataValue)) {
        out[i] = v;
        lastValid = v;
      } else {
        out[i] = lastValid;
      }
    }

    let nextValid = out[out.length - 1] ?? fallback;
    for (let i = raw.length - 1; i >= 0; i--) {
      const v = Number(raw[i]);
      if (isValidHeight(v, noDataValue)) {
        nextValid = out[i];
      } else {
        out[i] = nextValid;
      }
    }

    return out;
  }

  public sampleHeightRad(lonRad: number, latRad: number): number {
    if (
      lonRad < this._minLonRad ||
      lonRad > this._maxLonRad ||
      latRad < this._minLatRad ||
      latRad > this._maxLatRad
    ) {
      return this._fallbackHeight;
    }

    const u = (lonRad - this._minLonRad) / Math.max(1e-12, this._maxLonRad - this._minLonRad);
    const v = (this._maxLatRad - latRad) / Math.max(1e-12, this._maxLatRad - this._minLatRad);

    const fx = u * (this._width - 1);
    const fy = v * (this._height - 1);

    const x0 = Math.max(0, Math.min(this._width - 1, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(this._height - 1, Math.floor(fy)));
    const x1 = Math.max(0, Math.min(this._width - 1, x0 + 1));
    const y1 = Math.max(0, Math.min(this._height - 1, y0 + 1));

    const tx = fx - x0;
    const ty = fy - y0;

    const h00 = this._cleanHeights[y0 * this._width + x0];
    const h10 = this._cleanHeights[y0 * this._width + x1];
    const h01 = this._cleanHeights[y1 * this._width + x0];
    const h11 = this._cleanHeights[y1 * this._width + x1];

    const top = h00 + (h10 - h00) * tx;
    const bottom = h01 + (h11 - h01) * tx;
    const h = top + (bottom - top) * ty;

    const edgeDist = Math.min(u, 1 - u, v, 1 - v);
    const blend = Math.min(1, Math.max(0, edgeDist / 0.03));
    const blended = this._fallbackHeight + (h - this._fallbackHeight) * blend;

    return blended * this._verticalScale;
  }

  public get tilingScheme(): Cesium.GeographicTilingScheme {
    return this._tilingScheme;
  }

  public async requestTileGeometry(
    x: number,
    y: number,
    level: number,
    _request?: Cesium.Request
  ): Promise<Cesium.HeightmapTerrainData> {
    const size = 16;
    const rect = this._tilingScheme.tileXYToRectangle(x, y, level);
    const buffer = new Float32Array(size * size);

    for (let row = 0; row < size; row++) {
      const lat = Cesium.Math.lerp(rect.north, rect.south, row / (size - 1));
      for (let col = 0; col < size; col++) {
        const lon = Cesium.Math.lerp(rect.west, rect.east, col / (size - 1));
        buffer[row * size + col] = this.sampleHeightRad(lon, lat);
      }
    }

    return new Cesium.HeightmapTerrainData({
      buffer,
      width: size,
      height: size,
      structure: {
        heightScale: 1,
        heightOffset: 0,
        elementsPerHeight: 1,
        stride: 1,
        elementMultiplier: 1,
        isBigEndian: false,
      },
    });
  }

  public getLevelMaximumGeometricError(level: number): number {
    const tileWidth = 16;
    const tilesAtLevel = this._tilingScheme.getNumberOfXTilesAtLevel(level);
    return (
      (Cesium.Math.TWO_PI * this._tilingScheme.ellipsoid.maximumRadius) /
      (tileWidth * tilesAtLevel)
    );
  }

  public getTileDataAvailable(x: number, y: number, level: number): boolean {
    const rect = this._tilingScheme.tileXYToRectangle(x, y, level);
    return !(
      rect.east < this._minLonRad ||
      rect.west > this._maxLonRad ||
      rect.north < this._minLatRad ||
      rect.south > this._maxLatRad
    );
  }

  public loadTileDataAvailability(
    _x: number,
    _y: number,
    _level: number
  ): Promise<void> | undefined {
    return undefined;
  }

  public get bbox(): [number, number, number, number] {
    return this._bbox;
  }
}