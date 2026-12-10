# User Guide

## GM Tools (Fog Toolbar)

Open the native Owlbear Rodeo **Fog** tool (`GM` role only) to access the **True Sightlines** modes:

| Mode | Default Shortcut | Default Controls |
| --- | --- | --- |
| **Line** | — | Draw straight fog wall lines snapped to the grid. |
| **Door** | `O` | Click toggles open/closed; `Shift + Click` opens controls (`State`, `Locked`, `Secret`, `Delete`); `Alt + Click` or double-click deletes. |
| **Window** | `W` | Click opens controls (`Sight`, `Passage`, `Locked`, `Secret`, `Delete`); `Shift + Click` toggles sight; `Alt + Click` or double-click deletes. |

When a window's **Sight** is `Closed`, the **Passage** toggle is disabled and preserves its previous setting until the window is reopened.

### Lighting
Right-click any token or circular shape and choose **Add Light**, then **Light Settings** to configure Range, Angle (`360°` or cone), Edge (`Hard`/`Soft`), Type (`Primary`/`Secondary`), and Rotation.

## Settings Panel (Top-Left Extension Action)

Click the **True Sightlines** eye icon in the top-left action bar to configure:

- **Language (`EN` / `RU`)**: GMs set the **Room Language** default; any user can override **My Language** locally.
- **Interaction Distance (GM)**: Enable or disable distance limits (in feet, minimum `1`, no upper limit). Measured from player token centers to the door/window center.
- **GM Controls (GM)**: Rebind mouse modifier actions (`Click`, `Shift + Click`, `Ctrl + Click`, `Alt + Click`), double-click deletion, and Fog mode shortcuts.
- **Player Controls**: Choose **Single Click** or **Double Click** interaction and customize the **Quick Interact** key (default `E`, active in the Move tool).

## Player Interaction

- **Doors & Windows**: Non-secret doors and windows appear when within active line of sight. Clicking (or pressing **Quick Interact**) toggles unlocked doors or opens the `Sight` / `Passage` popover for windows.
- **Distance Check**: If Interaction Distance is enabled and no owned/lit token is within range, clicking shows a notification (`Too far to interact (max N ft)`).
- **Locked Portals**: Clicking a locked portal plays a latch sound without changing state.
- **Secret Portals**: Secret portals remain completely hidden from players until revealed by the GM.
- **Movement Blocking**: Player tokens cannot cross solid walls, closed doors, closed windows, or blocked windows.
