// Work from an immutable source until the whole repair has been computed.
// Coordinates in the mask and donor offsets always refer to full-size pixels.
type Offset = { x: number; y: number };
type Bounds = { left: number; top: number; right: number; bottom: number };

function bounds(mask: Uint8Array, w: number, h: number) {
  let left = w,
    top = h,
    right = -1,
    bottom = -1;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const x = i % w,
      y = Math.floor(i / w);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

// Find a single nearby patch that continues the detail around the whole
// stroke. A consistent translation preserves texture, including thin lines
// and repeating patterns that would be lost by averaging individual pixels.
function findPatch(image: ImageData, mask: Uint8Array, box: Bounds): Offset | 'interpolate' | 'local' {
  const { left, top, right, bottom } = box;
  const { width: w, height: h, data: p } = image;
  const width = right - left + 1,
    height = bottom - top + 1;
  const rim: number[] = [];
  const low = [255, 255, 255, 255],
    high = [0, 0, 0, 0];
  for (let y = Math.max(0, top - 1); y <= Math.min(h - 1, bottom + 1); y++)
    for (let x = Math.max(0, left - 1); x <= Math.min(w - 1, right + 1); x++) {
      const i = y * w + x;
      if (mask[i]) continue;
      const touches = (k: number) => mask[k] || (x > 0 && mask[k - 1]) || (x < w - 1 && mask[k + 1]);
      if (!touches(i - w) && !touches(i) && !touches(i + w)) continue;
      rim.push(i);
      for (let c = 0; c < 4; c++) {
        low[c] = Math.min(low[c], p[i * 4 + c]);
        high[c] = Math.max(high[c], p[i * 4 + c]);
      }
    }
  if (!rim.length) throw new Error('Leave some unpainted area for Smart Heal to sample.');
  const spread = Math.max(...high.map((v, c) => v - low[c]));
  // An almost uniform rim is safer to interpolate. A match on a blank
  // background could otherwise bring in a completely unrelated speck.
  if (spread < 5) return 'interpolate';
  // For very clean silhouettes, continue the actual contours if no
  // compatible donor exists. Textured rims need smaller local patches.
  const colors = new Set<number>();
  for (const i of rim) {
    const k = i * 4;
    colors.add((p[k] << 24) | (p[k + 1] << 16) | (p[k + 2] << 8) | p[k + 3]);
    if (colors.size > 4) break;
  }
  const fallback = colors.size <= 4 ? 'interpolate' : 'local';

  const n = Math.min(rim.length, 128);
  const samples = Array.from({ length: n }, (_, i) => rim[Math.floor((i * rim.length) / n)]);
  const reach = Math.min(360, Math.max(24, Math.ceil(1.8 * Math.min(width, height))));
  const step = Math.max(1, Math.floor(reach / 48));
  let best = Infinity,
    ox = 0,
    oy = 0;
  const search = (dx: number, dy: number) => {
    // Require the translated patch and its 1px border to be entirely
    // outside the stroke, and never wrap a horizontal offset onto a new row.
    if (
      (Math.abs(dx) <= width && Math.abs(dy) <= height) ||
      left + dx < 1 ||
      right + dx >= w - 1 ||
      top + dy < 1 ||
      bottom + dy >= h - 1
    )
      return;
    const d = (dy * w + dx) * 4;
    let cost = n * 0.0005 * (dx * dx + dy * dy);
    for (let k = 0; k < n; k++) {
      const a = samples[k] * 4,
        b = a + d;
      for (let c = 0; c < 4; c++) cost += (p[a + c] - p[b + c]) ** 2;
      if (cost >= best) return;
    }
    best = cost;
    ox = dx;
    oy = dy;
  };
  for (let dy = -reach; dy <= reach; dy += step)
    for (let dx = -reach; dx <= reach; dx += step) search(dx, dy);
  if (!Number.isFinite(best)) return fallback;
  if (step > 1) {
    const x = ox,
      y = oy;
    for (let j = y - step; j <= y + step; j++) for (let i = x - step; i <= x + step; i++) search(i, j);
  }
  const error = Math.sqrt(best / (3 * n));
  if (error > Math.min(9, 3 + spread * 0.045)) return fallback;
  const offset = oy * w + ox;
  // Reject a matching outline around an incompatible interior.
  let outliers = 0,
    count = 0;
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      count++;
      for (let c = 0; c < 4; c++) {
        const v = p[(i + offset) * 4 + c];
        if (v < low[c] - 12 - error || v > high[c] + 12 + error) {
          outliers++;
          break;
        }
      }
    }
  return outliers > count * 0.035 ? fallback : { x: ox, y: oy };
}

