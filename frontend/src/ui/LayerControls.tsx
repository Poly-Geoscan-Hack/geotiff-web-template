// [2.-6] Статус обработки, тумблер 3D-рельефа / hillshade, выбор шкалы высот.
import React from 'react';
import {
  ElevationLayerInfo,
  PaletteId,
  StyleSpec,
} from '../core/styleSpec';

interface LayerControlsProps {
  layers: ElevationLayerInfo[];
  selectedDirIndex?: number;
  styleSpec: StyleSpec;
  routeUsed?: string;
  loading?: boolean;
  onSelectLayer: (dirIndex: number) => void;
  onChangeStyle: (patch: Partial<StyleSpec>) => void;
  onFlyTo: () => void;
}

const PALETTES: { id: PaletteId; label: string }[] = [
  { id: 'terrain', label: 'Рельеф (terrain)' },
  { id: 'grayscale', label: 'Градации серого' },
  { id: 'viridis', label: 'Viridis' },
];

export const LayerControls: React.FC<LayerControlsProps> = ({
  layers,
  selectedDirIndex,
  styleSpec,
  routeUsed,
  loading = false,
  onSelectLayer,
  onChangeStyle,
  onFlyTo,
}) => {
  const isImagery = styleSpec.kind === 'imagery';
  const activeLayer =
    layers.find((l) => l.dirIndex === selectedDirIndex) ?? layers[0];

  return (
    <aside
      style={{
        position: 'absolute',
        top: 16,
        left: 16,
        zIndex: 10,
        width: 310,
        maxHeight: 'calc(100vh - 32px)',
        overflowY: 'auto',
        background: 'rgba(17, 24, 39, 0.9)',
        color: '#f9fafb',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        borderRadius: 12,
        padding: 14,
        backdropFilter: 'blur(8px)',
        fontSize: 13,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 10,
        }}
      >
        <strong>Слой и визуализация</strong>
        <span style={{ fontSize: 11, opacity: 0.75 }}>
          {isImagery ? 'Многоканальный' : 'Высоты (DEM)'}
        </span>
      </div>

      {layers.length > 0 && (
        <label style={{ display: 'block', marginBottom: 10 }}>
          <div style={{ marginBottom: 4, opacity: 0.85 }}>Директория / слой</div>
          <select
            value={selectedDirIndex ?? activeLayer?.dirIndex ?? 1}
            disabled={loading}
            onChange={(e) => onSelectLayer(Number(e.target.value))}
            style={{
              width: '100%',
              padding: '6px 8px',
              borderRadius: 8,
              background: '#1f2937',
              color: '#f9fafb',
              border: '1px solid rgba(255,255,255,0.2)',
            }}
          >
            {layers.map((layer) => (
              <option key={layer.id} value={layer.dirIndex}>
                {layer.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {activeLayer && (
        <div
          style={{
            background: 'rgba(255,255,255,0.05)',
            borderRadius: 8,
            padding: '8px 10px',
            marginBottom: 12,
            fontSize: 11,
            lineHeight: 1.45,
          }}
        >
          {routeUsed && <div>Режим: {routeUsed}</div>}
          {typeof activeLayer.min === 'number' &&
            typeof activeLayer.max === 'number' && (
              <div>
                Диапазон: {activeLayer.min.toFixed(1)} ..{' '}
                {activeLayer.max.toFixed(1)}
              </div>
            )}
          {typeof activeLayer.validPercent === 'number' && (
            <div>Валидных данных: {activeLayer.validPercent.toFixed(1)}%</div>
          )}
        </div>
      )}

      {/* Кнопка включения 3D-рельефа */}
      <div style={{ marginBottom: 12 }}>
        <button
          type="button"
          disabled={loading}
          onClick={() => onChangeStyle({ enable3D: !styleSpec.enable3D })}
          style={{
            width: '100%',
            padding: '8px 10px',
            borderRadius: 8,
            border: styleSpec.enable3D
              ? '1px solid #38bdf8'
              : '1px solid rgba(255,255,255,0.2)',
            background: styleSpec.enable3D
              ? 'rgba(2, 132, 199, 0.35)'
              : 'rgba(255,255,255,0.07)',
            color: '#f9fafb',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {styleSpec.enable3D ? '3D-рельеф: ВКЛ' : '3D-рельеф: ВЫКЛ'}
        </button>
      </div>

      {/* Масштаб 3D-высот доступен только при включённом 3D */}
      {styleSpec.enable3D && (
        <label style={{ display: 'block', marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Масштаб 3D-высот</span>
            <span>{styleSpec.verticalScale.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={6}
            step={0.1}
            value={styleSpec.verticalScale}
            onChange={(e) =>
              onChangeStyle({ verticalScale: Number(e.target.value) })
            }
            style={{ width: '100%' }}
          />
        </label>
      )}

      {/* Настройки для слоя высот */}
      {!isImagery && (
        <>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 8,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={styleSpec.useHillshade}
              onChange={(e) =>
                onChangeStyle({ useHillshade: e.target.checked })
              }
            />
            <span>Hillshade (тени рельефа)</span>
          </label>

          {styleSpec.useHillshade && (
            <label style={{ display: 'block', marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Интенсивность тени</span>
                <span>{Math.round(styleSpec.hillshadeStrength * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={styleSpec.hillshadeStrength}
                onChange={(e) =>
                  onChangeStyle({ hillshadeStrength: Number(e.target.value) })
                }
                style={{ width: '100%' }}
              />
            </label>
          )}

          {/* Отключаемая шкала высот */}
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 8,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={styleSpec.useColorScale}
              onChange={(e) =>
                onChangeStyle({ useColorScale: e.target.checked })
              }
            />
            <span>Цветовая шкала высот</span>
          </label>

          {styleSpec.useColorScale && (
            <div
              style={{
                background: 'rgba(255,255,255,0.04)',
                borderRadius: 8,
                padding: 8,
                marginBottom: 12,
              }}
            >
              <label style={{ display: 'block', marginBottom: 8 }}>
                <div style={{ marginBottom: 4, opacity: 0.85 }}>Шкала</div>
                <select
                  value={styleSpec.palette}
                  onChange={(e) =>
                    onChangeStyle({ palette: e.target.value as PaletteId })
                  }
                  style={{
                    width: '100%',
                    padding: '5px 8px',
                    borderRadius: 6,
                    background: '#1f2937',
                    color: '#f9fafb',
                    border: '1px solid rgba(255,255,255,0.2)',
                  }}
                >
                  {PALETTES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                }}
              >
                <label>
                  <div style={{ fontSize: 11, opacity: 0.8 }}>Min</div>
                  <input
                    type="number"
                    value={styleSpec.min}
                    onChange={(e) =>
                      onChangeStyle({ min: Number(e.target.value) })
                    }
                    style={{
                      width: '100%',
                      padding: '4px 6px',
                      borderRadius: 6,
                      background: '#1f2937',
                      color: '#f9fafb',
                      border: '1px solid rgba(255,255,255,0.2)',
                    }}
                  />
                </label>
                <label>
                  <div style={{ fontSize: 11, opacity: 0.8 }}>Max</div>
                  <input
                    type="number"
                    value={styleSpec.max}
                    onChange={(e) =>
                      onChangeStyle({ max: Number(e.target.value) })
                    }
                    style={{
                      width: '100%',
                      padding: '4px 6px',
                      borderRadius: 6,
                      background: '#1f2937',
                      color: '#f9fafb',
                      border: '1px solid rgba(255,255,255,0.2)',
                    }}
                  />
                </label>
              </div>
            </div>
          )}
        </>
      )}

      <button
        type="button"
        disabled={loading}
        onClick={onFlyTo}
        style={{
          width: '100%',
          padding: '8px 10px',
          borderRadius: 8,
          border: 'none',
          background: '#2563eb',
          color: '#ffffff',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Подлететь к области слоя
      </button>
    </aside>
  );
};