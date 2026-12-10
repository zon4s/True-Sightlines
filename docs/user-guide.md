# User Guide

## GM Tools (Fog Toolbar)

Open the native Owlbear Rodeo **Fog** tool (`GM` role only) to access the **True Sightlines** modes:

| Mode | Shortcut | Purpose |
| --- | --- | --- |
| **Line** | — | Draw straight fog wall lines snapped to the grid. |
| **Door** | `O` | Classic door. LMB toggles open/closed. Double-click or `Alt + Click` deletes. |
| **Window** | `W` | Window with independent **Sight** and **Passage** toggles. LMB opens controls; `Shift + Click` toggles sight; `Alt + Click` / double-click deletes. |
| **Interactive Door** | `I` | Player-visible door in LoS. LMB toggles open/closed; `Shift + Click` opens controls (`Open`, `Locked`, `Secret`, `Delete`). |
| **Interactive Window** | `U` | Player-visible window in LoS. LMB opens controls (`Sight`, `Passage`, `Locked`, `Secret`, `Delete`); `Shift + Click` toggles sight. |

### Drawing an Opening
1. Select one of the 4 opening modes (`Door`, `Window`, `Interactive Door`, `Interactive Window`).
2. Hover over the edge of any `FOG` shape or line until the orange control dot appears.
3. Click and drag along the wall contour to define the opening span, then release.

### Lighting
Right-click any token or circular shape and choose **Add Light**, then **Light Settings** to configure Range, Angle (`360°` or cone), Edge (`Hard`/`Soft`), Type (`Primary`/`Secondary`), and Rotation.

## Player Interaction

- **Interactive Doors**: When an unlocked, non-secret interactive door is in line of sight of an active light source, its icon appears on the map. Left-click it in the Move tool to toggle it open or closed.
- **Interactive Windows**: Left-click a visible unlocked interactive window to open a compact menu with two toggles:
  - **Sight**: Open/close vision through the window.
  - **Passage**: Allow/block token movement through the window.
- **Locked Portals**: Locked interactive doors and windows show a padlock icon. Left-clicking them plays a lock latch sound without changing state.
- **Secret Portals**: Secret interactive doors and windows are completely hidden from players until the GM disables the `Secret` toggle.
- **Movement Blocking**: Player tokens cannot cross solid walls, closed doors, or blocked windows. GMs can move tokens freely through any wall.
