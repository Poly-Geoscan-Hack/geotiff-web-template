// [2.-6] Статус обработки, тумблер 3D-рельефа / hillshade, выбор шкалы высот.
import React from 'react';
import { PaletteId, StyleSpec } from '../core/styleSpec';

interface LayerControlsProps {
  styleSpec: StyleSpec;
  statusText: string;
  hasGrid: boolean;
  onChangeStyle: (next: StyleSpec) => void;
  onFlyTo: () => void;
}

export const LayerControls: React.FC<LayerControlsProps> = ({
  styleSpec,
  statusText,
  hasGrid,
  onChangeStyle,
  onFlyTo,
}) => {
  const patch = (partial: Partial<StyleSpec>) => {
    onChangeStyle({ ...styleSpec, ...partial });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          fontSize: 12,
          padding: '8px 10px',
          borderRadius: 6,
          background: '#0f172a',
          border: '1px solid #334155',
          color: '#cbd5e1',
          lineHeight: 1.4,
        }}
      >
        {statusText}
      </div>

      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 13,
          color: '#f8fafc',
          cursor: 'pointer',
        }}
      >
        <span>Hillshade (отмывка рельефа)</span>
        <input
          type="checkbox"
          checked={styleSpec.useHillshade}
          onChange={(e) => patch({ useHillshade: e.target.checked })}
        />
      </label>

      {styleSpec.useHillshade && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#cbd5e1' }}>
            <span>Интенсивность тени</span>
            <span>{Math.round(styleSpec.hillshadeStrength * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={styleSpec.hillshadeStrength}
            onChange={(e) => patch({ hillshadeStrength: Number(e.target.value) })}
          />
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#cbd5e1' }}>
          <span>Масштаб 3D-высот</span>
          <span>{styleSpec.verticalScale.toFixed(1)}x</span>
        </div>
        <input
          type="range"
          min={0.5}
          max={5}
          step={0.1}
          value={styleSpec.verticalScale}
          onChange={(e) => patch({ verticalScale: Number(e.target.value) })}
        />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <label
          htmlFor="palette-select"
          style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}
        >
          Шкала высот
        </label>
        <select
          id="palette-select"
          value={styleSpec.palette}
          onChange={(e) => patch({ palette: e.target.value as PaletteId })}
          style={{
            fontSize: 12,
            color: '#f8fafc',
            background: '#1e293b',
            border: '1px solid #475569',
            borderRadius: 6,
            padding: '6px 8px',
          }}
        >
          <option value="terrain">Рельеф (зелёный / песок / снег)</option>
          <option value="grayscale">Градации серого</option>
          <option value="viridis">Viridis</option>
        </select>
      </div>

      <button
        type="button"
        disabled={!hasGrid}
        onClick={onFlyTo}
        style={{
          padding: '8px 10px',
          borderRadius: 6,
          border: '1px solid #38bdf8',
          background: hasGrid ? '#0284c7' : '#1e293b',
          color: '#ffffff',
          fontSize: 12,
          fontWeight: 600,
          cursor: hasGrid ? 'pointer' : 'not-allowed',
        }}
      >
        Подлететь к области высот
      </button>
    </div>
  );
};