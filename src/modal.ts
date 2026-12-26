import { App, Modal, TFile } from "obsidian";
import type TextSearchLitePlugin from "./main";
import { runFeather } from "./feather";
import { liteSearch } from "./lite";
import type { SearchHit } from "./types";

function makeExcerpt(text: string, terms: string[], before = 100, after = 300): string {
  const lower = text.toLowerCase();
  let idx = -1;
  for (const t of terms) {
    const i = lower.indexOf(t);
    if (i >= 0 && (idx === -1 || i < idx)) idx = i;
  }
  if (idx === -1) return "";
  const start = Math.max(0, idx - before);
  const end = Math.min(text.length, idx + after);
  return (
    (start > 0 ? "…" : "") +
    text.slice(start, end).replace(/\s+/g, " ").trim() +
    (end < text.length ? "…" : "")
  );
}

export class SearchModal extends Modal {
  private inputEl!: HTMLInputElement;
  private statusEl!: HTMLElement;
  private listEl!: HTMLElement;
  private results: SearchHit[] = [];
  private selected = 0;
  private generation = 0;
  private debounceTimer: number | null = null;

  constructor(app: App, private plugin: TextSearchLitePlugin) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.addClass("tsl-modal");

    this.inputEl = contentEl.createEl("input", {
      type: "text",
      cls: "tsl-input",
      attr: { placeholder: "Search text…", spellcheck: "false" },
    });
    this.statusEl = contentEl.createDiv({ cls: "tsl-status" });
    this.listEl = contentEl.createDiv({ cls: "tsl-results" });

    this.inputEl.addEventListener("input", () => {
      if (this.debounceTimer) window.clearTimeout(this.debounceTimer);
      this.debounceTimer = window.setTimeout(() => void this.run(this.inputEl.value), 120);
    });

    this.inputEl.addEventListener("keydown", evt => {
      if (evt.key === "ArrowDown") {
        evt.preventDefault();
        this.move(1);
      } else if (evt.key === "ArrowUp") {
        evt.preventDefault();
        this.move(-1);
      } else if (evt.key === "Enter") {
        evt.preventDefault();
        this.openSelected();
      }
    });

    window.setTimeout(() => this.inputEl.focus(), 10);
  }

  onClose(): void {
    this.generation++;
    if (this.debounceTimer) window.clearTimeout(this.debounceTimer);
    this.contentEl.empty();
  }

  private async run(query: string): Promise<void> {
    const gen = ++this.generation;
    const alive = () => gen === this.generation;
    const q = query.trim();
    if (!q) {
      this.results = [];
      this.render();
      this.statusEl.setText("");
      return;
    }

    if (this.plugin.settings.mode === "lite") {
      this.statusEl.setText("Lite: checking index…");
      const snap = await this.plugin.ensureLiteIndex((d, t) => {
        if (alive()) this.statusEl.setText(`Lite: indexing ${d}/${t}…`);
      });
      if (!alive()) return;

      const filesByPath = new Map<string, TFile>();
      for (const f of this.app.vault.getMarkdownFiles()) filesByPath.set(f.path, f);
      const t0 = performance.now();
      const hits = liteSearch(snap, this.plugin.settings, q, filesByPath);
      this.results = hits;
      this.selected = 0;
      this.render();
      this.statusEl.setText(
        `lite — ${hits.length} results in ${Math.round(performance.now() - t0)} ms`
      );
      void this.fillExcerpts(hits, q, gen);
    } else {
      await runFeather(this.app, this.plugin.settings, q, {
        alive,
        onUpdate: (hits, status) => {
          if (!alive()) return;
          this.results = hits;
          if (this.selected >= hits.length) this.selected = Math.max(0, hits.length - 1);
          this.render();
          this.statusEl.setText(status);
        },
      });
      if (alive()) void this.fillExcerpts(this.results, q, gen);
    }
  }

  private async fillExcerpts(hits: SearchHit[], query: string, gen: number): Promise<void> {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    let changed = false;
    for (let i = 0; i < Math.min(hits.length, 15); i++) {
      if (gen !== this.generation) return;
      const h = hits[i];
      if (h.excerpt !== undefined) continue;
      const f = this.app.vault.getAbstractFileByPath(h.path);
      if (!(f instanceof TFile)) continue;
      try {
        const text = await this.app.vault.cachedRead(f);
        h.excerpt = makeExcerpt(text, terms);
        changed = true;
      } catch {
        /* ignore */
      }
    }
    if (changed && gen === this.generation) this.render();
  }

  private render(): void {
    this.listEl.empty();
    this.results.forEach((h, i) => {
      const item = this.listEl.createDiv({
        cls: "tsl-result" + (i === this.selected ? " selected" : ""),
      });
      item.createDiv({ cls: "tsl-title", text: h.title });
      item.createDiv({ cls: "tsl-path", text: h.path });
      if (h.excerpt) item.createDiv({ cls: "tsl-excerpt", text: h.excerpt });
      item.addEventListener("click", () => this.openHit(h));
    });
  }

  private move(delta: number): void {
    if (!this.results.length) return;
    this.selected = (this.selected + delta + this.results.length) % this.results.length;
    this.render();
    const el = this.listEl.children[this.selected] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }

  private openSelected(): void {
    const hit = this.results[this.selected];
    if (hit) this.openHit(hit);
  }

  private openHit(hit: SearchHit): void {
    const f = this.app.vault.getAbstractFileByPath(hit.path);
    if (f instanceof TFile) {
      void this.app.workspace.getLeaf(false).openFile(f);
      this.close();
    }
  }
}
