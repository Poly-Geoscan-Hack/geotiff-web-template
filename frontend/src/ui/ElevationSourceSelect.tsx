// [2.-5] Выбор высотного слоя/поднабора (например DIR:1..5) без калькулятора растров.
import React from 'react';
import { ElevationLayerInfo } from '../core/styleSpec';

interface ElevationSourceSelectProps {
  fileName: string | null;
  layers: ElevationLayerInfo[];
  selectedDirIndex: number;
  disabled?: boolean;
  onFilesSelected: (files: FileList | null) => void;
  onSelectDirIndex: (dirIndex: number) => void;
}

export const ElevationSourceSelect: React.FC<ElevationSourceSelectProps> = ({
  fileName,
  layers,
  selectedDirIndex,
  disabled = false,
  onFilesSelected,
  onSelectDirIndex,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
        GeoTIFF высот (+ опционально .aux.xml)
      </label>

      <input
        type="file"
        accept=".tif,.tiff,.xml"
        multiple
        disabled={disabled}
        onChange={(e) => onFilesSelected(e.target.files)}
        style={{
          fontSize: 12,
          color: '#e2e8f0',
          background: '#1e293b',
          border: '1px solid #334155',
          borderRadius: 6,
          padding: '6px 8px',
        }}
      />

      {fileName && (
        <div style={{ fontSize: 12, color: '#94a3b8', wordBreak: 'break-all' }}>
          Файл: <strong style={{ color: '#f8fafc' }}>{fileName}</strong>
        </div>
      )}

      {layers.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label
            htmlFor="elevation-layer-select"
            style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}
          >
            Слой / поднабор высот ({layers.length})
          </label>
          <select
            id="elevation-layer-select"
            value={selectedDirIndex}
            disabled={disabled}
            onChange={(e) => onSelectDirIndex(Number(e.target.value))}
            style={{
              fontSize: 12,
              color: '#f8fafc',
              background: '#1e293b',
              border: '1px solid #475569',
              borderRadius: 6,
              padding: '6px 8px',
            }}
          >
            {layers.map((layer) => (
              <option key={layer.id} value={layer.dirIndex}>
                {layer.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
};