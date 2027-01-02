/**
 * LITE — the compact binary index (L2).
 *
 * Data structure (all typed arrays, no JS object graph, no JSON):
 *   vocab      string[]       sorted terms
 *   offsets    Uint32Array    vocab.length+1 — slice of postings per term
 *   postings   Uint32Array    packed (docId << 12) | (field << 10) | tf
 *                              field: 0 path (full path incl. filename), 1 tag, 2 content
 *                              tf capped 1023
 *   docLen     Uint32Array    content token count per doc
 *
 * Tags come from Obsidian's metadataCache: inline #tags (cache.tags) plus
 * frontmatter tags/tag (string or list). They are tokenized like text, so a
 * tag `project/obsidian` is searchable as `project` and `obsidian`.
 *
 * The whole snapshot is stored in IndexedDB as a structured-clone object
 * (typed arrays stay binary) — no JSON.parse/stringify spike.
 *
 * Scoring is the same weighted model as Feather:
 *   score = (tagWeight*tag + contentWeight*content + pathWeight*path + timestampWeight*ts) / sum
 *
 * Query: prefix range via binary search on `vocab` (capped 50 terms per query term),
 *        no fuzzy matching.
 */
import type { App, TFile } from "obsidian";
import type { SearchHit, TslSettings } from "./types";
import { tokenize, lowerBound } from "./tokenize";
import { combineScore, contentScore, queryDate, datesOf, getTagsForFile } from "./score";

const F_PATH = 0;
const F_TAG = 1;
const F_CONTENT = 2;

export const SNAPSHOT_VERSION = 2;

export interface LiteSnapshot {
  version: number;
  savedAt: number;
  paths: string[];
  mtimes: number[];
  vocab: string[];
  offsets: Uint32Array;
  postings: Uint32Array;
  docLen: Uint32Array;
}

function pack(docId: number, field: number, tf: number): number {
  return (docId << 12) | (field << 10) | (tf > 1023 ? 1023 : tf);
}

const sleep = (ms = 0) => new Promise<void>(r => window.setTimeout(r, ms));

export async function buildLiteSnapshot(
  app: App,
  onProgress?: (done: number, total: number) => void
): Promise<LiteSnapshot> {
  const files = app.vault.getMarkdownFiles();
  const termMap = new Map<string, number[]>();
  const docLen = new Uint32Array(files.length);

  const push = (term: string, docId: number, field: number, tf: number) => {
    let arr = termMap.get(term);
    if (!arr) {
      arr = [];
      termMap.set(term, arr);
    }
    arr.push(docId, field, tf);
  };

  const countTokens = (text: string): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const t of tokenize(text)) counts.set(t, (counts.get(t) ?? 0) + 1);
    return counts;
  };

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const text = await app.vault.cachedRead(f);
    const tokens = tokenize(text);
    docLen[i] = tokens.length;

    const counts = new Map<string, number>();
    for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1);
    for (const [t, c] of counts) push(t, i, F_CONTENT, c);

    // path = full path (directories + filename)
    for (const [t, c] of countTokens(f.path)) push(t, i, F_PATH, c);
    // tags from metadataCache
    for (const [t, c] of countTokens(getTagsForFile(app, f).join(" "))) push(t, i, F_TAG, c);

    if (i % 100 === 0) {
      onProgress?.(i, files.length);
      await sleep(0);
    }
  }

  // flatten into CSR
  const vocab = [...termMap.keys()].sort();
  const offsets = new Uint32Array(vocab.length + 1);
  let total = 0;
  for (let i = 0; i < vocab.length; i++) {
    offsets[i] = total;
    total += termMap.get(vocab[i])!.length / 3;
  }
  offsets[vocab.length] = total;

  const postings = new Uint32Array(total);
  let k = 0;
  for (let i = 0; i < vocab.length; i++) {
    const arr = termMap.get(vocab[i])!;
    for (let j = 0; j < arr.length; j += 3) postings[k++] = pack(arr[j], arr[j + 1], arr[j + 2]);
  }

  return {
    version: SNAPSHOT_VERSION,
    savedAt: Date.now(),
    paths: files.map(f => f.path),
    mtimes: files.map(f => f.stat.mtime),
    vocab,
    offsets,
    postings,
    docLen,
  };
}

export function liteSearch(
  snap: LiteSnapshot,
  settings: TslSettings,
  query: string,
  filesByPath: Map<string, TFile>
): SearchHit[] {
  const terms = tokenize(query);
  if (!terms.length) return [];
  const qDate = queryDate(query);
  const n = terms.length;

  interface Stat {
    p: number;
    g: number; // tag
    c: number;
    tf: number;
  }
  const stats = new Map<number, Stat>();
  const get = (d: number): Stat => {
    let s = stats.get(d);
    if (!s) {
      s = { p: 0, g: 0, c: 0, tf: 0 };
      stats.set(d, s);
    }
    return s;
  };

  for (const term of terms) {
    const pathDocs = new Set<number>();
    const tagDocs = new Set<number>();
    const contentDocs = new Map<number, number>();

    let vi = lowerBound(snap.vocab, term);
    let used = 0;
    while (vi < snap.vocab.length && snap.vocab[vi].startsWith(term) && used < 50) {
      used++;
      const start = snap.offsets[vi];
      const end = snap.offsets[vi + 1];
      for (let k = start; k < end; k++) {
        const p = snap.postings[k];
        const doc = p >>> 12;
        const field = (p >> 10) & 3;
        const tf = p & 1023;
        if (field === F_PATH) pathDocs.add(doc);
        else if (field === F_TAG) tagDocs.add(doc);
        else contentDocs.set(doc, (contentDocs.get(doc) ?? 0) + tf);
      }
      vi++;
    }

    for (const d of pathDocs) get(d).p++;
    for (const d of tagDocs) get(d).g++;
    for (const [d, tf] of contentDocs) {
      const s = get(d);
      s.c++;
      s.tf += tf;
    }
  }

  const hits: SearchHit[] = [];
  for (const [doc, s] of stats) {
    const path = snap.paths[doc];
    const f = filesByPath.get(path);
    const tHit = qDate && f ? (datesOf(f).some(d => d.startsWith(qDate)) ? 1 : 0) : 0;
    const score = combineScore(
      settings,
      s.p / n,
      s.g / n,
      tHit,
      contentScore(s.c, n, s.tf)
    );
    if (score > 0) {
      hits.push({ path, title: f?.basename ?? path.split("/").pop() ?? path, score });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, settings.maxResults);
}

// ---------------------------------------------------------------------------
// IndexedDB persistence (structured clone → typed arrays stay binary)
// ---------------------------------------------------------------------------

const DB_NAME = "text-search-lite";
const STORE = "index";
const KEY = "lite";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open lite index database"));
  });
}

export async function loadLiteSnapshot(): Promise<LiteSnapshot | null> {
  try {
    const db = await openDb();
    return await new Promise<LiteSnapshot | null>(resolve => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve((req.result as LiteSnapshot) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveLiteSnapshot(snap: LiteSnapshot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>(resolve => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(snap, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (e) {
    console.error("text-search-lite: cannot save lite snapshot", e);
  }
}

export async function clearLiteSnapshot(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>(resolve => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* ignore */
  }
}
