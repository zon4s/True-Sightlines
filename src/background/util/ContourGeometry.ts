// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import {
  Command,
  isCurve,
  isLine,
  isPath,
  isShape,
  Math2,
  PathCommand,
  Vector2,
} from "@owlbear-rodeo/sdk";
import simplify from "simplify-js";
import { Drawing } from "../../types/Drawing";
import { ContourMarker } from "../../types/Opening";
import { CardinalSpline } from "./CardinalSpline";
import { RegularPolygon } from "./RegularPolygon";

export interface Contour2D {
  points: Vector2[];
  closed: boolean;
  cumLengths: number[];
  totalLength: number;
}

export interface PathIntersection {
  point: Vector2;
  distance: number;
  contour: ContourMarker;
}

const MIN_POINT_EPS = 1e-5;

function pointsNear(a: Vector2, b: Vector2, eps = MIN_POINT_EPS): boolean {
  return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;
}

export function buildContour(
  rawPoints: readonly Vector2[],
  closed: boolean
): Contour2D | null {
  const points: Vector2[] = [];
  for (const pt of rawPoints) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
      continue;
    }
    if (points.length === 0 || !pointsNear(points[points.length - 1], pt)) {
      points.push({ x: pt.x, y: pt.y });
    }
  }
  if (closed && points.length > 1 && pointsNear(points[points.length - 1], points[0])) {
    points.pop();
  }
  if (points.length < (closed ? 3 : 2)) {
    return null;
  }

  const edgeCount = closed ? points.length : points.length - 1;
  const cumLengths = new Array<number>(edgeCount + 1);
  cumLengths[0] = 0;
  let total = 0;
  for (let i = 0; i < edgeCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cumLengths[i + 1] = total;
  }
  if (total < 1e-4) {
    return null;
  }

  return {
    points,
    closed,
    cumLengths,
    totalLength: total,
  };
}

function findEdgeAtDistance(contour: Contour2D, distance: number): {
  edgeIndex: number;
  t: number;
  point: Vector2;
} {
  const clamped = Math.max(0, Math.min(contour.totalLength, distance));
  const edgeCount = contour.cumLengths.length - 1;
  let lo = 0;
  let hi = edgeCount - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (contour.cumLengths[mid] <= clamped) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  const d0 = contour.cumLengths[lo];
  const d1 = contour.cumLengths[lo + 1];
  const edgeLen = d1 - d0;
  const t = edgeLen > 1e-8 ? Math.max(0, Math.min(1, (clamped - d0) / edgeLen)) : 0;
  const a = contour.points[lo];
  const b = contour.points[(lo + 1) % contour.points.length];
  return {
    edgeIndex: lo,
    t,
    point: {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    },
  };
}

export function mapContourDistance(
  source: Contour2D,
  target: Contour2D,
  sourceDist: number
): number {
  if (source.cumLengths.length !== target.cumLengths.length) {
    if (source.totalLength <= 1e-8) {
      return 0;
    }
    return (sourceDist / source.totalLength) * target.totalLength;
  }
  const { edgeIndex, t } = findEdgeAtDistance(source, sourceDist);
  const d0 = target.cumLengths[edgeIndex];
  const d1 = target.cumLengths[edgeIndex + 1];
  return d0 + (d1 - d0) * t;
}

export function resolveContourIntervals(
  contour: Contour2D,
  startDist: number,
  endDist: number
): Array<[number, number]> {
  const total = contour.totalLength;
  const d1 = Math.max(0, Math.min(total, startDist));
  const d2 = Math.max(0, Math.min(total, endDist));
  const lo = Math.min(d1, d2);
  const hi = Math.max(d1, d2);
  if (hi - lo < 1e-6) {
    return [];
  }
  if (!contour.closed || hi - lo <= total * 0.5) {
    return [[lo, hi]];
  }
  const parts: Array<[number, number]> = [];
  if (total - hi > 1e-6) {
    parts.push([hi, total]);
  }
  if (lo > 1e-6) {
    parts.push([0, lo]);
  }
  return parts;
}

