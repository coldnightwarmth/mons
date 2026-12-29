import type { Box } from './model';
export type Point = { x: number; y: number };
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

export function cropChange(
  b: Box,
  handle: string,
  delta: Point,
  width: number,
  height: number,
  square: boolean,
): Box {
  const dx = Math.round(delta.x),
    dy = Math.round(delta.y);
  if (handle === 'move')
    return { ...b, x: clamp(b.x + dx, 0, width - b.w), y: clamp(b.y + dy, 0, height - b.h) };
  const min = Math.min(24, width, height);
  const west = handle.includes('w'),
    north = handle.includes('n');
  const right = b.x + b.w,
    bottom = b.y + b.h;
  if (square) {
    const ax = west ? right : b.x,
      ay = north ? bottom : b.y;
    const stepX = west ? -dx : dx,
      stepY = north ? -dy : dy;
    const side = clamp(
      b.w + (Math.abs(stepX) > Math.abs(stepY) ? stepX : stepY),
      min,
      Math.min(west ? ax : width - ax, north ? ay : height - ay),
    );
    return { x: west ? ax - side : ax, y: north ? ay - side : ay, w: side, h: side };
  }
  const x = west ? clamp(b.x + dx, 0, right - min) : b.x;
  const y = north ? clamp(b.y + dy, 0, bottom - min) : b.y;
  const r = handle.includes('e') ? clamp(right + dx, b.x + min, width) : right;
  const bot = handle.includes('s') ? clamp(bottom + dy, b.y + min, height) : bottom;
  return { x, y, w: r - x, h: bot - y };
}
export function paint(ctx: CanvasRenderingContext2D, a: Point, b: Point, r: number, soft: boolean) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    d = Math.hypot(dx, dy);
  if (!soft) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = r * 2;
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    ctx.beginPath();
    if (!d) {
      ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    return;
  }
  const steps = Math.max(1, Math.ceil(d / Math.max(0.6, r * 0.14)));
  const opacity = d ? Math.min(0.65, (0.32 * d) / steps / (r * 0.14)) : 0.9;
  for (let i = 1; i <= steps; i++) {
    const x = a.x + (dx * i) / steps,
      y = a.y + (dy * i) / steps;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,' + opacity + ')');
    g.addColorStop(0.55, 'rgba(255,255,255,' + opacity * 0.43 + ')');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}
// Pull source pixels opposite the drag, using a smooth falloff with zero
// derivative at the edge. Read only the affected neighborhood, with a halo
// for bilinear interpolation and displacement.
export function push(ctx: CanvasRenderingContext2D, a: Point, b: Point, r: number, strength: number) {
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  if (!distance) return;
  const steps = Math.max(1, Math.ceil(distance / Math.max(1, r * 0.25)));
  const dx = (b.x - a.x) / steps,
    dy = (b.y - a.y) / steps;
  const pad = Math.ceil(r + Math.max(Math.abs(dx), Math.abs(dy))) + 2;
  for (let i = 1; i <= steps; i++) {
    const cx = a.x + dx * (i - 0.5),
      cy = a.y + dy * (i - 0.5);
    const l = Math.max(0, Math.floor(cx) - pad),
      t = Math.max(0, Math.floor(cy) - pad);
    const w = Math.min(ctx.canvas.width - l, 2 * pad),
      h = Math.min(ctx.canvas.height - t, 2 * pad);
    if (w < 1 || h < 1) continue;
    const pixels = ctx.getImageData(l, t, w, h),
      out = pixels.data,
      src = out.slice();
    const rr = r * r;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const vx = x + l - cx,
          vy = y + t - cy;
        const u = 1 - (vx * vx + vy * vy) / rr;
        if (u <= 0) continue;
        const f = u * u * strength;
        const sx = clamp(x - dx * f, 0, w - 1),
          sy = clamp(y - dy * f, 0, h - 1);
        const x0 = sx | 0,
          y0 = sy | 0,
          fx = sx - x0,
          fy = sy - y0;
        const p = (y * w + x) * 4,
          q = (y0 * w + x0) * 4,
          qx = x0 < w - 1 ? 4 : 0,
          qy = y0 < h - 1 ? w * 4 : 0;
        for (let c = 0; c < 4; c++) {
          const j = q + c;
          out[p + c] =
            (src[j] * (1 - fx) + src[j + qx] * fx) * (1 - fy) +
            (src[j + qy] * (1 - fx) + src[j + qx + qy] * fx) * fy;
        }
      }
    ctx.putImageData(pixels, l, t);
  }
}

// Percent removed from each dimension of the largest frame of this aspect.
// Keep the same anchor for the whole gesture to avoid cumulative pixel drift.
export function cropRange(b: Box, width: number, height: number) {
  const fit = Math.min(width / b.w, height / b.h);
  const min = Math.min(24, width, height);
  return {
    value: Math.round(100 * (1 - 1 / fit)),
    max: Math.floor(100 * (1 - min / (fit * Math.min(b.w, b.h)))),
  };
}

export function uniformCrop(b: Box, width: number, height: number, percent: number): Box {
  const fit = Math.min(width / b.w, height / b.h);
  const min = Math.min(24, width, height);
  const ratio = Math.max(min / Math.min(b.w, b.h), fit * (1 - percent / 100));
  const w = clamp(Math.round(b.w * ratio), min, width);
  const h = clamp(Math.round(b.h * ratio), min, height);
  return {
    ...b,
    w,
    h,
    x: clamp(Math.round(b.x + (b.w - w) / 2), 0, width - w),
    y: clamp(Math.round(b.y + (b.h - h) / 2), 0, height - h),
  };
}
