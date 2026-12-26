import { Plugin, TFile } from "obsidian";
import { DEFAULT_SETTINGS, TslSettings, type SearchHit } from "./types";
import { SearchModal } from "./modal";
import { TslSettingTab } from "./settings";
import { runFeather } from "./feather";
import {
  buildLiteSnapshot,
  clearLiteSnapshot,
  liteSearch,
  loadLiteSnapshot,
  saveLiteSnapshot,
  type LiteSnapshot,
} from "./lite";

export default class TextSearchLitePlugin extends Plugin {
  settings: TslSettings = { ...DEFAULT_SETTINGS };
  liteSnapshot: LiteSnapshot | null = null;

  async onload(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    this.addSettingTab(new TslSettingTab(this.app, this));

    this.addCommand({
      id: "open-search",
      name: "Search text",
      callback: () => new SearchModal(this.app, this).open(),
    });

    this.addRibbonIcon("search", "Text Search Lite", () => new SearchModal(this.app, this).open());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private snapshotMatches(snap: LiteSnapshot, files: TFile[]): boolean {
    if (snap.paths.length !== files.length) return false;
    const m = new Map<string, number>();
    for (let i = 0; i < snap.paths.length; i++) m.set(snap.paths[i], snap.mtimes[i]);
    for (const f of files) if (m.get(f.path) !== f.stat.mtime) return false;
    return true;
  }

  /** Return a lite snapshot matching the vault: load from IDB, rebuild when stale. */
  async ensureLiteIndex(onProgress?: (done: number, total: number) => void): Promise<LiteSnapshot> {
    const files = this.app.vault.getMarkdownFiles();
    let snap = this.liteSnapshot ?? (await loadLiteSnapshot());
    if (snap && this.snapshotMatches(snap, files)) {
      this.liteSnapshot = snap;
      return snap;
    }
    snap = await buildLiteSnapshot(this.app, onProgress);
    await saveLiteSnapshot(snap);
    this.liteSnapshot = snap;
    return snap;
  }

  async rebuildLiteIndex(onProgress?: (done: number, total: number) => void): Promise<LiteSnapshot> {
    this.liteSnapshot = null;
    await clearLiteSnapshot();
    return this.ensureLiteIndex(onProgress);
  }

  async clearLiteIndex(): Promise<void> {
    this.liteSnapshot = null;
    await clearLiteSnapshot();
  }

  // ---- public API (also used for console / eval testing) ----

  /** Run a Feather search and return the final results. */
  async searchFeather(query: string): Promise<SearchHit[]> {
    let hits: SearchHit[] = [];
    await runFeather(this.app, this.settings, query, {
      alive: () => true,
      onUpdate: h => {
        hits = h;
      },
    });
    return hits;
  }

  /** Run a Lite search (ensures the index exists first). */
  async searchLite(query: string): Promise<SearchHit[]> {
    const snap = await this.ensureLiteIndex();
    const filesByPath = new Map<string, TFile>();
    for (const f of this.app.vault.getMarkdownFiles()) filesByPath.set(f.path, f);
    return liteSearch(snap, this.settings, query, filesByPath);
  }
}
