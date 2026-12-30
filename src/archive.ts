import { BlobReader, BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { traitFields, labels, fileKey, hasBackground, tag, type Mon, type Box } from './model';
import { artwork, snapshot } from './sync';
import { blobOf, cropped } from './media';

function metadata(m: Mon, filename: string, width: number, height: number, created: string) {
  const id = tag(m.id).slice(1);
  const attributes = [
    { trait_type: 'collection block', value: 'Super Metal Mons!!' },
    { trait_type: 'collection style', value: 'Gen 3' },
    ...['name' as const, ...(m.landscape ? [] : traitFields)]
      .filter((k) => m[k]?.trim())
      .map((k) => ({ trait_type: labels[k], value: m[k] })),
    ...(hasBackground(m) ? [{ trait_type: labels.background, value: 'True' }] : []),
  ];
  return {
    name: '111k #' + id,
    collection: { name: '111k' },
    description: 'Super Metal Mons!! Gen 3' + (m.name.trim() ? ' · ' + m.name.trim() : ''),
    image: '../' + filename,
    attributes,
    properties: {
      id,
      number: m.id,
      batch: 'Super Metal Mons!! Gen 3',
      created,
      canvas: { width, height, background: '#ffffff' },
      ...(m.landscape ? { landscape: true } : {}),
      mon: m.landscape
        ? { name: m.name }
        : {
            name: m.name,
            type: m.type,
            ...(m.type2 ? { type2: m.type2 } : {}),
            material: m.material,
            ...(m.material2 ? { material2: m.material2 } : {}),
            personality: m.personality,
            'GAN Brilliance': m.brilliance,
            ...(hasBackground(m) ? { Background: 'True' } : {}),
          },
      source_filename: m.file,
      crop: m.crop ? JSON.parse(m.crop) : null,
    },
  };
}

async function imageFor(m: Mon, signal: AbortSignal) {
  let file: Blob | undefined;
  for (let i = 0; i < 3; i++) {
    signal.throwIfAborted();
    try {
      file = await artwork(fileKey(m), signal);
      break;
    } catch {
      if (i < 2) await new Promise((r) => setTimeout(r, 350 * (i + 1)));
    }
  }
  signal.throwIfAborted();
  if (!file) throw new Error('Could not load ' + tag(m.id) + '. Check your connection and retry.');
  // Copy full unedited PNGs directly, preserving pixels and avoiding an expensive canvas pass.
  if (!m.crop && file.type === 'image/png') {
    const header = new DataView(await file.slice(0, 24).arrayBuffer());
    return { blob: file, width: header.getUint32(16), height: header.getUint32(20) };
  }
  const image = await createImageBitmap(file);
  try {
    const box: Box | undefined = m.crop ? JSON.parse(m.crop) : undefined;
    const canvas = cropped(image, box);
    const blob = await blobOf(canvas);
    const { width, height } = canvas;
    canvas.width = canvas.height = 1;
    return { blob, width, height };
  } finally {
    image.close();
  }
}
export async function createArchive(signal: AbortSignal, progress: (n: number, total: number) => void) {
  const mons = (await snapshot(signal)).filter((m) => !m.disabled);
  if (!mons.length) throw new Error('No enabled Mons to export.');
  const created = new Date().toISOString();
  const zip = new ZipWriter(new BlobWriter('application/zip'), { level: 0, useWebWorkers: false });
  const group = 4;
  progress(0, mons.length);
  // Freeze the saved object keys once. New edits to other clients cannot change a file mid-export.
  for (let i = 0; i < mons.length; i += group) {
    const page = mons.slice(i, i + group);
    const images = await Promise.all(page.map((m) => imageFor(m, signal)));
    for (const [j, m] of page.entries()) {
      signal.throwIfAborted();
      const { blob, width, height } = images[j];
      const stem = 'Mons-Gen3-' + tag(m.id).slice(1);
      const info = metadata(m, stem + '.png', width, height, created);
      await zip.add(stem + '.png', new BlobReader(blob), { signal });
      await zip.add('json/' + stem + '.json', new TextReader(JSON.stringify(info, null, 2) + '\n'), {
        signal,
      });
      progress(i + j + 1, mons.length);
    }
  }
  return zip.close();
}
