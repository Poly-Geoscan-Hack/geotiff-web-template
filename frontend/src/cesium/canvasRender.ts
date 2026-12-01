import { ElevationGrid, PaletteId, StyleSpec } from '../core/styleSpec';

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function samplePalette(palette: PaletteId, t: number): [number, number, number] {
  const u = clamp01(t);

  if (palette === 'grayscale') {
    const c = Math.round(lerp(24, 245, u));
    return [c, c, c];
  }

  if (palette === 'viridis') {
    const stops: [number, [number, number, number]][] = [
      [0.0, [68, 1, 84]],
      [0.25, [59, 82, 139]],
      [0.5, [33, 145, 140]],
      [0.75, [94, 201, 98]],
      [1.0, [253, 231, 37]],
    ];
    for (let i = 0; i < stops.length - 1; i++) {
      const [t0, c0] = stops[i];
      const [t1, c1] = stops[i + 1];
      if (u >= t0 && u <= t1) {
        const k = (u - t0) / Math.max(1e-6, t1 - t0);
        return [
          Math.round(lerp(c0[0], c1[0], k)),
          Math.round(lerp(c0[1], c1[1], k)),
          Math.round(lerp(c0[2], c1[2], k)),
        ];
      }
    }
    return [253, 231, 37];
  }

  // 'terrain'
  const stops: [number, [number, number, number]][] = [
    [0.0, [34, 110, 68]],
    [0.35, [118, 168, 76]],
    [0.65, [212, 192, 128]],
    [0.88, [158, 146, 136]],
    [1.0, [248, 250, 252]],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (u >= t0 && u <= t1) {
      const k = (u - t0) / Math.max(1e-6, t1 - t0);
      return [
        Math.round(lerp(c0[0], c1[0], k)),
        Math.round(lerp(c0[1], c1[1], k)),
        Math.round(lerp(c0[2], c1[2], k)),
      ];
    }
  }
  return [248, 250, 252];
}

function computeHillshadeFactor(
  values: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  azimuthDeg: number,
  altitudeDeg: number,
  zFactor = 1.5
): number {
  const center = values[y * width + x];
  if (!Number.isFinite(center)) return 1;

  const leftVal = x > 0 ? values[y * width + (x - 1)] : center;
  const rightVal = x < width - 1 ? values[y * width + (x + 1)] : center;
  const upVal = y > 0 ? values[(y - 1) * width + x] : center;
  const downVal = y < height - 1 ? values[(y + 1) * width + x] : center;

  const dzdx =
    (Number.isFinite(rightVal) ? rightVal : center) -
    (Number.isFinite(leftVal) ? leftVal : center);
  const dzdy =
    (Number.isFinite(downVal) ? downVal : center) -
    (Number.isFinite(upVal) ? upVal : center);

  const azRad = ((360 - azimuthDeg + 90) * Math.PI) / 180;
  const altRad = (altitudeDeg * Math.PI) / 180;

  const zenith = Math.PI / 2 - altRad;
  const slope = Math.atan(Math.hypot(dzdx * zFactor, dzdy * zFactor));
  const aspect = Math.atan2(dzdy * zFactor, -(dzdx * zFactor));

  const shade =
    Math.cos(zenith) * Math.cos(slope) +
    Math.sin(zenith) * Math.sin(slope) * Math.cos(azRad - aspect);

  return clamp01(shade);
}

export function renderElevationDataUrl(grid: ElevationGrid, style: StyleSpec): string {
  const { width, height, heights, bands } = grid;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const imgData = ctx.createImageData(width, height);
  const out = imgData.data;

  // Ветка многоканального изображения (например, 3-4 канальный RGB/RGBA снимок)
  if (style.kind === 'imagery' && bands) {
    for (let i = 0; i < width * height; i++) {
      const idx = i * 4;
      const alpha = bands.a ? bands.a[i] : 255;
      if (alpha === 0 || !Number.isFinite(heights[i])) {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        continue;
      }
      out[idx] = bands.r[i];
      out[idx + 1] = bands.g[i];
      out[idx + 2] = bands.b[i];
      out[idx + 3] = alpha;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  }

  // Ветка высот (DEM)
  const span = Math.max(1e-6, style.max - style.min);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const idx = i * 4;
      const v = heights[i];

      if (!Number.isFinite(v)) {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
        continue;
      }

      if (!style.useColorScale) {
        if (!style.useHillshade) {
          out[idx + 3] = 0;
          continue;
        }

        const hs = computeHillshadeFactor(
          heights,
          width,
          height,
          x,
          y,
          style.azimuthDeg,
          style.altitudeDeg,
          1.5
        );
        const contrast = (hs - 0.5) * 2;
        const alpha = Math.round(
          Math.abs(contrast) * clamp01(style.hillshadeStrength) * 255
        );
        const light = contrast > 0;
        out[idx] = light ? 255 : 0;
        out[idx + 1] = light ? 255 : 0;
        out[idx + 2] = light ? 255 : 0;
        out[idx + 3] = alpha;
        continue;
      }

      const norm = clamp01((v - style.min) / span);
      let [r, g, b] = samplePalette(style.palette, norm);

      if (style.useHillshade) {
        const hs = computeHillshadeFactor(
          heights,
          width,
          height,
          x,
          y,
          style.azimuthDeg,
          style.altitudeDeg,
          1.5
        );
        const factor = lerp(1, clamp01(0.25 + hs * 0.9), style.hillshadeStrength);
        r = Math.round(clamp01((r / 255) * factor) * 255);
        g = Math.round(clamp01((g / 255) * factor) * 255);
        b = Math.round(clamp01((b / 255) * factor) * 255);
      }

      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}