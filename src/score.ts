import type { App, TFile } from "obsidian";
import type { TslSettings } from "./types";

/**
 * Score model (flat weights, defaults):
 *   score = (30×tag + 40×content + 20×path + 10×timestamp) / 100
 *
 * Each component is in [0,1]. Weights are relative and normalised by their
 * sum, so any numbers work (e.g. 3/4/2/1 is the same as 30/40/20/10).
 */
export function combineScore(
  s: TslSettings,
  pathHit: number,
  tagHit: number,
  tsHit: number,
  contentHit: number
): number {
  const den = s.pathWeight + s.tagWeight + s.timestampWeight + s.contentWeight || 1;
  return (
    (s.pathWeight * pathHit +
      s.tagWeight * tagHit +
      s.timestampWeight * tsHit +
      s.contentWeight * contentHit) /
    den
  );
}

/**
 * contentHit in [0,1]: coverage (fraction of query terms found) times a
 * saturating strength factor tf/(tf+1) → 0.5..1.
 */
export function contentScore(matchedTerms: number, termCount: number, tfTotal: number): number {
  if (!termCount || matchedTerms === 0) return 0;
  const coverage = matchedTerms / termCount;
  const strength = tfTotal / (tfTotal + 1);
  return coverage * (0.5 + 0.5 * strength);
}

/** local date as YYYY-MM-DD */
export function dateOfMs(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

/** date fragments in a query, e.g. "2026-12" or "2026-12-25" */
export function queryDate(query: string): string | null {
  const m = query.match(/\d{4}-\d{2}(?:-\d{2})?/);
  return m ? m[0] : null;
}

/** date strings that represent a note: filename date (if any) + mtime date */
export function datesOf(file: TFile): string[] {
  const out: string[] = [];
  const m = file.basename.match(/\d{4}-\d{2}-\d{2}/);
  if (m) out.push(m[0]);
  out.push(dateOfMs(file.stat.mtime));
  return out;
}

/**
 * All tags of a note, from Obsidian's metadataCache:
 *   - inline hashtags (`#foo/bar`) → `cache.tags[].tag`
 *   - frontmatter `tags:` / `tag:` (string, or list of strings)
 * Returns them without the leading '#'.
 */
export function getTagsForFile(app: App, file: TFile): string[] {
  const cache = app.metadataCache.getFileCache(file);
  if (!cache) return [];
  const out: string[] = [];

  for (const t of cache.tags ?? []) {
    if (t?.tag) out.push(t.tag);
  }

  const fm: unknown = cache.frontmatter;
  if (fm && typeof fm === "object") {
    const data = fm as Record<string, unknown>;
    for (const key of ["tags", "tag"]) {
      const v = data[key];
      if (typeof v === "string") out.push(...v.split(/[,\s]+/));
      else if (Array.isArray(v)) {
        for (const x of v) if (typeof x === "string") out.push(x);
      }
    }
  }

  return out.map(t => t.replace(/^#/, "").trim()).filter(Boolean);
}
