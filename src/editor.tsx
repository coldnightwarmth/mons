import { useEffect, useLayoutEffect, useId, useState, useRef, type PointerEvent as PE } from 'react';
import { Undo2, Redo2, Hand, Check, Minus, Plus, RotateCcw, Download } from 'lucide-react';
import { fileKey, tag, placement, type Mon, type Tool, type Box } from './model';
import { artwork, post } from './sync';
import { Art, blobOf, cropped } from './media';
import { editorImage, prepareEditor } from './editor-images';
import { tools, icons, Close, Modal } from './ui';
import { clamp, paint, push, cropChange, cropRange, uniformCrop, type Point } from './painting';
import { blurStroke, cloneStroke, selectionStroke, type PixelStroke } from './strokes';
import { controls, neutral, toneFilter, type Tone } from './tone';
import { Curves, CurveFilter } from './curves';
import './editor.css';

const brushes = ['Solid', 'Soft', 'Clone', 'Smart Heal'] as const;
type BrushMode = (typeof brushes)[number];

type Snapshot = { pixels: ImageData; crop: Box };
type Gesture = {
  id: number;
  action: string;
  last: Point;
  start: Point;
  box: Box;
  pan: Point;
  snapshot?: Snapshot;
  stroke?: PixelStroke;
  healMask?: Uint8Array;
  offset?: Point;
};
function createHealWorker() {
  return new Worker(new URL('./heal.worker.ts', import.meta.url), { type: 'module' });
}
const center = { x: 0, y: 0 };
export default function Editor({
  mon,
  initial,
  preview,
  close,
}: {
  mon: Mon;
  initial: Tool;
  preview?: string;
  close: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    baseline = useRef<HTMLCanvasElement>(null),
    stage = useRef<HTMLDivElement>(null),
    cursor = useRef<HTMLDivElement>(null);
  const undo = useRef<Snapshot[]>([]),
    redo = useRef<Snapshot[]>([]),
    gesture = useRef<Gesture | null>(null);
  const [tool, choose] = useState(initial),
    [loading, load] = useState(true),
    [error, setError] = useState('');
  const [saving, save] = useState(false),
    [discard, ask] = useState(false),
    [dirty, mark] = useState(false);
  const [mode, setMode] = useState<BrushMode>('Solid'),
    [distort, setDistort] = useState<'Push' | 'Blur'>('Push'),
    [blur, setBlur] = useState(48),
    [blurPower, setBlurPower] = useState(72),
    [opacity, setOpacity] = useState(100),
    [hardness, setHardness] = useState(58),
    [aligned, setAligned] = useState(false),
    [heal, setHeal] = useState(false),
    [sample, pickSample] = useState<Point | null>(null),
    [healing, setHealing] = useState(false),
    [before, showBefore] = useState(false),
    [original, setOriginal] = useState<Blob | null>(null),
    [previewReady, setPreviewReady] = useState(false),
    [previewError, setPreviewError] = useState(false),
    [brush, setBrush] = useState(36),
    [radius, setRadius] = useState(110),
    [strength, power] = useState(58);
  const [crop, box] = useState<Box>(() => (mon.crop ? JSON.parse(mon.crop) : { x: 0, y: 0, w: 1, h: 1 }));
  const [square, lock] = useState(crop.w === crop.h),
    [zoom, magnify] = useState(1),
    [pan, shift] = useState(center),
    [hand, panning] = useState(false);
  const [size, measure] = useState({ w: crop.w, h: crop.h });
  const [room, resize] = useState({ w: 1, h: 1 });
  const [history, update] = useState([0, 0]);
  const adjusting = useRef<keyof Tone | null>(null);
  const tone = crop.tone ?? neutral;
  const curveId = useId();
  const filter = toneFilter(tone);
  const previewFilter = tone.curve
    ? 'url(#' + curveId + ')' + (filter === 'none' ? '' : ' ' + filter)
    : filter;
  function changeTone<K extends keyof Tone>(k: K, value: Tone[K]) {
    if (adjusting.current !== k) record(snapshot());
    adjusting.current = k;
    showBefore(false);
    const next = { ...tone, [k]: value };
    box({ ...crop, tone: !next.curve && toneFilter(next) === 'none' ? undefined : next });
  }
  const endAdjust = () => {
    adjusting.current = null;
  };
  const scaleGesture = useRef(false);
  const trimming = useRef(false);
  const trimAnchor = useRef<{ base: Box; last: Box } | null>(null);
  const range = cropRange(crop, size.w, size.h);
  function changeCrop(value: number) {
    if (!trimming.current) {
      record(snapshot());
      trimming.current = true;
    }
    const anchor = trimAnchor.current;
    const base = anchor?.last === crop ? anchor.base : crop;
    const last = uniformCrop(base, size.w, size.h, value);
    trimAnchor.current = { base, last };
    box(last);
  }
  const pos = placement(size.w, size.h, crop);
  const fullFrame = crop.w === size.w && crop.h === size.h;
  function changeScale(n: number) {
    if (!scaleGesture.current) {
      record(snapshot());
      scaleGesture.current = true;
    }
    const ratio = 1 + n / 100;
    const mx = (size.w * ratio) / 2,
      my = (size.h * ratio) / 2;
    box({ ...crop, scale: n, dx: clamp(crop.dx || 0, -mx, mx), dy: clamp(crop.dy || 0, -my, my) });
  }
  const marker = useRef<HTMLSpanElement>(null);
  const stamp = useRef<HTMLCanvasElement>(null);
  const alignment = useRef<Point | null>(null);
  const worker = useRef<Worker | null>(null);
  const clone = tool === 'Brush' && mode === 'Clone';
  const blurring = tool === 'Liquify' && distort === 'Blur';
  const diameter = tool === 'Brush' ? brush : blurring ? blur : radius;
  const effect = clone ? opacity : blurring ? blurPower : strength;
  const amountLabel = clone ? 'Opacity' : 'Strength';
  const busy = saving || healing;
  const scale = Math.max(0.001, Math.min((room.w - 40) / size.w, (room.h - 40) / size.h)) * zoom;
  const context = () => canvas.current!.getContext('2d', { willReadFrequently: true })!;
  useEffect(() => {
    if (tool !== 'Brush' || !(mode === 'Smart Heal' || (clone && heal)) || worker.current) return;
    try {
      const job = (worker.current = createHealWorker());
      job.onerror = () => {
        job.terminate();
        worker.current = null;
      };
    } catch {
      // Retry at stroke end so the user can still switch tools.
    }
  }, [tool, mode, clone, heal]);
  useLayoutEffect(() => {
    const area = stage.current!;
    resize({ w: area.clientWidth, h: area.clientHeight });
    const obs = new ResizeObserver(([e]) => {
      const { width: w, height: h } = e.contentRect;
      resize((old) => (old.w === w && old.h === h ? old : { w, h }));
    });
    obs.observe(area);
    let active = true;
    const entry = editorImage(fileKey(mon));
    function draw({ image: img, blob }: { image: ImageBitmap; blob: Blob }) {
      if (!active) return;
      if (!mon.edit) setOriginal(blob);
      const c = canvas.current!;
      c.width = img.width;
      c.height = img.height;
      context().drawImage(img, 0, 0);
      measure({ w: c.width, h: c.height });
      if (!mon.crop) {
        box({ x: 0, y: 0, w: c.width, h: c.height });
        lock(c.width === c.height);
      }
      load(false);
    }
    async function open() {
      try {
        draw(entry.ready ?? (await entry.promise));
      } catch {
        if (active) setError('Could not open the full image. Close the editor and try again.');
      }
    }
    void open();
    return () => {
      active = false;
      obs.disconnect();
      worker.current?.terminate();
      worker.current = null;
    };
  }, [mon]);
  // Comparison is a separate display layer. It shares the live transform
  // but never replaces the editable pixels or touches the undo stack.
  useEffect(() => {
    if (!before || previewReady) return;
    let active = true;
    (original ? Promise.resolve(original) : artwork(fileKey(mon, 'original')))
      .then((blob) => createImageBitmap(blob))
      .then((img) => {
        try {
          if (!active) return;
          const c = baseline.current!;
          c.width = img.width;
          c.height = img.height;
          c.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0);
          setPreviewReady(true);
        } finally {
          img.close();
        }
      })
      .catch(() => {
        if (active) {
          setPreviewError(true);
          showBefore(false);
        }
      });
    return () => {
      active = false;
    };
  }, [before, mon, original, previewReady]);
  const snapshot = (): Snapshot => ({ pixels: context().getImageData(0, 0, size.w, size.h), crop });
  function record(s: Snapshot) {
    undo.current.push(s);
    const limit = Math.max(2, Math.min(24, Math.floor(72e6 / (size.w * size.h * 4))));
    if (undo.current.length > limit) undo.current.shift();
    redo.current = [];
    mark(true);
    update([undo.current.length, 0]);
  }
  function step(forward = false) {
    if (busy || gesture.current) return;
    const stack = forward ? redo.current : undo.current,
      other = forward ? undo.current : redo.current;
    const s = stack.pop();
    if (!s) return;
    endAdjust();
    showBefore(false);
    other.push(snapshot());
    context().putImageData(s.pixels, 0, 0);
    box(s.crop);
    if (s.crop.w !== s.crop.h) lock(false);
    update([undo.current.length, redo.current.length]);
    mark(true);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        step(e.shiftKey);
      }
    };
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('keydown', key);
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('beforeunload', warn);
    };
  });
  function zoomBy(z: number) {
    const value = clamp(z, 1, 8);
    magnify(value);
    shift(value === 1 ? center : { x: (pan.x * value) / zoom, y: (pan.y * value) / zoom });
    if (value === 1) panning(false);
  }
  function point(e: PE) {
    const rect = canvas.current!.getBoundingClientRect();
    return {
      x: clamp(((e.clientX - rect.left) / rect.width) * size.w, 0, size.w),
      y: clamp(((e.clientY - rect.top) / rect.height) * size.h, 0, size.h),
    };
  }
  function start(e: PE<HTMLDivElement>) {
    if (loading || busy || gesture.current || e.button !== 0) return;
    if (tool === 'Adjust' && !hand) return;
    const p = point(e);
    const action = hand
      ? 'pan'
      : tool === 'Crop'
        ? (e.target as HTMLElement).dataset.handle || (e.shiftKey && !fullFrame ? 'move' : 'position')
        : tool;
    if (action === 'Brush' || action === 'Liquify') {
      if (before) return;
      const r = canvas.current!.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    }
    if (action === 'Brush' && clone && (!sample || e.altKey)) {
      alignment.current = null;
      if (marker.current) marker.current.style.transform = '';
      pickSample(p);
      return;
    }
    const g: Gesture = {
      id: e.pointerId,
      action,
      start: { x: e.clientX, y: e.clientY },
      last: p,
      box: crop,
      pan,
      snapshot: action === 'Brush' || (action === 'Liquify' && blurring) ? snapshot() : undefined,
    };
    gesture.current = g;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (g.snapshot) {
      const src = g.snapshot.pixels;
      if (blurring) g.stroke = blurStroke(src, diameter / 2, blurPower / 100);
      else if (clone && sample) {
        const offset = alignment.current ?? { x: Math.round(sample.x - p.x), y: Math.round(sample.y - p.y) };
        if (aligned) alignment.current = offset;
        g.offset = offset;
        g.stroke = cloneStroke(src, diameter / 2, offset, heal, opacity / 100, hardness / 100);
        if (heal) g.healMask = g.stroke.mask;
      } else if (mode === 'Smart Heal') {
        g.stroke = selectionStroke(src, diameter / 2);
        g.healMask = g.stroke.mask;
      }
      if (g.stroke) g.stroke.draw(context(), p, p);
      else paint(context(), p, p, diameter / 2, mode === 'Soft');
    }
    move(e);
  }
  function move(e: PE<HTMLDivElement>) {
    if (loading || busy) return;
    const p = point(e),
      g = gesture.current;
    if (cursor.current) {
      cursor.current.style.display = 'block';
      const rect = e.currentTarget.getBoundingClientRect();
      cursor.current.style.left = e.clientX - rect.left + 'px';
      cursor.current.style.top = e.clientY - rect.top + 'px';
    }
    const offset = g?.offset ?? alignment.current;
    // Show the source under the pointer before stamping. This overlay
    // lives outside the artwork so it never enters a snapshot or export.
    const tip = stamp.current;
    if (tip && sample) {
      tip.style.visibility = g || e.altKey ? 'hidden' : 'visible';
      if (!g && !e.altKey) {
        const ctx = tip.getContext('2d')!;
        const x = offset ? p.x + offset.x : sample.x;
        const y = offset ? p.y + offset.y : sample.y;
        ctx.clearRect(0, 0, diameter, diameter);
        ctx.drawImage(
          canvas.current!,
          Math.round(x - diameter / 2),
          Math.round(y - diameter / 2),
          diameter,
          diameter,
          0,
          0,
          diameter,
          diameter,
        );
      }
    }
    if (marker.current && sample && offset && !hand) {
      const k = scale * pos.factor;
      marker.current.style.transform =
        'translate(' + (p.x + offset.x - sample.x) * k + 'px,' + (p.y + offset.y - sample.y) * k + 'px)';
    }
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.start.x,
      dy = e.clientY - g.start.y;
    if (g.action === 'pan') {
      const px = Math.max(0, (size.w * scale - room.w) / 2 + 24),
        py = Math.max(0, (size.h * scale - room.h) / 2 + 24);
      shift({ x: clamp(g.pan.x + dx, -px, px), y: clamp(g.pan.y + dy, -py, py) });
      return;
    }
    if (!dx && !dy && !g.snapshot) return;
    if (!g.snapshot) g.snapshot = snapshot();
    if (g.stroke) {
      if (p.x !== g.last.x || p.y !== g.last.y) g.stroke.draw(context(), g.last, p);
    } else if (g.action === 'Brush') {
      if (p.x !== g.last.x || p.y !== g.last.y) paint(context(), g.last, p, diameter / 2, mode === 'Soft');
    } else if (g.action === 'Liquify') push(context(), g.last, p, diameter / 2, strength / 100);
    else if (g.action === 'position') {
      // The source can pass any edge of the white canvas, including at 100%.
      const mx = (size.w + pos.width) / 2,
        my = (size.h + pos.height) / 2;
      box({
        ...g.box,
        dx: clamp((g.box.dx || 0) + dx / scale, -mx, mx),
        dy: clamp((g.box.dy || 0) + dy / scale, -my, my),
      });
    } else
      box({
        ...g.box,
        ...cropChange(g.box, g.action, { x: dx / scale, y: dy / scale }, size.w, size.h, square),
      });
    g.last = p;
  }
  function finishHeal(s: Snapshot, mask: Uint8Array, offset?: Point) {
    setHealing(true);
    setError('');
    function finish(result?: ImageData, message?: string) {
      if (!canvas.current) return;
      if (!result) {
        worker.current?.terminate();
        worker.current = null;
      } else if (worker.current) {
        worker.current.onmessage = null;
        worker.current.onerror = null;
      }
      context().putImageData(result ?? s.pixels, 0, 0);
      if (result) record(s);
      else setError(message || 'Heal failed. Try a smaller selection.');
      setHealing(false);
    }
    try {
      const job = (worker.current ??= createHealWorker());
      job.onmessage = (e) => finish(e.data.result, e.data.error);
      job.onerror = () => finish();
      job.postMessage({ image: s.pixels, mask, offset }, [mask.buffer]);
    } catch {
      finish(undefined, 'Could not start Heal. Reopen the editor and try again.');
    }
  }
  function end(e: PE<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    if (marker.current && !aligned) marker.current.style.transform = '';
    if (g.snapshot && g.healMask) {
      if (e.type === 'pointercancel') context().putImageData(g.snapshot.pixels, 0, 0);
      else finishHeal(g.snapshot, g.healMask, g.offset);
    } else if (g.snapshot) record(g.snapshot);
    if (e.pointerType === 'touch' && cursor.current) cursor.current.style.display = 'none';
  }
  function makeSquare() {
    if (crop.w !== crop.h) {
      record(snapshot());
      const n = Math.min(crop.w, crop.h);
      box({
        ...crop,
        x: crop.x + Math.round((crop.w - n) / 2),
        y: crop.y + Math.round((crop.h - n) / 2),
        w: n,
        h: n,
      });
    }
    lock(true);
  }
  function dismiss() {
    if (!busy && !gesture.current) {
      if (dirty) ask(true);
      else close();
    }
  }
  async function commit() {
    if (busy || gesture.current) return;
    save(true);
    setError('');
    try {
      const c = canvas.current!,
        form = new FormData();
      form.set('mode', 'edit');
      form.set('id', String(mon.id));
      form.set('prev', mon.edit);
      form.set('crop', JSON.stringify(crop));
      const file = await blobOf(c);
      form.set('file', file, 'edit.png');
      form.set('thumb', await blobOf(cropped(c, crop, 560), 'image/webp'), 'thumb.webp');
      const saved = await post(form);
      if (saved?.edit) prepareEditor(saved.edit, file);
      close();
    } catch (e) {
      setError((e as Error).message);
      save(false);
    }
  }
  async function exportWork() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await blobOf(cropped(canvas.current!, crop)));
    link.download = 'mon-' + mon.id + '.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  const handles = square ? ['ne', 'se', 'sw', 'nw'] : ['ne', 'se', 'sw', 'nw', 'n', 's', 'w', 'e'];
  return (
    <Modal title="Image editor" close={dismiss} variant="editor">
      <div className="bar">
        <h2>
          Edit image <span className="mono">{tag(mon.id)}</span>
        </h2>
        <div className="row">
          <button
            className="flat"
            title="Undo"
            aria-label="Undo"
            disabled={!history[0] || busy}
            onClick={() => step()}
          >
            <Undo2 size={20} />
          </button>
          <button
            className="flat"
            title="Redo"
            aria-label="Redo"
            disabled={!history[1] || busy}
            onClick={() => step(true)}
          >
            <Redo2 size={20} />
          </button>
          <i className="divider" />
          <Close onClick={dismiss} />
        </div>
      </div>
      <div className="edit-main" inert={healing}>
        <div className="canvas-area" ref={stage}>
          {loading && (
            <div className="editor-preview">
              {preview ? (
                <span className="art">
                  <img src={preview} alt="" />
                </span>
              ) : (
                <Art mon={mon} detail />
              )}
            </div>
          )}
          {loading && !error && (
            <span className="retouch-status" role="status">
              Loading full size…
            </span>
          )}
          <div
            className={
              'paper ' +
              (hand
                ? 'panning'
                : tool === 'Crop'
                  ? 'cut'
                  : before || tool === 'Adjust'
                    ? 'viewing'
                    : 'painting')
            }
            style={{
              visibility: loading ? 'hidden' : 'visible',
              width: size.w * scale,
              height: size.h * scale,
              transform: 'translate(' + pan.x + 'px,' + pan.y + 'px)',
            }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onPointerLeave={() => {
              if (cursor.current) cursor.current.style.display = 'none';
            }}
          >
            <div className="source-clip">
              <div
                className="retouch-layer"
                style={{
                  width: pos.width * scale,
                  height: pos.height * scale,
                  top: pos.y * scale,
                  left: pos.x * scale,
                }}
              >
                {tone.curve && <CurveFilter id={curveId} points={tone.curve} />}
                <canvas aria-label="Image canvas" ref={canvas} style={{ filter: previewFilter }} />
                <canvas
                  ref={baseline}
                  className="before-layer"
                  aria-label="Before retouching"
                  hidden={!before || !previewReady}
                />
                {clone && sample && !before && !hand && (
                  <span
                    className="clone-source"
                    ref={marker}
                    style={{
                      left: sample.x * scale * pos.factor,
                      top: sample.y * scale * pos.factor,
                      width: diameter * scale * pos.factor,
                      height: diameter * scale * pos.factor,
                    }}
                  />
                )}
              </div>
            </div>
            <div
              className={'cropbox ' + (tool === 'Crop' && !hand ? 'adjust' : '')}
              style={{
                left: crop.x * scale,
                top: crop.y * scale,
                width: crop.w * scale,
                height: crop.h * scale,
              }}
            >
              {tool === 'Crop' &&
                !hand &&
                !fullFrame &&
                ['top', 'bottom', 'left', 'right'].map((edge) => (
                  <span
                    className={'crop-edge ' + edge}
                    key={edge}
                    data-handle="move"
                    title="Move crop frame"
                  />
                ))}
              {tool === 'Crop' &&
                !hand &&
                handles.map((h) => (
                  <span className={'handle ' + h} key={h} data-handle={h} style={{ cursor: h + '-resize' }} />
                ))}
            </div>
            {tool !== 'Crop' && tool !== 'Adjust' && !hand && !before && !healing && (
              <div
                className="brush-ring"
                ref={cursor}
                style={{ width: diameter * scale * pos.factor, height: diameter * scale * pos.factor }}
              >
                {clone && sample && (
                  <canvas
                    ref={stamp}
                    aria-hidden="true"
                    width={diameter}
                    height={diameter}
                    style={{
                      opacity: opacity * 0.007,
                      filter: previewFilter,
                      maskImage:
                        'radial-gradient(circle closest-side, black ' + hardness + '%, transparent 100%)',
                    }}
                  />
                )}
              </div>
            )}
          </div>
          {(before || healing || previewError) && (
            <span className="retouch-status" role="status">
              {healing
                ? 'Healing…'
                : previewError
                  ? 'Original unavailable'
                  : previewReady
                    ? 'Before'
                    : 'Loading original…'}
            </span>
          )}
        </div>
        <aside>
          <div className="tools">
            {tools.map((t) => {
              const Icon = icons[t];
              return (
                <button
                  onClick={() => {
                    showBefore(false);
                    choose(t);
                    panning(false);
                  }}
                  key={t}
                  className={tool === t && !hand ? 'lilac' : ''}
                >
                  <Icon size={18} />
                  {t}
                </button>
              );
            })}
          </div>
          <div className="settings">
            {tool === 'Crop' ? (
              <>
                <div className="segments">
                  <button aria-pressed={square} disabled={loading} onClick={makeSquare}>
                    Square
                  </button>
                  <button aria-pressed={!square} disabled={loading} onClick={() => lock(false)}>
                    Free
                  </button>
                </div>
                <label className="scale-control trim-control">
                  Uniform crop <b>{loading && mon.crop ? '…' : range.value + '%'}</b>
                  <input
                    type="range"
                    aria-label="Uniform crop"
                    aria-valuetext={range.value + '% cropped'}
                    min={0}
                    max={range.max}
                    step={1}
                    value={range.value}
                    disabled={loading || saving || !range.max}
                    onChange={(e) => changeCrop(+e.target.value)}
                    onPointerDown={() => (trimming.current = false)}
                    onPointerUp={() => (trimming.current = false)}
                    onPointerCancel={() => (trimming.current = false)}
                    onBlur={() => (trimming.current = false)}
                    onKeyUp={() => (trimming.current = false)}
                  />
                </label>
                <label className="scale-control">
                  Image scale <b>{crop.scale ?? 100}%</b>
                  <input
                    type="range"
                    aria-label="Image scale"
                    min={10}
                    max={100}
                    step={1}
                    value={crop.scale ?? 100}
                    disabled={loading || saving}
                    onChange={(e) => changeScale(+e.target.value)}
                    onPointerDown={() => (scaleGesture.current = false)}
                    onPointerUp={() => (scaleGesture.current = false)}
                    onBlur={() => (scaleGesture.current = false)}
                    onKeyUp={() => (scaleGesture.current = false)}
                  />
                </label>
                <div className="row crop-stats">
                  <small>{loading && !mon.crop ? '…' : crop.w + ' × ' + crop.h + ' px'}</small>
                  <button
                    className="linkbtn"
                    title="Reset crop"
                    disabled={loading || saving}
                    onClick={() => {
                      record(snapshot());
                      box({ x: 0, y: 0, ...size, tone: crop.tone });
                      lock(size.w === size.h);
                      zoomBy(1);
                    }}
                  >
                    <RotateCcw size={15} />
                    Reset crop
                  </button>
                </div>
              </>
            ) : tool === 'Adjust' ? (
              <div className="adjustments">
                {controls.map((k) => {
                  const name = k[0].toUpperCase() + k.slice(1);
                  return (
                    <label key={k}>
                      {name}
                      <b>
                        {tone[k] > 0 ? '+' : ''}
                        {tone[k]}
                      </b>
                      <input
                        type="range"
                        aria-label={name}
                        min={-100}
                        max={100}
                        step={1}
                        value={tone[k]}
                        disabled={loading || busy}
                        onChange={(e) => changeTone(k, +e.target.value)}
                        onPointerDown={endAdjust}
                        onPointerUp={endAdjust}
                        onPointerCancel={endAdjust}
                        onLostPointerCapture={endAdjust}
                        onKeyUp={endAdjust}
                        onBlur={endAdjust}
                      />
                    </label>
                  );
                })}
                <Curves
                  source={canvas}
                  disabled={loading || busy}
                  points={tone.curve}
                  onChange={(curve) => changeTone('curve', curve)}
                  end={endAdjust}
                />
                <button
                  className="linkbtn"
                  disabled={loading || busy || !crop.tone}
                  onClick={() => {
                    endAdjust();
                    record(snapshot());
                    showBefore(false);
                    box({ ...crop, tone: undefined });
                  }}
                >
                  <RotateCcw size={15} /> Reset adjustments
                </button>
              </div>
            ) : (
              <>
                {tool === 'Brush' ? (
                  <div className="segments brush-modes">
                    {brushes.map((b) => (
                      <button
                        key={b}
                        aria-pressed={mode === b}
                        onClick={() => {
                          if (b === 'Smart Heal' || b === 'Clone') setBrush((n) => Math.max(3, n));
                          setMode(b);
                          showBefore(false);
                        }}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="segments liquify-modes">
                    {(['Push', 'Blur'] as const).map((v) => (
                      <button
                        key={v}
                        aria-pressed={distort === v}
                        onClick={() => {
                          setDistort(v);
                          showBefore(false);
                        }}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                )}
                {clone && (
                  <div className="clone-controls">
                    <button
                      aria-pressed={!sample}
                      onClick={() => {
                        alignment.current = null;
                        pickSample(null);
                        showBefore(false);
                      }}
                    >
                      Pick source
                    </button>
                    <label>
                      <input type="checkbox" checked={heal} onChange={(e) => setHeal(e.target.checked)} />
                      Heal
                    </label>
                    <label title="Keep the same source offset across strokes">
                      <input
                        type="checkbox"
                        checked={aligned}
                        onChange={(e) => {
                          alignment.current = null;
                          if (marker.current) marker.current.style.transform = '';
                          setAligned(e.target.checked);
                        }}
                      />
                      Aligned
                    </label>
                    <small>
                      {sample
                        ? 'Paint to copy. Alt/Option-click to resample.'
                        : 'Tap the image to pick a source.'}
                    </small>
                  </div>
                )}
                {tool === 'Brush' && mode === 'Smart Heal' && (
                  <small className="heal-tip">
                    Paint over a flaw, then release to fill it from nearby detail.
                  </small>
                )}
                <label>
                  Size <b>{diameter} px</b>
                  <input
                    aria-label="Size"
                    type="range"
                    min={
                      clone || (mode === 'Smart Heal' && tool === 'Brush')
                        ? 3
                        : blurring
                          ? 4
                          : tool === 'Brush'
                            ? 1
                            : 8
                    }
                    max={tool === 'Brush' || blurring ? 240 : 360}
                    value={diameter}
                    onChange={(e) =>
                      (tool === 'Brush' ? setBrush : blurring ? setBlur : setRadius)(+e.target.value)
                    }
                  />
                </label>
                {(tool === 'Liquify' || clone) && (
                  <label>
                    {amountLabel} <b>{effect}%</b>
                    <input
                      aria-label={amountLabel}
                      type="range"
                      min={1}
                      max={100}
                      value={effect}
                      onChange={(e) =>
                        (clone ? setOpacity : blurring ? setBlurPower : power)(+e.target.value)
                      }
                    />
                  </label>
                )}
                {clone && (
                  <label>
                    Hardness <b>{hardness}%</b>
                    <input
                      type="range"
                      aria-label="Hardness"
                      min={0}
                      max={100}
                      value={hardness}
                      onChange={(e) => setHardness(+e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
          </div>
          <p>
            {before
              ? 'Choose After to continue retouching.'
              : hand
                ? 'Drag the image to pan.'
                : tool === 'Crop'
                  ? 'Drag the image to position it on white. Drag the outline to move the crop or the handles to resize it.'
                  : tool === 'Adjust'
                    ? 'Lift the curve to brighten tones or lower it to darken them.'
                    : blurring
                      ? 'Brush over an area to soften it. Use another stroke for more blur.'
                      : clone
                        ? heal
                          ? 'Blend the sampled texture with local color and light.'
                          : 'Copy the sampled pixels with a feathered edge.'
                        : tool === 'Brush'
                          ? mode === 'Smart Heal'
                            ? 'Use a slightly larger tip than the area you want to remove.'
                            : 'Paint with white to clean up small details.'
                          : 'Drag to gently push pixels in the direction of your stroke.'}
          </p>
          <div className="zoom">
            <small>View</small>
            <button
              className="flat"
              aria-label="Zoom out"
              disabled={zoom <= 1}
              onClick={() => zoomBy(zoom / 1.5)}
            >
              <Minus size={17} />
            </button>
            <button className="flat" title="Fit to view" onClick={() => zoomBy(1)}>
              {Math.round(zoom * 100)}%
            </button>
            <button
              className="flat"
              aria-label="Zoom in"
              disabled={zoom >= 8}
              onClick={() => zoomBy(zoom * 1.5)}
            >
              <Plus size={17} />
            </button>
            <i className="divider" />
            <button
              className="flat"
              title="Pan image"
              aria-label="Pan image"
              disabled={zoom <= 1}
              aria-pressed={hand}
              onClick={() => panning(!hand)}
            >
              <Hand size={18} />
            </button>
          </div>
        </aside>
      </div>
      {error && (
        <div className="edit-error">
          {error}
          {!loading && (
            <button onClick={exportWork}>
              <Download size={16} />
              Download my edit
            </button>
          )}
        </div>
      )}
      <footer>
        {discard ? (
          <>
            <strong>Discard edits?</strong>
            <button onClick={() => ask(false)}>Keep editing</button>
            <button className="yellow" onClick={close}>
              Discard
            </button>
          </>
        ) : (
          <>
            <div className="segments retouch-toggle" role="group" aria-label="Compare retouching">
              <button
                aria-pressed={before}
                disabled={loading || busy}
                title="Show the original artwork with the current crop"
                onClick={() => {
                  if (!gesture.current) {
                    setPreviewError(false);
                    showBefore(true);
                  }
                }}
              >
                Before
              </button>
              <button
                aria-pressed={!before}
                disabled={loading || busy}
                title="Show all edits"
                onClick={() => {
                  setPreviewError(false);
                  showBefore(false);
                }}
              >
                After
              </button>
            </div>
            <button onClick={dismiss} disabled={busy}>
              Cancel
            </button>
            <button onClick={commit} disabled={loading || busy || !dirty} className="yellow">
              <Check size={18} />
              {saving ? 'Saving…' : 'Save image'}
            </button>
          </>
        )}
      </footer>
    </Modal>
  );
}
