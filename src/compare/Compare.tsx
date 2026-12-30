import { useEffect, useState } from 'react';
import { ArrowUpRight, Columns2 } from 'lucide-react';
import { fields, fileKey, hasBackground, labels, tag, traitValue, type Mon } from '../model';
import { Art } from '../media';
import { Close, Modal } from '../ui';
import { preview, search, type Reference } from './search';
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

function Matches({ imageKey }: { imageKey: string }) {
  const [result, show] = useState<Awaited<ReturnType<typeof search>>>();
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    fail(false);
    search(imageKey)
      .then((data) => {
        if (live) show(data);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [imageKey, attempt]);
  if (error)
    return (
      <div className="match-loading" role="alert">
        Couldn’t load matches.
        <button onClick={() => retry((n) => n + 1)}>Retry</button>
      </div>
    );
  if (!result)
    return (
      <div className="match-loading" role="status">
        <span className="spinner" />
        Finding the closest Mons…
      </div>
    );
  return (
    <div className="match-scroll">
      {result.basic && (
        <small role="status">
          Matched by silhouette, shading and color. The full visual model couldn’t load.
        </small>
      )}
      <ol className="match-grid" aria-label="Closest visual matches">
        {result.references.map((item) => (
          <li key={item.url}>
            <div className="match-generation">GEN {item.gen}</div>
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

export default function Compare({ m, close }: { m: Mon; close: () => void }) {
  const key = fileKey(m);
  return (
    <Modal title={'Compare ' + tag(m.id)} close={close} variant="compare">
      <div className="bar">
        <h2>
          <Columns2 size={21} />
          Compare
        </h2>
        <small>6 closest matches from Gen 1 &amp; 2</small>
        <Close onClick={close} />
      </div>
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
            {!m.landscape && (
              <Traits
                traits={{
                  ...Object.fromEntries(fields.map((f) => [labels[f], traitValue(m, f) || '—'])),
                  ...(hasBackground(m) ? { Background: 'True' } : {}),
                }}
              />
            )}
          </div>
        </section>
        <Matches key={key} imageKey={key} />
      </div>
    </Modal>
  );
}
