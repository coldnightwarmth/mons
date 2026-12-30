import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { ChevronDown, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { curveTable, pointLimit, straight, type Curve } from './tone';
import { clamp } from './painting';

// CSS on the source canvas previews the same table used for PNGs and
// thumbnails, including while painting. The stored pixels stay editable.
export function CurveFilter({ id, points }: { id: string; points: Curve }) {
  const values = useMemo(() => Array.from(curveTable(points), (n) => n / 255).join(' '), [points]);
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }}>
      <defs>
        <filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          <feComponentTransfer>
            <feFuncR type="table" tableValues={values} />
            <feFuncG type="table" tableValues={values} />
            <feFuncB type="table" tableValues={values} />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}

function histogram(source: HTMLCanvasElement) {
  const sample = document.createElement('canvas');
  sample.width = sample.height = 256;
  const ctx = sample.getContext('2d')!;
  ctx.drawImage(source, 0, 0, 256, 256);
  const data = ctx.getImageData(0, 0, 256, 256).data;
  const bins = new Float32Array(128);
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) bins[data[i + c] >> 1] += data[i + 3] / 255;
  }
  // The white field can account for most of the picture. Log scaling keeps
  // midtones readable without hiding a spike at either end.
  const height = 220 / Math.log1p(Math.max(1, ...bins));
  return Array.from(bins, (n, i) => 'M' + 2 * i + ' 255v-' + height * Math.log1p(n) + 'h2V255Z').join('');
}

type Props = {
  source: RefObject<HTMLCanvasElement | null>;
  points?: Curve;
  disabled: boolean;
  onChange: (points?: Curve) => void;
  end: () => void;
};

