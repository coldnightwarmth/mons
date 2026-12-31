import { useEffect, useState } from 'react';
import { fileKey, type Mon } from '../model';
import { comparisonIndex, search } from './search';
import { closeness } from './visual';

// Only the sort needs all the scores. Use immutable image keys so trait edits
// and search changes don't restart analysis or attach stale scores to new art.
export function useCloseness(list: Map<number, Mon>, enabled: boolean) {
  const versions = enabled
    ? Array.from(list.values(), (m) => fileKey(m))
        .sort()
        .join(',')
    : '';
  const [scores, setScores] = useState(new Map<string, number>());
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!versions) return;
    let cancelled = false;
    setFailed(false);
    async function load() {
      const { percentages } = await comparisonIndex();
      if (cancelled) return;
      const next = new Map<string, number>();
      const missing: string[] = [];
      for (const key of versions.split(',')) {
        const values = percentages?.[key];
        if (values) next.set(key, closeness(values));
        else missing.push(key);
      }
      setScores(new Map(next));
      // Limit parallel model runs and stop promptly when the sort changes.
      for (const key of missing) {
        if (cancelled) return;
        try {
          const result = await search(key);
          if (cancelled) return;
          next.set(key, result.score);
          setScores(new Map(next));
        } catch {
          if (!cancelled) setFailed(true);
        }
      }
    }
    load().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [versions, attempt]);
  const score = (m: Mon) => scores.get(fileKey(m));
  const remaining = enabled ? Array.from(list.values()).filter((m) => score(m) === undefined).length : 0;
  return { score, remaining, failed, retry: () => retry((n) => n + 1) };
}

export function formatScore(value?: number) {
  return value === undefined ? '…' : value.toFixed(1) + '%';
}
