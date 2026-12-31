import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, Columns2 } from 'lucide-react';
import { fields, fileKey, hasBackground, labels, tag, traitValue, type Mon } from '../model';
import { Art } from '../media';
import { Close, Modal } from '../ui';
import { preview, search, type Reference } from './search';
import { formatScore } from './useGallerySort';
import { peers } from './gen3';
import './compare.css';

function Traits({ traits }: { traits: Record<string, string> }) {
  const rows = [...fields.map((f) => labels[f]), 'Unique', 'Animation', 'Background'];
  return (
    <dl className="match-traits">
      {rows.map((label) => {
        const values = [label, label + ' 2', label + ' 3'].map((k) => traits[k]).filter(Boolean);
        if (!values.length) return null;
        return (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{values.join(' · ')}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function ReferenceArt({ item }: { item: Reference }) {
  const [src, set] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true,
      url = '';
    set('');
    preview(item)
      .then((b) => {
        if (live) set((url = URL.createObjectURL(b)));
      })
      .catch(() => {
        if (live) set('error');
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [item, attempt]);
  return (
    <div className="match-art">
      {src === 'error' ? (
        <button className="linkbtn" onClick={() => retry((n) => n + 1)}>
          Retry image
        </button>
      ) : src ? (
        <img alt={item.name} src={src} onError={() => set('error')} />
      ) : (
        <span className="spinner" />
      )}
    </div>
  );
}

type Props = {
  m: Mon;
  close: () => void;
  gallery: Map<number, Mon>;
  openMon: (id: number) => void;
};

type Result = Awaited<ReturnType<typeof search> | ReturnType<typeof peers>>;

function useMatches(m: Mon, gallery: Map<number, Mon>, own: boolean) {
  const [result, show] = useState<Result>();
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const id = m.id,
    key = fileKey(m);
  const versions = own ? JSON.stringify(Array.from(gallery.values(), (v) => [v.id, fileKey(v)])) : '';
  useEffect(() => {
    const controller = new AbortController();
    fail(false);
    show(undefined);
    const job = own ? peers(id, JSON.parse(versions), controller.signal) : search(key);
    job
      .then((data) => {
        if (!controller.signal.aborted) show(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [own, id, key, versions, attempt]);
  return { result, error, retry: () => retry((n) => n + 1) };
}

function MonTraits({ mon }: { mon: Mon }) {
  if (mon.landscape) return null;
  return (
    <Traits
      traits={{
        ...Object.fromEntries(fields.map((f) => [labels[f], traitValue(mon, f) || '—'])),
        ...(hasBackground(mon) ? { Background: 'True' } : {}),
      }}
    />
  );
}

function Percent({ value }: { value: number }) {
  return (
    <span className="match-percent" title="Estimated visual similarity">
      {formatScore(value)}
      <span> match</span>
    </span>
  );
}

function Matches({
  result,
  error,
  retry,
  gallery,
  openMon,
}: ReturnType<typeof useMatches> & Pick<Props, 'gallery' | 'openMon'>) {
  if (error)
    return (
      <div className="match-loading" role="alert">
        Couldn’t load matches.
        <button onClick={retry}>Retry</button>
      </div>
    );
  if (!result)
    return (
      <div className="match-loading" role="status">
        <span className="spinner" />
        Finding the closest Mons…
      </div>
    );
  if (!result.percentages.length) return <div className="match-loading">No other Mons yet.</div>;
  return (
    <div className="match-scroll">
      {result.basic && (
        <small role="status">
          Matched by silhouette, shading and color. The full visual model couldn’t load.
        </small>
      )}
      <ol className="match-grid" aria-label="Closest visual matches">
        {'ids' in result
          ? result.ids.map((id, i) => {
              const mon = gallery.get(id);
              if (!mon) return null;
              return (
                <li key={id} className="peer">
                  <div className="match-generation">GEN 3</div>
                  <Percent value={result.percentages[i]} />
                  <div className="match-art">
                    <Art key={fileKey(mon)} mon={mon} detail eager />
                  </div>
                  <h3>
                    <button
                      className="open-peer"
                      title={'Open ' + tag(id) + ' in sidebar'}
                      onClick={() => openMon(id)}
                    >
                      {tag(id)}
                      {mon.name && ' ' + mon.name}
                      <ArrowRight size={16} aria-hidden />
                    </button>
                  </h3>
                  {!!mon.disabled && <small className="peer-status">Disabled</small>}
                  {!!mon.landscape && <small className="peer-status">Landscape</small>}
                  <MonTraits mon={mon} />
                </li>
              );
            })
          : result.references.map((item, i) => (
              <li key={item.url}>
                <div className="match-generation">GEN {item.gen}</div>
                <Percent value={result.percentages[i]} />
                <ReferenceArt item={item} />
                <h3>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={'View ' + item.name + ' on OpenSea'}
                  >
                    {item.name}
                    <ArrowUpRight size={16} aria-hidden />
                  </a>
                </h3>
                <Traits traits={item.traits} />
              </li>
            ))}
      </ol>
    </div>
  );
}

export default function Compare({ m, close, gallery, openMon }: Props) {
  const [own, setOwn] = useState(() => sessionStorage.getItem('mons-compare-generation') === '3');
  function switchTo(gen3: boolean) {
    setOwn(gen3);
    sessionStorage.setItem('mons-compare-generation', gen3 ? '3' : 'past');
  }
  return (
    <Modal title={'Compare ' + tag(m.id)} close={close} variant="compare">
      <div className="bar">
        <h2>
          <Columns2 size={21} />
          Compare
        </h2>
        <div className="segments compare-generation" role="group" aria-label="Compare with">
          <button aria-pressed={!own} onClick={() => switchTo(false)}>
            Gen 1 &amp; 2
          </button>
          <button aria-pressed={own} onClick={() => switchTo(true)}>
            Gen 3
          </button>
        </div>
        <small>6 closest matches</small>
        <Close onClick={close} />
      </div>
      <Comparison key={fileKey(m) + String(own)} m={m} gallery={gallery} openMon={openMon} own={own} />
    </Modal>
  );
}

function Comparison({ m, gallery, openMon, own }: Omit<Props, 'close'> & { own: boolean }) {
  const matches = useMatches(m, gallery, own);
  const score = matches.result?.score;
  return (
    <div className="compare-body">
      <section className="match-current" aria-label="Selected Mon">
        <div className="current-art">
          <Art mon={m} detail />
        </div>
        <div className="current-info">
          <div className="match-generation">
            GEN 3 <span>{tag(m.id)}</span>
            {!!m.landscape && <span>Landscape</span>}
          </div>
          {m.name && <h3>{m.name}</h3>}
          <div
            className="overall-score"
            title={
              'Visual similarity to the six closest Mons from ' +
              (own ? 'Gen 3' : 'Gen 1 and 2') +
              '. Stronger matches carry more weight.'
            }
          >
            <div>
              {own ? 'Gen 3 closeness' : 'Closeness'}{' '}
              <strong>
                {matches.error || matches.result?.percentages.length === 0 ? '—' : formatScore(score)}
              </strong>
            </div>
            <div className="score-track" aria-hidden="true">
              <div style={{ width: (score ?? 0) + '%' }} />
            </div>
          </div>
          <MonTraits mon={m} />
        </div>
      </section>
      <Matches {...matches} gallery={gallery} openMon={openMon} />
    </div>
  );
}
