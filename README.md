# Obsidian Text Search Lite

Lightweight vault text search for Obsidian, built to stay memory-safe on iPhone.
Two engines, switchable in settings:

| Engine | What it is | Memory |
|---|---|---|
| **Feather** (default) | streaming scan, **no index** | a few MB |
| **Lite** | compact binary inverted index | ~1.5 MB on a 2k-note vault |

Plugin id: `text-search-lite`.

## Scoring (both engines)

```
score = (tagWeight × tag + contentWeight × content + pathWeight × path + timestampWeight × timestamp) ÷ Σ
```

Defaults (reconfigurable in Settings → Text Search Lite → Weights):

| weight | default |
|---|---:|
| tag | 30 |
| content | 40 |
| path | 20 |
| timestamp `YYYY-MM-DD` | 10 |

- **tag** = tags from Obsidian's `metadataCache`: inline `#tags` + frontmatter `tags:` / `tag:`
  (tokenized, so `project/obsidian` is searchable as `project` and `obsidian`)
- **content** = content tokens, `coverage × (0.5 + 0.5·tf/(tf+1))`
- **path** = tokens of the full path, filename included
- **timestamp** = the note's date (filename date or mtime date), matched when the query contains a
  `YYYY-MM` or `YYYY-MM-DD` fragment

Weights are relative — they're normalised by their sum, so `3/4/2/1` and `30/40/20/10` are the same.

## Feather — streaming, no index

1. **metadata pass** (sync, no IO): scores path / filename / timestamp for every note by
   **binary-searching sorted token arrays** — results appear immediately.
2. **content pass** (async): reads files in batches via `vault.cachedRead` (default 25 files per
   tick), tokenises each text, sorts its tokens, and counts query terms with binary search
   (`lowerBound`/`upperBound` — "token binary matching"). Results update after every batch.
   The scan stops at `scanBudgetMs` (default 1500 ms) or when the query changes.

## Lite — compact binary index

One flat, hand-rolled inverted index (no MiniSearch, no JSON):

| array | type | what |
|---|---|---|
| `vocab` | `string[]` | sorted terms |
| `offsets` | `Uint32Array` | slice of postings per term |
| `postings` | `Uint32Array` | packed `(docId << 12) \| (field << 10) \| tf` — field 0 path, 1 tag, 2 content |
| `docLen` | `Uint32Array` | content token count per doc |

- Prefix search = binary search over `vocab` (capped at 50 terms per query term); **no fuzzy**.
- The whole snapshot is stored in IndexedDB via structured clone — the typed arrays stay binary,
  so there is no `JSON.stringify` / `JSON.parse` memory spike (that is what kills Omnisearch on iOS).
- The snapshot is checked against vault mtimes on every search; if files changed it rebuilds
  (chunked, yielding every 100 files).

## Measured on a 2,145-note vault (5.9 MB of markdown, ~943k tokens)

| | |
|---|---:|
| Feather full scan | ~500 ms (M-series Mac) |
| Lite index build | ~240 ms |
| Lite search | ~1–2 ms warm, ~11 ms after reload (IDB load) |
| Lite index size | 45,179 terms · 306,704 postings · 1.42 MB typed arrays (+0.4 MB vocab) |
| For comparison: Omnisearch MiniSearch heap | ~34 MB, `toJSON` peak ~335 MB |

## Commands

- **Text Search Lite: Search text** (command palette) / ribbon icon — opens the search modal.
- Arrow ↑/↓ to select, Enter to open, click to open.

## Build

```bash
npm install
npm run build     # → main.js (12 KB)
```

## Install

Copy `main.js`, `manifest.json`, `styles.css` into
`<vault>/.obsidian/plugins/text-search-lite/` and enable the plugin.

## Limitations

- Text (`.md`) only — no PDF/OCR/image indexing.
- No fuzzy typo tolerance; prefix matching only.
- Lite rebuilds the whole index when the vault changed (no incremental diff).

## Vault access

Text Search Lite searches your whole vault, so it enumerates all Markdown file paths
(`app.vault.getMarkdownFiles()`) and reads their text — either while streaming a Feather search
or while building the Lite index. Everything stays on device: the plugin makes no network
requests and collects no telemetry.

## Licence

Released under the MIT licence — see [LICENSE](LICENSE).
