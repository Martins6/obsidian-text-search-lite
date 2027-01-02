import { App, Notice, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import type TextSearchLitePlugin from "./main";
import type { TslSettings } from "./types";

export class TslSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: TextSearchLitePlugin) {
    super(app, plugin);
  }

  // Obsidian 1.13.0+: declarative settings, searchable in the global settings search.
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: "Engine",
        desc: "Feather: streaming scan, no index (safest on mobile). Lite: compact binary index (instant content search).",
        control: {
          type: "dropdown",
          key: "mode",
          defaultValue: "feather",
          options: { feather: "Feather (streaming)", lite: "Lite (binary index)" },
        },
      },
      {
        type: "group",
        heading: "Weights",
        items: [
          {
            name: "Scoring",
            desc:
              "score = (tagWeight × tag + contentWeight × content + pathWeight × path + timestampWeight × timestamp) ÷ sum. " +
              "Weights are relative — defaults: tag 30, content 40, path 20, timestamp 10.",
          },
          {
            name: "Tag weight",
            desc: "Default 30",
            control: { type: "number", key: "tagWeight" },
          },
          {
            name: "Content weight",
            desc: "Default 40",
            control: { type: "number", key: "contentWeight" },
          },
          {
            name: "Path weight (full path incl. filename)",
            desc: "Default 20",
            control: { type: "number", key: "pathWeight" },
          },
          {
            name: "Timestamp weight (YYYY-MM-DD)",
            desc: "Default 10",
            control: { type: "number", key: "timestampWeight" },
          },
        ],
      },
      {
        type: "group",
        heading: "Feather",
        items: [
          {
            name: "Scan budget (ms)",
            desc: "Stop the content scan after this many ms. Default 1500",
            control: { type: "number", key: "scanBudgetMs" },
          },
          {
            name: "Batch size",
            desc: "Files read per tick. Default 25",
            control: { type: "number", key: "batchSize" },
          },
        ],
      },
      {
        type: "group",
        heading: "Results",
        items: [
          {
            name: "Max results",
            desc: "Default 30",
            control: { type: "number", key: "maxResults" },
          },
        ],
      },
      {
        type: "group",
        heading: "Lite index",
        items: [
          {
            name: "Rebuild lite index",
            desc: "Re-reads every markdown file and rebuilds the binary index.",
            action: () => {
              void this.rebuildLiteIndex();
            },
          },
          {
            name: "Clear lite index",
            desc: "Deletes the stored snapshot (the next lite search rebuilds it).",
            action: () => {
              void this.clearLiteIndex();
            },
          },
        ],
      },
    ];
  }

  private async rebuildLiteIndex(): Promise<void> {
    new Notice("Text Search Lite: rebuilding lite index…");
    await this.plugin.rebuildLiteIndex();
    new Notice("Text Search Lite: lite index rebuilt");
  }

  private async clearLiteIndex(): Promise<void> {
    await this.plugin.clearLiteIndex();
    new Notice("Text Search Lite: lite index cleared");
  }

  // Obsidian < 1.13.0: imperative fallback. Keep in sync with getSettingDefinitions().
  display(): void {
    const { containerEl } = this;
    containerEl.empty();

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

    new Setting(containerEl).setName("Weights").setHeading();
    containerEl.createEl("p", {
      text:
        "score = (tagWeight × tag + contentWeight × content + pathWeight × path + timestampWeight × timestamp) ÷ sum. " +
        "Weights are relative — defaults: tag 30, content 40, path 20, timestamp 10.",
    });

    this.num(containerEl, "Tag weight", "default 30", "tagWeight");
    this.num(containerEl, "Content weight", "default 40", "contentWeight");
    this.num(containerEl, "Path weight (full path incl. filename)", "default 20", "pathWeight");
    this.num(containerEl, "Timestamp weight (YYYY-MM-DD)", "default 10", "timestampWeight");

    new Setting(containerEl).setName("Feather").setHeading();
    this.num(containerEl, "Scan budget (ms)", "Stop the content scan after this many ms. Default 1500", "scanBudgetMs");
    this.num(containerEl, "Batch size", "Files read per tick. Default 25", "batchSize");

    new Setting(containerEl).setName("Results").setHeading();
    this.num(containerEl, "Max results", "Default 30", "maxResults");

    new Setting(containerEl).setName("Lite index").setHeading();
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
