// [2.-4] Добавление и обновление слоя высот/hillshade по bbox в CesiumJS.
import * as Cesium from 'cesium';
import { ElevationGrid, StyleSpec } from '../core/styleSpec';
import { renderElevationToCanvas } from '../render/canvasRender';
import { DemTerrainProvider } from './demTerrainProvider';

export class CesiumLayerManager {
  public readonly viewer: Cesium.Viewer;

  private _imageryLayer: Cesium.ImageryLayer | null = null;
  private _terrainProvider: DemTerrainProvider | null = null;
  private _lastGrid: ElevationGrid | null = null;
  private _lastStyle: StyleSpec | null = null;
  private readonly _renderCanvas: HTMLCanvasElement;

  constructor(container: HTMLElement) {
    this._renderCanvas = document.createElement('canvas');

    this.viewer = new Cesium.Viewer(container, {
      animation: false,
      baseLayerPicker: false,
      fullscreenButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      sceneModePicker: false,
      selectionIndicator: false,
      timeline: false,
      navigationHelpButton: false,
      baseLayer: Cesium.ImageryLayer.fromWorldImagery({}),
      terrainProvider: new Cesium.EllipsoidTerrainProvider(),
    });

    // Включаем корректную глубину и освещение сцены для 3D-рельефа
    this.viewer.scene.globe.depthTestAgainstTerrain = true;
    this.viewer.scene.globe.enableLighting = true;
  }

  public applyElevation(
    grid: ElevationGrid,
    style: StyleSpec,
    options: { flyTo?: boolean } = {}
  ): void {
    this._lastGrid = grid;
    this._lastStyle = style;

    // 1. Обновляем 3D-рельеф через DemTerrainProvider
    this._terrainProvider = new DemTerrainProvider(grid, {
      verticalScale: style.verticalScale,
      fallbackHeight: 0,
    });
    this.viewer.terrainProvider = this._terrainProvider;

    // 2. Рисуем текстуру (высоты + hillshade + прозрачный nodata) на canvas
    renderElevationToCanvas(grid, style, this._renderCanvas);

    const [west, south, east, north] = grid.bbox;
    const rectangle = Cesium.Rectangle.fromDegrees(west, south, east, north);

    if (this._imageryLayer) {
      this.viewer.imageryLayers.remove(this._imageryLayer, true);
      this._imageryLayer = null;
    }

    const provider = new Cesium.SingleTileImageryProvider({
      url: this._renderCanvas.toDataURL('image/png'),
      rectangle,
      tileWidth: this._renderCanvas.width,
      tileHeight: this._renderCanvas.height,
    });

    this._imageryLayer = this.viewer.imageryLayers.addImageryProvider(provider);

    if (options.flyTo) {
      this.flyToGrid(grid);
    }
  }

  public updateStyle(style: StyleSpec): void {
    if (!this._lastGrid) return;
    const scaleChanged =
      !this._lastStyle || this._lastStyle.verticalScale !== style.verticalScale;

    this._lastStyle = style;

    if (scaleChanged && this._terrainProvider) {
      this._terrainProvider = new DemTerrainProvider(this._lastGrid, {
        verticalScale: style.verticalScale,
        fallbackHeight: 0,
      });
      this.viewer.terrainProvider = this._terrainProvider;
    }

    renderElevationToCanvas(this._lastGrid, style, this._renderCanvas);

    if (this._imageryLayer) {
      this.viewer.imageryLayers.remove(this._imageryLayer, true);
      this._imageryLayer = null;
    }

    const [west, south, east, north] = this._lastGrid.bbox;
    const rectangle = Cesium.Rectangle.fromDegrees(west, south, east, north);
    const provider = new Cesium.SingleTileImageryProvider({
      url: this._renderCanvas.toDataURL('image/png'),
      rectangle,
      tileWidth: this._renderCanvas.width,
      tileHeight: this._renderCanvas.height,
    });

    this._imageryLayer = this.viewer.imageryLayers.addImageryProvider(provider);
  }

  public flyToGrid(grid: ElevationGrid): void {
    const [west, south, east, north] = grid.bbox;
    const rectangle = Cesium.Rectangle.fromDegrees(west, south, east, north);

    this.viewer.camera.flyTo({
      destination: rectangle,
      orientation: {
        heading: 0,
        pitch: Cesium.Math.toRadians(-35),
        roll: 0,
      },
      duration: 1.0,
    });
  }

  public destroy(): void {
    if (!this.viewer.isDestroyed()) {
      this.viewer.destroy();
    }
  }
}