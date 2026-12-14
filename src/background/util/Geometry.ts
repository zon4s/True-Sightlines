// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
import { LightType, Vector2 } from "@owlbear-rodeo/sdk";
import { OpeningDirection } from "../../types/Opening";

export interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Segment2D {
  a: Vector2;
  b: Vector2;
  bounds: AABB;
  /** Unit vector specifying allowed travel/sight direction for one-way barriers. */
  allowedDir?: Vector2;
}

export interface LightSource {
  id: string;
  position: Vector2;
  attenuationRadius: number;
  outerAngle: number;
  rotation: number;
  lightType: LightType;
}

export interface TokenReachProbe {
  position: Vector2;
  radiusPx: number;
}

const EPSILON = 1e-6;
const DEFAULT_SPATIAL_CELL_SIZE = 256;
const MAX_CELLS_PER_SEGMENT = 400;

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export class SpatialSegmentIndex {
  private readonly cellSize: number;
  private readonly segments: Segment2D[];
  private readonly buckets: Map<number, number[]> = new Map();
  private readonly largeIndices: number[] = [];
  private readonly visitMarks: Uint32Array;
  private visitStamp = 1;

  constructor(segments: Segment2D[], cellSize = DEFAULT_SPATIAL_CELL_SIZE) {
    this.segments = segments;
    this.cellSize = cellSize;
    this.visitMarks = new Uint32Array(segments.length);

    for (let idx = 0; idx < segments.length; idx++) {
      const b = segments[idx].bounds;
      const minCx = Math.floor((b.minX - 1) / cellSize);
      const maxCx = Math.floor((b.maxX + 1) / cellSize);
      const minCy = Math.floor((b.minY - 1) / cellSize);
      const maxCy = Math.floor((b.maxY + 1) / cellSize);
      const span = (maxCx - minCx + 1) * (maxCy - minCy + 1);
      if (!Number.isFinite(span) || span > MAX_CELLS_PER_SEGMENT) {
        this.largeIndices.push(idx);
        continue;
      }
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const key = SpatialSegmentIndex.cellKey(cx, cy);
          const list = this.buckets.get(key);
          if (list) {
            list.push(idx);
          } else {
            this.buckets.set(key, [idx]);
          }
        }
      }
    }
  }

  private static cellKey(cx: number, cy: number): number {
    // Pair signed 20-bit cell coordinates into a safe 53-bit integer key.
    return (cx + 524288) * 1048576 + (cy + 524288);
  }

  someInBounds(bounds: AABB, predicate: (seg: Segment2D) => boolean): boolean {
    if (this.segments.length === 0) {
      return false;
    }

    let stamp = this.visitStamp++;
    if (stamp === 0xffffffff) {
      this.visitMarks.fill(0);
      this.visitStamp = 2;
      stamp = 1;
    }

    for (let i = 0; i < this.largeIndices.length; i++) {
      const idx = this.largeIndices[i];
      this.visitMarks[idx] = stamp;
      if (predicate(this.segments[idx])) {
        return true;
      }
    }

    const minCx = Math.floor((bounds.minX - 1) / this.cellSize);
    const maxCx = Math.floor((bounds.maxX + 1) / this.cellSize);
    const minCy = Math.floor((bounds.minY - 1) / this.cellSize);
    const maxCy = Math.floor((bounds.maxY + 1) / this.cellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = this.buckets.get(SpatialSegmentIndex.cellKey(cx, cy));
        if (!list) {
          continue;
        }
        for (let i = 0; i < list.length; i++) {
          const idx = list[i];
          if (this.visitMarks[idx] === stamp) {
            continue;
          }
          this.visitMarks[idx] = stamp;
          if (predicate(this.segments[idx])) {
            return true;
          }
        }
      }
    }

    return false;
  }
}

export function segmentBounds(a: Vector2, b: Vector2): AABB {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  };
}

export function extendSegment(
  a: Vector2,
  b: Vector2,
  pad: number
): [Vector2, Vector2] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < EPSILON || pad <= 0) {
    return [a, b];
  }
  const ux = dx / len;
  const uy = dy / len;
  return [
    { x: a.x - ux * pad, y: a.y - uy * pad },
    { x: b.x + ux * pad, y: b.y + uy * pad },
  ];
}

// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export function extendPolyline(
  points: readonly Vector2[],
  pad: number
): Vector2[] {
  if (points.length < 2 || pad <= 0) {
    return points.map((p) => ({ x: p.x, y: p.y }));
  }
  const out = points.map((p) => ({ x: p.x, y: p.y }));
  const first = out[0];
  const second = out[1];
  const dx0 = second.x - first.x;
  const dy0 = second.y - first.y;
  const len0 = Math.hypot(dx0, dy0);
  if (len0 > EPSILON) {
    out[0] = {
      x: first.x - (dx0 / len0) * pad,
      y: first.y - (dy0 / len0) * pad,
    };
  }
  const lastIdx = out.length - 1;
  const prev = out[lastIdx - 1];
  const last = out[lastIdx];
  const dx1 = last.x - prev.x;
  const dy1 = last.y - prev.y;
  const len1 = Math.hypot(dx1, dy1);
  if (len1 > EPSILON) {
    out[lastIdx] = {
      x: last.x + (dx1 / len1) * pad,
      y: last.y + (dy1 / len1) * pad,
    };
  }
  return out;
}

export function computePointsBounds(points: Vector2[]): AABB | null {
  if (points.length === 0) {
    return null;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function mergeBounds(a: AABB | null, b: AABB | null): AABB | null {
  if (!a) return b;
  if (!b) return a;
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

export function boundsOverlap(a: AABB, b: AABB, padding = 0): boolean {
  return (
    a.minX <= b.maxX + padding &&
    a.maxX + padding >= b.minX &&
    a.minY <= b.maxY + padding &&
    a.maxY + padding >= b.minY
  );
}

// Converts closed/open polylines into world-space segments with precomputed AABBs
export function polylinesToSegments(
  polylines: Vector2[][],
  closed = false
): Segment2D[] {
  const segments: Segment2D[] = [];
  for (const polyline of polylines) {
    if (polyline.length < 2) {
      continue;
    }
    for (let i = 0; i < polyline.length - 1; i++) {
      const a = polyline[i];
      const b = polyline[i + 1];
      if (Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON) {
        continue;
      }
      segments.push({ a, b, bounds: segmentBounds(a, b) });
    }
    if (closed && polyline.length > 2) {
      const a = polyline[polyline.length - 1];
      const b = polyline[0];
      if (Math.abs(a.x - b.x) >= EPSILON || Math.abs(a.y - b.y) >= EPSILON) {
        segments.push({ a, b, bounds: segmentBounds(a, b) });
      }
    }
  }
  return segments;
}

// Returns parametric t in [0, 1] along segment [a1, a2] if it intersects [b1, b2]
export function segmentsIntersect(
  a1: Vector2,
  a2: Vector2,
  b1: Vector2,
  b2: Vector2
): number | null {
  const rX = a2.x - a1.x;
  const rY = a2.y - a1.y;
  const sX = b2.x - b1.x;
  const sY = b2.y - b1.y;

  const denom = rX * sY - rY * sX;
  const qpX = b1.x - a1.x;
  const qpY = b1.y - a1.y;

  if (Math.abs(denom) < EPSILON) {
    return null;
  }

  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return t;
  }
  return null;
}

export function canonicalizeUpNormal(normal: Vector2): Vector2 {
  const len = Math.hypot(normal.x, normal.y);
  if (len < EPSILON) {
    return { x: 0, y: -1 };
  }
  let nx = normal.x / len;
  let ny = normal.y / len;
  if (Math.abs(ny) > 1e-4) {
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
  } else if (nx > 0) {
    nx = -nx;
    ny = -ny;
  }
  return { x: nx || 0, y: ny || 0 };
}

export function getAllowedDirectionVector(
  upNormal: Vector2,
  direction: OpeningDirection
): Vector2 | undefined {
  if (direction === "both") {
    return undefined;
  }
  const canonicalUp = canonicalizeUpNormal(upNormal);
  if (direction === "up") {
    return canonicalUp;
  }
  return { x: -canonicalUp.x || 0, y: -canonicalUp.y || 0 };
}

export function shouldBlockOneWayForPoint(
  point: Vector2,
  openingCenter: Vector2,
  allowedDir: Vector2,
  passable: boolean
): boolean {
  if (!passable) {
    return true;
  }
  const side =
    (point.x - openingCenter.x) * allowedDir.x +
    (point.y - openingCenter.y) * allowedDir.y;
  return side >= 0;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function isMovementBlocked(
  from: Vector2,
  to: Vector2,
  barriers: Segment2D[],
  spatialIndex?: SpatialSegmentIndex
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx * dx + dy * dy < EPSILON) {
    return false;
  }

  const moveBounds = segmentBounds(from, to);
  const checkSegment = (barrier: Segment2D): boolean => {
    if (!boundsOverlap(moveBounds, barrier.bounds, 1)) {
      return false;
    }
    if (segmentsIntersect(from, to, barrier.a, barrier.b) !== null) {
      if (barrier.allowedDir) {
        const dot = dx * barrier.allowedDir.x + dy * barrier.allowedDir.y;
        if (dot > EPSILON) {
          return false;
        }
      }
      return true;
    }
    return false;
  };

  if (spatialIndex) {
    return spatialIndex.someInBounds(moveBounds, checkSegment);
  }
  for (const barrier of barriers) {
    if (checkSegment(barrier)) {
      return true;
    }
  }
  return false;
}

// Evaluates whether target lies within a light's radius and directional cone
export function isPointInLightCone(
  light: LightSource,
  target: Vector2
): boolean {
  const dx = target.x - light.position.x;
  const dy = target.y - light.position.y;
  const distSq = dx * dx + dy * dy;

  if (distSq > light.attenuationRadius * light.attenuationRadius) {
    return false;
  }
  if (light.outerAngle >= 360 || distSq < EPSILON) {
    return true;
  }
  if (light.outerAngle <= 0) {
    return false;
  }

  // Owlbear Rodeo lights point straight up (0, -1) at 0 degrees and rotate clockwise
  const rad = (light.rotation * Math.PI) / 180;
  const dirX = Math.sin(rad);
  const dirY = -Math.cos(rad);
  const dist = Math.sqrt(distSq);
  const dot = (dx * dirX + dy * dirY) / dist;
  const halfAngleRad = ((light.outerAngle / 2) * Math.PI) / 180;

  return dot >= Math.cos(halfAngleRad) - 1e-4;
}

// Casts a line-of-sight ray from origin to target against opaque segments
// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function hasLineOfSight(
  origin: Vector2,
  target: Vector2,
  opaqueSegments: Segment2D[],
  spatialIndex?: SpatialSegmentIndex
): boolean {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const rayBounds = segmentBounds(origin, target);
  const hitsSegment = (seg: Segment2D): boolean => {
    if (!boundsOverlap(rayBounds, seg.bounds, 1)) {
      return false;
    }
    const t = segmentsIntersect(origin, target, seg.a, seg.b);
    if (t !== null && t > 1e-4 && t < 1 - 1e-4) {
      if (seg.allowedDir) {
        const dot = dx * seg.allowedDir.x + dy * seg.allowedDir.y;
        if (dot > EPSILON) {
          return false;
        }
      }
      return true;
    }
    return false;
  };

  if (spatialIndex) {
    return !spatialIndex.someInBounds(rayBounds, hitsSegment);
  }
  for (const seg of opaqueSegments) {
    if (hitsSegment(seg)) {
      return false;
    }
  }
  return true;
}

// Resolves primary lights and secondary lights illuminated by primary lights
export function getVisibleLights(
  allLights: LightSource[],
  opaqueSegments: Segment2D[],
  spatialIndex?: SpatialSegmentIndex
): LightSource[] {
  const primary = allLights.filter((l) => l.lightType === "PRIMARY");
  const secondary = allLights.filter((l) => l.lightType === "SECONDARY");
  const active: LightSource[] = [...primary];

  for (const sec of secondary) {
    const litByPrimary = primary.some(
      (prim) =>
        isPointInLightCone(prim, sec.position) &&
        hasLineOfSight(prim.position, sec.position, opaqueSegments, spatialIndex)
    );
    if (litByPrimary) {
      active.push(sec);
    }
  }

  return active;
}

// Checks LoS to an opening along its normal while respecting one-way viewing direction
// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function isOpeningVisibleToLights(
  openingCenter: Vector2,
  openingNormal: Vector2,
  wallStrokeWidth: number,
  activeLights: LightSource[],
  opaqueSegments: Segment2D[],
  allowedDir?: Vector2,
  spatialIndex?: SpatialSegmentIndex
): boolean {
  if (activeLights.length === 0) {
    return false;
  }

  const offset = Math.max(10, wallStrokeWidth * 0.6 + 8);
  const innerOffset = wallStrokeWidth * 0.5 + 1;

  const isProbeVisible = (
    dirX: number,
    dirY: number,
    requireEntrySide: boolean
  ): boolean => {
    const probe: Vector2 = {
      x: openingCenter.x + dirX * offset,
      y: openingCenter.y + dirY * offset,
    };
    if (offset > innerOffset + 1) {
      const wallFace: Vector2 = {
        x: openingCenter.x + dirX * innerOffset,
        y: openingCenter.y + dirY * innerOffset,
      };
      if (!hasLineOfSight(wallFace, probe, opaqueSegments, spatialIndex)) {
        return false;
      }
    }

    for (const light of activeLights) {
      if (requireEntrySide && allowedDir) {
        const toCenterX = openingCenter.x - light.position.x;
        const toCenterY = openingCenter.y - light.position.y;
        if (toCenterX * allowedDir.x + toCenterY * allowedDir.y <= EPSILON) {
          continue;
        }
      }
      if (
        isPointInLightCone(light, probe) &&
        hasLineOfSight(light.position, probe, opaqueSegments, spatialIndex)
      ) {
        return true;
      }
    }
    return false;
  };

  if (allowedDir) {
    // A one-way opening is only visible from its entry side (-allowedDir looking along +allowedDir).
    return isProbeVisible(-allowedDir.x, -allowedDir.y, true);
  }

  return (
    isProbeVisible(openingNormal.x, openingNormal.y, false) ||
    isProbeVisible(-openingNormal.x, -openingNormal.y, false)
  );
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function pointToSegmentDistanceSq(
  point: Vector2,
  a: Vector2,
  b: Vector2
): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < EPSILON) {
    const dx = point.x - a.x;
    const dy = point.y - a.y;
    return dx * dx + dy * dy;
  }
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * abx + (point.y - a.y) * aby) / lenSq)
  );
  const projX = a.x + t * abx;
  const projY = a.y + t * aby;
  const dx = point.x - projX;
  const dy = point.y - projY;
  return dx * dx + dy * dy;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