export function Curves({ source, points = straight, disabled, onChange, end }: Props) {
  const [open, toggle] = useState(() => window.matchMedia('(min-width:736px)').matches);
  const [index, select] = useState(-1);
  const [bins, setBins] = useState('');
  const plot = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; index: number; dx: number; dy: number } | null>(null);
  const active = points[index];
  const last = points.length - 1;
  const table = useMemo(() => curveTable(points), [points]);
  const modified = points !== straight;
  useEffect(() => {
    if (open && !disabled && source.current) setBins(histogram(source.current));
  }, [source, open, disabled]);
  function update(next: Curve) {
    onChange(next.length === 2 && next[0][1] === 0 && next[1][1] === 255 ? undefined : next);
  }
  function move(i: number, x: number, y: number) {
    if (!points[i]) return;
    const next = points.slice();
    const input =
      i === 0 || i === last ? points[i][0] : clamp(Math.round(x), points[i - 1][0] + 1, points[i + 1][0] - 1);
    const output = clamp(Math.round(y), 0, 255);
    if (points[i][0] === input && points[i][1] === output) return;
    next[i] = [input, output];
    update(next);
  }
  function insert(x: number, y: number) {
    const next = points.slice();
    const index = next.findIndex(([input]) => input > x);
    next.splice(index, 0, [x, y]);
    update(next);
    select(index);
    return index;
  }
  function add() {
    const spans = points.slice(1).map(([x], i) => x - points[i][0]);
    const gap = Math.max(...spans);
    const x = points[spans.indexOf(gap)][0] + Math.round(gap / 2);
    end();
    const i = insert(x, table[x]);
    end();
    requestAnimationFrame(() => plot.current?.querySelectorAll('button')[i]?.focus());
  }
  function remove(i: number) {
    if (i <= 0 || i >= last) return;
    end();
    update(points.filter((_, n) => n !== i));
    select(-1);
    end();
  }
  function coords(e: PointerEvent<HTMLDivElement>) {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - left) * 255) / width,
      y: 255 - ((e.clientY - top) * 255) / height,
      width,
      height,
    };
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (disabled || e.button !== 0 || drag.current) return;
    e.preventDefault();
    end();
    const { x, y, width, height } = coords(e);
    let closest = e.pointerType === 'touch' ? 19 : 10;
    let i = -1;
    points.forEach(([u, v], n) => {
      const distance = Math.hypot(((x - u) * width) / 255, ((y - v) * height) / 255);
      if (distance <= closest) {
        closest = distance;
        i = n;
      }
    });
    let dx = 0,
      dy = 0;
    if (i < 0) {
      if (points.length >= pointLimit) return;
      const input = clamp(Math.round(x), 1, 254);
      i = points.findIndex(([u]) => u === input);
      if (i < 0) i = insert(input, clamp(Math.round(y), 0, 255));
      else move(i, x, y);
    } else {
      dx = points[i][0] - x;
      dy = points[i][1] - y;
    }
    select(i);
    drag.current = { id: e.pointerId, index: i, dx, dy };
    e.currentTarget.setPointerCapture(e.pointerId);
    requestAnimationFrame(() => plot.current?.querySelectorAll('button')[i]?.focus({ preventScroll: true }));
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    end();
  }
  function key(e: KeyboardEvent, i: number) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const [x, y] = points[i],
      step = e.shiftKey ? 10 : 1;
    switch (e.key) {
      case 'ArrowUp':
        move(i, x, y + step);
        break;
      case 'ArrowDown':
        move(i, x, y - step);
        break;
      case 'ArrowLeft':
        move(i, x - step, y);
        break;
      case 'ArrowRight':
        move(i, x + step, y);
        break;
      case 'Delete':
      case 'Backspace':
        remove(i);
        break;
      default:
        return;
    }
    e.preventDefault();
  }
  return (
    <section className="curves" aria-label="RGB tone curve" data-expanded={open}>
      <div className="curve-tools">
        <button className="flat curve-title" aria-expanded={open} onClick={() => toggle(!open)}>
          <ChevronDown size={16} /> Curves {modified && <span aria-hidden="true" />}
        </button>
        {open && (
          <>
            <button
              className="flat"
              aria-label="Add curve point"
              title="Add curve point"
              disabled={disabled || points.length >= pointLimit}
              onClick={add}
            >
              <Plus size={16} />
            </button>
            <button
              className="flat"
              aria-label="Remove curve point"
              title="Remove selected point"
              disabled={disabled || index <= 0 || index >= last}
              onClick={() => remove(index)}
            >
              <Trash2 size={15} />
            </button>
            <button
              className="flat"
              aria-label="Reset curve"
              title="Reset curve"
              disabled={disabled || !modified}
              onClick={() => {
                end();
                select(-1);
                onChange(undefined);
                end();
              }}
            >
              <RotateCcw size={15} />
            </button>
          </>
        )}
      </div>
      {open && (
        <>
          <div
            className="curve-plot"
            ref={plot}
            onPointerDown={down}
            onPointerMove={(e) => {
              const g = drag.current;
              if (!g || g.id !== e.pointerId) return;
              const { x, y } = coords(e);
              move(g.index, x + g.dx, y + g.dy);
            }}
            onPointerUp={finish}
            onPointerCancel={finish}
            onLostPointerCapture={finish}
          >
            <svg viewBox="0 0 255 255" preserveAspectRatio="none" aria-hidden="true">
              <path d={bins} fill="#d8d7dd" />
              <path d="M0 64H255M0 128H255M0 191H255M64 0V255M128 0V255M191 0V255" stroke="#201c3225" />
              <path d="M0 255L255 0" stroke="#797581" strokeDasharray="4 4" />
              <polyline
                points={Array.from(table, (v, x) => x + ',' + (255 - v)).join(' ')}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </svg>
            {points.map(([x, y], i) => (
              <button
                key={i}
                className="curve-point flat"
                disabled={disabled}
                style={{ left: x / 2.55 + '%', top: (255 - y) / 2.55 + '%' }}
                aria-pressed={index === i}
                aria-label={'Point ' + (i + 1) + ', input ' + x + ', output ' + y}
                title="Move with arrow keys. Shift moves 10 levels."
                onFocus={() => select(i)}
                onClick={() => select(i)}
                onKeyDown={(e) => key(e, i)}
                onKeyUp={end}
                onBlur={() => {
                  if (!drag.current) end();
                }}
              />
            ))}
          </div>
          <div className="curve-readout">
            {active ? (
              <>
                <span>
                  Input <b>{active[0]}</b>
                </span>
                <span>
                  Output <b>{active[1]}</b>
                </span>
              </>
            ) : points.length === pointLimit ? (
              'Select a point to move or remove it.'
            ) : (
              'Tap or drag to add a point.'
            )}
          </div>
        </>
      )}
    </section>
  );
}
