import { useEffect, useState } from 'react';
import { Dices } from 'lucide-react';
import { namingHint } from './compare/gallery';
import { imageFeatures } from './compare/search';
import { fileKey, type Mon } from './model';
import { edit, flushName, post } from './sync';

export default function NameSuggestions({ mon }: { mon: Mon }) {
  const { id, suggestions } = mon;
  const key = fileKey(mon);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const choices: string[] = suggestions ? JSON.parse(suggestions) : [];

  // Only new uploads without a saved set need a visual pass. Reopening or
  // retouching a Mon never regenerates a curator's existing choices.
  useEffect(() => {
    if (suggestions !== '') return;
    let active = true;
    setFailed(false);
    imageFeatures(key, false)
      .then(({ parts }) => {
        if (active) return post({ id, key: 'suggestions', prev: '', value: namingHint(parts) });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id, key, suggestions, attempt]);

  async function reroll() {
    if (!suggestions) return retry((n) => n + 1);
    setBusy(true);
    setFailed(false);
    try {
      await post({ id, key: 'suggestions', prev: suggestions });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="name-ideas wide" role="group" aria-label="Name suggestions">
      <div className="name-choices" aria-live="polite" aria-busy={busy}>
        {choices.map((name) => (
          <button
            key={name}
            type="button"
            title={'Use ' + name}
            data-picked={mon.name === name}
            aria-current={mon.name === name ? 'true' : undefined}
            onClick={() => {
              edit(mon, 'name', name);
              flushName(mon);
            }}
          >
            {name}
          </button>
        ))}
        {!choices.length && !failed && <small>Finding names…</small>}
      </div>
      <button
        className="reroll flat"
        type="button"
        title="Reroll all three suggestions and keep the current name"
        aria-label="Reroll name suggestions"
        disabled={busy || (!choices.length && !failed)}
        onClick={reroll}
      >
        <Dices size={21} aria-hidden />
      </button>
      {failed && <small role="alert">Couldn’t load new names. Try the dice again.</small>}
    </div>
  );
}
