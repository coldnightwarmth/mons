// Shared by the offline catalog builder and the browser for new or retouched Mons.
export const side = 224;
const area = side * side;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

// Bring the figure into the same frame regardless of white margins or crop.
// Trim by foreground mass so stray flecks and glow don't set the scale.
export function frame(rgba: Uint8ClampedArray | Uint8Array) {
  const cols = new Float32Array(side),
    rows = new Float32Array(side);
  const border: number[] = [];
  const ink = (i: number) => 255 - Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
  for (let p = 0; p < side; p++) {
    border.push(ink(4 * p), ink(4 * (area - 1 - p)), ink(4 * p * side), ink(4 * (p + 1) * side - 4));
  }
  const background = Math.min(65, border.sort((a, b) => a - b)[side * 2]);
  let mass = 0;
  for (let p = 0; p < area; p++) {
    const v = clamp((ink(4 * p) - background - 16) / 68);
    cols[p % side] += v;
    rows[Math.floor(p / side)] += v;
    mass += v;
  }
  function bounds(values: Float32Array) {
    let lo = 0,
      hi = side - 1;
    for (let n = mass * 0.008; lo < side - 1 && n > values[lo]; lo++) n -= values[lo];
    for (let n = mass * 0.008; hi > lo && n > values[hi]; hi--) n -= values[hi];
    return { center: (hi + lo) / 2, size: hi - lo + 1 };
  }
  const x = bounds(cols),
    y = bounds(rows);
  const step = Math.max(x.size, y.size, 12) / 183;
  const input = new Float32Array(area * 3);
  const shape = new Float32Array(256);
  const tone = new Float32Array(256);
  const palette = new Float32Array(13 * 5);
  const sample = (x: number, y: number, c: number) =>
    x < 0 || y < 0 || x >= side || y >= side ? 255 : rgba[4 * (y * side + x) + c];
  for (let j = 0; j < side; j++) {
    const sy = (j - (side - 1) / 2) * step + y.center,
      iy = Math.floor(sy),
      v = sy - iy;
    for (let i = 0; i < side; i++) {
      const sx = (i - (side - 1) / 2) * step + x.center,
        ix = Math.floor(sx),
        u = sx - ix;
      const channel = (c: number) =>
        (((1 - u) * sample(ix, iy, c) + u * sample(ix + 1, iy, c)) * (1 - v) +
          ((1 - u) * sample(ix, iy + 1, c) + u * sample(ix + 1, iy + 1, c)) * v) /
        255;
      const r = channel(0),
        g = channel(1),
        b = channel(2),
        p = j * side + i;
      input[p] = (r - 0.485) / 0.229;
      input[p + area] = (g - 0.456) / 0.224;
      input[p + area * 2] = (b - 0.406) / 0.225;
      const min = Math.min(r, g, b),
        max = Math.max(r, g, b);
      const weight = clamp(((1 - min) * 255 - background - 14) / 46);
      if (!weight) continue;
      const light = 0.299 * r + 0.587 * g + 0.114 * b;
      const tile = Math.floor(j / 14) * 16 + Math.floor(i / 14);
      shape[tile] += weight / 196;
      tone[tile] += (weight * (1 - light)) / 196;
      // Soft bins for hue, lightness and neutrals preserve pastel vs metallic finishes.
      const d = max - min,
        chroma = clamp((d - 0.025) / (0.08 + max * 0.16));
      const hue = !d
        ? 0
        : (((max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 6) * 2) % 12;
      const h = Math.floor(hue),
        frac = hue - h;
      const l = light * 4,
        low = Math.floor(l);
      for (let k = low; k <= Math.min(low + 1, 4); k++) {
        const n = weight * (1 - Math.abs(k - l));
        palette[13 * k + 12] += n * (1 - chroma);
        palette[13 * k + h] += n * chroma * (1 - frac);
        palette[13 * k + ((h + 1) % 12)] += n * chroma * frac;
      }
    }
  }
  return { input, shape, tone, palette: palette.map(Math.sqrt) };
}

export type Framed = ReturnType<typeof frame>;
const dim = 384;
export function features(f: Framed, hidden?: Float32Array) {
  const pooled = new Float32Array(dim);
  if (hidden) {
    for (let p = 0; p < f.shape.length; p++) {
      if (!f.shape[p]) continue;
      for (let c = 0; c < dim; c++) pooled[c] += hidden[(p + 1) * dim + c] * f.shape[p];
    }
  }
  // Unit length per channel, then quantize for a compact downloadable search index.
  return [hidden?.subarray(0, dim) ?? new Float32Array(dim), pooled, f.shape, f.tone, f.palette].map(
    (part) => {
      const norm = Math.sqrt(part.reduce((n, x) => n + x * x, 0)) || 1;
      return Int8Array.from(part, (x) => Math.max(-127, Math.min(127, Math.round((x / norm) * 230))));
    },
  );
}
const parts = [dim, dim, 256, 256, 65];
export const stride = parts.reduce((total, size) => total + size, 0);
export function splitFeatures(data: Int8Array) {
  let offset = 0;
  return parts.map((size) => {
    const v = data.subarray(offset, offset + size);
    offset += size;
    return v;
  });
}
export function rankMatches(query: Int8Array[], data: Int8Array, deep = true) {
  const count = data.length / stride;
  const total = new Float64Array(count);
  const weights = deep ? [0.34, 0.13, 0.17, 0.08, 0.28] : [0, 0, 0.38, 0.23, 0.39];
  let offset = 0,
    ideal = 0;
  for (const [i, vec] of query.entries()) {
    const scores = new Float64Array(count);
    let sum = 0,
      sum2 = 0;
    for (let r = 0; r < count; r++) {
      let dot = 0,
        norm = 0;
      for (let k = 0; k < vec.length; k++) {
        const a = data[r * stride + offset + k];
        dot += a * vec[k];
        norm += a * a;
      }
      const s = dot / (Math.sqrt(norm) || 1);
      scores[r] = s;
      sum += s;
      sum2 += s * s;
    }
    // Standardize against all candidates so a common background or palette can't dominate.
    const mean = sum / count,
      sd = Math.sqrt(Math.max(1e-9, sum2 / count - mean * mean));
    // A unit reference vector parallel to the query scores exactly ||vec||.
    // Use that theoretical ceiling, never the best of the six, as 100%.
    const self = Math.sqrt(vec.reduce((sum, x) => sum + x * x, 0));
    ideal += (weights[i] * (self - mean)) / sd;
    for (let r = 0; r < count; r++) total[r] += (weights[i] * (scores[r] - mean)) / sd;
    offset += vec.length;
  }
  const ids = Array.from(total.keys())
    .sort((a, b) => total[b] - total[a] || a - b)
    .slice(0, 6);
  const percentages = ids.map((i) => (ideal > 1e-8 ? Math.round(10000 * clamp(total[i] / ideal)) / 100 : 0));
  return { ids, percentages };
}

// A rank-weighted root mean square. Each successive weight halves. Squaring
// favors strong resemblances without letting a weak match drag down the best one.
export function closeness(percentages: number[]) {
  let mass = 0,
    sum = 0;
  for (const [i, p] of percentages.entries()) {
    const weight = 2 ** -i;
    sum += weight * p * p;
    mass += weight;
  }
  return mass ? Math.sqrt(sum / mass) : 0;
}

export function closest(query: Int8Array[], data: Int8Array, deep = true) {
  return rankMatches(query, data, deep).ids;
}
