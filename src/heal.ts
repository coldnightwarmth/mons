// Fill from the boundary inward. Each candidate is scored against the known
// part of a small patch. Source pixels always come from outside the stroke.
export function repair(image: ImageData, mask: Uint8Array) {
  const { width: w, height: h, data: p } = image;
  const known = new Uint8Array(mask.length);
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) count++;
    else known[i] = 1;
  }
  if (!count) return image;
  if (count === mask.length) throw new Error('Leave some unpainted area for Smart Heal to sample.');
  const queue = new Int32Array(count);
  const source = new Map<number, number>();
  let end = 0;
  function enqueue(i: number) {
    if (known[i]) return;
    known[i] = 2;
    queue[end++] = i;
  }
  for (let i = 0; i < mask.length; i++)
    if (mask[i]) {
      if (
        (i % w && !mask[i - 1]) ||
        (i % w !== w - 1 && !mask[i + 1]) ||
        (i >= w && !mask[i - w]) ||
        (i + w < mask.length && !mask[i + w])
      )
        enqueue(i);
    }
  const offsets = [
    [-1, 0],
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
    [-2, 0],
    [0, -2],
    [0, 2],
    [2, 0],
    [-2, -2],
    [2, 2],
    [2, -2],
    [-2, 2],
  ];
  const samples = new Int32Array(offsets.length);
  const candidates = new Int32Array(32);
  const patch = new Uint8ClampedArray(count * 4);
  const avg = new Float64Array(4);
  // Only store source coordinates for the selected area on large images.
  const direct = count > 50000 ? new Int32Array(mask.length) : null;
  for (let head = 0; head < end; head++) {
    const idx = queue[head],
      x = idx % w,
      y = Math.floor(idx / w);
    let n = 0,
      num = 0,
      weight = 0;
    avg.fill(0);
    for (let k = 0; k < offsets.length; k++) {
      const [dx, dy] = offsets[k],
        u = x + dx,
        v = y + dy;
      if (u < 0 || u >= w || v < 0 || v >= h) continue;
      const neighbor = v * w + u;
      if (known[neighbor] !== 1) {
        if (k < 4) enqueue(neighbor);
        continue;
      }
      const delta = neighbor - idx;
      samples[n++] = delta;
      const f = k < 4 ? 4 : k < 8 ? 2 : 1;
      for (let c = 0; c < 4; c++) avg[c] += f * p[neighbor * 4 + c];
      weight += f;
      if (k >= 8) continue;
      const src = !mask[neighbor] ? neighbor : direct ? direct[neighbor] : source.get(neighbor)!;
      candidates[num++] = src;
      const next = src - delta;
      if (next >= 0 && next < mask.length && Math.abs((next % w) - (src % w)) <= 1 && !mask[next])
        candidates[num++] = next;
    }
    // Also sample progressively wider rings to continue texture or a line
    // across a gap, rather than stretching the nearest border color.
    const rings = count > 250000 ? 6 : 16;
    for (let k = 0; k < rings; k++) {
      const a = (k + (idx % 17)) * 2.39996323,
        d = 3 + k * k * 0.27;
      const u = x + Math.round(d * Math.cos(a)),
        v = y + Math.round(d * Math.sin(a));
      if (u >= 0 && u < w && v >= 0 && v < h && !mask[v * w + u]) candidates[num++] = v * w + u;
    }
    let best = candidates[0],
      cost = Infinity;
    for (let j = 0; j < num; j++) {
      const candidate = candidates[j],
        cx = candidate % w,
        cy = Math.floor(candidate / w);
      let score = 0.12 * ((cx - x) ** 2 + (cy - y) ** 2);
      for (let s = 0; s < n && score < cost; s++) {
        const d = samples[s],
          a = (idx + d) * 4,
          b = candidate + d;
        if (b < 0 || b >= mask.length || Math.abs((b % w) - cx) > 2 || mask[b]) {
          score += 3600;
          continue;
        }
        for (let c = 0; c < 4; c++) score += (p[a + c] - p[4 * b + c]) ** 2;
      }
      if (score < cost) {
        cost = score;
        best = candidate;
      }
    }
    if (direct) direct[idx] = best;
    else source.set(idx, best);
    const confidence = 0.18 + 0.64 / (1 + cost / (n * 2100));
    for (let c = 0; c < 4; c++) {
      patch[head * 4 + c] = p[idx * 4 + c];
      p[idx * 4 + c] = confidence * p[best * 4 + c] + ((1 - confidence) * avg[c]) / weight;
    }
    known[idx] = 1;
  }
  for (let j = 0; j < end; j++) {
    const idx = queue[j],
      f = mask[idx] / 255;
    for (let c = 0; c < 4; c++) p[idx * 4 + c] = p[idx * 4 + c] * f + patch[j * 4 + c] * (1 - f);
  }
  return image;
}
