export const controls = ['brightness', 'contrast', 'saturation'] as const;
export type Tone = Record<(typeof controls)[number], number>;
export const neutral: Tone = { brightness: 0, contrast: 0, saturation: 0 };

export function isTone(t: unknown): t is Tone {
  if (!t || typeof t !== 'object' || Object.keys(t).length !== controls.length) return false;
  return controls.every((k) => {
    const value = (t as Tone)[k];
    return Number.isInteger(value) && value >= -100 && value <= 100;
  });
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

// For canvas implementations without filter support, use the same sRGB
// operations as CSS, keeping the alpha channel and any outer padding intact.
export function adjustPixels(p: Uint8ClampedArray, t: Tone) {
  const brightness = 1 + t.brightness / 100,
    contrast = 1 + t.contrast / 100,
    saturation = 1 + t.saturation / 100;
  const clamp = (v: number) => Math.max(0, Math.min(v, 255));
  const level = (v: number) => clamp((clamp(v * brightness) - 127.5) * contrast + 127.5);
  for (let i = 0; i < p.length; i += 4) {
    const r = level(p[i]),
      g = level(p[i + 1]),
      b = level(p[i + 2]);
    const gray = r * 0.213 + g * 0.715 + b * 0.072;
    p[i] = gray + (r - gray) * saturation;
    p[i + 1] = gray + (g - gray) * saturation;
    p[i + 2] = gray + (b - gray) * saturation;
  }
}
