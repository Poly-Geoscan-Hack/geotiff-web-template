// [2.-7] Сборка интерфейса и связка с CesiumJS.
import React, { useEffect, useRef, useState } from 'react';
import { CesiumLayerManager } from './cesium/layerManager';
import { InspectedGeoTiff, inspectGeoTiff } from './core/inspect';
import { loadElevationGridFromInspected } from './core/router';
import {
  createDefaultStyleSpec,
  ElevationGrid,
  ElevationLayerInfo,
  StyleSpec,
} from './core/styleSpec';
import { ElevationSourceSelect } from './ui/ElevationSourceSelect';
import { LayerControls } from './ui/LayerControls';

const INITIAL_STYLE: StyleSpec = {
  min: 0,
  max: 100,
  useHillshade: true,
  hillshadeStrength: 0.75,
  azimuthDeg: 315,
  altitudeDeg: 40,
  verticalScale: 1.5,
  palette: 'terrain',
};

export const App: React.FC = () => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const layerManagerRef = useRef<CesiumLayerManager | null>(null);

  const [inspected, setInspected] = useState<InspectedGeoTiff | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [layers, setLayers] = useState<ElevationLayerInfo[]>([]);
  const [selectedDirIndex, setSelectedDirIndex] = useState<number>(1);
  const [grid, setGrid] = useState<ElevationGrid | null>(null);
  const [styleSpec, setStyleSpec] = useState<StyleSpec>(INITIAL_STYLE);
  const [statusText, setStatusText] = useState<string>(
    'Загрузите GeoTIFF с высотами (.tif / .tiff) и при необходимости приложите .aux.xml'
  );
  const [loading, setLoading] = useState<boolean>(false);

  // 1. Поднимаем CesiumJS один раз при монтировании
  useEffect(() => {
    if (!mapContainerRef.current) return;
    const manager = new CesiumLayerManager(mapContainerRef.current);
    layerManagerRef.current = manager;

    return () => {
      manager.destroy();
      layerManagerRef.current = null;
    };
  }, []);

  // 2. Обновляем сцену при изменении стиля
  useEffect(() => {
    if (!grid || !layerManagerRef.current) return;
    layerManagerRef.current.updateStyle(styleSpec);
  }, [grid, styleSpec]);

  const applyLayerFromInspected = async (
    targetInspected: InspectedGeoTiff,
    dirIndex: number,
    flyTo: boolean
  ) => {
    setLoading(true);
    try {
      const result = await loadElevationGridFromInspected(targetInspected, {
        dirIndex,
        maxDimension: 512,
      });

      const nextStyle = createDefaultStyleSpec(result.grid, result.layerInfo);
      setGrid(result.grid);
      setStyleSpec(nextStyle);

      layerManagerRef.current?.applyElevation(result.grid, nextStyle, { flyTo });

      setStatusText(
        `Готово [${result.routeUsed}] · ${result.grid.layerLabel} · сетка ${result.grid.width}×${result.grid.height}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusText(`Ошибка загрузки слоя: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const fileList = Array.from(files);
    const tiffFile = fileList.find((f) => /\.(tif|tiff)$/i.test(f.name));
    const xmlFile = fileList.find((f) => /\.xml$/i.test(f.name));

    if (!tiffFile) {
      setStatusText('Выберите файл формата .tif или .tiff');
      return;
    }

    setLoading(true);
    setStatusText(`Читаю метаданные ${tiffFile.name}...`);

    try {
      const auxXmlText = xmlFile ? await xmlFile.text() : undefined;
      const nextInspected = await inspectGeoTiff(tiffFile, auxXmlText);

      const firstDir = nextInspected.layers[0]?.dirIndex ?? 1;
      setInspected(nextInspected);
      setFileName(tiffFile.name);
      setLayers(nextInspected.layers);
      setSelectedDirIndex(firstDir);

      await applyLayerFromInspected(nextInspected, firstDir, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusText(`Ошибка разбора GeoTIFF: ${msg}`);
      setLoading(false);
    }
  };

  const handleSelectDirIndex = async (dirIndex: number) => {
    setSelectedDirIndex(dirIndex);
    if (!inspected) return;
    await applyLayerFromInspected(inspected, dirIndex, false);
  };

  const handleFlyTo = () => {
    if (grid && layerManagerRef.current) {
      layerManagerRef.current.flyToGrid(grid);
    }
  };

  return (
    <div style={{ display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <aside
        style={{
          width: 310,
          minWidth: 310,
          background: '#0f172a',
          color: '#f8fafc',
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          borderRight: '1px solid #1e293b',
          overflowY: 'auto',
          zIndex: 10,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
            Cesium 3D Elevation & Hillshade
          </h1>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
            GeoTIFF · nodata-safe · 3D relief
          </div>
        </div>

        <ElevationSourceSelect
          fileName={fileName}
          layers={layers}
          selectedDirIndex={selectedDirIndex}
          disabled={loading}
          onFilesSelected={handleFilesSelected}
          onSelectDirIndex={handleSelectDirIndex}
        />

        <hr style={{ width: '100%', border: 0, borderTop: '1px solid #1e293b', margin: 0 }} />

        <LayerControls
          styleSpec={styleSpec}
          statusText={statusText}
          hasGrid={Boolean(grid)}
          onChangeStyle={setStyleSpec}
          onFlyTo={handleFlyTo}
        />
      </aside>

      <main style={{ flex: 1, position: 'relative', height: '100%' }}>
        <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />
      </main>
    </div>
  );
};

export default App;