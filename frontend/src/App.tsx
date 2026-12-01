// [2.-7] Сборка интерфейса и связка с CesiumJS.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CesiumLayerManager } from './cesium/layerManager';
import { LayerControls } from './ui/LayerControls';
import { inspectGeoTiff, InspectedGeoTiff } from './core/inspect';
import { loadElevationGridFromInspected } from './core/router';
import {
  createDefaultStyleSpec,
  ElevationGrid,
  StyleSpec,
} from './core/styleSpec';

const INITIAL_STYLE: StyleSpec = {
  kind: 'elevation',
  enable3D: false,
  useColorScale: false,
  min: 0,
  max: 100,
  useHillshade: true,
  hillshadeStrength: 0.8,
  azimuthDeg: 315,
  altitudeDeg: 40,
  verticalScale: 1.5,
  palette: 'terrain',
};

export const App: React.FC = () => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<CesiumLayerManager | null>(null);

  const [inspected, setInspected] = useState<InspectedGeoTiff | null>(null);
  const [selectedDirIndex, setSelectedDirIndex] = useState<number | undefined>(
    undefined
  );
  const [grid, setGrid] = useState<ElevationGrid | null>(null);
  const [styleSpec, setStyleSpec] = useState<StyleSpec>(INITIAL_STYLE);
  const [routeUsed, setRouteUsed] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current) return;
    const manager = new CesiumLayerManager(mapContainerRef.current);
    managerRef.current = manager;

    return () => {
      manager.destroy();
      managerRef.current = null;
    };
  }, []);

  const loadLayer = useCallback(
    async (
      targetInspected: InspectedGeoTiff,
      dirIndex?: number,
      flyTo = true
    ) => {
      setLoading(true);
      setError(null);
      try {
        const result = await loadElevationGridFromInspected(targetInspected, {
          dirIndex,
        });
        const defaultStyle = createDefaultStyleSpec(result.grid, result.layerInfo);
        const nextStyle = {
          ...defaultStyle,
          enable3D: defaultStyle.kind === 'elevation' && styleSpec.enable3D,
          verticalScale: styleSpec.verticalScale,
        };
        setSelectedDirIndex(result.layerInfo?.dirIndex ?? dirIndex);
        setGrid(result.grid);
        setStyleSpec(nextStyle);
        setRouteUsed(result.routeUsed);

        managerRef.current?.applyElevation(result.grid, nextStyle, { flyTo });
      } catch (err) {
        console.error('FULL ERROR:', err);
        console.error((err as Error).stack);
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [styleSpec.enable3D, styleSpec.verticalScale]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const tifFile = files.find((f) => /\.tif(f)?$/i.test(f.name)) ?? files[0];
    const auxFile = files.find((f) => /\.aux\.xml$/i.test(f.name));

    setLoading(true);
    setError(null);
	
    try {
      const auxXmlText = auxFile ? await auxFile.text() : undefined;
      const info = await inspectGeoTiff(tifFile, auxXmlText);

      setInspected(info);
      const firstDir = info.layers[0]?.dirIndex;
      await loadLayer(info, firstDir, true);
    } catch (err) {
      console.error('FULL ERROR:', err);
      console.error((err as Error).stack);
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    }
  };

  const handleChangeStyle = useCallback((patch: Partial<StyleSpec>) => {
    setStyleSpec((prev) => {
      const next = { ...prev, ...patch };
      managerRef.current?.updateStyle(next);
      return next;
    });
  }, []);

  const handleFlyTo = useCallback(() => {
    if (grid) {
      managerRef.current?.flyToGrid(grid);
    }
  }, [grid]);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />

      {/* Выбор TIFF + опционального .aux.xml */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          right: 16,
          zIndex: 10,
          background: 'rgba(17, 24, 39, 0.9)',
          color: '#f9fafb',
          border: '1px solid rgba(255,255,255,0.14)',
          borderRadius: 12,
          padding: '10px 12px',
          fontSize: 12,
        }}
      >
        <label style={{ cursor: 'pointer', display: 'block' }}>
          <div style={{ marginBottom: 4, fontWeight: 600 }}>
            Загрузить GeoTIFF (+ .aux.xml)
          </div>
          <input
            type="file"
            multiple
            accept=".tif,.tiff,.xml"
            onChange={handleFileChange}
          />
        </label>
        {loading && <div style={{ marginTop: 6, color: '#93c5fd' }}>Загрузка...</div>}
        {error && <div style={{ marginTop: 6, color: '#fca5a5' }}>{error}</div>}
      </div>

      {inspected && (
        <LayerControls
          layers={inspected.layers}
          selectedDirIndex={selectedDirIndex}
          styleSpec={styleSpec}
          routeUsed={routeUsed}
          loading={loading}

          onSelectLayer={(dirIndex: number | undefined) => // тут
            loadLayer(inspected, dirIndex, true)
          }
          
		  onChangeStyle={handleChangeStyle}
          onFlyTo={handleFlyTo}
        />
      )}
    </div>
  );
};

export default App;