const directions = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
  [2, 1],
  [2, -1],
  [1, 2],
  [1, -2],
  [3, 1],
  [3, -1],
  [1, 3],
  [1, -3],
  [3, 2],
  [3, -2],
  [2, 3],
  [2, -3],
];

// Smart Heal selects its own donor when there is a good match. With a
// sampled Clone offset the artist's chosen patch is always used.
export function repair(image: ImageData, mask: Uint8Array, sample?: Offset) {
  const { width: w, height: h, data: p } = image;
  const inside = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h;
  if (sample) {
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      if (
        !inside((i % w) + sample.x, Math.floor(i / w) + sample.y) ||
        !p[(i + sample.x + sample.y * w) * 4 + 3]
      )
        mask[i] = 0;
    }
  }
  const box = bounds(mask, w, h);
  if (box.right < box.left) return image;
  const patch = sample ?? findPatch(image, mask, box);
  if (patch === 'local') return blendPatches(image, mask, box);
  return blendBoundary(image, mask, box, patch === 'interpolate' ? undefined : patch, !!sample);
}

// Average two traversals in opposite directions to avoid favoring whichever
// edge happens to be first in the queue. Limit the work for broad strokes.
function blendPatches(image: ImageData, mask: Uint8Array, box: Bounds) {
  const { width: w, height: h, data: p } = image;
  const { left, top, right, bottom } = box;

  const a = localPatches(image, mask, box, 1);
  const stride = right - left + 1;
  const b = stride * (bottom - top + 1) > 90000 ? a : localPatches(image, mask, box, -1);
  // A light smoothing pass hides seams between independent patches.
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const j = (y - top) * stride + x - left;
      const alpha = mask[i] / 255;
      for (let c = 0; c < 4; c++) {
        let value = 0,
          weight = 0;
        for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
          for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
            const k = v * w + u;
            const q = 4 * (j + (u - x) + stride * (v - y)) + c;
            const f = (u === x ? 5 : 1) * (v === y ? 5 : 1);
            value += f * (mask[k] ? (a[q] + b[q]) / 2 : p[4 * k + c]);
            weight += f;
          }
        p[4 * i + c] = (1 - alpha) * p[4 * i + c] + (alpha * value) / weight;
      }
    }
  return image;
}

