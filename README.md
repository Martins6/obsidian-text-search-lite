# Obsidian Text Search Lite

Lightweight vault text search for Obsidian, built to stay memory-safe on iPhone.
Two engines, switchable in settings:

| Engine | What it is | Memory |
|---|---|---|
| **Feather** (default) | streaming scan, **no index** | a few MB |
| **Lite** | compact binary inverted index | ~1.5 MB on a 2k-note vault |

Plugin id: `obsidian-text-search-lite`.

## Scoring (both engines)

```
score = metaWeight × metadata + contentWeight × content

metadata = (pathWeight × path + filenameWeight × filename + timestampWeight × timestamp) ÷ Σ
```

Defaults (reconfigurable in Settings → Text Search Lite → Weights):

| weight | default |
|---|---:|
| metadata | 30 |
| content | 70 |
| path (inside metadata) | 40 |
| filename (inside metadata) | 50 |
| timestamp `YYYY-MM-DD` (inside metadata) | 10 |

- **path** = directory tokens of the file path
- **filename** = tokens of the basename
- **timestamp** = the note's date (filename date or mtime date), matched when the query contains a
  `YYYY-MM` or `YYYY-MM-DD` fragment
- **content** = content tokens, `coverage × (0.5 + 0.5·tf/(tf+1))`

Weights are relative — they're normalised inside each group, so `3/7` and `30/70` behave the same.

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
| `postings` | `Uint32Array` | packed `(docId << 12) \| (field << 10) \| tf` — field 0 path, 1 filename, 2 content |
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
| Lite index size | 45,179 terms · 299,995 postings · 1.39 MB typed arrays (+0.4 MB vocab) |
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
`<vault>/.obsidian/plugins/obsidian-text-search-lite/` and enable the plugin.

## Limitations

- Text (`.md`) only — no PDF/OCR/image indexing.
- No fuzzy typo tolerance; prefix matching only.
- Lite rebuilds the whole index when the vault changed (no incremental diff).
