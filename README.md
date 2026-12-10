# True Sightlines

A fast, streamlined dynamic fog and sightline extension for [Owlbear Rodeo](https://www.owlbear.rodeo/), built on the official `dynamic-fog` architecture with interactive doors and windows, configurable interaction distance, EN/RU localization, customizable hotkeys, and physical token movement blocking.

## Features

- **Unified Fog Toolbar Modes**:
  - **Line**: Grid-snapped straight fog wall lines.
  - **Door (`O`)**: Player-interactive door in line of sight with GM `Locked` and `Secret` controls.
  - **Window (`W`)**: Independent **Sight** (vision/fog) and **Passage** (physical movement) toggles (`Passage` locks automatically when `Sight` is closed while preserving its previous setting), plus GM `Locked` and `Secret` controls.
- **Settings Panel (Action Popover)**:
  - **Language Switching (`EN` / `RU`)**: Room-wide default set by the GM, with optional per-user local override.
  - **Interaction Distance**: Optional limit in feet (`min: 1`, no upper cap) measured from player token centers to the portal center, with toast notifications when out of range.
  - **Customizable Controls & Hotkeys**: Configurable GM mouse bindings and tool shortcuts, plus Player single/double-click mode and **Quick Interact** hotkey (`E` by default).
- **Physical Movement Blocking**: Prevents player tokens from crossing walls, closed doors, and blocked windows while letting GMs move freely.
- **Dynamic Lighting**: Full support for Primary/Secondary lights, cones, soft/hard falloff, and grid-unit range settings.
- **Performance Focused**: Geometry signature caching, AABB dirty-wall filtering, cached local billboards, zero-MUI opening popover, and deterministic CanvasKit WASM cleanup.

## Documentation

- [Architecture](docs/architecture.md)
- [Data Model](docs/data-model.md)
- [User Guide](docs/user-guide.md)

## Development

Requires **Node.js LTS**.

```bash
npm install
npm test
npm run lint
npm run build
```

To run the local extension dev server for Owlbear Rodeo:

```bash
npm run dev
```

Load the local manifest URL (`http://localhost:5173/manifest.json`) in an Owlbear Rodeo room.

## License

This program is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version**.

This program is distributed in the hope that it will be useful, but **WITHOUT ANY WARRANTY**; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [LICENSE](./LICENSE) for the full license text.

### Copyright & Modification Notice

- Based on [Owlbear Rodeo Dynamic Fog](https://github.com/owlbear-rodeo/dynamic-fog) — Copyright (C) 2024 Owlbear Rodeo.
- Modified in 2026 for **True Sightlines** by True Sightlines Contributors.
