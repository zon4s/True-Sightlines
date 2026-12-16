import { Reactor } from "../Reactor";
import { Reconciler } from "../Reconciler";
import { Item } from "@owlbear-rodeo/sdk";
import { isDrawing } from "../../../types/Drawing";
import { OpeningOverlayActor } from "../actors/OpeningOverlayActor";

export class OpeningOverlayReactor extends Reactor {
  constructor(reconciler: Reconciler) {
    super(reconciler, OpeningOverlayActor);
  }

  filter(item: Item): boolean {
    return item.layer === "FOG" && isDrawing(item);
  }
}
