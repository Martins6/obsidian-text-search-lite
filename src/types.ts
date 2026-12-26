export type TslMode = "feather" | "lite";

export interface TslSettings {
  /** "feather" = streaming scan, no index. "lite" = compact binary index. */
  mode: TslMode;

  // ---- weights (relative, normalised per group) ----
  /** total weight of the metadata group (default 30) */
  metaWeight: number;
  /** total weight of content (default 70) */
  contentWeight: number;
  /** inside metadata: path (default 40) */
  pathWeight: number;
  /** inside metadata: filename (default 50) */
  filenameWeight: number;
  /** inside metadata: timestamp YYYY-MM-DD (default 10) */
  timestampWeight: number;

  // ---- feather ----
  /** max time (ms) a feather content scan may spend before stopping (default 1500) */
  scanBudgetMs: number;
  /** files read per tick in feather (default 25) */
  batchSize: number;

  // ---- shared ----
  /** max results returned to the modal (default 30) */
  maxResults: number;
}

export const DEFAULT_SETTINGS: TslSettings = {
  mode: "feather",
  metaWeight: 30,
  contentWeight: 70,
  pathWeight: 40,
  filenameWeight: 50,
  timestampWeight: 10,
  scanBudgetMs: 1500,
  batchSize: 25,
  maxResults: 30,
};

export interface SearchHit {
  path: string;
  title: string;
  score: number;
  excerpt?: string;
}
