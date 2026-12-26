import type { TFile } from "obsidian";
import type { TslSettings } from "./types";

/**
 * Score model (defaults):
 *   score = 30% * metadata + 70% * content
 *   metadata = (40% * path + 50% * filename + 10% * timestamp) / 100
 *
 * Each component is in [0,1]; weights are relative and normalised per group,
 * so any numbers work (e.g. 3 / 7 and 4 / 5 / 1 are equivalent).
 */
export function combineScore(
  s: TslSettings,
  pathHit: number,
  filenameHit: number,
  tsHit: number,
  contentHit: number
): number {
  const metaDen = s.pathWeight + s.filenameWeight + s.timestampWeight || 1;
  const meta =
    (s.pathWeight * pathHit + s.filenameWeight * filenameHit + s.timestampWeight * tsHit) / metaDen;
  const den = s.metaWeight + s.contentWeight || 1;
  return (s.metaWeight * meta + s.contentWeight * contentHit) / den;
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