export function isWithinInteractionDistance(
  tokens: (Vector2 | TokenReachProbe)[],
  targetCenter: Vector2,
  maxDistancePx: number,
  targetEndpoints?: [Vector2, Vector2] | null
): boolean {
  if (maxDistancePx <= 0 || tokens.length === 0) {
    return false;
  }
  for (const entry of tokens) {
    const pos = "position" in entry ? entry.position : entry;
    const radiusPx = "radiusPx" in entry ? entry.radiusPx : 0;
    const rawDist = targetEndpoints
      ? Math.sqrt(
          pointToSegmentDistanceSq(pos, targetEndpoints[0], targetEndpoints[1])
        )
      : Math.hypot(pos.x - targetCenter.x, pos.y - targetCenter.y);
    if (rawDist - radiusPx <= maxDistancePx + 1e-3) {
      return true;
    }
  }
  return false;
}

export function extractWallCornerWaypoints(
  polylines: Vector2[][],
  offset = 16
): Vector2[] {
  const candidates: Vector2[] = [];

  for (const poly of polylines) {
    const n = poly.length;
    if (n < 3) {
      continue;
    }

    let area2 = 0;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      area2 += a.x * b.y - b.x * a.y;
    }
    if (Math.abs(area2) < 1e-3) {
      continue;
    }

    const orientation = area2 > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const prev = poly[(i - 1 + n) % n];
      const curr = poly[i];
      const next = poly[(i + 1) % n];

      const dx1 = curr.x - prev.x;
      const dy1 = curr.y - prev.y;
      const len1 = Math.hypot(dx1, dy1);
      const dx2 = next.x - curr.x;
      const dy2 = next.y - curr.y;
      const len2 = Math.hypot(dx2, dy2);
      if (len1 < EPSILON || len2 < EPSILON) {
        continue;
      }

      const ux1 = dx1 / len1;
      const uy1 = dy1 / len1;
      const ux2 = dx2 / len2;
      const uy2 = dy2 / len2;

      const cross = ux1 * uy2 - uy1 * ux2;
      if (cross * orientation <= 1e-4) {
        continue;
      }

      const n1x = orientation * uy1;
      const n1y = -orientation * ux1;
      const n2x = orientation * uy2;
      const n2y = -orientation * ux2;
      const bx = n1x + n2x;
      const by = n1y + n2y;
      const bLen = Math.hypot(bx, by);
      if (bLen < 1e-4) {
        continue;
      }

      candidates.push({
        x: curr.x + (bx / bLen) * offset,
        y: curr.y + (by / bLen) * offset,
      });
    }
  }

  return deduplicateWaypoints(candidates);
}

// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export function deduplicateWaypoints(
  candidates: readonly Vector2[],
  minDist = 8
): Vector2[] {
  const minDistSq = minDist * minDist;
  const cellSize = Math.max(1, minDist);
  const grid = new Map<number, Vector2[]>();
  const deduped: Vector2[] = [];

  for (const pt of candidates) {
    const cx = Math.floor(pt.x / cellSize);
    const cy = Math.floor(pt.y / cellSize);
    let tooClose = false;
    for (let dx = -1; dx <= 1 && !tooClose; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const key = (cx + dx + 524288) * 1048576 + (cy + dy + 524288);
        const bucket = grid.get(key);
        if (!bucket) {
          continue;
        }
        for (const existing of bucket) {
          const ex = pt.x - existing.x;
          const ey = pt.y - existing.y;
          if (ex * ex + ey * ey < minDistSq) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) {
          break;
        }
      }
    }
    if (!tooClose) {
      deduped.push(pt);
      const key = (cx + 524288) * 1048576 + (cy + 524288);
      const bucket = grid.get(key);
      if (bucket) {
        bucket.push(pt);
      } else {
        grid.set(key, [pt]);
      }
    }
  }
  return deduped;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
function heapPush(heap: number[], nodeIdx: number, fScore: Float64Array): void {
  heap.push(nodeIdx);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (fScore[heap[parent]] <= fScore[heap[i]]) {
      break;
    }
    const tmp = heap[parent];
    heap[parent] = heap[i];
    heap[i] = tmp;
    i = parent;
  }
}

