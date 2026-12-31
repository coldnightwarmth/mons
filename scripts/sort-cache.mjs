import assert from 'node:assert/strict';
import { rankGallery, spectrum } from '../src/compare/gallery.ts';
import { closeness, splitFeatures, stride } from '../src/compare/visual.ts';

// Generate private D1 data from the same features and percentages as Compare.
// Per-image scores survive undo. Peer results belong to one complete gallery.
export function sortCache(mons, vectors, percentages) {
  assert(mons.length > 0);
  const active = new Map();
  const sql = [];
  for (const [key, bytes] of vectors) {
    assert(/^(original-\d+|[0-9a-f-]{36})$/.test(key));
    assert.equal(bytes.length, stride);
    const color = spectrum(splitFeatures(bytes)[4]);
    const values = percentages[key];
    assert(values.length === 6 && values.every((p) => Number.isFinite(p) && p >= 0 && p <= 100));
    sql.push(
      `INSERT INTO gallery_sort_v1(image,color,closeness) VALUES ('${key}',${color},${closeness(values)}) ` +
        'ON CONFLICT(image) DO UPDATE SET color=excluded.color,closeness=excluded.closeness;',
    );
  }
  for (const { id, edit, source } of mons) {
    assert(Number.isSafeInteger(id) && id > 0 && !active.has(id));
    const bytes = vectors.get(edit || source);
    assert(bytes, 'Missing features for #' + id);
    active.set(id, splitFeatures(bytes));
  }
  sql.push('DELETE FROM gallery_peers_v1;');
  for (const { id, edit, source } of mons) {
    const peers = rankGallery(id, active);
    const result = JSON.stringify({ ...peers, score: closeness(peers.percentages) });
    sql.push(`INSERT INTO gallery_peers_v1(id,image,result) VALUES (${id},'${edit || source}','${result}');`);
  }
  return sql.join('\n') + '\n';
}
