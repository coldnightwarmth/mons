import { useEffect, useState, useRef } from 'react';
import { artwork, post } from './sync';
import { type Mon, type Box, fileKey, tag, placement } from './model';
import { adjustPixels, toneFilter } from './tone';
import { RefreshCw } from 'lucide-react';

export function Art({ mon, detail = false, eager = false }: { mon: Mon; detail?: boolean; eager?: boolean }) {
  const node = useRef<HTMLSpanElement>(null);
  const [url, set] = useState('');
  const [retry, reload] = useState(0);
  const key = fileKey(mon, 'thumb');
  useEffect(() => {
    let done = false,
      src = '';
    set('');
    const load = () => {
      artwork(key)
        .then((blob) => {
          if (!done) {
            src = URL.createObjectURL(blob);
            set(src);
          }
        })
        .catch(() => {
          if (!done) set('error');
        });
    };
    let observer: IntersectionObserver | undefined;
    if (eager) load();
    else {
      observer = new IntersectionObserver(
        ([e]) => {
          if (!e.isIntersecting) return;
          observer?.disconnect();
          load();
        },
        { rootMargin: '450px' },
      );
      observer.observe(node.current!);
    }
    return () => {
      observer?.disconnect();
      done = true;
      if (src) URL.revokeObjectURL(src);
    };
  }, [key, retry, eager]);
  return (
    <span ref={node} className={'art ' + (detail ? 'detail-art' : '')}>
      {url === 'error' ? (
        <span
          role="button"
          title="Retry image"
          onClick={(e) => {
            e.stopPropagation();
            reload((n) => n + 1);
          }}
        >
          <RefreshCw size={20} />
        </span>
      ) : url ? (
        <img draggable={false} alt={mon.name || tag(mon.id)} src={url} />
      ) : (
        <span className="spinner" />
      )}
    </span>
  );
}
export const blobOf = (canvas: HTMLCanvasElement, type = 'image/png') =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Unable to encode image.'))), type, 0.93),
  );
export function cropped(src: HTMLCanvasElement | ImageBitmap, box?: Box, max = Infinity) {
  const { x, y, w, h } = box || { x: 0, y: 0, w: src.width, h: src.height };
  const ratio = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * ratio));
  canvas.height = Math.max(1, Math.round(h * ratio));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const pos = placement(src.width, src.height, box);
  if (pos.factor < 1 || pos.x !== 0 || pos.y !== 0) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const filter = toneFilter(box?.tone);
  if (box?.tone && (filter !== 'none' || box.tone.curve)) {
    if (!box.tone.curve && 'filter' in ctx) ctx.filter = filter;
    else {
      const layer = document.createElement('canvas');
      layer.width = src.width;
      layer.height = src.height;
      const buffer = layer.getContext('2d')!;
      buffer.drawImage(src, 0, 0);
      const image = buffer.getImageData(0, 0, layer.width, layer.height);
      adjustPixels(image.data, box.tone);
      buffer.putImageData(image, 0, 0);
      src = layer;
    }
  }
  ctx.scale(canvas.width / w, canvas.height / h);
  ctx.drawImage(src, pos.x - x, pos.y - y, pos.width, pos.height);
  return canvas;
}
export async function download(mon: Mon) {
  const image = await createImageBitmap(await artwork(fileKey(mon)));
  const blob = await blobOf(cropped(image, mon.crop ? JSON.parse(mon.crop) : undefined));
  image.close();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = (mon.name.trim() || 'mon-' + mon.id) + '.png';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export async function upload(file: File) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 20 * 1024 * 1024)
    throw new Error('Use a PNG, JPEG or WebP up to 20 MB.');
  const img = await createImageBitmap(file);
  try {
    if (Math.max(img.width, img.height) > 4096 || img.width * img.height > 12e6)
      throw new Error('Use up to 12 MP and 4096 px per side.');
    const form = new FormData();
    form.set('mode', 'add');
    form.set('file', file);
    form.set('thumb', await blobOf(cropped(img, undefined, 560), 'image/webp'), 'thumb.webp');
    return await post(form);
  } finally {
    img.close();
  }
}
