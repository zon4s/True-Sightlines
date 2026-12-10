// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR, {
  Billboard,
  buildBillboard,
  isBillboard,
  Item,
  Vector2,
} from "@owlbear-rodeo/sdk";
import { Opening } from "../../types/Opening";
import { LightConfig } from "../../types/LightConfig";
import { getPluginId } from "../../util/getPluginId";
import { getMetadata } from "../../util/getMetadata";
import {
  getVisibleLights,
  isOpeningVisibleToLights,
  LightSource,
} from "../util/Geometry";
import { getOpeningBillboardImage } from "../util/openingVisuals";
import { Reconciler } from "./Reconciler";
import { OpeningReactor } from "./reactors/OpeningReactor";
import { WallReactor } from "./reactors/WallReactor";

export interface PlayerOpeningHandle {
  billboardId: string;
  wallId: string;
  openingId: string;
  opening: Opening;
  worldCenter: Vector2;
  imageUrl: string;
  visible: boolean;
}

interface BillboardPatch {
  id: string;
  position: Vector2;
  imageUrl: string;
  visible: boolean;
}

export class PlayerOpeningOverlay {
  private reconciler: Reconciler;
  private openingReactor: OpeningReactor;
  private wallReactor: WallReactor;
  private handlesByOpeningKey: Map<string, PlayerOpeningHandle> = new Map();
  private handlesByBillboardId: Map<string, PlayerOpeningHandle> = new Map();
  private unsubscribeReconcile: (() => void) | null = null;
  private active = false;

  constructor(reconciler: Reconciler) {
    this.reconciler = reconciler;
    const openingReactor = reconciler.find(OpeningReactor);
    const wallReactor = reconciler.find(WallReactor);
    if (!openingReactor || !wallReactor) {
      throw Error(
        "PlayerOpeningOverlay requires OpeningReactor and WallReactor"
      );
    }
    this.openingReactor = openingReactor;
    this.wallReactor = wallReactor;
  }

  start(): void {
    if (this.active) {
      return;
    }
    this.active = true;
    this.unsubscribeReconcile = this.reconciler.onAfterReconcile((items) => {
      void this.sync(items);
    });
    void this.sync(this.reconciler.getItems());
  }