export function extractLinearSubPolyline(
  contour: Contour2D,
  startDist: number,
  endDist: number
): Vector2[] {
  const a = Math.max(0, Math.min(contour.totalLength, startDist));
  const b = Math.max(0, Math.min(contour.totalLength, endDist));
  if (b - a < 1e-6) {
    return [];
  }
  const startInfo = findEdgeAtDistance(contour, a);
  const endInfo = findEdgeAtDistance(contour, b);
  const pts: Vector2[] = [startInfo.point];
  for (let idx = startInfo.edgeIndex + 1; idx <= endInfo.edgeIndex; idx++) {
    const pt = contour.points[idx % contour.points.length];
    if (!pointsNear(pts[pts.length - 1], pt)) {
      pts.push({ x: pt.x, y: pt.y });
    }
  }
  if (!pointsNear(pts[pts.length - 1], endInfo.point)) {
    pts.push(endInfo.point);
  }
  return pts;
}

export function extractPolylineBetween(
  contour: Contour2D,
  start: ContourMarker,
  end: ContourMarker
): Vector2[] | null {
  if (start.index !== end.index) {
    return null;
  }
  const ranges = resolveContourIntervals(contour, start.distance, end.distance);
  if (ranges.length === 0) {
    return null;
  }
  const out: Vector2[] = [];
  for (const [a, b] of ranges) {
    const segPts = extractLinearSubPolyline(contour, a, b);
    for (const pt of segPts) {
      if (out.length === 0 || !pointsNear(out[out.length - 1], pt)) {
        out.push(pt);
      }
    }
  }
  return out.length >= 2 ? out : null;
}

export function polylineToPathCommands(points: readonly Vector2[]): PathCommand[] {
  if (points.length === 0) {
    return [];
  }
  const cmds: PathCommand[] = [[Command.MOVE, points[0].x, points[0].y]];
  for (let i = 1; i < points.length; i++) {
    cmds.push([Command.LINE, points[i].x, points[i].y]);
  }
  return cmds;
}

export function getPolylineCenterAndTangent(
  points: readonly Vector2[],
  percentDistance = 0.5
): { center: Vector2; tangent: Vector2 } | null {
  const contour = buildContour(points, false);
  if (!contour) {
    return null;
  }
  const targetDist = contour.totalLength * Math.max(0, Math.min(1, percentDistance));
  const { edgeIndex, point } = findEdgeAtDistance(contour, targetDist);
  const a = contour.points[edgeIndex];
  const b = contour.points[(edgeIndex + 1) % contour.points.length];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-8) {
    return { center: point, tangent: { x: 1, y: 0 } };
  }
  return {
    center: point,
    tangent: { x: dx / len, y: dy / len },
  };
}

export function getPolylineEndpoints(
  points: readonly Vector2[]
): [Vector2, Vector2] | null {
  if (points.length < 2) {
    return null;
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (Math.hypot(last.x - first.x, last.y - first.y) < 1e-4 && points.length === 2) {
    return null;
  }
  return [{ x: first.x, y: first.y }, { x: last.x, y: last.y }];
}

export function getContoursIntersection(
  contours: readonly Contour2D[],
  point: Vector2
): PathIntersection {
  let bestDistSq = Infinity;
  let bestPoint: Vector2 = { x: 0, y: 0 };
  let bestLength = 0;
  let bestContour = 0;

  for (let cIdx = 0; cIdx < contours.length; cIdx++) {
    const contour = contours[cIdx];
    const edgeCount = contour.cumLengths.length - 1;
    for (let i = 0; i < edgeCount; i++) {
      const a = contour.points[i];
      const b = contour.points[(i + 1) % contour.points.length];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const lenSq = abx * abx + aby * aby;
      if (lenSq < 1e-10) {
        continue;
      }
      const t = Math.max(
        0,
        Math.min(1, ((point.x - a.x) * abx + (point.y - a.y) * aby) / lenSq)
      );
      const px = a.x + t * abx;
      const py = a.y + t * aby;
      const dx = point.x - px;
      const dy = point.y - py;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestPoint = { x: px, y: py };
        const edgeLen = contour.cumLengths[i + 1] - contour.cumLengths[i];
        bestLength = contour.cumLengths[i] + t * edgeLen;
        bestContour = cIdx;
      }
    }
  }

  return {
    point: bestPoint,
    distance: Number.isFinite(bestDistSq) ? Math.sqrt(bestDistSq) : Infinity,
    contour: {
      distance: bestLength,
      index: bestContour,
    },
  };
}

