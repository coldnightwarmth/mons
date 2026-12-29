import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
const name = 'super-metal-mons-gen3';
const records = JSON.parse(fs.readFileSync('private/originals.json'));
const objects = [];
let sql = '';
for (const { id, file } of records) {
  const source = 'original-' + id;
  sql +=
    'INSERT OR IGNORE INTO mons(id,rev,file,source) VALUES (' +
    [id, id, "'" + file.replaceAll("'", "''") + "'", "'" + source + "'"].join(',') +
    ');\n';
  objects.push(
    [source, 'private/mons/' + id + '.png', 'image/png'],
    [source + '.thumb', 'private/thumbs/' + id + '.webp', 'image/webp'],
  );
}
fs.writeFileSync('private/seed.sql', sql);
if (process.argv.includes('--remote')) {
  const done = 'private/uploaded.txt';
  const uploaded = new Set(fs.existsSync(done) ? fs.readFileSync(done, 'utf8').split('\n') : []);
  const send = async () => {
    while (objects.length) {
      const [key, file, type] = objects.shift();
      if (uploaded.has(key)) continue;
      for (let tries = 0; tries < 4; tries++) {
        try {
          await run(
            'node_modules/.bin/wrangler',
            ['r2', 'object', 'put', name + '/' + key, '--file', file, '--content-type', type, '--remote'],
            { env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
          );
          fs.appendFileSync(done, key + '\n');
          break;
        } catch (e) {
          if (tries === 3) console.error(key, e.message.slice(-350));
          else await new Promise((r) => setTimeout(r, 2500));
        }
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, send));
} else {
  const { Miniflare } = await import('miniflare');
  const mf = new Miniflare({
    modules: true,
    script: 'export default {fetch(){return new Response()}}',
    r2Buckets: { BUCKET: name },
    r2Persist: '.wrangler/state/v3/r2',
  });
  try {
    const b = await mf.getR2Bucket('BUCKET');
    for (const [key, file, type] of objects)
      await b.put(key, fs.readFileSync(file), { httpMetadata: { contentType: type } });
  } finally {
    await mf.dispose();
  }
}
