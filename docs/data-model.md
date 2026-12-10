# Data Model

## 1. Opening Metadata (`com.true-sightlines.extension/openings`)

Openings are stored on the parent `FOG` drawing item's `metadata` under `com.true-sightlines.extension/openings`.

```ts
export type OpeningKind = "door" | "window";

export interface ContourMarker {
  distance: number;
  index: number;
}

export interface Opening {
  id: string;
  kind: OpeningKind;
  start: ContourMarker;
  end: ContourMarker;
  open: boolean;
  passable: boolean;
  locked: boolean;
  secret: boolean;
}
```

### Effective Passability & Window Rules
- **Door**: `passable` stays synchronized with `open`.
- **Window**: `isOpeningPassable(opening)` evaluates `opening.open && opening.passable`. When `open === false`, toggling `passable` is disabled, preserving the stored `passable` value until the window is opened again.

### Migrations
`readOpenings()` automatically migrates legacy `"interactive-door"` / `"interactive-window"` values to `"door"` / `"window"` and imports `rodeo.owlbear.dynamic-fog/doors` when `com.true-sightlines.extension/openings` is absent.

## 2. Room Settings (`OBR.room` metadata: `com.true-sightlines.extension/room-settings`)

```ts
export interface RoomSettings {
  interactionDistanceEnabled: boolean; // default: false
  interactionDistanceFt: number;       // default: 5, min: 1 (no upper limit)
  defaultLanguage: "en" | "ru";        // default: "en"
}
```

## 3. Local Controls (`localStorage`)

- `com.true-sightlines.extension/gm-controls`: mouse bindings (`click`, `shift-click`, `ctrl-click`, `alt-click`), `doubleClickDelete`, and tool shortcuts (`doorShortcut`, `windowShortcut`, `lineShortcut`).
- `com.true-sightlines.extension/player-controls`: `clickMode` (`"single" | "double"`) and `quickInteractShortcut` (default `"E"`).
- `com.true-sightlines.extension/user-language`: `"room" | "en" | "ru"`.

## 4. Light Configuration (`com.true-sightlines.extension/light`)

```ts
export interface LightConfig {
  attenuationRadius?: number;
  sourceRadius?: number;
  falloff?: number;
  innerAngle?: number;
  outerAngle?: number;
  lightType?: "PRIMARY" | "SECONDARY" | "AUXILIARY";
  rotation?: number;
}
```

## 5. Broadcast Channels

- `com.true-sightlines.extension/opening-action`: `{ wallId, openingId, action }` (`"toggle-open" | "toggle-sight" | "toggle-passage"`).
- `com.true-sightlines.extension/settings-changed`: local notification channel from Settings UI to background worker.
