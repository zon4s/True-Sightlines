# True Sightlines

A fast, streamlined dynamic fog and sightline extension for [Owlbear Rodeo](https://www.owlbear.rodeo/), built on the official `dynamic-fog` architecture with windows, player-interactive portals, and physical token movement blocking.

## Features

- **4 Fog Toolbar Modes**:
  - **Door (`O`)**: Classic dynamic-fog door toggling both vision and passage.
  - **Window (`W`)**: Independent **Sight** (vision/fog) and **Passage** (physical movement) toggles.
  - **Interactive Door (`I`)**: Visible to players within active line of sight; LMB toggles open/closed, locked doors play a latch sound, and secret doors stay hidden until revealed by the GM.
  - **Interactive Window (`U`)**: Visible to players within active line of sight; LMB opens a dual-toggle popover for **Sight** and **Passage**, with GM lock and secret controls.
- **Physical Movement Blocking**: Prevents player tokens from passing through walls, closed doors, and non-passable windows while letting GMs move freely.
- **Dynamic Lighting**: Full support for Primary/Secondary lights, cones, soft/hard falloff, and grid-unit range settings.
- **Performance Focused**: Geometry signature caching, AABB dirty-wall filtering, and deterministic CanvasKit WASM cleanup.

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
