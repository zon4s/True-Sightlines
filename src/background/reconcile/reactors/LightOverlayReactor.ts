import { Reactor } from "../Reactor";
import { Reconciler } from "../Reconciler";
import { Item } from "@owlbear-rodeo/sdk";
import { parseLightConfig } from "../../../types/LightConfig";
import { LightOverlayActor } from "../actors/LightOverlayActor";

export class LightOverlayReactor extends Reactor {
  constructor(reconciler: Reconciler) {
    super(reconciler, LightOverlayActor);
  }

  filter(item: Item): boolean {
    return parseLightConfig(item.metadata) !== null;
  }
}
