import { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, MessageSquare, Columns2, Download, RotateCcw, Check } from 'lucide-react';
import {
  fileKey,
  labels,
  tag,
  isCounted,
  traitOptions,
  traitFields,
  type Mon,
  type TraitCounts,
  type Note,
  type Tool,
} from './model';
import { prepareEditor } from './editor-images';
import { Art, download } from './media';
import { edit, flushName, post } from './sync';
import { Curate, Close, Select, icons, tools, Modal } from './ui';
import Editor from './editor';
import Compare from './compare/Compare';
import NameSuggestions from './name-suggestions';

export default function Details({
  m,
  gallery,
  counts,
  openMon,
  notes,
  close,
  back,
  next,
  conflict,
}: {
  m: Mon;
  gallery: Map<number, Mon>;
  counts: TraitCounts;
  openMon: (id: number) => void;
  notes: Note[];
  close: () => void;
  back?: () => void;
  next?: () => void;
  conflict: React.ReactNode;
}) {
  const [comparing, compare] = useState(false);
  const view = useRef<HTMLButtonElement>(null);
  const [editor, start] = useState<{ mon: Mon; tool: Tool; preview?: string } | null>(null);
  const fullKey = fileKey(m);
  // While assigning either slot, show the collection-wide frequency of the value.
  const editorCounts = {
    type: counts.type,
    type2: counts.type,
    material: counts.material,
    material2: counts.material,
  };
  useEffect(() => {
    if (!editor) prepareEditor(fullKey);
  }, [fullKey, editor]);
  function openEditor(tool: Tool) {
    start({ mon: m, tool, preview: view.current?.querySelector('img')?.currentSrc });
  }
  const [body, setBody] = useState(''),
    [author, setAuthor] = useState(localStorage.getItem('mon-author') || '');
  const [error, setError] = useState(''),
    [working, set] = useState(false),
    [confirm, ask] = useState(false);
  async function act(fn: () => Promise<unknown>) {
    setError('');
    set(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      set(false);
    }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editor || comparing || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === 'ArrowLeft') back?.();
      if (e.key === 'ArrowRight') next?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [back, next, editor, comparing]);
  return (
    <Modal title={'Edit ' + tag(m.id)} close={close} variant="drawer">
      <div className="bar">
        <div className="row">
          <h2 className="mono">{tag(m.id)}</h2>
          <Curate m={m} />
        </div>
        <div className="row">
          <button className="flat" aria-label="Previous mon" disabled={!back} onClick={back}>
            <ChevronLeft />
          </button>
          <button className="flat" aria-label="Next mon" disabled={!next} onClick={next}>
            <ChevronRight />
          </button>
          <i className="divider" />
          <Close onClick={close} />
        </div>
      </div>
      <div className="scroll">
        {conflict}
        <div className="largeart">
          <button className="view" ref={view} title="Edit crop" onClick={() => openEditor('Crop')}>
            <Art key={fullKey} mon={m} detail />
          </button>
          <button
            className="flat dl"
            disabled={working}
            title="Download PNG"
            aria-label="Download PNG"
            onClick={() => act(() => download(m))}
          >
            <Download size={19} />
          </button>
          {m.edit && (
            <button className="flat restore" title="Restore original image" onClick={() => ask(true)}>
              <RotateCcw size={17} />
              Restore
            </button>
          )}
        </div>
        {confirm && (
          <div className="alert">
            Restore the original image and remove all crop and retouch edits?
            <div className="row">
              <button onClick={() => ask(false)}>Cancel</button>
              <button
                className="yellow"
                disabled={working}
                onClick={() =>
                  act(async () => {
                    await post({ id: m.id, key: 'edit', prev: m.edit, value: '' });
                    ask(false);
                  })
                }
              >
                Restore
              </button>
            </div>
          </div>
        )}
        {!!m.disabled && <div className="disabled-info">Disabled · Excluded from Download all</div>}
        <div className="tools">
          {tools.map((t) => {
            const Icon = icons[t];
            return (
              <button key={t} onClick={() => openEditor(t)}>
                <Icon size={17} />
                {t}
              </button>
            );
          })}
        </div>
        {error && <p className="error">{error}</p>}
        <div className="data">
          <label className="field wide">
            Name
            <input
              placeholder="Enter a name"
              maxLength={100}
              value={m.name}
              onChange={(e) => edit(m, 'name', e.target.value)}
              onBlur={() => flushName(m)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
          </label>
          <NameSuggestions mon={m} />
          {!m.landscape &&
            traitFields.map((f) => (
              <Select
                key={f}
                counts={isCounted(f) ? editorCounts[f] : undefined}
                scope={
                  isCounted(f) ? 'Enabled Mons in the whole collection, counting either slot' : undefined
                }
                title={labels[f]}
                value={m[f] || ''}
                options={traitOptions(m, f)}
                prompt={f === 'type2' || f === 'material2' ? 'None' : 'Select…'}
                onChange={(v) => edit(m, f, v)}
              />
            ))}
          <div className="piece-flags wide">
            {!m.landscape && (
              <label>
                <input
                  type="checkbox"
                  checked={!!m.background}
                  onChange={(e) => edit(m, 'background', Number(e.target.checked))}
                />
                Background
              </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={!!m.landscape}
                onChange={(e) => edit(m, 'landscape', Number(e.target.checked))}
              />
              Landscape
            </label>
          </div>
        </div>
        <div className="notes">
          <h3>
            <MessageSquare size={18} /> Notes {notes.length > 0 && '(' + notes.length + ')'}
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!body.trim() || working) return;
              void act(async () => {
                await post({ id: m.id, key: 'note', value: body, by: author });
                setBody('');
              });
            }}
          >
            <textarea
              aria-label="Add a note"
              placeholder="Add a note…"
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
              }}
            />
            <div className="row">
              <input
                aria-label="Your display name"
                maxLength={40}
                placeholder="Your name"
                value={author}
                onChange={(e) => {
                  setAuthor(e.target.value);
                  localStorage.setItem('mon-author', e.target.value);
                }}
              />
              <button type="submit" disabled={working || !body.trim()} className="lilac">
                <Check size={16} />
                Post note
              </button>
            </div>
          </form>
          {notes.map((n) => (
            <article key={n.id}>
              <strong>{n.author}</strong>
              <small>
                {new Date(n.created).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </small>
              <p>{n.body}</p>
            </article>
          ))}
        </div>
        <small className="filename">{m.file}</small>
      </div>
      <div className="compare-footer">
        <button className="fill" onClick={() => compare(true)} aria-haspopup="dialog">
          <Columns2 size={18} /> Compare
        </button>
      </div>
      {comparing && <Compare m={m} gallery={gallery} openMon={openMon} close={() => compare(false)} />}
      {editor && (
        <Editor mon={editor.mon} initial={editor.tool} preview={editor.preview} close={() => start(null)} />
      )}
    </Modal>
  );
}
