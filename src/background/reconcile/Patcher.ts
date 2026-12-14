// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import OBR, { Item } from "@owlbear-rodeo/sdk";

export class Patcher {
  private additions: Item[] = [];
  private deletions: string[] = [];
  private updates: Map<string, ((item: Item) => void)[]> = new Map();
  private ready = false;
  private pending: Promise<void> = Promise.resolve();

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  setReady(ready: boolean) {
    this.ready = ready;
    if (!ready) {
      this.additions = [];
      this.deletions = [];
      this.updates.clear();
      return;
    }
    void this.submitChanges().catch((err) => {
      console.error("[True Sightlines] Patcher flush on ready failed:", err);
    });
  }

  whenSubmitted(): Promise<void> {
    return this.pending;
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

  // Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  submitChanges(): Promise<void> {
    // Buffer staged mutations until the scene is ready instead of draining and dropping them.
    if (!this.ready) {
      return this.pending;
    }

    if (
      this.deletions.length === 0 &&
      this.additions.length === 0 &&
      this.updates.size === 0
    ) {
      return this.pending;
    }

    const deletions = this.deletions;
    const additions = this.additions;
    const updates = new Map(this.updates);
    this.deletions = [];
    this.additions = [];
    this.updates.clear();

    const deletionSet = new Set(deletions);
    for (const id of deletionSet) {
      updates.delete(id);
    }

    const run = this.pending.then(async () => {
      // Execute barrier-first: add new items, update existing items, then delete obsolete items.
      if (additions.length > 0 && this.ready) {
        await OBR.scene.local.addItems(additions);
      }
      if (updates.size > 0 && this.ready) {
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
      if (deletions.length > 0 && this.ready) {
        await OBR.scene.local.deleteItems(deletions);
      }
    });

    // Isolate failures so one transient SDK timeout never deadlocks subsequent scene patches.
    this.pending = run.catch((err) => {
      console.error("[True Sightlines] Patcher submitChanges failed:", err);
    });

    return run;
  }
}
