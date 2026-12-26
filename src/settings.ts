import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type TextSearchLitePlugin from "./main";
import type { TslSettings } from "./types";

export class TslSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: TextSearchLitePlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Text Search Lite" });

    new Setting(containerEl)
      .setName("Engine")
      .setDesc("Feather: streaming scan, no index (safest on mobile). Lite: compact binary index (instant content search).")
      .addDropdown(dd =>
        dd
          .addOptions({ feather: "Feather (streaming)", lite: "Lite (binary index)" })
          .setValue(this.plugin.settings.mode)
          .onChange(async v => {
            this.plugin.settings.mode = v as TslSettings["mode"];
            await this.plugin.saveSettings();
          })
      );

    containerEl.createEl("h3", { text: "Weights" });
    containerEl.createEl("p", {
      text:
        "score = metaWeight × metadata + contentWeight × content. " +
        "metadata = (pathWeight × path + filenameWeight × filename + timestampWeight × timestamp) ÷ sum. " +
        "Weights are relative — defaults: 30/70 and 40/50/10.",
    });

    this.num(containerEl, "Metadata weight", "default 30", "metaWeight");
    this.num(containerEl, "Content weight", "default 70", "contentWeight");
    this.num(containerEl, "Path weight (inside metadata)", "default 40", "pathWeight");
    this.num(containerEl, "Filename weight (inside metadata)", "default 50", "filenameWeight");
    this.num(containerEl, "Timestamp weight (YYYY-MM-DD, inside metadata)", "default 10", "timestampWeight");

    containerEl.createEl("h3", { text: "Feather" });
    this.num(containerEl, "Scan budget (ms)", "Stop the content scan after this many ms. Default 1500", "scanBudgetMs");
    this.num(containerEl, "Batch size", "Files read per tick. Default 25", "batchSize");

    containerEl.createEl("h3", { text: "Results" });
    this.num(containerEl, "Max results", "Default 30", "maxResults");

    containerEl.createEl("h3", { text: "Lite index" });
    new Setting(containerEl)
      .setName("Rebuild lite index")
      .setDesc("Re-reads every markdown file and rebuilds the binary index.")
      .addButton(b =>
        b.setButtonText("Rebuild").onClick(async () => {
          new Notice("Text Search Lite: rebuilding lite index…");
          await this.plugin.rebuildLiteIndex();
          new Notice("Text Search Lite: lite index rebuilt");
        })
      );

    new Setting(containerEl)
      .setName("Clear lite index")
      .setDesc("Deletes the stored snapshot (the next lite search rebuilds it).")
      .addButton(b =>
        b.setButtonText("Clear").onClick(async () => {
          await this.plugin.clearLiteIndex();
          new Notice("Text Search Lite: lite index cleared");
        })
      );
  }

  private num(containerEl: HTMLElement, name: string, desc: string, key: keyof TslSettings): void {
    new Setting(containerEl)
      .setName(name)
      .setDesc(desc)
      .addText(t =>
        t.setValue(String(this.plugin.settings[key])).onChange(async v => {
          const n = Number(v);
          if (!Number.isFinite(n)) return;
          (this.plugin.settings as unknown as Record<string, number>)[key] = n;
          await this.plugin.saveSettings();
        })
      );
  }
}