function sampleQuad(
  p0: Vector2,
  p1: Vector2,
  p2: Vector2,
  step: number,
  out: Vector2[]
): void {
  const chord = Math2.distance(p0, p1) + Math2.distance(p1, p2);
  const steps = Math.max(2, Math.ceil(chord / Math.max(0.5, step)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    });
  }
}

function sampleConic(
  p0: Vector2,
  p1: Vector2,
  p2: Vector2,
  w: number,
  step: number,
  out: Vector2[]
): void {
  const chord = Math2.distance(p0, p1) + Math2.distance(p1, p2);
  const steps = Math.max(2, Math.ceil(chord / Math.max(0.5, step)));
  const safeW = Number.isFinite(w) && w > 0 ? w : 1;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const w0 = u * u;
    const w1 = 2 * safeW * u * t;
    const w2 = t * t;
    const denom = w0 + w1 + w2;
    out.push({
      x: (w0 * p0.x + w1 * p1.x + w2 * p2.x) / denom,
      y: (w0 * p0.y + w1 * p1.y + w2 * p2.y) / denom,
    });
  }
}

function sampleCubic(
  p0: Vector2,
  p1: Vector2,
  p2: Vector2,
  p3: Vector2,
  step: number,
  out: Vector2[]
): void {
  const chord =
    Math2.distance(p0, p1) +
    Math2.distance(p1, p2) +
    Math2.distance(p2, p3);
  const steps = Math.max(2, Math.ceil(chord / Math.max(0.5, step)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const u2 = u * u;
    const t2 = t * t;
    out.push({
      x:
        u2 * u * p0.x +
        3 * u2 * t * p1.x +
        3 * u * t2 * p2.x +
        t2 * t * p3.x,
      y:
        u2 * u * p0.y +
        3 * u2 * t * p1.y +
        3 * u * t2 * p2.y +
        t2 * t * p3.y,
    });
  }
}

export function commandsToContours(
  commands: readonly PathCommand[],
  sampleDistance = 10,
  simplifyTolerance = 0.5
): Contour2D[] {
  const contours: Contour2D[] = [];
  let current: Vector2[] = [];

  const flushContour = (closed: boolean) => {
    if (current.length >= 2) {
      const simplified =
        simplifyTolerance > 0 && current.length > 4
          ? simplify(current, simplifyTolerance, false)
          : current;
      const contour = buildContour(simplified, closed);
      if (contour) {
        contours.push(contour);
      }
    }
    current = [];
  };

  for (const cmd of commands) {
    const verb = cmd[0];
    switch (verb) {
      case Command.MOVE:
        flushContour(false);
        current.push({ x: cmd[1], y: cmd[2] });
        break;
      case Command.LINE:
        if (current.length === 0) {
          current.push({ x: 0, y: 0 });
        }
        current.push({ x: cmd[1], y: cmd[2] });
        break;
      case Command.QUAD: {
        const p0 = current[current.length - 1] ?? { x: 0, y: 0 };
        if (current.length === 0) current.push(p0);
        sampleQuad(p0, { x: cmd[1], y: cmd[2] }, { x: cmd[3], y: cmd[4] }, sampleDistance, current);
        break;
      }
      case Command.CONIC: {
        const p0 = current[current.length - 1] ?? { x: 0, y: 0 };
        if (current.length === 0) current.push(p0);
        sampleConic(
          p0,
          { x: cmd[1], y: cmd[2] },
          { x: cmd[3], y: cmd[4] },
          cmd[5],
          sampleDistance,
          current
        );
        break;
      }
      case Command.CUBIC: {
        const p0 = current[current.length - 1] ?? { x: 0, y: 0 };
        if (current.length === 0) current.push(p0);
        sampleCubic(
          p0,
          { x: cmd[1], y: cmd[2] },
          { x: cmd[3], y: cmd[4] },
          { x: cmd[5], y: cmd[6] },
          sampleDistance,
          current
        );
        break;
      }
      case Command.CLOSE:
        flushContour(true);
        break;
    }
  }
  flushContour(false);
  return contours;
}

export function sampleCommandSequence(
  commands: readonly PathCommand[],
  sampleDistance = 10
): Vector2[] {
  const contours = commandsToContours(commands, sampleDistance, 1);
  if (contours.length === 0) {
    return [];
  }
  const out: Vector2[] = [];
  for (const c of contours) {
    out.push(...c.points);
    if (c.closed && c.points.length > 0) {
      out.push({ x: c.points[0].x, y: c.points[0].y });
    }
  }
  return out;
}

export function drawingToContours(
  drawing: Drawing,
  worldScale = 1
): Contour2D[] {
  const safeScale = Math.max(0.25, worldScale);
  const localStep = Math.max(0.25, 10 / safeScale);
  const simplifyTol = Math.min(1, 0.5 / safeScale);

  if (isLine(drawing)) {
    const c = buildContour([drawing.startPosition, drawing.endPosition], false);
    return c ? [c] : [];
  }

  if (isShape(drawing)) {
    const w = drawing.width;
    const h = drawing.height;
    if (drawing.shapeType === "RECTANGLE") {
      const c = buildContour(
        [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
        true
      );
      return c ? [c] : [];
    }
    if (drawing.shapeType === "TRIANGLE") {
      const c = buildContour(
        [
          { x: 0, y: 0 },
          { x: w / 2, y: h },
          { x: -w / 2, y: h },
        ],
        true
      );
      return c ? [c] : [];
    }
    if (drawing.shapeType === "HEXAGON") {
      const radius = Math.min(w, h) / 2;
      const c = buildContour(RegularPolygon.getPoints(radius, 6), true);
      return c ? [c] : [];
    }
    if (drawing.shapeType === "CIRCLE") {
      const rx = w / 2;
      const ry = h / 2;
      const approxPerim =
        Math.PI * (3 * (rx + ry) - Math.sqrt(Math.max(0, (3 * rx + ry) * (rx + 3 * ry))));
      const steps = Math.max(24, Math.ceil(approxPerim / localStep));
      const pts: Vector2[] = [];
      for (let i = 0; i < steps; i++) {
        const angle = (2 * Math.PI * i) / steps;
        pts.push({ x: rx * Math.cos(angle), y: ry * Math.sin(angle) });
      }
      const c = buildContour(pts, true);
      return c ? [c] : [];
    }
    return [];
  }

  if (isCurve(drawing)) {
    const closed =
      drawing.style.fillOpacity > 0 || Boolean(drawing.style.closed);
    const sampled = CardinalSpline.samplePoints(
      drawing.points,
      drawing.style.tension,
      closed,
      localStep
    );
    const simplified =
      sampled.length > 4 ? simplify(sampled, simplifyTol, false) : sampled;
    const c = buildContour(simplified, closed);
    return c ? [c] : [];
  }

  if (isPath(drawing)) {
    return commandsToContours(drawing.commands, localStep, simplifyTol);
  }

  return [];
}

function miterJoinPoint(
  curr: Vector2,
  t1: Vector2,
  t2: Vector2,
  halfWidth: number,
  sideSign: 1 | -1,
  miterLimit: number
): Vector2[] {
  const n1x = -t1.y * sideSign;
  const n1y = t1.x * sideSign;
  const n2x = -t2.y * sideSign;
  const n2y = t2.x * sideSign;

  const dot = Math.max(-1, Math.min(1, n1x * n2x + n1y * n2y));
  const denom = 1 + dot;
  if (denom > 1e-4) {
    const miterScale = Math.sqrt(2 / denom);
    if (miterScale <= miterLimit) {
      const mx = n1x + n2x;
      const my = n1y + n2y;
      const mLen = Math.hypot(mx, my);
      if (mLen > 1e-8) {
        const dist = halfWidth * miterScale;
        return [{ x: curr.x + (mx / mLen) * dist, y: curr.y + (my / mLen) * dist }];
      }
    }
  }

  return [
    { x: curr.x + n1x * halfWidth, y: curr.y + n1y * halfWidth },
    { x: curr.x + n2x * halfWidth, y: curr.y + n2y * halfWidth },
  ];
}

function edgeUnitTangent(a: Vector2, b: Vector2): Vector2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-8) {
    return { x: 1, y: 0 };
  }
  return { x: dx / len, y: dy / len };
}

