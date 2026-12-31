import { createRoot } from 'react-dom/client';
import { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Star,
  Tag,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  LayoutGrid,
  List,
  ZoomIn,
  ZoomOut,
  Link2,
  Plus,
  X,
  Check,
  LockKeyhole,
  MessageSquare,
  Mountain,
  Layers,
  Shuffle,
} from 'lucide-react';
import { Brand, Share, Add, Curate, Select, TileCaption } from './ui';
import { Art } from './media';
import Details from './details';
import { formatScore, useGallerySort } from './compare/useGallerySort';
import DownloadAll from './download-all';
import {
  traits,
  fields,
  traitFields,
  labels,
  tag,
  traitValue,
  isTrait,
  emptyFilters as defaults,
  filterGallery,
  gridLayout,
  hasBackground,
  type Trait,
  type Mon,
} from './model';
import { hasInvite, inviteKey, useGallery } from './sync';
import './style.css';

type Sort = 'id' | 'name' | Trait | 'color' | 'closeness' | 'rev' | 'random';
const options: Sort[] = ['id', 'name', ...traitFields, 'color', 'closeness', 'rev', 'random'];
const filterLabels = { ...labels, status: 'Status', note: 'Note', kind: 'Kind', image: 'Image' };

function useGridZoom() {
  const [layout, setLayout] = useState(() => gridLayout(window.innerWidth));
  const [offset, setOffset] = useState(() => {
    const saved = Number(localStorage.getItem('mons-grid-offset'));
    return Number.isInteger(saved) ? saved : 0;
  });
  useEffect(() => {
    const resize = () => setLayout(gridLayout(window.innerWidth));
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  // Keep zoom relative to the responsive default when the window changes size.
  const { base, min, max } = layout;
  const columns = Math.max(min, Math.min(max, base + offset));
  const zoom = (step: number) => {
    const next = columns - step - base;
    localStorage.setItem('mons-grid-offset', String(next));
    setOffset(next);
  };
  return { columns, min, max, zoom };
}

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
  const { list, counts, state, status, conflict, notes } = useGallery();
  const [query, search] = useState(''),
    [filters, filter] = useState(defaults),
    [stars, star] = useState(false);
  const [sort, order] = useState<Sort>('id'),
    [desc, reverse] = useState(false);
  const [breakdown, showBreakdown] = useState<Trait>();
  const byCloseness = sort === 'closeness';
  const gallerySort = useGallerySort(list, byCloseness || sort === 'color' ? sort : undefined);
  const [ranks, shuffle] = useState(new Map<number, number>());
  const [view, changeView] = useState(localStorage.getItem('mons-view') || 'grid');
  const grid = useGridZoom();
  const [showNames, setShowNames] = useState(() => {
    const saved = localStorage.getItem('mons-show-names');
    return saved === null ? !matchMedia('(hover: hover) and (pointer: fine)').matches : saved === 'true';
  });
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
  const entries = Object.entries(filters).filter(([, v]) => v);
  const q = query.trim().toLowerCase();
  const disabledOnly = filters.status === 'Disabled';
  const { all, matching, filterCounts, totals, sortCounts, results, noteOptions } = useMemo(() => {
    const all = Array.from(list.values());
    const bodies = new Map<number, Set<string>>();
    const frequencies = new Map<string, number>();
    for (const n of notes) {
      if (!bodies.has(n.mon)) bodies.set(n.mon, new Set());
      const messages = bodies.get(n.mon)!;
      if (messages.has(n.body)) continue;
      messages.add(n.body);
      frequencies.set(n.body, (frequencies.get(n.body) || 0) + 1);
    }
    const noteOptions = [...frequencies.keys()].sort(
      (a, b) => frequencies.get(b)! - frequencies.get(a)! || a.localeCompare(b),
    );
    const candidates = all.filter(
      (m) =>
        (!stars || m.starred) &&
        (!q ||
          [
            m.name,
            tag(m.id),
            m.file,
            ...fields.map((f) => traitValue(m, f)),
            ...(bodies.get(m.id) || []),
            m.landscape ? 'Landscape' : '',
            hasBackground(m) ? 'Background' : '',
          ].some((s) => s.toLowerCase().includes(q))),
    );
    const saved = candidates.length === all.length ? counts : undefined;
    return { all, noteOptions, ...filterGallery(candidates, filters, bodies, saved, gallerySort.computed) };
  }, [list, counts, notes, stars, q, filters, gallerySort.computed]);
  const scope = (disabledOnly ? 'Disabled' : 'Enabled') + ' pieces matching other filters';
  const sortTotals = {
    id: results.total,
    name: results.named,
    color: results.color,
    closeness: results.closeness,
    rev: results.total,
    random: results.total,
  };
  if (state === 'denied') return <Locked invalid />;
  const visible = [...matching].sort((a, b) => {
    if (sort === 'random') return (ranks.get(a.id) ?? 1) - (ranks.get(b.id) ?? 1) || a.id - b.id;
    if (sort === 'closeness' || sort === 'color') {
      const left = gallerySort.score(a),
        right = gallerySort.score(b);
      if (left === undefined || right === undefined)
        return left === right ? a.id - b.id : left === undefined ? 1 : -1;
      return (desc ? right - left : left - right) || a.id - b.id;
    }
    const x = sort in traits ? traitValue(a, sort as Trait) : a[sort],
      y = sort in traits ? traitValue(b, sort as Trait) : b[sort];
    if (!x !== !y) return !x ? 1 : -1;
    const d =
      typeof x === 'number'
        ? x - Number(y)
        : sort === 'brilliance'
          ? traits.brilliance.indexOf(x) - traits.brilliance.indexOf(String(y))
          : x.localeCompare(String(y), undefined, { numeric: true });
    return (desc ? -d : d) || a.id - b.id;
  });
  // Keep disabled pieces in the grid and sidebar navigation, but out of the total.
  const disabledCount = visible.filter((m) => m.disabled).length;
  const enabledCount = visible.length - disabledCount;
  const enabledLabel = enabledCount + (enabledCount === 1 ? ' mon' : ' mons');
  const disabledLabel = disabledCount + ' disabled';
  const idx = visible.findIndex((m) => m.id === selected),
    active = selected ? list.get(selected) : undefined;
  const reset = () => {
    filter(defaults);
    star(false);
    search('');
  };
  const toggle = (v: string) => {
    if (v === 'sort') showBreakdown(isTrait(sort) ? sort : undefined);
    popup(v === open ? '' : v);
  };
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
              enabled={
                state === 'connected' && status !== 'Saving…' && !conflict && all.some((m) => !m.disabled)
              }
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
          <div className="gallery-controls">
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
            <div className="popup-host sort">
              <button
                aria-expanded={open === 'sort'}
                aria-label={'Sort by ' + labels[sort]}
                title={'Sort by ' + labels[sort]}
                className={open === 'sort' ? 'lilac' : ''}
                onClick={() => toggle('sort')}
              >
                {sort === 'random' ? (
                  <Shuffle size={18} />
                ) : desc ? (
                  <ArrowDownWideNarrow size={18} />
                ) : (
                  <ArrowUpNarrowWide size={18} />
                )}
                <span>{labels[sort]}</span>
                <ChevronDown size={16} />
              </button>
              {open === 'sort' && (
                <section className={'popup sorts' + (breakdown ? ' has-counts' : '')}>
                  <div>
                    <h3>
                      Sort by <span>Count</span>
                    </h3>
                    {options.map((s) => (
                      <div key={s} className="sort-choice">
                        <button
                          aria-label={labels[s]}
                          onClick={() => {
                            if (s === 'random') shuffle(new Map(all.map((m) => [m.id, Math.random()])));
                            order(s);
                            reverse(s === 'rev' || s === 'closeness');
                            popup('');
                          }}
                        >
                          {labels[s]}
                          {sort === s && (s === 'random' ? <Shuffle size={16} /> : <Check size={16} />)}
                          {!isTrait(s) && (
                            <span
                              className="sort-total"
                              title={
                                s === 'name'
                                  ? 'Named pieces'
                                  : s === 'color' || s === 'closeness'
                                    ? 'Pieces with a score'
                                    : 'Matching pieces'
                              }
                            >
                              {sortTotals[s]}
                            </span>
                          )}
                        </button>
                        {isTrait(s) && (
                          <button
                            className="sort-count"
                            aria-expanded={breakdown === s}
                            aria-label={labels[s] + ' counts'}
                            aria-description={sortCounts[s].assigned + ' assigned'}
                            title={'Show counts by ' + labels[s]}
                            onClick={() => showBreakdown(breakdown === s ? undefined : s)}
                          >
                            {sortCounts[s].assigned}
                            <ChevronRight size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                    {sort !== 'random' && <hr />}
                    {sort !== 'random' &&
                      ['Ascending', 'Descending'].map((v, i) => (
                        <button
                          key={v}
                          aria-label={v}
                          onClick={() => {
                            reverse(!!i);
                            popup('');
                          }}
                        >
                          {v}
                          {desc === !!i && <Check size={16} />}
                          <span className="sort-total" title="Matching pieces">
                            {results.total}
                          </span>
                        </button>
                      ))}
                  </div>
                  {breakdown && (
                    <div className="trait-breakdown">
                      <h3>{labels[breakdown]}</h3>
                      <small>{disabledOnly ? 'Disabled' : 'Enabled'} Mons</small>
                      <dl>
                        {traits[breakdown].map((v) => (
                          <div key={v}>
                            <dt>{v}</dt>
                            <dd>{sortCounts[breakdown].values.get(v) ?? 0}</dd>
                          </div>
                        ))}
                        <div>
                          <dt>Unassigned</dt>
                          <dd>{sortCounts[breakdown].unassigned}</dd>
                        </div>
                      </dl>
                    </div>
                  )}
                </section>
              )}
            </div>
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
                    {noteOptions.length > 0 && (
                      <div className="wide">
                        <Select
                          title="Note"
                          value={filters.note}
                          counts={filterCounts.note}
                          promptCount={totals.note}
                          scope={scope}
                          options={noteOptions}
                          prompt="All"
                          onChange={(note) => filter({ ...filters, note })}
                        />
                      </div>
                    )}
                    <Select
                      title="Status"
                      value={filters.status}
                      counts={filterCounts.status}
                      promptCount={totals.status}
                      scope={'Enabled and disabled pieces matching other filters'}
                      prompt="All"
                      options={['Enabled', 'Disabled']}
                      onChange={(status) => filter({ ...filters, status })}
                    />
                    <Select
                      title="Kind"
                      value={filters.kind}
                      counts={filterCounts.kind}
                      promptCount={totals.kind}
                      scope={scope}
                      prompt="All"
                      options={['Mon', 'Landscape']}
                      onChange={(kind) =>
                        filter(
                          kind === 'Landscape'
                            ? {
                                ...defaults,
                                kind,
                                note: filters.note,
                                name: filters.name,
                                image: filters.image,
                                status: filters.status,
                              }
                            : { ...filters, kind },
                        )
                      }
                    />
                    {filters.kind !== 'Landscape' && (
                      <div className="wide">
                        <Select
                          title="Background"
                          value={filters.background}
                          counts={filterCounts.background}
                          promptCount={totals.background}
                          scope={scope}
                          prompt="All"
                          options={['True', 'False']}
                          onChange={(background) => filter({ ...filters, background })}
                        />
                      </div>
                    )}
                    {filters.kind !== 'Landscape' &&
                      traitFields.map((f) => (
                        <Select
                          key={f}
                          title={labels[f]}
                          value={filters[f]}
                          prompt="All"
                          empty="Unassigned"
                          options={traits[f]}
                          counts={filterCounts[f]}
                          promptCount={totals[f]}
                          scope={scope}
                          onChange={(v) => filter({ ...filters, [f]: v })}
                        />
                      ))}
                    <Select
                      title="Name"
                      value={filters.name}
                      counts={filterCounts.name}
                      promptCount={totals.name}
                      scope={scope}
                      prompt="All"
                      options={['Named', 'Unnamed']}
                      onChange={(v) => filter({ ...filters, name: v })}
                    />
                    <Select
                      title="Image"
                      value={filters.image}
                      counts={filterCounts.image}
                      promptCount={totals.image}
                      scope={scope}
                      prompt="All"
                      options={['Original', 'Edited']}
                      onChange={(v) => filter({ ...filters, image: v })}
                    />
                  </div>
                  <button className="yellow fill" onClick={() => popup('')}>
                    Show {disabledOnly || (disabledCount && !enabledCount) ? disabledLabel : enabledLabel}
                    {enabledCount > 0 && disabledCount > 0 && ' + ' + disabledLabel}
                  </button>
                </section>
              )}
            </div>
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
          {view === 'grid' && (
            <button
              className={'names-toggle ' + (showNames ? 'lilac' : '')}
              aria-pressed={showNames}
              aria-label="Show names"
              title="Always show names and type icons on gallery tiles"
              onClick={() => {
                localStorage.setItem('mons-show-names', String(!showNames));
                setShowNames(!showNames);
              }}
            >
              <Tag size={18} />
              <span>Show names</span>
            </button>
          )}
          <span
            className="count"
            aria-live="polite"
            title={disabledOnly ? 'Disabled pieces' : 'Enabled pieces only'}
          >
            {state === 'loading' ? '…' : disabledOnly ? disabledLabel : enabledLabel}
          </span>
          {view === 'grid' && (
            <div className="segments" role="group" aria-label="Gallery tile size">
              <button
                aria-label="Zoom out"
                title="Zoom out · Smaller tiles"
                disabled={grid.columns === grid.max}
                onClick={() => grid.zoom(-1)}
              >
                <ZoomOut size={19} />
              </button>
              <button
                aria-label="Zoom in"
                title="Zoom in · Larger tiles"
                disabled={grid.columns === grid.min}
                onClick={() => grid.zoom(1)}
              >
                <ZoomIn size={19} />
              </button>
            </div>
          )}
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
                <span>
                  {filterLabels[k as keyof typeof defaults]} · {v === '-' && k !== 'note' ? 'Unassigned' : v}
                </span>
                <X size={15} />
              </button>
            ))}
            <button className="linkbtn" onClick={() => filter(defaults)}>
              Clear filters
            </button>
          </div>
        )}
        {!active && issue}
        {gallerySort.remaining > 0 && (
          <div className="score-progress" role="status">
            {gallerySort.failed ? (
              <>
                {sort === 'color' ? 'Colors couldn’t load.' : 'Some scores couldn’t load.'}{' '}
                <button className="linkbtn" onClick={gallerySort.retry}>
                  Retry
                </button>
              </>
            ) : (
              <>
                {sort === 'color'
                  ? 'Arranging colors…'
                  : 'Calculating closeness… ' + (list.size - gallerySort.remaining) + ' of ' + list.size}
              </>
            )}
          </div>
        )}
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
          <div
            className="grid"
            data-show-names={showNames}
            style={{ gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))` }}
          >
            {visible.map((m) => (
              <div className="card" data-disabled={!!m.disabled} key={m.id}>
                <button
                  className="open"
                  aria-label={'Edit ' + (m.name || tag(m.id))}
                  aria-description={traitValue(m, 'type') || undefined}
                  onClick={() => pick(m.id)}
                >
                  <Art mon={m} />
                  <span className="code">
                    {tag(m.id)}
                    {noted.has(m.id) && <MessageSquare size={14} />}
                    {!!m.landscape && <Mountain aria-label="Landscape" size={15} />}
                    {hasBackground(m) && <Layers aria-label="Background" size={14} />}
                  </span>
                  <span className="tile-footer">
                    <TileCaption m={m} />
                    {byCloseness && (
                      <span className="tile-score mono" title="Closeness to Gen 1 and 2">
                        {formatScore(gallerySort.score(m))}
                      </span>
                    )}
                  </span>
                </button>
                <Curate m={m} />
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
              <div className="tr" data-disabled={!!m.disabled} key={m.id}>
                <button onClick={() => pick(m.id)}>
                  <span className="identity">
                    <Art mon={m} detail />
                    <span>
                      <b>{m.name}</b>
                      <span className="mono">{tag(m.id)}</span>
                      {byCloseness && (
                        <span className="list-score mono" title="Closeness to Gen 1 and 2">
                          {formatScore(gallerySort.score(m))}
                        </span>
                      )}
                      {hasBackground(m) && <small className="bg-label">Background</small>}
                    </span>
                  </span>
                  {m.landscape ? (
                    <span className="landscape-label" data-title="Kind">
                      Landscape
                    </span>
                  ) : (
                    fields.map((f) => (
                      <span data-title={labels[f]} key={f}>
                        {traitValue(m, f) || '—'}
                      </span>
                    ))
                  )}
                </button>
                <Curate m={m} />
              </div>
            ))}
          </div>
        )}
      </main>
      {active && (
        <Details
          key={active.id}
          m={active}
          gallery={list}
          counts={counts}
          openMon={pick}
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
