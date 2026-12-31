import { useEffect, useState, useReducer, useMemo } from 'react';
import {
  type Mon,
  type Note,
  type Field,
  fileKey,
  tag,
  labels,
  traitCounts,
  updateTraitCounts,
} from './model';

const server = import.meta.env.DEV
  ? 'http://127.0.0.1:8787'
  : 'https://super-metal-mons-sync.meinong.workers.dev';
export const inviteKey = (input: string) => input.trim().match(/(?:^|#invite=)([\w-]{43})$/)?.[1] || '';
window.addEventListener('hashchange', () => {
  if (inviteKey(location.hash)) location.reload();
});
const fromLink = inviteKey(location.hash);
if (fromLink) {
  sessionStorage.setItem('mons-invite', fromLink);
  history.replaceState(null, '', location.pathname);
}
const key = sessionStorage.getItem('mons-invite') || import.meta.env.VITE_LOCAL_KEY || '';
export const inviteUrl = location.origin + location.pathname + '#invite=' + key;
export const hasInvite = !!key;
export function leave() {
  sessionStorage.removeItem('mons-invite');
  location.reload();
}
const auth = { Authorization: 'Bearer ' + key };
const cached = new Map<string, Promise<Blob>>();
export async function snapshot(signal: AbortSignal) {
  const rows = new Map<number, Mon>();
  let rev = 0;
  while (true) {
    const res = await fetch(server + '/gallery?note=' + Number.MAX_SAFE_INTEGER + '&rev=' + rev, {
      headers: auth,
      signal,
    });
    if (!res.ok) throw new Error('Cannot read the gallery.');
    const { mons, more } = (await res.json()) as { mons: Mon[]; more: boolean };
    for (const m of mons) {
      rows.set(m.id, m);
      rev = Math.max(rev, m.rev);
    }
    if (!more) break;
  }
  return [...rows.values()].sort((a, b) => a.id - b.id);
}
export function artwork(id: string, signal?: AbortSignal) {
  let current = cached.get(id);
  if (!current) {
    current = fetch(server + '/image?key=' + encodeURIComponent(id), { headers: auth, signal })
      .then((res) => {
        if (!res.ok) throw new Error('Image could not load.');
        return res.blob();
      })
      .catch((err) => {
        cached.delete(id);
        throw err;
      });
    if (id.endsWith('.thumb')) {
      if (cached.size >= 350) cached.delete(cached.keys().next().value!);
      cached.set(id, current);
    }
  }
  return current;
}
type Pending = {
  id: number;
  field: Field;
  value: string | number;
  prev: string | number;
  timer?: number;
  busy?: boolean;
  problem?: string;
};
const mons = new Map<number, Mon>();
const savedCounts = traitCounts();
const notes = new Map<number, Note>();
const pending = new Map<string, Pending>();
let changed = () => {};
let writes = 0;
function merge(m?: Mon) {
  if (!m) return;
  const prev = mons.get(m.id);
  if (prev && prev.rev > m.rev) return;
  // Write replies omit the joined sort columns. Keep them across trait edits,
  // and allow the sync read of the same revision to fill them after undo.
  if (prev && fileKey(prev) === fileKey(m)) {
    m.color ??= prev.color;
    m.closeness ??= prev.closeness;
  }
  updateTraitCounts(savedCounts, prev, m);
  mons.set(m.id, m);
}
export async function post(data: FormData | object) {
  writes++;
  changed();
  try {
    const isFile = data instanceof FormData;
    const res = await fetch(server + '/gallery', {
      method: 'POST',
      headers: {
        ...auth,
        'X-Mon-Gallery': '1',
        ...(isFile ? {} : { 'Content-Type': 'application/json' }),
      },
      body: isFile ? data : JSON.stringify(data),
      keepalive: !isFile,
    });
    if (res.status === 401) throw new Error('Reopen your invite link.');
    const json = (await res.json()) as { mon?: Mon; note?: Note; error?: string };
    merge(json.mon);
    if (json.note) notes.set(json.note.id, json.note);
    if (!res.ok) throw new Error(json.error || 'Could not save changes.');
    return json.mon;
  } finally {
    writes--;
    changed();
  }
}
async function flush(k: string) {
  const entry = pending.get(k);
  if (!entry || entry.busy || entry.problem) return;
  const { id, field, value, prev } = entry;
  if (value === prev) {
    pending.delete(k);
    changed();
    return;
  }
  entry.busy = true;
  try {
    await post({ id, key: field, value, prev });
    entry.prev = value;
    entry.busy = false;
    if (entry.value === value) pending.delete(k);
    else void flush(k);
  } catch (err) {
    entry.busy = false;
    entry.problem = (err as Error).message;
  }
  changed();
}
export function edit(m: Mon, field: Field, value: number | string) {
  const k = m.id + ':' + field;
  const entry: Pending = pending.get(k) || { id: m.id, field, value, prev: m[field] };
  clearTimeout(entry.timer);
  entry.value = value;
  pending.set(k, entry);
  if (field === 'name') entry.timer = window.setTimeout(() => flush(k), 400);
  else void flush(k);
  changed();
}
export function flushName(m: Mon) {
  void flush(m.id + ':name');
}
export function useGallery() {
  const [revision, render] = useReducer((n) => n + 1, 0);
  const [state, set] = useState<'loading' | 'denied' | 'connected' | 'offline'>('loading');
  const [live, setLive] = useState(false);
  useEffect(() => {
    changed = render;
    let rev = 0,
      note = 0,
      busy = false,
      again = false,
      stopped = false,
      ws: WebSocket | undefined,
      retry = 0;
    async function refresh() {
      if (stopped) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        const res = await fetch(server + '/gallery?rev=' + rev + '&note=' + note, {
          headers: auth,
          signal: AbortSignal.timeout(15000),
        });
        if (res.status === 401) {
          set('denied');
          stopped = true;
          ws?.close();
          return;
        }
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { mons: Mon[]; notes: Note[]; more: boolean };
        for (const m of data.mons) {
          merge(m);
          rev = Math.max(rev, m.rev);
        }
        for (const n of data.notes) {
          notes.set(n.id, n);
          note = Math.max(note, n.id);
        }
        if (data.mons.length || data.notes.length) render();
        if (data.more) again = true;
        set('connected');
      } catch {
        set('offline');
      } finally {
        busy = false;
        if (again) {
          again = false;
          void refresh();
        }
      }
    }
    function connect() {
      if (stopped || ws?.readyState === WebSocket.OPEN || ws?.readyState === WebSocket.CONNECTING) return;
      const socket = (ws = new WebSocket(server.replace('http', 'ws') + '/live', ['mons', key]));
      socket.onopen = () => {
        setLive(true);
        void refresh();
      };
      socket.onmessage = () => void refresh();
      socket.onclose = () => {
        setLive(false);
        if (!stopped) retry = window.setTimeout(connect, 3500);
      };
    }
    function resume() {
      if (document.hidden) {
        for (const k of pending.keys()) void flush(k);
      } else {
        connect();
        void refresh();
      }
    }
    function guard(e: BeforeUnloadEvent) {
      if (pending.size || writes) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    void refresh();
    connect();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 20000);
    window.addEventListener('beforeunload', guard);
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(retry);
      ws?.close();
      window.removeEventListener('beforeunload', guard);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);
  // A popup opening is not a data change. Keep the snapshot and its counts
  // stable until sync or an edit invalidates them.
  const { list, counts, sortedNotes } = useMemo(() => {
    const list = new Map(mons);
    const counts = traitCounts(savedCounts);
    for (const p of pending.values()) {
      const before = list.get(p.id)!;
      const after = { ...before, [p.field]: p.value };
      updateTraitCounts(counts, before, after);
      list.set(p.id, after);
    }
    const sortedNotes = [...notes.values()].sort((a, b) => b.id - a.id);
    return { list, counts, sortedNotes };
  }, [revision]);
  let conflict;
  for (const [k, p] of pending) {
    if (p.problem && !conflict)
      conflict = {
        text: tag(p.id) + ' · ' + labels[p.field] + ' — ' + p.problem,
        current: mons.get(p.id)![p.field],
        retry: () => {
          p.prev = mons.get(p.id)![p.field];
          p.problem = '';
          void flush(k);
        },
        cancel: () => {
          pending.delete(k);
          render();
        },
      };
  }
  const status =
    state === 'offline'
      ? 'Reconnecting'
      : conflict
        ? 'Unsaved'
        : pending.size || writes
          ? 'Saving…'
          : live
            ? 'Synced'
            : 'Connecting';
  return { list, counts, notes: sortedNotes, state, status, conflict };
}

export async function comparisonFile(path: string, data?: object) {
  const res = await fetch(
    server + '/compare/v1/' + path,
    data
      ? {
          headers: { ...auth, 'X-Mon-Gallery': '1', 'Content-Type': 'application/json' },
          method: 'POST',
          body: JSON.stringify(data),
        }
      : { headers: auth },
  );
  if (!res.ok) throw new Error('Could not load the comparison data.');
  return res;
}