function appendCapPoints(
  center: Vector2,
  tangentOut: Vector2,
  halfWidth: number,
  cap: "butt" | "square" | "round",
  fromSide: 1 | -1,
  out: Vector2[]
): void {
  const nx = -tangentOut.y * fromSide;
  const ny = tangentOut.x * fromSide;
  const endN_x = -nx;
  const endN_y = -ny;

  if (cap === "butt") {
    out.push({ x: center.x + nx * halfWidth, y: center.y + ny * halfWidth });
    out.push({ x: center.x + endN_x * halfWidth, y: center.y + endN_y * halfWidth });
    return;
  }

  if (cap === "square") {
    out.push({
      x: center.x + nx * halfWidth + tangentOut.x * halfWidth,
      y: center.y + ny * halfWidth + tangentOut.y * halfWidth,
    });
    out.push({
      x: center.x + endN_x * halfWidth + tangentOut.x * halfWidth,
      y: center.y + endN_y * halfWidth + tangentOut.y * halfWidth,
    });
    return;
  }

  // Round cap (4-step arc)
  const startAngle = Math.atan2(ny, nx);
  const endAngle = Math.atan2(endN_y, endN_x);
  let delta = endAngle - startAngle;
  // Sweep along tangentOut
  const midAngle = startAngle + delta * 0.5;
  if (Math.cos(midAngle) * tangentOut.x + Math.sin(midAngle) * tangentOut.y < 0) {
    delta = delta > 0 ? delta - 2 * Math.PI : delta + 2 * Math.PI;
  }
  const steps = 4;
  for (let s = 0; s <= steps; s++) {
    const a = startAngle + (delta * s) / steps;
    out.push({
      x: center.x + Math.cos(a) * halfWidth,
      y: center.y + Math.sin(a) * halfWidth,
    });
  }
}