function heapPop(heap: number[], fScore: Float64Array): number {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    const len = heap.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      if (left < len && fScore[heap[left]] < fScore[heap[smallest]]) {
        smallest = left;
      }
      if (right < len && fScore[heap[right]] < fScore[heap[smallest]]) {
        smallest = right;
      }
      if (smallest === i) {
        break;
      }
      const tmp = heap[i];
      heap[i] = heap[smallest];
      heap[smallest] = tmp;
      i = smallest;
    }
  }
  return top;
}

// Assisted-by: Antigravity:gemini-4-carbon (2026-12-12)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
export function hasReachableBypassPath(
  from: Vector2,
  to: Vector2,
  fullBarriers: Segment2D[],
  waypoints: Vector2[],
  maxExpanded = 180,
  spatialIndex?: SpatialSegmentIndex
): boolean {
  if (!isMovementBlocked(from, to, fullBarriers, spatialIndex)) {
    return true;
  }

  const directDist = Math.hypot(to.x - from.x, to.y - from.y);
  const pad = Math.min(360, directDist + 180);
  const maxPathLen = directDist * 2.5 + 120;
  const searchBounds: AABB = {
    minX: Math.min(from.x, to.x) - pad,
    minY: Math.min(from.y, to.y) - pad,
    maxX: Math.max(from.x, to.x) + pad,
    maxY: Math.max(from.y, to.y) + pad,
  };

  const nodes: Vector2[] = [from, to];
  for (const wp of waypoints) {
    if (
      wp.x >= searchBounds.minX &&
      wp.x <= searchBounds.maxX &&
      wp.y >= searchBounds.minY &&
      wp.y <= searchBounds.maxY
    ) {
      nodes.push(wp);
    }
  }

  const count = nodes.length;
  const startIdx = 0;
  const goalIdx = 1;

  const gScore = new Float64Array(count);
  const fScore = new Float64Array(count);
  const closed = new Uint8Array(count);
  const inOpen = new Uint8Array(count);
  gScore.fill(Infinity);
  fScore.fill(Infinity);

  gScore[startIdx] = 0;
  fScore[startIdx] = directDist;
  const openHeap: number[] = [startIdx];
  inOpen[startIdx] = 1;

  let expanded = 0;
  while (openHeap.length > 0 && expanded < maxExpanded) {
    const u = heapPop(openHeap, fScore);
    inOpen[u] = 0;

    if (closed[u]) {
      continue;
    }
    if (u === goalIdx) {
      return gScore[u] <= maxPathLen;
    }

    closed[u] = 1;
    expanded++;

    const distToGoal = Math.hypot(
      nodes[goalIdx].x - nodes[u].x,
      nodes[goalIdx].y - nodes[u].y
    );
    if (
      u !== startIdx &&
      gScore[u] + distToGoal <= maxPathLen &&
      !isMovementBlocked(nodes[u], nodes[goalIdx], fullBarriers, spatialIndex)
    ) {
      return true;
    }

    for (let v = 2; v < count; v++) {
      if (closed[v]) {
        continue;
      }
      const stepDist = Math.hypot(
        nodes[v].x - nodes[u].x,
        nodes[v].y - nodes[u].y
      );
      const tentativeG = gScore[u] + stepDist;
      const h = Math.hypot(
        nodes[goalIdx].x - nodes[v].x,
        nodes[goalIdx].y - nodes[v].y
      );
      if (tentativeG + h > maxPathLen || tentativeG >= gScore[v]) {
        continue;
      }
      if (isMovementBlocked(nodes[u], nodes[v], fullBarriers, spatialIndex)) {
        continue;
      }

      gScore[v] = tentativeG;
      fScore[v] = tentativeG + h;
      heapPush(openHeap, v, fScore);
      inOpen[v] = 1;
    }
  }

  return false;
}
