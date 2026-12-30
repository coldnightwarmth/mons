import { useEffect, useState, useRef, type PointerEvent as PE } from 'react';
import { Undo2, Redo2, Hand, Check, Minus, Plus, RotateCcw, Download } from 'lucide-react';
import { fileKey, tag, placement, type Mon, type Tool, type Box } from './model';
import { artwork, post } from './sync';
import { blobOf, cropped } from './media';
import { tools, icons, Close, Modal } from './ui';
import { clamp, paint, push, cropChange, cropRange, uniformCrop, type Point } from './painting';
import './editor.css';

type Snapshot = { pixels: ImageData; crop: Box };
type Gesture = {
  id: number;
  action: string;
  last: Point;
  start: Point;
  box: Box;
  pan: Point;
  snapshot?: Snapshot;
};
const center = { x: 0, y: 0 };
export default function Editor({ mon, initial, close }: { mon: Mon; initial: Tool; close: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null),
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
  const [soft, setSoft] = useState(false),
    [brush, setBrush] = useState(36),
    [radius, setRadius] = useState(110),
    [strength, power] = useState(58);
  const [square, lock] = useState(true),
    [zoom, magnify] = useState(1),
    [pan, shift] = useState(center),
    [hand, panning] = useState(false);
  const [size, measure] = useState({ w: 1, h: 1 }),
    [crop, box] = useState<Box>({ x: 0, y: 0, w: 1, h: 1 });
  const [room, resize] = useState({ w: 1, h: 1 });
  const [history, update] = useState([0, 0]);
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
  const diameter = tool === 'Brush' ? brush : radius;
  const scale = Math.max(0.001, Math.min((room.w - 40) / size.w, (room.h - 40) / size.h)) * zoom;
  const context = () => canvas.current!.getContext('2d', { willReadFrequently: true })!;
  useEffect(() => {
    const obs = new ResizeObserver(([e]) => {
      resize({ w: e.contentRect.width, h: e.contentRect.height });
    });
    obs.observe(stage.current!);
    let active = true;
    artwork(fileKey(mon))
      .then((blob) => createImageBitmap(blob))
      .then((img) => {
        if (!active) {
          img.close();
          return;
        }
        const c = canvas.current!;
        c.width = img.width;
        c.height = img.height;
        context().drawImage(img, 0, 0);
        img.close();
        const b = mon.crop ? JSON.parse(mon.crop) : { x: 0, y: 0, w: c.width, h: c.height };
        measure({ w: c.width, h: c.height });
        box(b);
        lock(b.w === b.h);
        load(false);
      })
      .catch(() => {
        if (active) setError('Could not open the full image. Close the editor and try again.');
      });
    return () => {
      active = false;
      obs.disconnect();
    };
  }, [mon]);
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
    if (saving || gesture.current) return;
    const stack = forward ? redo.current : undo.current,
      other = forward ? undo.current : redo.current;
    const s = stack.pop();
    if (!s) return;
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
    if (loading || saving || gesture.current || e.button !== 0) return;
    const p = point(e);
    const action = hand
      ? 'pan'
      : tool === 'Crop'
        ? (e.target as HTMLElement).dataset.handle || (e.shiftKey && !fullFrame ? 'move' : 'position')
        : tool;
    if (action === 'Brush' || action === 'Liquify') {
      const r = canvas.current!.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    }
    gesture.current = {
      id: e.pointerId,
      action,
      start: { x: e.clientX, y: e.clientY },
      last: p,
      box: crop,
      pan,
      snapshot: action === 'Brush' ? snapshot() : undefined,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (action === 'Brush') paint(context(), p, p, diameter / 2, soft);
    move(e);
  }
  function move(e: PE<HTMLDivElement>) {
    if (loading || saving) return;
    const p = point(e),
      g = gesture.current;
    if (cursor.current) {
      cursor.current.style.display = 'block';
      const rect = e.currentTarget.getBoundingClientRect();
      cursor.current.style.left = e.clientX - rect.left + 'px';
      cursor.current.style.top = e.clientY - rect.top + 'px';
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
    if (g.action === 'Brush') {
      if (p.x !== g.last.x || p.y !== g.last.y) paint(context(), g.last, p, diameter / 2, soft);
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
  function end(e: PE<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    if (g.snapshot) record(g.snapshot);
    gesture.current = null;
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
    if (!saving) {
      if (dirty) ask(true);
      else close();
    }
  }
  async function commit() {
    save(true);
    setError('');
    try {
      const c = canvas.current!,
        form = new FormData();
      form.set('mode', 'edit');
      form.set('id', String(mon.id));
      form.set('prev', mon.edit);
      form.set('crop', JSON.stringify(crop));
      form.set('file', await blobOf(c), 'edit.png');
      form.set('thumb', await blobOf(cropped(c, crop, 560), 'image/webp'), 'thumb.webp');
      await post(form);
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
            disabled={!history[0] || saving}
            onClick={() => step()}
          >
            <Undo2 size={20} />
          </button>
          <button
            className="flat"
            title="Redo"
            aria-label="Redo"
            disabled={!history[1] || saving}
            onClick={() => step(true)}
          >
            <Redo2 size={20} />
          </button>
          <i className="divider" />
          <Close onClick={dismiss} />
        </div>
      </div>
      <div className="edit-main">
        <div className="canvas-area" ref={stage}>
          {loading && !error && <span className="spinner" />}
          <div
            className={'paper ' + (hand ? 'panning' : tool === 'Crop' ? 'cut' : 'painting')}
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
              <canvas
                aria-label="Image canvas"
                ref={canvas}
                style={{
                  position: 'absolute',
                  width: pos.width * scale,
                  height: pos.height * scale,
                  top: pos.y * scale,
                  left: pos.x * scale,
                }}
              />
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
            {tool !== 'Crop' && !hand && (
              <div
                className="brush-ring"
                ref={cursor}
                style={{ width: diameter * scale * pos.factor, height: diameter * scale * pos.factor }}
              />
            )}
          </div>
        </div>
        <aside>
          <div className="tools">
            {tools.map((t) => {
              const Icon = icons[t];
              return (
                <button
                  onClick={() => {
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
                  <button aria-pressed={!square} onClick={() => lock(false)}>
                    Free
                  </button>
                </div>
                <label className="scale-control trim-control">
                  Uniform crop <b>{range.value}%</b>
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
                  <small>
                    {crop.w} × {crop.h} px
                  </small>
                  <button
                    className="linkbtn"
                    title="Reset crop"
                    disabled={loading || saving}
                    onClick={() => {
                      record(snapshot());
                      box({ x: 0, y: 0, ...size });
                      lock(size.w === size.h);
                      zoomBy(1);
                    }}
                  >
                    <RotateCcw size={15} />
                    Reset crop
                  </button>
                </div>
              </>
            ) : (
              <>
                {tool === 'Brush' && (
                  <div className="segments">
                    <button aria-pressed={!soft} onClick={() => setSoft(false)}>
                      Solid
                    </button>
                    <button aria-pressed={soft} onClick={() => setSoft(true)}>
                      Soft
                    </button>
                  </div>
                )}
                <label>
                  Size <b>{diameter} px</b>
                  <input
                    aria-label="Size"
                    type="range"
                    min={tool === 'Brush' ? 1 : 8}
                    max={tool === 'Brush' ? 240 : 360}
                    value={diameter}
                    onChange={(e) => (tool === 'Brush' ? setBrush : setRadius)(+e.target.value)}
                  />
                </label>
                {tool === 'Liquify' && (
                  <label>
                    Strength <b>{strength}%</b>
                    <input
                      aria-label="Strength"
                      type="range"
                      min={1}
                      max={100}
                      value={strength}
                      onChange={(e) => power(+e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
          </div>
          <p>
            {hand
              ? 'Drag the image to pan.'
              : tool === 'Crop'
                ? 'Drag the image to position it on white. Drag the outline to move the crop or the handles to resize it.'
                : tool === 'Brush'
                  ? 'Paint with white to clean up small details.'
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
            <button onClick={dismiss} disabled={saving}>
              Cancel
            </button>
            <button onClick={commit} disabled={loading || saving || !dirty} className="yellow">
              <Check size={18} />
              {saving ? 'Saving…' : 'Save image'}
            </button>
          </>
        )}
      </footer>
    </Modal>
  );
}