  stop(): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    this.unsubscribeReconcile?.();
    this.unsubscribeReconcile = null;
    const toDelete = [...this.handlesByBillboardId.keys()];
    this.handlesByOpeningKey.clear();
    this.handlesByBillboardId.clear();
    if (toDelete.length > 0 && this.reconciler.isReady()) {
      void OBR.scene.local.deleteItems(toDelete);
    }
  }

  getHandleByBillboardId(billboardId: string): PlayerOpeningHandle | null {
    const handle = this.handlesByBillboardId.get(billboardId);
    return handle && handle.visible ? handle : null;
  }

  getVisibleHandles(): PlayerOpeningHandle[] {
    const result: PlayerOpeningHandle[] = [];
    for (const handle of this.handlesByOpeningKey.values()) {
      if (handle.visible) {
        result.push(handle);
      }
    }
    return result;
  }

  private extractLights(items: Item[]): LightSource[] {
    const lights: LightSource[] = [];
    for (const item of items) {
      if (!item.visible || !(getPluginId("light") in item.metadata)) {
        continue;
      }
      const config = getMetadata<LightConfig>(
        item.metadata,
        getPluginId("light"),
        {}
      );
      const lightType = config.lightType ?? "PRIMARY";
      const outerAngle = config.outerAngle ?? 360;
      lights.push({
        id: item.id,
        position: item.position,
        attenuationRadius: config.attenuationRadius ?? 12 * 150,
        outerAngle,
        rotation: item.rotation + (config.rotation ?? 0),
        lightType,
      });

      // Match SelfLightReactor: angled primary lights have a short 360-degree self-aura
      if (lightType === "PRIMARY" && outerAngle !== 360) {
        lights.push({
          id: `${item.id}:self`,
          position: item.position,
          attenuationRadius: 75,
          outerAngle: 360,
          rotation: 0,
          lightType: "PRIMARY",
        });
      }
    }
    return lights;
  }

  private async sync(items: Item[]): Promise<void> {
    if (!this.active || !this.reconciler.isReady()) {
      return;
    }

    const opaqueSegments = this.wallReactor.getVisionSegments();
    const activeLights = getVisibleLights(
      this.extractLights(items),
      opaqueSegments
    );

    const activeNonSecretKeys = new Set<string>();
    const toAdd: Billboard[] = [];
    const toUpdate: BillboardPatch[] = [];

    for (const comp of this.openingReactor.getOpenings()) {
      const opening = comp.base;
      if (opening.secret || !comp.worldCenter || !comp.worldNormal) {
        continue;
      }

      const key = `${comp.wallId}:${opening.id}`;
      activeNonSecretKeys.add(key);

      const visible = isOpeningVisibleToLights(
        comp.worldCenter,
        comp.worldNormal,
        comp.wallStrokeWidth,
        activeLights,
        opaqueSegments
      );

      const image = getOpeningBillboardImage(opening, "PLAYER");
      const existing = this.handlesByOpeningKey.get(key);

      if (!existing) {
        // Defer creating a local billboard until first spotted to avoid loading unused hidden icons
        if (!visible) {
          continue;
        }
        const billboard = buildBillboard(image, {
          dpi: 300,
          offset: { x: 40, y: 40 },
        })
          .position(comp.worldCenter)
          .maxViewScale(2)
          .visible(true)
          .locked(false)
          .disableHit(false)
          .disableAutoZIndex(true)
          .metadata({
            [getPluginId("player-interactive")]: true,
            [getPluginId("opening-wall-id")]: comp.wallId,
            [getPluginId("opening-id")]: opening.id,
          })
          .build();

        const handle: PlayerOpeningHandle = {
          billboardId: billboard.id,
          wallId: comp.wallId,
          openingId: opening.id,
          opening,
          worldCenter: comp.worldCenter,
          imageUrl: image.url,
          visible: true,
        };
        this.handlesByOpeningKey.set(key, handle);
        this.handlesByBillboardId.set(billboard.id, handle);
        toAdd.push(billboard);
      } else {
        const moved =
          existing.worldCenter.x !== comp.worldCenter.x ||
          existing.worldCenter.y !== comp.worldCenter.y;
        const iconChanged = existing.imageUrl !== image.url;
        const visChanged = existing.visible !== visible;

        existing.opening = opening;
        existing.worldCenter = comp.worldCenter;
        existing.imageUrl = image.url;
        existing.visible = visible;

        if (moved || iconChanged || visChanged) {
          toUpdate.push({
            id: existing.billboardId,
            position: comp.worldCenter,
            imageUrl: image.url,
            visible,
          });
        }
      }
    }

    // Delete billboards for removed or newly hidden secret openings immediately
    const toDelete: string[] = [];
    for (const [key, handle] of this.handlesByOpeningKey.entries()) {
      if (!activeNonSecretKeys.has(key)) {
        toDelete.push(handle.billboardId);
        this.handlesByOpeningKey.delete(key);
        this.handlesByBillboardId.delete(handle.billboardId);
      }
    }

    if (toDelete.length > 0) {
      await OBR.scene.local.deleteItems(toDelete);
    }
    if (toAdd.length > 0) {
      await OBR.scene.local.addItems(toAdd);
    }
    if (toUpdate.length > 0) {
      const updateMap = new Map(toUpdate.map((u) => [u.id, u]));
      await OBR.scene.local.updateItems([...updateMap.keys()], (drafts) => {
        for (const item of drafts) {
          const patch = updateMap.get(item.id);
          if (!patch) {
            continue;
          }
          if (
            item.position.x !== patch.position.x ||
            item.position.y !== patch.position.y
          ) {
            item.position = patch.position;
          }
          if (item.visible !== patch.visible) {
            item.visible = patch.visible;
            item.disableHit = !patch.visible;
            item.locked = !patch.visible;
          }
          if (isBillboard(item) && item.image.url !== patch.imageUrl) {
            item.image.url = patch.imageUrl;
          }
        }
      });
    }
  }
}
