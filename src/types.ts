export type TslMode = "feather" | "lite";

export interface TslSettings {
  /** "feather" = streaming scan, no index. "lite" = compact binary index. */
  mode: TslMode;

  // ---- weights (relative, normalised across the 4 components) ----
  /** tag weight (default 30) */
  tagWeight: number;
  /** content weight (default 40) */
  contentWeight: number;
  /** path weight — full path incl. filename (default 20) */
  pathWeight: number;
  /** timestamp YYYY-MM-DD weight (default 10) */
  timestampWeight: number;

  // ---- feather ----
  /** max time (ms) a feather content scan may spend before stopping (default 1500) */
  scanBudgetMs: number;
  /** files read per tick in feather (default 25) */
  batchSize: number;

  // ---- shared ----
  /** max results returned to the modal (default 30) */
  maxResults: number;

  /** settings schema version (migration marker) */
  settingsVersion: number;
}

export const SETTINGS_VERSION = 2;

export const DEFAULT_SETTINGS: TslSettings = {
  mode: "feather",
  tagWeight: 30,
  contentWeight: 40,
  pathWeight: 20,
  timestampWeight: 10,
  scanBudgetMs: 1500,
  batchSize: 25,
  maxResults: 30,
  settingsVersion: SETTINGS_VERSION,
};

export interface SearchHit {
  path: string;
  title: string;
  score: number;
  excerpt?: string;
}
