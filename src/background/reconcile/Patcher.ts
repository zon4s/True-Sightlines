// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR, { Item } from "@owlbear-rodeo/sdk";

export class Patcher {
  private additions: Item[] = [];
  private deletions: string[] = [];
  private updates: Map<string, ((item: Item) => void)[]> = new Map();
  private ready = false;

  setReady(ready: boolean) {
    this.ready = ready;
  }

  addItems(...items: Item[]) {
    this.additions.push(...items);
  }

  deleteItems(...ids: string[]) {
    this.deletions.push(...ids);
  }

  updateItems(...updates: [string, (item: Item) => void][]) {
    for (const [id, updater] of updates) {
      const values = this.updates.get(id);
      if (values) {
        values.push(updater);
      } else {
        this.updates.set(id, [updater]);
      }
    }
  }

  async submitChanges() {
    if (this.deletions.length > 0) {
      const deletions = this.deletions;
      this.deletions = [];
      if (this.ready) {
        await OBR.scene.local.deleteItems(deletions);
      }
    }
    if (this.additions.length > 0) {
      const additions = this.additions;
      this.additions = [];
      if (this.ready) {
        await OBR.scene.local.addItems(additions);
      }
    }
    if (this.updates.size > 0) {
      const updates = new Map(this.updates);
      this.updates.clear();
      if (this.ready) {
        await OBR.scene.local.updateItems([...updates.keys()], (items) => {
          for (const item of items) {
            const itemUpdates = updates.get(item.id);
            if (itemUpdates) {
              for (const update of itemUpdates) {
                update(item);
              }
            }
          }
        });
      }
    }
  }
}
