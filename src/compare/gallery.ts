// Base64 takes bytes, including negative embedding components in two's complement.
export function encodeVector(parts: Int8Array[]) {
  return btoa(parts.map((part) => String.fromCharCode(...Uint8Array.from(part))).join(''));
}

// A compact visual cue for a future upload's first set of names. The 16×16
// foreground map is already centered and independent of blank margins.
export function namingHint(parts: Int8Array[]) {
  const hue = spectrum(parts[4]);
  const color = hue < 12 ? Math.floor(hue) : hue < 12.36 ? 12 : hue < 12.67 ? 13 : 14;
  let width = 0,
    height = 0,
    mass = 0;
  for (const [i, value] of parts[2].entries()) {
    width += value * ((i % 16) - 7.5) ** 2;
    height += value * (Math.floor(i / 16) - 7.5) ** 2;
    mass += value;
  }
  const shape = height > width * 1.55 ? 1 : width > height * 1.55 ? 2 : width + height > mass * 26 ? 3 : 0;
  return shape * 15 + color;
}

// Compare on the same five visual channels as the historical catalog. Use the
// average of both images' baselines so A versus B always equals B versus A.
export function rankGallery(query: number, gallery: Map<number, Int8Array[]>, basic = false) {
  const weights = basic ? [0, 0, 0.38, 0.23, 0.39] : [0.34, 0.13, 0.17, 0.08, 0.28];
  const ids = Array.from(gallery.keys()).sort((a, b) => a - b);
  const current = ids.indexOf(query);
  if (current < 0) throw new Error('Missing selected Mon.');
  const rows = ids.map((id) => gallery.get(id)!);
  const similarities = new Float64Array(rows.length);
  const averages = new Float64Array(rows.length);
  for (const [c, weight] of weights.entries()) {
    if (!weight) continue;
    const target = rows[current][c];
    const center = new Float64Array(target.length);
    const norms = rows.map((parts) => {
      const v = parts[c];
      const length = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
      for (let i = 0; i < v.length; i++) center[i] += v[i] / length;
      return length;
    });
    for (let j = 0; j < rows.length; j++) {
      const v = rows[j][c];
      let dot = 0,
        mean = 0;
      for (let i = 0; i < v.length; i++) {
        dot += v[i] * target[i];
        mean += v[i] * center[i];
      }
      similarities[j] += (weight * dot) / (norms[j] * norms[current]);
      averages[j] += (weight * mean) / (norms[j] * rows.length);
    }
  }
  const pairs = ids
    .map((id, j) => {
      const baseline = ids.length > 7 ? (averages[current] + averages[j]) / 2 : 0;
      const distance = Math.max(0, 1 - similarities[j]);
      const score = 1 - distance / Math.max(1e-9, 1 - baseline);
      return { id, score };
    })
    .filter((p) => p.id !== query)
    .sort((a, b) => b.score - a.score || a.id - b.id)
    .slice(0, 6);
  return {
    ids: pairs.map((p) => p.id),
    percentages: pairs.map((p) => Math.round(10000 * Math.max(0, p.score)) / 100),
  };
}

// Undo the square-root encoding of the foreground palette. The 13th bin in
// each band records neutral tones. Hue wraps at red, including red-pinks.
export function spectrum(palette: Int8Array) {
  const hues = new Float64Array(12);
  let mass = 0,
    color = 0,
    tone = 0;
  for (const [i, value] of palette.entries()) {
    const w = value * value,
      hue = i % 13;
    tone += Math.floor(i / 13) * w;
    mass += w;
    if (hue !== 12) {
      hues[hue] += w;
      color += w;
    }
  }
  const lum = tone / (mass || 1) / 4;
  if (!mass) return 12;
  const neutralLimit = 0.31 + 0.26 * Math.abs(lum - 0.5);
  if (color / mass < neutralLimit) return 12 + 1 - lum;
  const peak = hues.indexOf(Math.max(...hues));
  let total = 0,
    shift = 0;
  for (let k = -2; k <= 2; k++) {
    const w = hues[(peak + k + 12) % 12];
    total += w;
    shift += k * w;
  }
  const hue = (peak + shift / total + 0.5 + 12) % 12;
  // Keep neighboring hues together and graduate from light to dark within each band.
  return (Math.floor(hue * 2) + (1 - lum) * 0.85 + ((hue * 2) % 1) * 0.15) / 2;
}
