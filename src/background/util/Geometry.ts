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

const EPSILON = 1e-6;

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

export function isMovementBlocked(
  from: Vector2,
  to: Vector2,
  barriers: Segment2D[]
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx * dx + dy * dy < EPSILON) {
    return false;
  }

  const moveBounds = segmentBounds(from, to);
  for (const barrier of barriers) {
    if (!boundsOverlap(moveBounds, barrier.bounds, 1)) {
      continue;
    }
    if (segmentsIntersect(from, to, barrier.a, barrier.b) !== null) {
      if (barrier.allowedDir) {
        const dot = dx * barrier.allowedDir.x + dy * barrier.allowedDir.y;
        if (dot > EPSILON) {
          continue;
        }
      }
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
export function hasLineOfSight(
  origin: Vector2,
  target: Vector2,
  opaqueSegments: Segment2D[]
): boolean {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const rayBounds = segmentBounds(origin, target);
  for (const seg of opaqueSegments) {
    if (!boundsOverlap(rayBounds, seg.bounds, 1)) {
      continue;
    }
    const t = segmentsIntersect(origin, target, seg.a, seg.b);
    if (t !== null && t > 1e-4 && t < 1 - 1e-4) {
      if (seg.allowedDir) {
        const dot = dx * seg.allowedDir.x + dy * seg.allowedDir.y;
        if (dot > EPSILON) {
          continue;
        }
      }
      return false;
    }
  }
  return true;
}

// Resolves primary lights and secondary lights illuminated by primary lights
export function getVisibleLights(
  allLights: LightSource[],
  opaqueSegments: Segment2D[]
): LightSource[] {
  const primary = allLights.filter((l) => l.lightType === "PRIMARY");
  const secondary = allLights.filter((l) => l.lightType === "SECONDARY");
  const active: LightSource[] = [...primary];

  for (const sec of secondary) {
    const litByPrimary = primary.some(
      (prim) =>
        isPointInLightCone(prim, sec.position) &&
        hasLineOfSight(prim.position, sec.position, opaqueSegments)
    );
    if (litByPrimary) {
      active.push(sec);
    }
  }

  return active;
}

// Checks LoS to either side of an opening along its normal to avoid self-occlusion
export function isOpeningVisibleToLights(
  openingCenter: Vector2,
  openingNormal: Vector2,
  wallStrokeWidth: number,
  activeLights: LightSource[],
  opaqueSegments: Segment2D[]
): boolean {
  if (activeLights.length === 0) {
    return false;
  }

  const offset = Math.max(8, wallStrokeWidth * 0.6 + 8);
  const probeA: Vector2 = {
    x: openingCenter.x + openingNormal.x * offset,
    y: openingCenter.y + openingNormal.y * offset,
  };
  const probeB: Vector2 = {
    x: openingCenter.x - openingNormal.x * offset,
    y: openingCenter.y - openingNormal.y * offset,
  };

  for (const light of activeLights) {
    if (
      isPointInLightCone(light, probeA) &&
      hasLineOfSight(light.position, probeA, opaqueSegments)
    ) {
      return true;
    }
    if (
      isPointInLightCone(light, probeB) &&
      hasLineOfSight(light.position, probeB, opaqueSegments)
    ) {
      return true;
    }
  }

  return false;
}

export function isWithinInteractionDistance(
  tokenPositions: Vector2[],
  targetCenter: Vector2,
  maxDistancePx: number
): boolean {
  if (maxDistancePx <= 0 || tokenPositions.length === 0) {
    return false;
  }
  const maxDistSq = maxDistancePx * maxDistancePx;
  for (const pos of tokenPositions) {
    const dx = pos.x - targetCenter.x;
    const dy = pos.y - targetCenter.y;
    if (dx * dx + dy * dy <= maxDistSq) {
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

  const deduped: Vector2[] = [];
  for (const pt of candidates) {
    let tooClose = false;
    for (const existing of deduped) {
      const dx = pt.x - existing.x;
      const dy = pt.y - existing.y;
      if (dx * dx + dy * dy < 64) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      deduped.push(pt);
    }
  }
  return deduped;
}

export function hasReachableBypassPath(
  from: Vector2,
  to: Vector2,
  fullBarriers: Segment2D[],
  waypoints: Vector2[],
  maxExpanded = 180
): boolean {
  if (!isMovementBlocked(from, to, fullBarriers)) {
    return true;
  }

  const pad = Math.max(1200, Math.hypot(to.x - from.x, to.y - from.y) * 2);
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
  fScore[startIdx] = Math.hypot(to.x - from.x, to.y - from.y);
  const open: number[] = [startIdx];
  inOpen[startIdx] = 1;

  let expanded = 0;
  while (open.length > 0 && expanded < maxExpanded) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[bestPos]]) {
        bestPos = i;
      }
    }

    const u = open[bestPos];
    open[bestPos] = open[open.length - 1];
    open.pop();
    inOpen[u] = 0;

    if (u === goalIdx) {
      return true;
    }

    closed[u] = 1;
    expanded++;

    if (
      u !== startIdx &&
      !isMovementBlocked(nodes[u], nodes[goalIdx], fullBarriers)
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
      if (tentativeG >= gScore[v]) {
        continue;
      }
      if (isMovementBlocked(nodes[u], nodes[v], fullBarriers)) {
        continue;
      }

      gScore[v] = tentativeG;
      fScore[v] =
        tentativeG +
        Math.hypot(nodes[goalIdx].x - nodes[v].x, nodes[goalIdx].y - nodes[v].y);
      if (!inOpen[v]) {
        open.push(v);
        inOpen[v] = 1;
      }
    }
  }

  return false;
}
