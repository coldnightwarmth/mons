import { clamp, type Point } from './painting';

// Moving averages with clamped edges. The two directions use identical code.
function boxPass(
  src: Float32Array,
  dst: Float32Array,
  count: number,
  length: number,
  line: number,
  step: number,
  r: number,
) {
  for (let n = 0; n < count; n++)
    for (let c = 0; c < 4; c++) {
      const start = n * line + c;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += src[start + clamp(k, 0, length - 1) * step];
      for (let k = 0; k < length; k++) {
        dst[start + k * step] = sum / (r * 2 + 1);
        sum += src[start + Math.min(length - 1, k + r + 1) * step] - src[start + Math.max(0, k - r) * step];
      }
    }
}

// Compute a tile only once per stroke. Three box passes approximate a Gaussian.
// The halo makes adjacent tiles agree, including at the image boundary.
const tileSize = 96;
function blurredTile(src: ImageData, x: number, y: number, r: number) {
  const pad = 3 * r;
  const left = Math.max(0, x - pad),
    top = Math.max(0, y - pad);
  const width = Math.min(src.width, x + tileSize + pad) - left;
  const height = Math.min(src.height, y + tileSize + pad) - top;
  const pixels = new Float32Array(width * height * 4);
  const temp = new Float32Array(pixels.length);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const s = ((top + j) * src.width + left + i) * 4,
        p = (j * width + i) * 4;
      const alpha = src.data[s + 3];
      for (let c = 0; c < 3; c++) pixels[p + c] = src.data[s + c] * alpha;
      pixels[p + 3] = alpha;
    }
  for (let pass = 0; pass < 3; pass++) {
    boxPass(pixels, temp, height, width, width * 4, 4, r);
    boxPass(temp, pixels, width, height, 4, width * 4, r);
  }
  return { left, top, width, pixels };
}

type Apply = (x: number, y: number, index: number, out: Uint8ClampedArray, dest: number, mix: number) => void;

// Project the whole segment onto the canvas, using the strongest coverage
// from this stroke at each pixel. This also keeps slow and fast strokes alike.
function stroke(
  src: ImageData,
  radius: number,
  strength: number,
  apply: Apply,
  feather = Math.max(1, radius * 0.42),
) {
  const radiusPx = Math.max(radius, 1);
  const mask = new Uint8Array(src.width * src.height);
  function draw(ctx: CanvasRenderingContext2D, a: Point, b: Point) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      length2 = dx * dx + dy * dy;
    const left = Math.max(0, Math.floor(Math.min(a.x, b.x) - radiusPx));
    const top = Math.max(0, Math.floor(Math.min(a.y, b.y) - radiusPx));
    const right = Math.min(src.width, Math.ceil(Math.max(a.x, b.x) + radiusPx));
    const bottom = Math.min(src.height, Math.ceil(Math.max(a.y, b.y) + radiusPx));
    if (right <= left || bottom <= top) return;
    const out = ctx.getImageData(left, top, right - left, bottom - top);
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++) {
        const u = x + 0.5 - a.x,
          v = y + 0.5 - a.y;
        const t = length2 ? clamp((u * dx + v * dy) / length2, 0, 1) : 0;
        const d2 = (u - dx * t) ** 2 + (v - dy * t) ** 2;
        if (d2 >= radiusPx * radiusPx) continue;
        const falloff = clamp((radiusPx - Math.sqrt(d2)) / feather, 0, 1);
        const coverage = Math.round(255 * strength * falloff * falloff * (3 - 2 * falloff));
        const index = y * src.width + x;
        if (coverage <= mask[index]) continue;
        mask[index] = coverage;

        apply(x, y, index, out.data, 4 * ((y - top) * out.width + x - left), coverage / 255);
      }
    ctx.putImageData(out, left, top);
  }
  return { draw, mask };
}
export type PixelStroke = ReturnType<typeof stroke>;

