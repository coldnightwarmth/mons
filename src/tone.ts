export const controls = ['brightness', 'contrast', 'saturation'] as const;
export type Curve = [number, number][];
export const straight: Curve = [
  [0, 0],
  [255, 255],
];
export const pointLimit = 16;
export type Tone = Record<(typeof controls)[number], number> & { curve?: Curve };
export const neutral: Tone = { brightness: 0, contrast: 0, saturation: 0 };

function validCurve(points: unknown): points is Curve {
  if (!Array.isArray(points) || points.length < 2 || points.length > pointLimit) return false;
  return points.every(
    (p, i) =>
      Array.isArray(p) &&
      p.length === 2 &&
      p.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) &&
      (i === 0 ? p[0] === 0 : p[0] > points[i - 1][0]) &&
      (i !== points.length - 1 || p[0] === 255),
  );
}

export function isTone(t: unknown): t is Tone {
  if (!t || typeof t !== 'object') return false;
  if ('curve' in t && !validCurve(t.curve)) return false;
  if (Object.keys(t).length !== controls.length + Number('curve' in t)) return false;
  return controls.every((k) => {
    const value = (t as Tone)[k];
    return Number.isInteger(value) && value >= -100 && value <= 100;
  });
}

// A shape-preserving cubic through the control points. Horizontal tangents
// at a change in direction keep each segment inside its two output levels.
export function curveTable(points: Curve) {
  const values = new Uint8ClampedArray(256);
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangent = points.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === slopes.length) return slopes[i - 1];
    const a = slopes[i - 1],
      b = slopes[i];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  for (let i = 0; i < slopes.length; i++) {
    const [x0, y0] = points[i],
      [x1, y1] = points[i + 1],
      width = x1 - x0;
    for (let x = x0; x <= x1; x++) {
      const t = (x - x0) / width;
      values[x] =
        y0 +
        (y1 - y0) * t * t * (3 - 2 * t) +
        width * t * (1 - t) * ((1 - t) * tangent[i] - t * tangent[i + 1]);
    }
  }
  return values;
}

export function toneFilter(t?: Tone) {
  if (!t || !controls.some((k) => t[k])) return 'none';
  return (
    'brightness(' +
    (100 + t.brightness) +
    '%) contrast(' +
    (100 + t.contrast) +
    '%) saturate(' +
    (100 + t.saturation) +
    '%)'
  );
}

// Map each sRGB channel through the master curve before the three sliders.
// This runs on the source, keeping alpha and any outer padding intact.
export function adjustPixels(p: Uint8ClampedArray, t: Tone) {
  const table = t.curve ? curveTable(t.curve) : undefined;
  const brightness = 1 + t.brightness / 100,
    contrast = 1 + t.contrast / 100,
    saturation = 1 + t.saturation / 100;
  const clamp = (v: number) => Math.max(0, Math.min(v, 255));
  const levels = Float64Array.from({ length: 256 }, (_, v) =>
    clamp((clamp((table ? table[v] : v) * brightness) - 127.5) * contrast + 127.5),
  );
  for (let i = 0; i < p.length; i += 4) {
    const r = levels[p[i]],
      g = levels[p[i + 1]],
      b = levels[p[i + 2]];
    const gray = r * 0.213 + g * 0.715 + b * 0.072;
    p[i] = gray + (r - gray) * saturation;
    p[i + 1] = gray + (g - gray) * saturation;
    p[i + 2] = gray + (b - gray) * saturation;
  }
}
