// [2.-4] Добавление и обновление слоя высот/hillshade по bbox в CesiumJS.
import * as Cesium from 'cesium';
import { renderElevationDataUrl } from './canvasRender';
import { DemTerrainProvider } from './demTerrainProvider';
import { ElevationGrid, StyleSpec } from '../core/styleSpec';

export class CesiumLayerManager {
  private viewer: Cesium.Viewer;
  private imageryLayer: Cesium.ImageryLayer | null = null;
  private currentGrid: ElevationGrid | null = null;
  private currentStyle: StyleSpec | null = null;

  constructor(container: HTMLElement) {
    this.viewer = new Cesium.Viewer(container, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      selectionIndicator: false,
      infoBox: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      terrainProvider: new Cesium.EllipsoidTerrainProvider(),
    });
    this.viewer.scene.screenSpaceCameraController.enableTilt = true;
  }

  public applyElevation(
    grid: ElevationGrid,
    style: StyleSpec,
    options: { flyTo?: boolean } = {}
  ): void {
    this.currentGrid = grid;
    this.currentStyle = style;

    this.syncTerrain(grid, style);
    this.syncImagery(grid, style);

    if (options.flyTo) {
      this.flyToGrid(grid);
    }
  }

  public updateStyle(style: StyleSpec): void {
    if (!this.currentGrid) return;
    const prevStyle = this.currentStyle;
    this.currentStyle = style;

    const terrainChanged =
      !prevStyle ||
      prevStyle.enable3D !== style.enable3D ||
      prevStyle.verticalScale !== style.verticalScale;

    if (terrainChanged) {
      this.syncTerrain(this.currentGrid, style);
    }

    this.syncImagery(this.currentGrid, style);
  }

  private syncTerrain(grid: ElevationGrid, style: StyleSpec): void {
    if (!style.enable3D) {
      this.viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
      return;
    }

    this.viewer.terrainProvider = new DemTerrainProvider(grid, {
      verticalScale: style.verticalScale,
    });
  }

  private syncImagery(grid: ElevationGrid, style: StyleSpec): void {
    const dataUrl = renderElevationDataUrl(grid, style);
    if (!dataUrl) return;

    const [west, south, east, north] = grid.bbox;
    const rectangle = Cesium.Rectangle.fromDegrees(west, south, east, north);

    const provider = new Cesium.SingleTileImageryProvider({
      url: dataUrl,
      rectangle,
      tileWidth: grid.width,
      tileHeight: grid.height,
    });

    if (this.imageryLayer) {
      this.viewer.imageryLayers.remove(this.imageryLayer, true);
      this.imageryLayer = null;
    }

    this.imageryLayer = this.viewer.imageryLayers.addImageryProvider(provider);
  }

  public flyToGrid(grid: ElevationGrid): void {
    const [west, south, east, north] = grid.bbox;
    const rectangle = Cesium.Rectangle.fromDegrees(west, south, east, north);
    const bounds = Cesium.BoundingSphere.fromRectangle3D(rectangle);
    const camera = this.viewer.camera;
    const frustum = camera.frustum;
    const fovy =
      'fovy' in frustum && typeof frustum.fovy === 'number'
        ? frustum.fovy
        : Cesium.Math.toRadians(60);
    const aspectRatio =
      this.viewer.canvas.clientWidth / Math.max(1, this.viewer.canvas.clientHeight);
    const horizontalFov = 2 * Math.atan(Math.tan(fovy / 2) * aspectRatio);
    const limitingFov = Math.min(fovy, horizontalFov);
    const range = (bounds.radius / Math.sin(limitingFov / 2)) * 1.1;

    camera.flyToBoundingSphere(bounds, {
      offset: new Cesium.HeadingPitchRange(
        camera.heading,
        Cesium.Math.toRadians(-45),
        range
      ),
      duration: 1.0,
    });
  }

  public destroy(): void {
    if (!this.viewer.isDestroyed()) {
      this.viewer.destroy();
    }
  }
}