# Super Metal Mons!! — Gen 3

[Open the gallery](https://coldnightwarmth.github.io/mons/). Access to artwork, annotations, and edits requires a private invite. Anyone with that link can edit. Use **Share** inside the gallery to copy it. Keep the invite out of this repository, issues, and public messages.

## Curating

- Click any Mon to edit its name and traits. Fields autosave independently. Stars and notes are shared. The optional display name for notes is self-reported.
- Use **Crop** to adjust the frame. Reduce **Image scale** to add white space. With the full frame selected, drag the smaller image into position. **View** zoom changes only the editor view.
- The white brush has solid and soft edges. Liquify pushes pixels along a drag. Undo and redo work throughout the editing session. **Save image** updates the shared result. **Restore** returns to the original upload.
- Download exports the current crop as a PNG. Gallery thumbnails use the same crop and scale. Batch uploads are available under **Add mons**.

The header download icon exports all saved images, even when the grid is filtered. Each PNG has a matching record in the ZIP's `json/` directory. For example, `json/Mons-Gen3-001.json` refers to `../Mons-Gen3-001.png`. The record uses the 111k numbering, collection, attribute and property conventions. Assigned Mon names and traits appear as attributes. Empty fields stay empty under `properties.mon`. Private notes, star flags and access links are excluded.

Trait labels come from [Gen 2 on OpenSea](https://opensea.io/collection/super-metal-mons-gen-2/traits), including secondary slots. Duplicate whitespace variants are combined. The header uses the [GAN rock](https://cdn.lil.org/mons/rocks/gan/6.webp) from [mons.link](https://mons.link/). Font licenses are in `public/type/`.

## Development

Use Node 24 and run `npm ci`. Create a local-only `.dev.vars` with `LOCAL=true` and `INVITE` set to a new 32-byte random base64url value. Initialize the local database once with `npx wrangler d1 execute DB --local --file worker/schema.sql`. Run `npm run api` and `npm run dev` in separate terminals. Open the local Vite URL under `/mons/` and paste the local invite value.

Run `npm run build` for a type check and production bundle. GitHub Pages serves `docs/` on main. Commit the rebuilt directory with frontend changes. The Worker deploys separately via `npm run deploy:api`. The live Worker secret is set with `npx wrangler secret put INVITE`. Rotating it revokes the previous shared link. Never set the production credential in a Vite variable.

Cloudflare D1 stores metadata, crop settings and notes. Private R2 objects hold originals, retouched images and WebP previews. The Worker checks the invite on every request. A Durable Object notifies connected clients over WebSockets. Clients fetch changed records by revision, including after reconnects. Concurrent edits to different fields merge. A stale write to the same field or image returns a conflict.

The original batch import is separate from deployment. Do not reseed a live collection. All subsequent imports use the gallery uploader.
