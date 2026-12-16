import OBR from "@owlbear-rodeo/sdk";
import { Reconciler } from "./reconcile/Reconciler";
import { LightOverlayReactor } from "./reconcile/reactors/LightOverlayReactor";
import { OpeningOverlayReactor } from "./reconcile/reactors/OpeningOverlayReactor";

export interface OverlayController {
  syncRole: () => void;
  dispose: () => void;
}

export function createOverlayController(
  reconciler: Reconciler,
  getRole: () => "GM" | "PLAYER"
): OverlayController {
  let checkGen = 0;
  let activeToolId = "";
  let disposed = false;

  const evaluate = () => {
    if (disposed) {
      return;
    }
    const gen = ++checkGen;
    if (activeToolId !== "rodeo.owlbear.tool/fog" || getRole() !== "GM") {
      removeOverlay(reconciler);
      return;
    }
    void OBR.player.getRole().then((verifiedRole) => {
      if (disposed || gen !== checkGen) {
        return;
      }
      if (
        verifiedRole === "GM" &&
        getRole() === "GM" &&
        activeToolId === "rodeo.owlbear.tool/fog"
      ) {
        showOverlay(reconciler);
      } else {
        removeOverlay(reconciler);
      }
    });
  };

  void OBR.tool.getActiveTool().then((id) => {
    activeToolId = id;
    evaluate();
  });

  const unsubTool = OBR.tool.onToolChange((id) => {
    activeToolId = id;
    evaluate();
  });

  return {
    syncRole: evaluate,
    dispose: () => {
      disposed = true;
      checkGen++;
      unsubTool();
      removeOverlay(reconciler);
    },
  };
}

function showOverlay(reconciler: Reconciler): void {
  if (!reconciler.find(LightOverlayReactor)) {
    reconciler.register(new LightOverlayReactor(reconciler));
  }
  if (!reconciler.find(OpeningOverlayReactor)) {
    reconciler.register(new OpeningOverlayReactor(reconciler));
  }
}

function removeOverlay(reconciler: Reconciler): void {
  const lightOverlay = reconciler.find(LightOverlayReactor);
  if (lightOverlay) {
    reconciler.unregister(lightOverlay);
  }
  const openingOverlay = reconciler.find(OpeningOverlayReactor);
  if (openingOverlay) {
    reconciler.unregister(openingOverlay);
  }
}