function blendBoundary(
  image: ImageData,
  mask: Uint8Array,
  box: Bounds,
  patch: Offset | undefined,
  manual: boolean,
) {
  const { width: w, height: h, data: p } = image;
  const { left, top, right, bottom } = box;
  const inside = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h;
  const offset = patch ? patch.y * w + patch.x : 0;
  // One pixel of padding on all sides holds the boundary conditions.
  const stride = right - left + 3;
  const length = stride * (bottom - top + 3);
  const field = new Float32Array(length * 4),
    weights = new Float32Array(length);
  const index = (x: number, y: number) => (y - top + 1) * stride + x - left + 1;
  // For a clone, interpolate the lighting and color DIFFERENCE at the rim
  // (a Poisson boundary condition). Otherwise interpolate the colors
  // themselves along the best-supported continuation of each contour.
  function boundary(x: number, y: number) {
    if (!inside(x, y)) return null;
    const i = 4 * (y * w + x);
    const values = [0, 0, 0, 0];
    for (let c = 0; c < 4; c++) values[c] = p[i + c] - (patch ? p[i + 4 * offset + c] : 0);
    return values;
  }
  const valid = (x: number, y: number) => !patch || inside(x + patch.x, y + patch.y);
  const selected = (x: number, y: number) => inside(x, y) && mask[y * w + x];
  // Even when almost the whole image is selected, leave no holes in
  // regions where none of the search directions crosses a known pixel.
  const first = 4 * mask.indexOf(0);
  const fallback = patch ? [0, 0, 0, 0] : p.subarray(first, first + 4);
  // Scan whole runs once per direction, independent of brush diameter.
  for (const [dx, dy] of directions) {
    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++) {
        if (!mask[y * w + x] || selected(x - dx, y - dy)) continue;
        let steps = 1;
        while (selected(x + steps * dx, y + steps * dy)) steps++;
        const ax = x - dx,
          ay = y - dy,
          bx = x + steps * dx,
          by = y + steps * dy;
        const a = valid(ax, ay) ? boundary(ax, ay) : null;
        const b = valid(bx, by) ? boundary(bx, by) : null;
        if (!a && !b) continue;
        let delta = 0;
        if (a && b) for (let c = 0; c < 4; c++) delta += (a[c] - b[c]) ** 2;
        const support = a && b ? 1 / (1 + delta / 432) ** 2 : 0.001;
        const weight = support / ((dx * dx + dy * dy) * (steps + 1) ** 2);
        const start = a ?? b!,
          end = b ?? a!;
        for (let k = 0; k < steps; k++) {
          const j = index(x + k * dx, y + k * dy);
          weights[j] += weight;
          const f = (k + 1) / (steps + 1);
          for (let c = 0; c < 4; c++) field[4 * j + c] += weight * (start[c] + f * (end[c] - start[c]));
        }
      }
  }
  for (let j = 0; j < length; j++)
    for (let c = 0; c < 4; c++) field[4 * j + c] = weights[j] ? field[4 * j + c] / weights[j] : fallback[c];

  // Relax discontinuities in the interpolated offsets, pinning a sampled
  // patch to the real colors just outside the stroke. No damaged pixels are
  // used to calculate the correction, even on long or intersecting strokes.
  if (patch) {
    const adjacent = [-4, 4, -stride * 4, stride * 4];
    const influence = new Float32Array(length * 4);
    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++) {
        const i = y * w + x;
        if (!mask[i]) continue;
        const j = 4 * index(x, y);
        let total = 0;
        for (let k = 0; k < 4; k++) {
          const u = x + (k === 0 ? -1 : k === 1 ? 1 : 0),
            v = y + (k === 2 ? -1 : k === 3 ? 1 : 0);
          if (!inside(u, v) || !valid(u, v)) continue;
          const a = (i + offset) * 4,
            b = (v * w + u + offset) * 4;
          if (!mask[v * w + u]) {
            for (let c = 0; c < 4; c++) field[j + adjacent[k] + c] = p[b - 4 * offset + c] - p[b + c];
          }
          // In automatic mode, avoid transferring a lighting adjustment
          // across a sharp edge in the matched pattern.
          let diff = 0;
          if (!manual) for (let c = 0; c < 4; c++) diff += (p[a + c] - p[b + c]) ** 2;
          const weight = 1 / (1 + diff / 1200);
          influence[j + k] = weight;
          total += weight;
        }
        if (total) for (let k = 0; k < 4; k++) influence[j + k] /= total;
      }
    const iterations = length > 250000 ? 5 : 16;
    const row = stride * 4;
    for (let pass = 0; pass < iterations; pass++) {
      for (let y = top; y <= bottom; y++)
        for (let x = left; x <= right; x++) {
          if (!mask[y * w + x]) continue;
          const j = 4 * index(x, y);
          for (let k = j; k < j + 4; k++) {
            const mean =
              field[k - 4] * influence[j] +
              field[k + 4] * influence[j + 1] +
              field[k - row] * influence[j + 2] +
              field[k + row] * influence[j + 3];
            field[k] += 1.45 * (mean - field[k]);
          }
        }
    }
  }
  // Stage the entire result to handle overlapping source/destination
  // without feeding the cloned pixels back into subsequent samples.
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const j = 4 * index(x, y);
      const t = (mask[i] / 255) * (manual ? p[(i + offset) * 4 + 3] / 255 : 1);
      for (let c = 0; c < 4; c++) {
        const result = field[j + c] + (patch ? p[4 * (i + offset) + c] : 0);
        field[j + c] = (1 - t) * p[i * 4 + c] + t * result;
      }
    }
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const j = 4 * index(x, y);
      for (let c = 0; c < 4; c++) p[4 * i + c] = field[j + c];
    }
  return image;
}

