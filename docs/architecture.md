# Architecture

True Sightlines builds on the reactive `Reconciler` architecture from Owlbear Rodeo's `dynamic-fog` extension and extends it with independent sight/passage walls, player-facing interactive overlays, physical token movement blocking, and performance optimizations.

## 1. Reconciler & Incremental Updates

`Reconciler` (`src/background/reconcile/Reconciler.ts`) subscribes to `OBR.scene.items.onChange` and dispatches `added`, `deleted`, and `updated` item diffs across registered `Reactor` instances in deterministic order:

1. `LightReactor` & `SelfLightReactor` — sync local `LIGHT` items from shared token/prop `LightConfig` metadata.
2. `OpeningReactor` — converts `FOG` drawing contours into cached CanvasKit `SkPath` segments and computes world-space AABBs (`worldBounds`), centers (`worldCenter`), and surface normals (`worldNormal`).
3. `WallReactor` — generates local `WALL` items for dynamic fog/lighting and maintains world-space segment arrays for both vision (`visionSegments`) and physical movement (`movementSegments`).
4. Post-reconcile hooks (`onAfterReconcile`) — run `PlayerOpeningOverlay.sync()` and `MovementController` immediately after `WallReactor` finishes updating segments.

### Performance Optimizations over `dynamic-fog`
- **WASM Memory Hygiene**: Every `CanvasKit.Path`, `ContourMeasureIter`, and `ContourMeasure` is deterministically released via `try ... finally` blocks (`PathHelpers.ts`, `WallHelpers.ts`).
- **Geometry Signature Caching**: `OpeningActor` hashes geometry-affecting properties (`position`, `rotation`, `scale`, `strokeWidth`, shape dimensions/commands). Toggling `open`, `passable`, `locked`, or `secret` reuses cached `SkPath` segments without re-parsing the wall.
- **AABB Dirty Filtering**: `OpeningReactor` tracks `changedBounds` for added, removed, or state-changed openings. `WallReactor.diff()` only rebuilds walls whose `worldBounds` overlap `changedBounds`.
- **Single-Pass Polylines**: `WallActor` computes movement barrier segments separately only when an overlapping opening has `open !== passable` (windows). Otherwise `movementSegments` reuses `visionSegments`.

## 2. Player Line-of-Sight & Interactive Overlays

`PlayerOpeningOverlay` (`src/background/reconcile/PlayerOpeningOverlay.ts`) runs on `PLAYER` clients:

- Collects active lights (`PRIMARY`, implicit `SelfLight` cones, and `SECONDARY` lights that have unobstructed LoS from a `PRIMARY` light).
- Evaluates `isOpeningVisibleToLights()` for each non-secret `interactive-door` and `interactive-window`.
- Because a closed opening sits directly on its own opaque wall, raycasts test two probe points offset along the opening's world normal (`center ± normal * (strokeWidth * 0.6 + 8)`) rather than the midpoint itself.
- Renders clickable local `Billboard` items (`locked: false`, `disableHit: false`) only for visible interactive openings.

## 3. Player Interaction & Broadcast Relay

Players cannot directly mutate items on Owlbear Rodeo's `FOG` layer. State changes flow as follows:

1. Player left-clicks a visible interactive billboard in the standard Move tool (`PlayerInteractionController`).
2. `OBR.player.onChange` detects the billboard ID in `player.selection` and immediately deselects it.
3. If `locked === true`, `SoundEffects.playLockedSound()` synthesizes a short metallic latch sound via the Web Audio API without altering state.
4. If unlocked:
   - `interactive-door`: sends `toggle-open` over `OBR.broadcast` (`OPENING_ACTION_CHANNEL`).
   - `interactive-window`: opens `/opening-menu.html` popover with independent `Sight` and `Passage` toggles.
5. `BroadcastController` on the `GM` client validates the payload with `isOpeningActionMessage()`, runs `applyOpeningAction(..., "PLAYER")` (rejecting `secret` or `locked` targets), and updates the wall item in `OBR.scene.items`.

## 4. Physical Movement Blocking

`MovementController` (`src/background/interaction/MovementController.ts`) runs on `PLAYER` clients:

- Tracks `lastValidPositions` for `CHARACTER` layer tokens.
- When the local player moves a token (`item.lastModifiedUserId === playerId`), `isMovementBlocked(prevPos, nextPos, movementSegments)` checks the movement segment against world-space barrier segments using AABB rejection followed by 2D segment intersection (`Geometry.ts`).
- Blocked moves revert the token to `prevPos` using an `inFlightReverts` guard to prevent feedback loops. GM movements are never blocked.
