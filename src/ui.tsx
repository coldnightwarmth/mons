import { useRef, useLayoutEffect, useState, type ReactNode } from 'react';
import {
  Star,
  Check,
  Copy,
  ChevronDown,
  X,
  Crop,
  Brush,
  Waves,
  SlidersHorizontal,
  Link2,
  LogOut,
  Upload,
} from 'lucide-react';
import { inviteUrl, leave, edit } from './sync';
import { tag, traitValues, type Counts, type Tool, type Mon } from './model';
import { upload } from './media';

export const icons = { Crop, Brush, Liquify: Waves, Adjust: SlidersHorizontal };
export const tools = Object.keys(icons) as Tool[];
export function Brand() {
  return (
    <div className="brand">
      <img src="./gan-rock.webp" alt="GAN rock" />
      <h1>Super Metal Mons!!!</h1>
      <span>(GEN 3)</span>
    </div>
  );
}
const typeIcons = new Map([
  ['Angel', 'angel'],
  ['Demon', 'demon'],
  ['Drainer', 'drainer'],
  ['Mystic', 'mystic'],
  ['Spirit', 'spirit'],
  ['[SECRET RARE]', 'supermana'],
]);

export function TileCaption({ m }: { m: Mon }) {
  const types = traitValues(m, 'type').filter((type) => typeIcons.has(type));
  if (!types.length && !m.name) return null;
  return (
    <span className="tile-caption">
      {types.map((type) => (
        <img
          key={type}
          className="type-icon"
          src={'./icons/' + typeIcons.get(type) + '.png'}
          alt={type}
          title={type}
          draggable={false}
        />
      ))}
      {m.name && <span className="name">{m.name}</span>}
    </span>
  );
}

export function Curate({ m }: { m: Mon }) {
  const label = (m.disabled ? 'Enable ' : 'Disable ') + tag(m.id);
  return (
    <span className="curate">
      <Favorite m={m} />
      <button
        className="flat bomb"
        aria-label={label}
        aria-pressed={!!m.disabled}
        title={label + (m.disabled ? ' · Include in Download all' : ' · Exclude from Download all')}
        onClick={() => edit(m, 'disabled', m.disabled ? 0 : 1)}
      >
        <img src="./bomb.png" width="24" height="24" alt="" draggable={false} />
      </button>
    </span>
  );
}
function Favorite({ m }: { m: Mon }) {
  const title = (m.starred ? 'Unstar ' : 'Star ') + tag(m.id);
  return (
    <button
      className="flat star"
      title={title}
      aria-label={title}
      aria-pressed={!!m.starred}
      onClick={() => edit(m, 'starred', m.starred ? 0 : 1)}
    >
      <Star fill={m.starred ? '#ffdf4f' : 'white'} />
    </button>
  );
}
export function Select({
  title,
  value,
  options,
  prompt,
  onChange,
  empty,
  counts,
  promptCount,
  scope,
}: {
  title: string;
  value: string;
  options: string[];
  prompt: string;
  onChange: (v: string) => void;
  empty?: string;
  counts: Counts;
  promptCount: number;
  scope?: string;
}) {
  const unassigned = !!empty && value === '-';
  const label = !value ? prompt : unassigned ? empty : value;
  const count = !value ? promptCount : unassigned ? counts.unassigned : (counts.values.get(value) ?? 0);
  return (
    <label className="field">
      {title}
      <span className="select">
        <select
          value={value}
          title={scope}
          className={value ? '' : 'placeholder'}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">
            {prompt} ({promptCount})
          </option>
          {empty && (
            <option value="-">
              {empty} ({counts.unassigned})
            </option>
          )}
          {options.map((v) => (
            <option key={v} value={v}>
              {v} ({counts.values.get(v) ?? 0})
            </option>
          ))}
        </select>
        <span className={'selected-trait' + (!value ? ' placeholder' : '')} aria-hidden="true">
          <span>{label}</span>
          <span>({count})</span>
        </span>
        <ChevronDown size={17} />
      </span>
    </label>
  );
}
export function Modal({
  title,
  children,
  close,
  variant = '',
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  variant?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      el.close();
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={variant}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-in">{children}</div>
    </dialog>
  );
}
export const Close = ({ onClick }: { onClick: () => void }) => (
  <button className="flat" title="Close" aria-label="Close" onClick={onClick}>
    <X />
  </button>
);
export function Share({ close }: { close: () => void }) {
  const [copied, set] = useState(false);
  const el = useRef<HTMLInputElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      set(true);
    } catch {
      el.current?.focus();
      el.current?.select();
    }
  }
  return (
    <Modal title="Share gallery" close={close}>
      <div className="bar">
        <h2>
          <Link2 />
          Share gallery
        </h2>
        <Close onClick={close} />
      </div>
      <div className="dialog-body">
        <p>Anyone with this private link can view and edit all Mons. Share it only with people you trust.</p>
        <input
          aria-label="Private invite link"
          ref={el}
          value={inviteUrl}
          readOnly
          onFocus={(e) => e.target.select()}
        />
        <button className="yellow fill" onClick={copy}>
          {copied ? (
            <>
              <Check />
              Link copied
            </>
          ) : (
            <>
              <Copy />
              Copy invite link
            </>
          )}
        </button>
        <button className="linkbtn" onClick={leave}>
          <LogOut size={16} />
          Leave this gallery
        </button>
      </div>
    </Modal>
  );
}
export function Add({ close, created }: { close: () => void; created: (id: number) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(''),
    [drag, setDrag] = useState(false),
    [err, setErr] = useState('');
  const dismiss = () => {
    if (!busy) close();
  };
  async function add(files: FileList | null) {
    if (!files?.length || busy) return;
    setDrag(false);
    setErr('');
    const all = Array.from(files),
      fails = [];
    let last = 0;
    for (const [index, file] of all.entries()) {
      setBusy('Adding ' + (index + 1) + ' of ' + all.length + '…');
      try {
        last = (await upload(file))!.id;
      } catch (error) {
        fails.push(file.name + ' — ' + (error as Error).message);
      }
    }
    setBusy('');
    if (picker.current) picker.current.value = '';
    if (fails.length) setErr(fails.join('\n'));
    else created(all.length === 1 ? last : 0);
  }
  return (
    <Modal title="Add mons" close={dismiss}>
      <div className="bar">
        <h2>Add mons</h2>
        {!busy && <Close onClick={dismiss} />}
      </div>
      <div className="dialog-body">
        <input
          ref={picker}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          multiple
          onChange={(e) => add(e.target.files)}
        />
        <button
          disabled={!!busy}
          className={'dropzone ' + (drag ? 'over' : '')}
          onDrop={(e) => {
            e.preventDefault();
            void add(e.dataTransfer.files);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onClick={() => picker.current?.click()}
        >
          {busy ? (
            <>
              <span className="spinner" />
              {busy}
            </>
          ) : (
            <>
              <Upload size={30} />
              <strong>Choose images or drop them here</strong>
              <small>PNG, JPG or WebP · up to 20 MB each</small>
            </>
          )}
        </button>
        {err && <p className="error">{err}</p>}
        <small>Added images will be visible to everyone with the private link.</small>
      </div>
    </Modal>
  );
}
