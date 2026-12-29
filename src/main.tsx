import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import {
  Search,
  Star,
  SlidersHorizontal,
  ChevronDown,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  LayoutGrid,
  List,
  Link2,
  Plus,
  X,
  Check,
  LockKeyhole,
  MessageSquare,
} from 'lucide-react';
import { Brand, Share, Add, Favorite, Select } from './ui';
import { Art } from './media';
import Details from './details';
import DownloadAll from './download-all';
import { traits, fields, labels, tag, type Trait, type Mon } from './model';
import { hasInvite, inviteKey, useGallery } from './sync';
import './style.css';

type Sort = 'id' | 'name' | Trait | 'rev';
const options: Sort[] = ['id', 'name', ...fields, 'rev'];
const defaults = { type: '', material: '', personality: '', brilliance: '', name: '', image: '' };
function Locked({ invalid = false }) {
  const [value, set] = useState(''),
    [err, error] = useState(invalid);
  return (
    <main className="gate">
      <div>
        <Brand />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const key = inviteKey(value);
            if (key) {
              sessionStorage.setItem('mons-invite', key);
              location.reload();
            } else error(true);
          }}
        >
          <h2>
            <LockKeyhole />
            Private gallery
          </h2>
          <p>Open your invite link or paste it below to view and edit the collection.</p>
          <input
            type="password"
            required
            placeholder="Private invite link"
            aria-label="Private invite link"
            value={value}
            onChange={(e) => {
              set(e.target.value);
              error(false);
            }}
          />
          {err && <small className="error">That invite is invalid. Check the link and try again.</small>}
          <button className="yellow fill">Open gallery</button>
        </form>
      </div>
    </main>
  );
}

