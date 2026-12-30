import { artwork } from './sync';

type Decoded = { image: ImageBitmap; blob: Blob };
type Entry = { promise: Promise<Decoded>; ready?: Decoded; controller: AbortController };

// Immutable image keys change on every image save, including collaborators'
// saves. Share one in-flight request and keep a small, tab-local working set.
const entries = new Map<string, Entry>();
const maxBytes = 48 * 1024 * 1024;
function trim() {
  let bytes = 0;
  for (const [id, entry] of [...entries].reverse()) {
    const value = entry.ready;
    if (!value) continue;
    const size = cost(value);
    if (bytes > 0 && bytes + size > maxBytes) {
      entries.delete(id);
      value.image.close();
    } else bytes += size;
  }
}
function cost({ image, blob }: Decoded) {
  return image.width * image.height * 4 + blob.size;
}
export function editorImage(id: string, saved?: Blob) {
  const current = entries.get(id);
  if (current) {
    entries.delete(id);
    entries.set(id, current);
    return current;
  }
  const controller = new AbortController();
  const entry: Entry = {
    controller,
    promise: (saved ? Promise.resolve(saved) : artwork(id, controller.signal))
      .then(async (blob) => ({ blob, image: await createImageBitmap(blob) }))
      .then((result) => {
        if (controller.signal.aborted) {
          result.image.close();
          throw controller.signal.reason;
        }
        entry.ready = result;
        trim();
        return result;
      })
      .catch((error) => {
        if (entries.get(id) === entry) entries.delete(id);
        throw error;
      }),
  };
  entries.set(id, entry);
  while (entries.size > 5) {
    const [oldest, victim] = entries.entries().next().value!;
    entries.delete(oldest);
    victim.controller.abort();
    victim.ready?.image.close();
  }
  return entry;
}

export function prepareEditor(id: string, saved?: Blob) {
  // A failed speculative load can be retried normally on open.
  void editorImage(id, saved).promise.catch(() => {});
}
