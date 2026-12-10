// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { Item } from "@owlbear-rodeo/sdk";
import { Reconciler } from "./Reconciler";

export abstract class Actor {
  protected reconciler: Reconciler;

  constructor(reconciler: Reconciler) {
    this.reconciler = reconciler;
  }

  abstract delete(): void;
  abstract update(parent: Item): void;
}