// When a single patch cannot cover the shape, grow a mosaic of overlapping
// patches from the outside in. Follow neighboring source offsets to keep
// scratches, ridges and textured material continuous across the fill.
function localPatches(image: ImageData, mask: Uint8Array, box: Bounds, sign: number) {
  const { width: w, height: h, data: p } = image;
  const { left, right, top, bottom } = box;
  const stride = right - left + 1;
  const area = stride * (bottom - top + 1);
  const order = new Int32Array(area);
  const source = new Int32Array(area);
  const work = new Uint8ClampedArray(area * 4);
  const near = [
    [-1, 0],
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ];
  const valid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const pos = (x: number, y: number) => (y - top) * stride + x - left;
  let count = 0;
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      if (
        (x > 0 && !mask[i - 1]) ||
        (x < w - 1 && !mask[i + 1]) ||
        (y > 0 && !mask[i - w]) ||
        (y < h - 1 && !mask[i + w])
      ) {
        order[count++] = i;
        source[pos(x, y)] = -1;
      }
    }
  if (sign < 0) order.subarray(0, count).reverse();
  const stencil = [
    ...near,
    [-2, 0],
    [0, -2],
    [2, 0],
    [0, 2],
    [-2, 2],
    [2, 2],
    [2, -2],
    [-2, -2],
    [-3, 0],
    [0, 3],
    [0, -3],
    [3, 0],
  ];
  const colors = new Uint8ClampedArray(stencil.length * 4);
  const shifts = new Int32Array(stencil.length);
  const xShifts = new Int8Array(stencil.length);
  const factors = new Float32Array(stencil.length);
  const candidates = new Int32Array(96);
  const rings = area < 24000 ? 36 : area < 90000 ? 18 : 8;
  const mean = new Float64Array(4);
  for (let head = 0; head < count; head++) {
    const i = order[head],
      x = i % w,
      y = Math.floor(i / w),
      j = pos(x, y);
    let ns = 0,
      nc = 0,
      total = 0;
    mean.fill(0);
    for (let k = 0; k < stencil.length; k++) {
      const dx = sign * stencil[k][0],
        dy = sign * stencil[k][1],
        u = x + dx,
        v = y + dy;
      if (!valid(u, v)) continue;
      const a = v * w + u,
        b = pos(u, v);
      if (mask[a] && source[b] <= 0) {
        if (k < 4 && !source[b]) {
          order[count++] = a;
          source[b] = -1;
        }
        continue;
      }
      const d = a - i;
      if (k < 8) {
        const donor = mask[a] ? source[b] - 1 : a;
        if (valid((donor % w) - dx, Math.floor(donor / w) - dy) && !mask[donor - d])
          candidates[nc++] = donor - d;
        candidates[nc++] = donor;
        if (!mask[a] && valid(x + dx * 4, y + dy * 4) && !mask[i + d * 4]) candidates[nc++] = i + d * 4;
      }
      const f = (mask[a] ? 0.8 : 1) / (dx * dx + dy * dy);
      shifts[ns] = d;
      xShifts[ns] = dx;
      factors[ns] = f;
      for (let c = 0; c < 4; c++) {
        const value = mask[a] ? work[b * 4 + c] : p[a * 4 + c];
        colors[4 * ns + c] = value;
        if (k < 8) mean[c] += f * value;
      }
      if (k < 8) total += f;
      ns++;
    }
    for (let k = 0; k < rings; k++) {
      const a = sign * (k + (i % 31)) * 2.39996323,
        r = 3 + Math.pow(k / rings, 1.4) * Math.max(40, Math.sqrt(area));
      const u = x + Math.round(r * Math.cos(a)),
        v = y + Math.round(r * Math.sin(a));
      if (valid(u, v) && !mask[v * w + u]) candidates[nc++] = v * w + u;
    }
    let best = Infinity,
      match = 0;
    for (let k = 0; k < nc; k++) {
      const candidate = candidates[k],
        u = candidate % w,
        v = Math.floor(candidate / w);
      let score = 0.2 * ((x - u) ** 2 + (y - v) ** 2);
      for (let m = 0; m < ns && score < best; m++) {
        const a = candidate + shifts[m];
        if (mask[a] || a < 0 || a >= mask.length || u + xShifts[m] < 0 || u + xShifts[m] >= w) {
          score += factors[m] * 6400;
          continue;
        }
        for (let c = 0; c < 4; c++) score += factors[m] * (colors[4 * m + c] - p[4 * a + c]) ** 2;
      }
      if (score < best) {
        best = score;
        match = candidate;
      }
    }
    source[j] = match + 1;
    const confidence = 0.24 + 0.64 / (1 + best / (total * 3200));
    for (let c = 0; c < 4; c++)
      work[4 * j + c] = confidence * p[match * 4 + c] + ((1 - confidence) * mean[c]) / total;
  }
  return work;
}
