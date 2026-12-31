import { env } from 'cloudflare:workers';

import { isTone } from '../src/tone';
import { traits, otherSlot, type Mon, type Note, type Trait } from '../src/model';
import { generateNames, nameSets, nextNames } from './names';

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private,no-store' } });
const fail = (error: string, status = 400) => reply({ error }, status);
const nextRev = '(SELECT COALESCE(MAX(rev),0)+1 FROM mons)';
const validId = (id: number) => Number.isSafeInteger(id) && id > 0;
const exists = async (id: number) =>
  validId(id) && !!(await env.DB.prepare('SELECT id FROM mons WHERE id=?').bind(id).first());

// Each cursor advances only through revisions actually read. Responses to writes
// never advance the polling cursors, so concurrent writes cannot be skipped.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const [mons, notes] = await env.DB.batch([
    env.DB.prepare(
      `SELECT m.*, s.color, s.closeness FROM mons m
       LEFT JOIN gallery_sort_v1 s ON s.image=COALESCE(NULLIF(m.edit,''),m.source)
       WHERE m.rev>? ORDER BY m.rev LIMIT 400`,
    ).bind(Number(q.get('rev')) || 0),
    env.DB.prepare('SELECT * FROM notes WHERE id>? ORDER BY id LIMIT 400').bind(Number(q.get('note')) || 0),
  ]);
  return reply({
    mons: mons.results,
    notes: notes.results,
    more: mons.results.length === 400 || notes.results.length === 400,
  });
}

