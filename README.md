# Super Metal Mons!! — Gen 3

[Open the gallery](https://coldnightwarmth.github.io/mons/). Access to artwork, annotations, and edits requires a private invite. Anyone with that link can edit. Use **Share** inside the gallery to copy it. Keep the invite out of this repository, issues, and public messages.

## Curating

- Click any Mon to edit its name and traits. Fields autosave independently. Stars and notes are shared. The optional display name for notes is self-reported.
- Use **Type 2** and **Material 2** for a second trait in either category. Choose **None** to clear one. The **Type** and **Material** filters match either slot. Use the numbered filters and sort options to target the second slot. List view and Compare show paired values together. The ZIP includes filled second slots as **Type 2** and **Material 2** attributes and as `type2` and `material2` in `properties.mon`.
- In grid view, toggle **Show names** beside Starred to keep names and type icons visible. On smaller screens, use the tag icon. This preference is saved in your browser and defaults to on for touchscreens. When off, hover over a tile or focus it with the keyboard to reveal the same information. List view always shows names.
- Both type slots can show [mons.link](https://mons.link/) icons in the lower left, even on unnamed pieces. Angel, Demon, Drainer, Mystic and Spirit use their own icons. Secret Rare uses Super Mana. Other types and landscapes have no icon.
- On desktop, hover over a tile or focus it with the keyboard to reveal its ID and controls. These stay visible on touchscreens. Tap the bomb beside the star to disable a piece or enable it again. Disabled pieces turn gray and stay editable. The toolbar counts enabled pieces matching your search and filters. Choose **Filters → Status → Disabled** to see and count just the disabled pieces. The bomb is from [mons.link](https://mons.link/).
- Use **Uniform crop** to trim around the center of the current frame. It keeps the current proportions in Square and Free mode. Drag anywhere inside the frame to move the artwork, including at 100% scale. Exposed areas stay white in previews and downloads. Drag the frame outline or hold Shift while dragging to move the crop itself. The handles resize it. Reduce **Image scale** to add more white space. **View** zoom changes only the editor view.
- Click the sidebar image to open **Crop** or choose a specific tool. Selecting a Mon starts loading the full image. If you open the editor before it’s ready, the saved preview stays visible until the full resolution is available.
- **Brush** has solid and soft white brushes. With **Clone**, tap a source, then paint elsewhere. Use **Pick source** or Alt/Option-click to sample again. Adjust **Hardness** to feather the edges. Turn on **Aligned** to keep the same source offset across separate strokes. Enable **Heal** to blend sampled texture into local lighting when you lift the brush.
- **Smart Heal** looks for a nearby patch with matching edges and texture. It can combine smaller samples when a single patch doesn’t fit. Paint just beyond the flaw and release. Small strokes work best.
- **Liquify** has **Push** for moving pixels and **Blur** for softening details. Switch **Before** and **After** to see the original and the retouched version in the same frame. Undo and redo work throughout the editing session. **Save image** updates the shared result. **Restore** returns to the original upload.
- **Adjust** changes brightness, contrast and saturation. Open **Curves** and drag on the graph to add a point. Lift the curve to brighten particular tones, or pull it down to darken them. The left side controls shadows and the right controls highlights. Select a point to fine-tune with the arrow keys. Hold Shift for larger steps. Delete removes an interior point. Reset the curve independently or use **Reset adjustments** to clear all color adjustments while keeping framing and brush strokes. Everything stays editable after saving.
- Download exports the current crop as a PNG. Gallery thumbnails use the same crop and scale. Batch uploads are available under **Add mons**.

**Filters → Note** selects an exact shared note. Search also looks for text inside notes. **Kind** separates landscapes from Mons, and **Background** filters Mons with or without that trait. Choose **Sort by → Random** to shuffle. Filtering and opening items keep that order until you select Random again or switch sorting.

**Sort by → Color** follows the dominant foreground hue from red through violet and pink. Mostly neutral pieces follow in a single group from white through gray to black. Descending reverses the order. Color uses the latest saved image and ignores the surrounding white space.

Check **Background** to add the attribute `{"trait_type":"Background","value":"True"}`. **Landscape** leaves only Name active. Prior Mon traits stay available if you switch back and are omitted from landscape searches, comparisons, and exports. The landscape flag is stored under `properties.landscape` in the ZIP and the collection fields are preserved.

The header download icon exports all enabled pieces, even when the grid is filtered. It skips both files for disabled pieces and keeps the original numbering. Each PNG has a matching record in the ZIP's `json/` directory. For example, `json/Mons-Gen3-001.json` refers to `../Mons-Gen3-001.png`. The record uses the 111k numbering, collection, attribute and property conventions. Assigned Mon names and traits appear as attributes. Empty fields stay empty under `properties.mon`. Private notes, star flags and access links are excluded.

Trait labels come from [Gen 2 on OpenSea](https://opensea.io/collection/super-metal-mons-gen-2/traits), including secondary slots. Duplicate whitespace variants are combined. The header uses the [GAN rock](https://cdn.lil.org/mons/rocks/gan/6.webp) from [mons.link](https://mons.link/). Font licenses are in `public/type/`.

## Compare

At the bottom of the sidebar, **Compare** shows the current image with six visual neighbors, closest first. In **Gen 1 & 2**, open a match to see its original OpenSea item. The reference set contains all 144 [Gen 1](https://opensea.io/collection/supermetalmons) and 777 [Gen 2](https://opensea.io/collection/super-metal-mons-gen-2) items. Only published traits appear. Multiple values in one category are shown in order.

Switch to **Gen 3** to look for similar pieces across the whole gallery, even outside the current filters. Disabled pieces are labeled. Click a result to open that piece in the sidebar. Compare remembers your selection for this tab. Gen 3 percentages are symmetric and its overall score is separate from the gallery's historical Closeness sort.

The matcher normalizes white margins and compares the figure's silhouette, shading and palette alongside global and foreground features from [DINOv2 Small](https://huggingface.co/facebook/dinov2-small) ([quantized ONNX](https://huggingface.co/Xenova/dinov2-small/tree/c2bb04a51fab207c420665f1946016107bffc701/onnx)). Scores for each feature are standardized over the whole reference set. Labels and names don't influence ranking. The results are visual suggestions and never change any traits.

Each match shows an estimated visual similarity. The catalog average for that image is the 0% baseline and identical visual features score 100%. The percentages measure resemblance and do not estimate the probability that two pieces are related. **Closeness** combines the six percentages using a weighted root mean square. The rank weights are 32, 16, 8, 4, 2 and 1, so the first match has just over half the weight and stronger similarities contribute more.

Choose **Sort by → Closeness** to see scores in grid or list view, closest first. Choose **Ascending** to start with the least similar pieces. Searches and filters narrow the results without changing scores. Scores use the current image, including saved edits. They are kept separate from curated traits and the metadata export.

The gallery loads precomputed Color and Closeness values with each image's metadata. Trait changes keep those values. A new upload or saved edit gets its own scores. If a score is missing, Color reads just that thumbnail and Closeness loads the reference vectors and visual model on demand. Full-model results are shared through the private comparison cache. Gen 3 comparison uses precomputed neighbors while the saved images match the snapshot, then switches to the current gallery's features as images change. If the model is unavailable, Compare indicates it used shape, shading and color. This fallback stays local. Inference uses ONNX Runtime Web. License files are in `public/licenses/`.

To rebuild with Node 24, use `node scripts/compare.mjs work/compare private/manifest.json private/live-thumbs` with local inputs. The manifest is a gallery snapshot and the thumb folder holds `<id>.webp` for each saved image. Put the pinned `model_quantized.onnx` in `work/compare/dinov2.onnx`. Each OpenSea item in `work/compare/data/` has a preview named by a stable ID and an accompanying `<id>.json` containing `id`, `gen`, `name`, `url`, and `traits`. The builder validates both collection counts and writes `index`, `vectors`, `previews` and `model` to `work/compare/out/`. Store these together under the authenticated R2 prefix `compare/v1/`. Always keep them out of the public repository. Newly added images need no rebuild.

## Development

Use Node 24 and run `npm ci`. Create a local-only `.dev.vars` with `LOCAL=true` and `INVITE` set to a new 32-byte random base64url value. Initialize the local database once with `npx wrangler d1 execute DB --local --file worker/schema.sql`. Run `npm run api` and `npm run dev` in separate terminals. Open the local Vite URL under `/mons/` and paste the local invite value.

For existing galleries, apply missing D1 migrations from `worker/migrations/` once each in order before deploying. The first migration adds piece flags, the second adds the disabled flag, `0003_secondary_traits.sql` adds the optional second type and material, and `0004_comparison_cache.sql` adds the shared comparison cache. Apply `0005_gallery_features.sql` for the private Gen 3 image features and `0006_gallery_sort.sql` for precomputed sort values and Gen 3 matches. Fresh installations already include them in `worker/schema.sql`.

The comparison builder also writes `work/compare/out/sort-cache.sql`. Apply that file to the matching private D1 database after a full rebuild. It updates the per-image sort values and replaces the Gen 3 neighbor list without modifying the artwork, gallery revisions, traits or notes.

Run `npm run build` for a type check and production bundle. GitHub Pages serves `docs/` on main. Commit the rebuilt directory with frontend changes. The Worker deploys separately via `npm run deploy:api`. The live Worker secret is set with `npx wrangler secret put INVITE`. Rotating it revokes the previous shared link. Never set the production credential in a Vite variable.

Cloudflare D1 stores metadata, crop settings and notes. Private R2 objects hold originals, retouched images and WebP previews. The Worker checks the invite on every request. A Durable Object notifies connected clients over WebSockets. Clients fetch changed records by revision, including after reconnects. Concurrent edits to different fields merge. A stale write to the same field or image returns a conflict.

The original batch import is separate from deployment. Do not reseed a live collection. All subsequent imports use the gallery uploader.
