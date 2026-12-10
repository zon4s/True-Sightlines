# Architecture

True Sightlines builds on the reactive `Reconciler` architecture from Owlbear Rodeo's `dynamic-fog` extension and extends it with unified interactive doors and windows, independent sight/passage walls, interaction distance limits, physical token movement blocking, and performance optimizations.

## 1. Reconciler & Incremental Updates

`Reconciler` (`src/background/reconcile/Reconciler.ts`) subscribes to `OBR.scene.items.onChange` and dispatches `added`, `deleted`, and `updated` item diffs across registered `Reactor` instances in deterministic order:

1. `LightReactor` & `SelfLightReactor` — sync local `LIGHT` items from shared token/prop `LightConfig` metadata.
2. `OpeningReactor` — converts `FOG` drawing contours into cached CanvasKit `SkPath` segments and computes world-space AABBs (`worldBounds`), centers (`worldCenter`), and surface normals (`worldNormal`).
3. `WallReactor` — generates local `WALL` items for dynamic fog/lighting and maintains world-space segment arrays for both vision (`visionSegments`) and physical movement (`movementSegments`, using `isOpeningPassable(opening)` so closed windows always block movement).
4. Post-reconcile hooks (`onAfterReconcile`) — run `PlayerOpeningOverlay.sync()` and `MovementController` immediately after `WallReactor` finishes updating segments.

### Performance Optimizations
- **WASM Memory Hygiene**: Every `CanvasKit.Path`, `ContourMeasureIter`, and `ContourMeasure` is deterministically released via `try ... finally` blocks (`PathHelpers.ts`, `WallHelpers.ts`).
- **Geometry Signature Caching**: `OpeningActor` hashes geometry-affecting properties. Toggling `open`, `passable`, `locked`, or `secret` reuses cached `SkPath` segments without re-parsing the wall.
- **AABB Dirty Filtering**: `OpeningReactor` tracks `changedBounds`; `WallReactor.diff()` only rebuilds walls whose `worldBounds` overlap `changedBounds`.
- **Billboard Caching & Zero-MUI Opening Popover**:
  - `OpeningOverlayActor` and `PlayerOpeningOverlay` only mutate `item.image.url` when the URL changes, and `PlayerOpeningOverlay` hides/disables out-of-LoS local billboards instead of deleting and re-creating them (only `secret` or removed openings are deleted).
  - `src/opening-menu/` renders with plain CSS variables and URL snapshot hydration for frame-1 responsiveness and automatic height fitting (`OBR.popover.setHeight`).

## 2. Player Line-of-Sight, Distance & Broadcast Relay

`PlayerOpeningOverlay` runs on `PLAYER` clients, casting two-sided normal-offset rays from active `PRIMARY` lights, `SelfLight` cones, and lit `SECONDARY` lights.

1. Player clicks (single or double click per `PlayerControlsSettings`) a visible billboard or presses the `Quick Interact` action key.
2. `PlayerInteractionController` enforces `RoomSettings.interactionDistanceEnabled` if active using cached `grid.dpi` / `grid.scale` and `isWithinInteractionDistance()`. Out-of-range clicks display a localized `OBR.notification.show` toast.
3. If `locked === true`, `SoundEffects.playLockedSound()` synthesizes a short latch click via the Web Audio API.
4. Otherwise, unlocked doors toggle directly via `OBR.broadcast` (`destination: "REMOTE"`), and unlocked windows open `/opening-menu.html`.
5. `BroadcastController` on the `GM` client validates the payload via `applyOpeningAction(..., "PLAYER")` and commits in a single `OBR.scene.items.updateItems([wallId], ...)` call.

## 3. Physical Movement Blocking

`MovementController` (`src/background/interaction/MovementController.ts`) runs synchronously on `PLAYER` clients across `CHARACTER` and `MOUNT` items, checking `isMovementBlocked(prevPos, item.position, movementSegments)`. Blocked moves revert to `prevPos` with a time-bounded `inFlightReverts` expiry guard (`1500 ms`) so tokens never become permanently unblocked.