async function save(id: number, key: string, value: string | number, prev: string | number, crop = '') {
  // Compare just the edited field. Changes to another trait can merge safely.
  // Also guard against two editors choosing the same value in opposite slots.
  const otherKey = value ? otherSlot[key as Trait] : undefined;
  const sql =
    'UPDATE mons SET rev=' +
    nextRev +
    ',' +
    key +
    '=?' +
    (key === 'edit' ? ',crop=?' : '') +
    ' WHERE id=? AND ' +
    key +
    '=?' +
    (otherKey ? ' AND ' + otherKey + '<>?' : '') +
    ' RETURNING *';
  const mon = await env.DB.prepare(sql)
    .bind(value, ...(key === 'edit' ? [crop] : []), id, prev, ...(otherKey ? [value] : []))
    .first<Mon>();
  if (mon) return reply({ mon });
  const other = await env.DB.prepare('SELECT * FROM mons WHERE id=?').bind(id).first<Mon>();
  if (other && other[key as keyof Mon] === value) return reply({ mon: other });
  if (other && otherKey && other[otherKey] === value)
    return reply({ mon: other, error: 'That value is already selected in the other slot.' }, 409);
  return reply(
    { mon: other, error: 'Another editor changed this ' + (key === 'edit' ? 'image' : 'field') + '.' },
    409,
  );
}
function validTrait(key: string, v: unknown) {
  if (key === 'starred' || key === 'disabled' || key === 'background' || key === 'landscape')
    return v === 0 || v === 1;
  if (typeof v !== 'string') return false;
  if (key === 'name') return v.length <= 100;
  return Object.hasOwn(traits, key) && (!v || traits[key as Trait].includes(v));
}
async function imageType(file: File) {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const s = String.fromCharCode(...b);
  if (s.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (s.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (s.startsWith('RIFF') && s.slice(8) === 'WEBP') return 'image/webp';
  return '';
}
async function upload(req: Request) {
  if (Number(req.headers.get('content-length')) > 23000000)
    return fail('That image exceeds the 20 MB limit.', 413);
  const form = await req.formData(),
    mode = form.get('mode'),
    id = Number(form.get('id'));
  const file = form.get('file'),
    thumb = form.get('thumb'),
    prev = String(form.get('prev') || '');
  if (mode !== 'add' && (mode !== 'edit' || !(await exists(id)))) return fail('Unknown Mon.');
  if (
    !(file instanceof File) ||
    !(thumb instanceof File) ||
    file.size > 20 * 1024 * 1024 ||
    thumb.size > 1600000
  )
    return fail('Choose an image up to 20 MB.');
  const type = await imageType(file),
    thumbType = await imageType(thumb);
  if (!type || !thumbType || (mode === 'edit' && type !== 'image/png'))
    return fail('Unsupported image format.');
  let crop = '';
  if (mode === 'edit') {
    const { x, y, w, h, scale = 100, dx = 0, dy = 0, tone } = JSON.parse(String(form.get('crop'))) || {};
    if (
      ![x, y, w, h].every(Number.isInteger) ||
      x < 0 ||
      y < 0 ||
      w < 1 ||
      h < 1 ||
      x + w > 8192 ||
      y + h > 8192
    )
      return fail('Invalid crop.');
    if (
      !Number.isInteger(scale) ||
      scale < 10 ||
      scale > 100 ||
      ![dx, dy].every((n) => Number.isFinite(n) && Math.abs(n) <= 4096)
    )
      return fail('Invalid image scale.');
    if (tone !== undefined && !isTone(tone)) return fail('Invalid image adjustments.');
    crop = JSON.stringify({ x, y, w, h, scale, dx, dy, tone });
  }
  const note = String(form.get('note') || '').trim();
  const background = Number(form.get('background') ?? 0);
  const landscape = Number(form.get('landscape') ?? 0);
  if (
    mode === 'add' &&
    (note.length > 2000 ||
      !validTrait('landscape', landscape) ||
      !validTrait('background', background) ||
      (background && landscape))
  )
    return fail('Invalid initial traits or note.');
  const key = crypto.randomUUID();
  const put = async (k: string, f: File, contentType: string) =>
    env.BUCKET.put(k, await f.arrayBuffer(), { httpMetadata: { contentType } });
  await Promise.all([put(key, file, type), put(key + '.thumb', thumb, thumbType)]);
  if (mode === 'edit') {
    const result = await save(id, 'edit', key, prev, crop);
    if (result.status === 409) await env.BUCKET.delete([key, key + '.thumb']);
    return result;
  }
  const insert = env.DB.prepare(
    'INSERT INTO mons(rev,file,source,background,landscape) VALUES (' + nextRev + ',?,?,?,?) RETURNING *',
  ).bind(file.name.slice(0, 255), key, background, landscape);
  if (!note) return reply({ mon: await insert.first<Mon>() });
  // A new piece and its import note become visible together, even across a reconnect.
  const [pieces, notes] = await env.DB.batch([
    insert,
    env.DB.prepare(
      'INSERT INTO notes(mon,body,author,created) SELECT id,?,?,? FROM mons WHERE source=? RETURNING *',
    ).bind(note, 'Curator', Date.now(), key),
  ]);
  return reply({ mon: pieces.results[0], note: notes.results[0] });
}

export async function POST(req: Request) {
  if (req.headers.get('x-mon-gallery') !== '1') return fail('Invalid request.', 403);
  const content = req.headers.get('content-type') || '';
  if (content.startsWith('multipart/form-data')) return upload(req);
  if (!content.startsWith('application/json') || Number(req.headers.get('content-length')) > 20000)
    return fail('Invalid request.');
  const { id, key, value, prev, by } = (await req.json()) as {
    id: number;
    by?: string;
    key: string;
    value: string | number;
    prev: string | number;
  };
  if (!(await exists(id))) return fail('Unknown Mon.', 404);
  if (key === 'suggestions') {
    // Read the saved set, never use a client-supplied corpus or replacement list.
    const mon = await env.DB.prepare('SELECT * FROM mons WHERE id=?').bind(id).first<Mon>();
    if (!mon || typeof prev !== 'string') return fail('Invalid suggestions request.');
    if (mon.suggestions !== prev) return reply({ mon });
    const query = () => env.DB.prepare('SELECT sets FROM naming_sets WHERE mon=?').bind(id);
    const cached = await query().first<string>('sets');
    const sets: string[][] = cached ? JSON.parse(cached) : [];
    const next = nextNames(sets, prev);
    if (next) return save(id, 'suggestions', JSON.stringify(next), prev);

    const [reference, current] = await env.DB.batch<{ value: string }>([
      env.DB.prepare('SELECT names AS value FROM naming_corpus WHERE id=1'),
      env.DB.prepare("SELECT name AS value FROM mons WHERE name<>''"),
    ]);
    const initial = !prev && typeof value === 'number' ? value : undefined;
    const names = generateNames(
      JSON.parse(reference.results[0]?.value ?? '[]'),
      current.results.map((row) => row.value),
      [...sets.flat(), ...(prev ? JSON.parse(prev) : [])],
      initial,
      !!mon.landscape,
      Math.random,
      prev ? 1 : 3,
    );
    let choices = names;
    if (!prev) {
      // Simultaneous first views must agree on all nine names, even if the
      // first viewer disconnects between preparing and displaying the set.
      const [, stored] = await env.DB.batch<{ sets: string }>([
        env.DB.prepare('INSERT OR IGNORE INTO naming_sets(mon,sets) VALUES (?,?)').bind(
          id,
          JSON.stringify(nameSets(names)),
        ),
        query(),
      ]);
      choices = JSON.parse(stored.results[0].sets)[0];
    }
    return save(id, 'suggestions', JSON.stringify(choices), prev);
  }
  if (key === 'note' && typeof value === 'string' && value.trim() && value.length <= 2000) {
    const author = ((typeof by === 'string' && by.trim()) || 'Curator').slice(0, 40);
    const note = await env.DB.prepare(
      'INSERT INTO notes(mon,body,author,created) VALUES(?,?,?,?) RETURNING *',
    )
      .bind(id, value.trim(), author, Date.now())
      .first<Note>();
    return reply({ note });
  }
  if (key === 'edit' && value === '' && typeof prev === 'string') return save(id, key, '', prev);
  if (typeof key !== 'string' || !validTrait(key, value) || !validTrait(key, prev))
    return fail('Invalid trait.');
  return save(id, key, value, prev);
}