export function blurStroke(src: ImageData, radius: number, strength: number) {
  const spread = Math.max(1, Math.round(radius * 0.12));
  const tiles = new Map<number, ReturnType<typeof blurredTile>>();
  return stroke(src, radius, strength, (x, y, index, out, dest, mix) => {
    const tx = x - (x % tileSize),
      ty = y - (y % tileSize),
      key = ty * src.width + tx;
    let tile = tiles.get(key);
    if (!tile) {
      tile = blurredTile(src, tx, ty, spread);
      tiles.set(key, tile);
    }
    const p = 4 * ((y - tile.top) * tile.width + x - tile.left);
    const keep = src.data[4 * index + 3] * (1 - mix);
    const alpha = keep + tile.pixels[p + 3] * mix;
    out[dest + 3] = alpha;
    for (let c = 0; c < 3; c++)
      out[dest + c] = alpha ? (src.data[4 * index + c] * keep + tile.pixels[p + c] * mix) / alpha : 0;
  });
}

// Fast preview while painting. On release the worker fits the lighting to
// the actual outline of the completed stroke.
function lighting(src: ImageData, dx: number, dy: number, r: number) {
  const step = Math.max(3, Math.round(r * 0.55));
  const cache = new Map<number, number[]>();
  function sample(x: number, y: number) {
    const key = y * (src.width + step) + x;
    const cached = cache.get(key);
    if (cached) return cached;
    const values = [0, 0, 0];
    let count = 0;
    for (let i = 0; i < 48; i++) {
      const theta = (2 * Math.PI * i) / 48;
      const d = Math.max(3, r * (1.15 + (i % 3) * 0.12));
      const px = Math.round(x + d * Math.cos(theta)),
        py = Math.round(y + d * Math.sin(theta));
      if (
        Math.min(px, px + dx, py, py + dy) < 0 ||
        Math.max(px, px + dx) >= src.width ||
        Math.max(py, py + dy) >= src.height
      )
        continue;
      const a = (py * src.width + px) * 4,
        b = a + 4 * (dy * src.width + dx);
      if (!src.data[a + 3] || !src.data[b + 3]) continue;
      for (let c = 0; c < 3; c++) values[c] += src.data[a + c] - src.data[b + c];
      count++;
    }
    const mean = values.map((v) => v / (count || 1));
    cache.set(key, mean);
    return mean;
  }
  return (x: number, y: number, c: number) => {
    const l = x - (x % step),
      t = y - (y % step),
      u = (x - l) / step,
      v = (y - t) / step;
    return (
      (1 - v) * ((1 - u) * sample(l, t)[c] + u * sample(l + step, t)[c]) +
      v * ((1 - u) * sample(l, t + step)[c] + u * sample(l + step, t + step)[c])
    );
  };
}

// One fixed source offset per stroke. The immutable undo snapshot is also
// the source so a stamp cannot recursively copy its own output.
export function cloneStroke(
  src: ImageData,
  radius: number,
  offset: Point,
  heal: boolean,
  opacity: number,
  hardness: number,
) {
  const { x: dx, y: dy } = offset;
  const correction = heal ? lighting(src, dx, dy, radius) : null;
  return stroke(
    src,
    radius,
    opacity,
    (x, y, index, out, dest, mix) => {
      if (x + dx < 0 || y + dy < 0 || x + dx >= src.width || y + dy >= src.height) return;
      const sample = 4 * (index + dy * src.width + dx);
      const added = src.data[sample + 3] * mix;
      const keep = src.data[index * 4 + 3] * (1 - added / 255),
        alpha = added + keep;
      for (let c = 0; c < 3; c++) {
        const value = clamp(src.data[sample + c] + (correction?.(x, y, c) ?? 0), 0, 255);
        out[dest + c] = alpha ? (value * added + src.data[index * 4 + c] * keep) / alpha : 0;
      }
      out[dest + 3] = alpha;
    },
    Math.max(1, radius * (1 - hardness)),
  );
}

// Show the selection while the pointer is down. The repair only receives
// unmarked pixels and the mask, and replaces this temporary preview on release.
export function selectionStroke(src: ImageData, radius: number) {
  const tint = [138, 85, 255, 255];
  return stroke(
    src,
    radius,
    1,
    (_x, _y, index, out, dest, mix) => {
      for (let c = 0; c < 4; c++)
        out[dest + c] = src.data[4 * index + c] * (1 - 0.54 * mix) + tint[c] * 0.54 * mix;
    },
    Math.min(3, Math.max(0.4, radius * 0.16)),
  );
}