export function strokeClosedRingToPolygons(
  ring: readonly Vector2[],
  strokeWidth: number,
  miterLimit = 4
): Vector2[][] {
  if (ring.length < 3) {
    return [];
  }
  if (strokeWidth <= 0) {
    return [[...ring, { x: ring[0].x, y: ring[0].y }]];
  }

  const hw = strokeWidth * 0.5;
  const n = ring.length;
  const tangents = new Array<Vector2>(n);
  for (let i = 0; i < n; i++) {
    tangents[i] = edgeUnitTangent(ring[i], ring[(i + 1) % n]);
  }

  const outer: Vector2[] = [];
  const inner: Vector2[] = [];
  for (let i = 0; i < n; i++) {
    const tPrev = tangents[(i - 1 + n) % n];
    const tCurr = tangents[i];
    outer.push(...miterJoinPoint(ring[i], tPrev, tCurr, hw, -1, miterLimit));
    inner.push(...miterJoinPoint(ring[i], tPrev, tCurr, hw, 1, miterLimit));
  }

  inner.reverse();
  if (outer.length > 0) outer.push({ ...outer[0] });
  if (inner.length > 0) inner.push({ ...inner[0] });
  return [outer, inner];
}

export function strokeOpenPolylineToRibbon(
  points: readonly Vector2[],
  strokeWidth: number,
  startCap: "butt" | "square" | "round",
  endCap: "butt" | "square" | "round",
  miterLimit = 4
): Vector2[] {
  if (points.length < 2) {
    return [];
  }
  const hw = Math.max(0.5, strokeWidth * 0.5);
  const tangents: Vector2[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    tangents.push(edgeUnitTangent(points[i], points[i + 1]));
  }

  const polygon: Vector2[] = [];
  const tFirst = tangents[0];
  const tLast = tangents[tangents.length - 1];

  // Forward along left side (+1)
  for (let i = 1; i < points.length - 1; i++) {
    polygon.push(
      ...miterJoinPoint(points[i], tangents[i - 1], tangents[i], hw, 1, miterLimit)
    );
  }
  // End cap from left (+1) to right (-1)
  appendCapPoints(points[points.length - 1], tLast, hw, endCap, 1, polygon);

  // Backward along right side (-1)
  for (let i = points.length - 2; i >= 1; i--) {
    polygon.push(
      ...miterJoinPoint(points[i], tangents[i - 1], tangents[i], hw, -1, miterLimit)
    );
  }

  // Start cap from right (-1) to left (+1)
  const startCapPts: Vector2[] = [];
  appendCapPoints(
    points[0],
    { x: -tFirst.x, y: -tFirst.y },
    hw,
    startCap,
    1,
    startCapPts
  );
  const full = [...startCapPts, ...polygon];
  if (full.length > 0) {
    full.push({ ...full[0] });
  }
  return full;
}
