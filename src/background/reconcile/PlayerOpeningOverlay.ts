// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import OBR, {
  Billboard,
  buildBillboard,
  isBillboard,
  Item,
  Vector2,
} from "@owlbear-rodeo/sdk";
import { isInteractiveKind, Opening } from "../../types/Opening";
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
    if (toDelete.length > 0) {
      void OBR.scene.isReady().then((ready) => {
        if (ready) {
          return OBR.scene.local.deleteItems(toDelete);
        }
      });
    }
  }

  getHandleByBillboardId(billboardId: string): PlayerOpeningHandle | null {
    return this.handlesByBillboardId.get(billboardId) ?? null;
  }

  getHandleByOpening(
    wallId: string,
    openingId: string
  ): PlayerOpeningHandle | null {
    return this.handlesByOpeningKey.get(`${wallId}:${openingId}`) ?? null;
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
    if (!this.active) {
      return;
    }
    const ready = await OBR.scene.isReady();
    if (!ready || !this.active) {
      return;
    }

    const opaqueSegments = this.wallReactor.getVisionSegments();
    const activeLights = getVisibleLights(
      this.extractLights(items),
      opaqueSegments
    );

    const nextVisibleKeys = new Set<string>();
    const toAdd: Billboard[] = [];
    const toUpdate: {
      id: string;
      position: Vector2;
      imageUrl: string;
      opening: Opening;
    }[] = [];

    for (const comp of this.openingReactor.getOpenings()) {
      const opening = comp.base;
      if (
        !isInteractiveKind(opening.kind) ||
        opening.secret ||
        !comp.worldCenter ||
        !comp.worldNormal
      ) {
        continue;
      }

      const visible = isOpeningVisibleToLights(
        comp.worldCenter,
        comp.worldNormal,
        comp.wallStrokeWidth,
        activeLights,
        opaqueSegments
      );
      if (!visible) {
        continue;
      }

      const key = `${comp.wallId}:${opening.id}`;
      nextVisibleKeys.add(key);

      const image = getOpeningBillboardImage(opening, "PLAYER");
      const existing = this.handlesByOpeningKey.get(key);

      if (!existing) {
        const billboard = buildBillboard(image, {
          dpi: 300,
          offset: { x: 40, y: 40 },
        })
          .position(comp.worldCenter)
          .maxViewScale(2)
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
        };
        this.handlesByOpeningKey.set(key, handle);
        this.handlesByBillboardId.set(billboard.id, handle);
        toAdd.push(billboard);
      } else {
        const moved =
          existing.worldCenter.x !== comp.worldCenter.x ||
          existing.worldCenter.y !== comp.worldCenter.y;
        const iconChanged = existing.imageUrl !== image.url;
        existing.opening = opening;
        existing.worldCenter = comp.worldCenter;
        existing.imageUrl = image.url;
        if (moved || iconChanged) {
          toUpdate.push({
            id: existing.billboardId,
            position: comp.worldCenter,
            imageUrl: image.url,
            opening,
          });
        }
      }
    }

    const toDelete: string[] = [];
    for (const [key, handle] of this.handlesByOpeningKey.entries()) {
      if (!nextVisibleKeys.has(key)) {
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
          item.position = patch.position;
          if (isBillboard(item)) {
            item.image.url = patch.imageUrl;
          }
        }
      });
    }
  }
}
