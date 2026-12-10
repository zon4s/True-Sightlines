# Data Model

## 1. Opening Metadata (`com.true-sightlines.extension/openings`)

Openings are stored as an array on the parent `FOG` drawing item's `metadata` under `com.true-sightlines.extension/openings`.

```ts
export type OpeningKind =
  | "door"
  | "window"
  | "interactive-door"
  | "interactive-window";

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

### Default States by Kind
| Kind | `open` (Sight) | `passable` (Movement) | `locked` | `secret` |
| --- | --- | --- | --- | --- |
| `door` | `false` | `false` | `false` | `false` |
| `window` | `true` | `false` | `false` | `false` |
| `interactive-door` | `false` | `false` | `false` | `false` |
| `interactive-window` | `true` | `false` | `false` | `false` |

### Legacy `dynamic-fog` Compatibility
If `com.true-sightlines.extension/openings` is absent on a `FOG` drawing, `readOpenings()` automatically reads `rodeo.owlbear.dynamic-fog/doors` and maps each entry to an `Opening` with `kind: "door"` and `passable: open`.

## 2. Light Configuration (`com.true-sightlines.extension/light`)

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

## 3. Broadcast Channel (`com.true-sightlines.extension/opening-action`)

```ts
export interface OpeningActionMessage {
  wallId: string;
  openingId: string;
  action: "toggle-open" | "toggle-sight" | "toggle-passage";
}
```