function Gallery() {
  const { list, state, status, conflict, notes } = useGallery();
  const [query, search] = useState(''),
    [filters, filter] = useState(defaults),
    [stars, star] = useState(false);
  const [sort, order] = useState<Sort>('id'),
    [desc, reverse] = useState(false);
  const [view, changeView] = useState(localStorage.getItem('mons-view') || 'grid');
  const [open, popup] = useState(''),
    [selected, pick] = useState<number | null>(null);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('.popup-host')) popup('');
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') popup('');
    };
    if (open === 'sort' || open === 'filter') {
      window.addEventListener('pointerdown', outside);
      window.addEventListener('keydown', escape);
      return () => {
        window.removeEventListener('pointerdown', outside);
        window.removeEventListener('keydown', escape);
      };
    }
  }, [open]);
  if (state === 'denied') return <Locked invalid />;
  const entries = Object.entries(filters).filter(([, v]) => v);
  const q = query.trim().toLowerCase();
  const all = Array.from(list.values());
  const visible = all
    .filter(
      (m) =>
        (!stars || m.starred) &&
        (!q ||
          [m.name, tag(m.id), m.file, ...fields.map((f) => m[f])].some((s) =>
            s.toLowerCase().includes(q),
          )) &&
        fields.every((f) => !filters[f] || (filters[f] === '-' ? !m[f] : filters[f] === m[f])) &&
        (!filters.name || (filters.name === 'Named') === !!m.name.trim()) &&
        (!filters.image || (filters.image === 'Edited') === !!m.edit),
    )
    .sort((a, b) => {
      const x = a[sort],
        y = b[sort];
      if (!x !== !y) return !x ? 1 : -1;
      const d =
        typeof x === 'number'
          ? x - Number(y)
          : sort === 'brilliance'
            ? traits.brilliance.indexOf(x) - traits.brilliance.indexOf(String(y))
            : x.localeCompare(String(y), undefined, { numeric: true });
      return (desc ? -d : d) || a.id - b.id;
    });
  const idx = visible.findIndex((m) => m.id === selected),
    active = selected ? list.get(selected) : undefined;
  const reset = () => {
    filter(defaults);
    star(false);
    search('');
  };
  const toggle = (v: string) => popup(v === open ? '' : v);
  const choose = (v: string) => {
    localStorage.setItem('mons-view', v);
    changeView(v);
  };
  const issue = conflict && (
    <div className="alert">
      <div>
        {conflict.text} Shared value: {String(conflict.current || 'Unassigned')}
      </div>
      <div className="row">
        <button onClick={conflict.cancel}>Use shared</button>
        <button className="yellow" onClick={conflict.retry}>
          Retry mine
        </button>
      </div>
    </div>
  );
  const noted = new Set(notes.map((n) => n.mon));
  return (
    <>
      <header>
        <div className="wrap top">
          <Brand />
          <div className="actions">
            <span className={'sync ' + (status === 'Synced' ? 'online' : '')} title={status}>
              <i />
              <span>{status}</span>
            </span>
            <button onClick={() => popup('share')} aria-label="Share gallery" title="Share gallery">
              <Link2 size={19} />
              <span>Share</span>
            </button>
            <DownloadAll
              enabled={state === 'connected' && status !== 'Saving…' && !conflict && all.length > 0}
            />
            <button className="yellow" onClick={() => popup('add')} aria-label="Add mons">
              <Plus size={21} strokeWidth={2.6} />
              <span>Add mons</span>
            </button>
          </div>
        </div>
      </header>
      <main className="wrap gallery">
        <div className="toolbar">
          <label className="search">
            <Search size={19} />
            <input
              placeholder="Search mons…"
              aria-label="Search mons"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <button aria-label="Clear search" className="flat" onClick={() => search('')}>
                <X size={17} />
              </button>
            )}
          </label>
          <div className="popup-host filter">
            <button
              className={entries.length || open === 'filter' ? 'lilac' : ''}
              aria-expanded={open === 'filter'}
              onClick={() => toggle('filter')}
            >
              <SlidersHorizontal size={18} />
              Filters{entries.length > 0 && <b>{entries.length}</b>}
            </button>
            {open === 'filter' && (
              <section className="popup filters">
                <div className="row">
                  <h3>Filters</h3>
                  <button
                    className="linkbtn"
                    onClick={() => {
                      filter(defaults);
                      star(false);
                    }}
                  >
                    Reset
                  </button>
                </div>
                <div className="data">
                  {fields.map((f) => (
                    <Select
                      key={f}
                      title={labels[f]}
                      value={filters[f]}
                      prompt="All"
                      empty="Unassigned"
                      options={traits[f]}
                      onChange={(v) => filter({ ...filters, [f]: v })}
                    />
                  ))}
                  <Select
                    title="Name"
                    value={filters.name}
                    prompt="All"
                    options={['Named', 'Unnamed']}
                    onChange={(v) => filter({ ...filters, name: v })}
                  />
                  <Select
                    title="Image"
                    value={filters.image}
                    prompt="All"
                    options={['Original', 'Edited']}
                    onChange={(v) => filter({ ...filters, image: v })}
                  />
                </div>
                <button className="yellow fill" onClick={() => popup('')}>
                  Show {visible.length} {visible.length === 1 ? 'mon' : 'mons'}
                </button>
              </section>
            )}
          </div>
          <button
            aria-pressed={stars}
            onClick={() => star(!stars)}
            title="Starred only"
            aria-label="Starred only"
            className={'starfilter ' + (stars ? 'yellow' : '')}
          >
            <Star size={18} fill={stars ? 'currentColor' : 'none'} />
            <span>Starred</span>
          </button>
          <span className="count">
            {state === 'loading' ? '…' : visible.length + (visible.length === 1 ? ' mon' : ' mons')}
          </span>
          <div className="popup-host sort">
            <button
              aria-expanded={open === 'sort'}
              aria-label={'Sort by ' + labels[sort]}
              className={open === 'sort' ? 'lilac' : ''}
              onClick={() => toggle('sort')}
            >
              {desc ? <ArrowDownWideNarrow size={18} /> : <ArrowUpNarrowWide size={18} />}
              <span>{labels[sort]}</span>
              <ChevronDown size={16} />
            </button>
            {open === 'sort' && (
              <section className="popup sorts">
                <h3>Sort by</h3>
                {options.map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      order(s);
                      reverse(s === 'rev');
                      popup('');
                    }}
                  >
                    {labels[s]}
                    {sort === s && <Check size={16} />}
                  </button>
                ))}
                <hr />
                {['Ascending', 'Descending'].map((v, i) => (
                  <button
                    key={v}
                    onClick={() => {
                      reverse(!!i);
                      popup('');
                    }}
                  >
                    {v}
                    {desc === !!i && <Check size={16} />}
                  </button>
                ))}
              </section>
            )}
          </div>
          <div className="segments">
            <button
              title="Grid view"
              aria-label="Grid view"
              aria-pressed={view === 'grid'}
              onClick={() => choose('grid')}
            >
              <LayoutGrid size={19} fill="currentColor" />
            </button>
            <button
              title="List view"
              aria-label="List view"
              aria-pressed={view === 'list'}
              onClick={() => choose('list')}
            >
              <List size={21} />
            </button>
          </div>
        </div>
        {entries.length > 0 && (
          <div className="chips">
            {entries.map(([k, v]) => (
              <button key={k} onClick={() => filter({ ...filters, [k]: '' })}>
                {labels[k as Trait] || 'Image'} · {v === '-' ? 'Unassigned' : v}
                <X size={15} />
              </button>
            ))}
            <button className="linkbtn" onClick={() => filter(defaults)}>
              Clear filters
            </button>
          </div>
        )}
        {!active && issue}
        {visible.length === 0 ? (
          <div className="empty">
            {state === 'loading' ? (
              <span className="spinner" />
            ) : state === 'offline' ? (
              <>
                <h2>Connection lost</h2>
                <button onClick={() => location.reload()}>Retry</button>
              </>
            ) : (
              <>
                <h2>No matching mons</h2>
                <button onClick={reset}>Clear search and filters</button>
              </>
            )}
          </div>
        ) : view === 'grid' ? (
          <div className="grid">
            {visible.map((m) => (
              <div className="card" key={m.id}>
                <button
                  className="open"
                  aria-label={'Edit ' + (m.name || tag(m.id))}
                  onClick={() => pick(m.id)}
                >
                  <Art mon={m} />
                  <span className="code">
                    {tag(m.id)}
                    {noted.has(m.id) && <MessageSquare size={14} />}
                  </span>
                  {m.name && <span className="name">{m.name}</span>}
                </button>
                <Favorite m={m} />
              </div>
            ))}
          </div>
        ) : (
          <div className="table">
            <div className="thead">
              <span>Mon</span>
              {fields.map((f) => (
                <span key={f}>{labels[f]}</span>
              ))}
            </div>
            {visible.map((m: Mon) => (
              <div className="tr" key={m.id}>
                <button onClick={() => pick(m.id)}>
                  <span className="identity">
                    <Art mon={m} detail />
                    <span>
                      <b>{m.name}</b>
                      <span className="mono">{tag(m.id)}</span>
                    </span>
                  </span>
                  {fields.map((f) => (
                    <span data-title={labels[f]} key={f}>
                      {m[f] || '—'}
                    </span>
                  ))}
                </button>
                <Favorite m={m} />
              </div>
            ))}
          </div>
        )}
      </main>
      {active && (
        <Details
          key={active.id}
          m={active}
          conflict={issue}
          notes={notes.filter((n) => n.mon === active.id)}
          close={() => pick(null)}
          back={idx > 0 ? () => pick(visible[idx - 1].id) : undefined}
          next={idx >= 0 && idx < visible.length - 1 ? () => pick(visible[idx + 1].id) : undefined}
        />
      )}
      {open === 'share' && <Share close={() => popup('')} />}
      {open === 'add' && (
        <Add
          close={() => popup('')}
          created={(id) => {
            popup('');
            reset();
            order('id');
            reverse(true);
            if (id) pick(id);
            window.scrollTo(0, 0);
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(hasInvite ? <Gallery /> : <Locked />);
