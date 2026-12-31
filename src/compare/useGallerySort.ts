import { useEffect, useState } from 'react';
import { fileKey, type Mon } from '../model';
import { comparisonIndex, search } from './search';
import { closeness } from './visual';
import { galleryColors } from './gen3';

// Only the sort needs all the scores. Use immutable image keys so trait edits
// and search changes don't restart analysis or attach stale scores to new art.
export function useGallerySort(list: Map<number, Mon>, mode: 'color' | 'closeness' | undefined) {
  const versions = mode
    ? Array.from(list.values(), (m) => fileKey(m))
        .sort()
        .join(',')
    : '';
  const [data, setData] = useState<{ mode: typeof mode; values: Map<string, number> }>();
  const scores = data?.mode === mode ? data?.values : undefined;
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!versions) return;
    const controller = new AbortController();
    const { signal } = controller;
    function setScores(values: Map<string, number>) {
      if (!signal.aborted) setData({ mode, values });
    }
    setFailed(false);
    async function load() {
      if (mode === 'color') {
        setScores(await galleryColors(versions.split(','), signal));
        return;
      }
      const { percentages } = await comparisonIndex();
      if (signal.aborted) return;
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
        if (signal.aborted) return;
        try {
          const result = await search(key);
          if (signal.aborted) return;
          next.set(key, result.score);
          setScores(new Map(next));
        } catch {
          if (!signal.aborted) setFailed(true);
        }
      }
    }
    load().catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [versions, mode, attempt]);
  const score = (m: Mon) => scores?.get(fileKey(m));
  const remaining = mode ? Array.from(list.values()).filter((m) => score(m) === undefined).length : 0;
  return { score, remaining, failed, retry: () => retry((n) => n + 1) };
}

export function formatScore(value?: number) {
  return value === undefined ? '…' : value.toFixed(1) + '%';
}
