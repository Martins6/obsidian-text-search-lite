/**
 * FEATHER — the streaming, no-index engine.
 *
 * 1. metadata pass (sync, no IO): score path / filename / timestamp for every note
 *    by binary-searching sorted token arrays — shown immediately.
 * 2. content pass (async, chunked): read files in batches via vault.cachedRead,
 *    tokenize each text, sort the tokens, count query terms with binary search
 *    (token binary matching). Results update after every batch, and the scan
 *    stops when the time budget is reached or the query changes.
 *
 * Score = metaWeight * metadata + contentWeight * content
 *   metadata = (pathWeight*path + filenameWeight*filename + timestampWeight*ts) / sum
 */
import type { App, TFile } from "obsidian";
import type { SearchHit, TslSettings } from "./types";
import { tokenize, sortedTokens, countPrefix } from "./tokenize";
import { combineScore, contentScore, queryDate, datesOf } from "./score";

export interface FeatherOptions {
  alive: () => boolean;
  onUpdate: (hits: SearchHit[], status: string) => void;
}

interface Row {
  file: TFile;
  path: string;
  title: string;
  pHit: number;
  fHit: number;
  tHit: number;
  tf: number;
  matched: number;
  score: number;
}

const sleep = (ms = 0) => new Promise<void>(r => setTimeout(r, ms));

export async function runFeather(
  app: App,
  settings: TslSettings,
  query: string,
  opts: FeatherOptions
): Promise<void> {
  const terms = tokenize(query);
  if (!terms.length) {
    opts.onUpdate([], "");
    return;
  }
  const qDate = queryDate(query);
  const files = app.vault.getMarkdownFiles();
  const nTerms = terms.length;

  // ---- 1. metadata pass (no IO) ----
  const rows: Row[] = files.map(file => {
    const dirToks = sortedTokens(file.parent?.path ?? "");
    const nameToks = sortedTokens(file.basename);
    let pm = 0;
    let fm = 0;
    for (const t of terms) {
      if (countPrefix(dirToks, t) > 0) pm++;
      if (countPrefix(nameToks, t) > 0) fm++;
    }
    const tHit = qDate && datesOf(file).some(d => d.startsWith(qDate)) ? 1 : 0;
    return {
      file,
      path: file.path,
      title: file.basename,
      pHit: pm / nTerms,
      fHit: fm / nTerms,
      tHit,
      tf: 0,
      matched: 0,
      score: 0,
    };
  });

  const emit = (status: string) => {
    for (const r of rows) {
      r.score = combineScore(
        settings,
        r.pHit,
        r.fHit,
        r.tHit,
        contentScore(r.matched, nTerms, r.tf)
      );
    }
    const hits: SearchHit[] = rows
      .filter(r => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, settings.maxResults)
      .map(r => ({ path: r.path, title: r.title, score: r.score }));
    opts.onUpdate(hits, status);
  };

  emit(`metadata — ${files.length} files`);

  // ---- 2. content pass (streaming) ----
  const t0 = performance.now();
  const bs = Math.max(1, Math.floor(settings.batchSize) || 25);
  let done = 0;

  for (let i = 0; i < rows.length; i += bs) {
    if (!opts.alive()) return;
    const batch = rows.slice(i, i + bs);
    const texts = await Promise.all(
      batch.map(r => app.vault.cachedRead(r.file).catch(() => ""))
    );
    for (let j = 0; j < batch.length; j++) {
      const toks = sortedTokens(texts[j]);
      let tf = 0;
      let matched = 0;
      for (const t of terms) {
        const c = countPrefix(toks, t);
        if (c) {
          tf += c;
          matched++;
        }
      }
      batch[j].tf = tf;
      batch[j].matched = matched;
    }
    done += batch.length;
    emit(`scanning content… ${done}/${rows.length}`);

    if (performance.now() - t0 > settings.scanBudgetMs) {
      emit(
        `time budget reached — ${done}/${rows.length} files scanned in ${Math.round(
          performance.now() - t0
        )} ms`
      );
      return;
    }
    await sleep(0);
  }

  emit(`done — ${rows.length} files in ${Math.round(performance.now() - t0)} ms`);
}
