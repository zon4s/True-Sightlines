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
