// [1.-3] Расчёт отмывки рельефа по массиву высот (с учётом краёв и nodata).
import { isValidHeight } from '../core/styleSpec';

export interface HillshadeOptions {
  azimuthDeg?: number;
  altitudeDeg?: number;
  zFactor?: number;
  cellSizeMeters?: number;
}

/**
 * Возвращает массив значений освещённости в диапазоне [0, 1] длиной width * height.
 * Возвращает null для пикселей, где сам центр является nodata.
 */
export function computeHillshade(
  heights: ArrayLike<number>,
  width: number,
  height: number,
  noDataValue: number | null,
  options: HillshadeOptions = {}
): Float32Array {
  const azimuthDeg = options.azimuthDeg ?? 315;
  const altitudeDeg = options.altitudeDeg ?? 40;
  const zFactor = options.zFactor ?? 1.5;
  const cellSize = Math.max(0.1, options.cellSizeMeters ?? 1.0);

  const out = new Float32Array(width * height);
  if (width < 2 || height < 2) {
    out.fill(0.7);
    return out;
  }

  const zenithRad = ((90 - altitudeDeg) * Math.PI) / 180;
  // Азимут от севера по часовой стрелке -> математический угол от оси X
  const azimuthRad = (((360 - azimuthDeg + 90) % 360) * Math.PI) / 180;

  const cosZenith = Math.cos(zenithRad);
  const sinZenith = Math.sin(zenithRad);

  const getH = (x: number, y: number, fallback: number): number => {
    const cx = Math.max(0, Math.min(width - 1, x));
    const cy = Math.max(0, Math.min(height - 1, y));
    const v = Number(heights[cy * width + cx]);
    return isValidHeight(v, noDataValue) ? v : fallback;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const centerRaw = Number(heights[idx]);
      if (!isValidHeight(centerRaw, noDataValue)) {
        out[idx] = Number.NaN;
        continue;
      }

      const h = centerRaw * zFactor;
      const a = getH(x - 1, y - 1, centerRaw) * zFactor;
      const b = getH(x, y - 1, centerRaw) * zFactor;
      const c = getH(x + 1, y - 1, centerRaw) * zFactor;
      const d = getH(x - 1, y, centerRaw) * zFactor;
      const f = getH(x + 1, y, centerRaw) * zFactor;
      const g = getH(x - 1, y + 1, centerRaw) * zFactor;
      const hBot = getH(x, y + 1, centerRaw) * zFactor;
      const i = getH(x + 1, y + 1, centerRaw) * zFactor;

      // Оператор Собеля / Horn для наклона
      const dzdx = (c + 2 * f + i - (a + 2 * d + g)) / (8 * cellSize);
      const dzdy = (g + 2 * hBot + i - (a + 2 * b + c)) / (8 * cellSize);

      const slopeRad = Math.atan(Math.sqrt(dzdx * dzdx + dzdy * dzdy));
      let aspectRad = 0;
      if (Math.abs(dzdx) > 1e-9 || Math.abs(dzdy) > 1e-9) {
        aspectRad = Math.atan2(dzdy, -dzdx);
        if (aspectRad < 0) {
          aspectRad += 2 * Math.PI;
        }
      }

      let shade =
        cosZenith * Math.cos(slopeRad) +
        sinZenith * Math.sin(slopeRad) * Math.cos(azimuthRad - aspectRad);

      if (shade < 0) shade = 0;
      if (shade > 1) shade = 1;
      out[idx] = shade;

      // подавляем мелкий шум вокруг h, чтобы не засорять вычисления
      void h;
    }
  }

  return out;
}