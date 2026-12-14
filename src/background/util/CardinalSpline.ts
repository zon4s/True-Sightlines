// Based on Owlbear Rodeo Dynamic Fog (Copyright (C) 2024 Owlbear Rodeo), modified 2026 for True Sightlines. Licensed under GNU GPL-3.0.
// Assisted-by: Antigravity:gemini-4-neon (2026-12-10)
// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
import { Math2, Vector2 } from "@owlbear-rodeo/sdk";

// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
function sampleQuadratic(
  p0: Vector2,
  p1: Vector2,
  p2: Vector2,
  sampleDistance: number,
  out: Vector2[]
): void {
  const chord = Math2.distance(p0, p1) + Math2.distance(p1, p2);
  const steps = Math.max(2, Math.ceil(chord / Math.max(1, sampleDistance)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x;
    const y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      out.push({ x, y });
    }
  }
}

// Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
function sampleCubic(
  p0: Vector2,
  p1: Vector2,
  p2: Vector2,
  p3: Vector2,
  sampleDistance: number,
  out: Vector2[]
): void {
  const chord =
    Math2.distance(p0, p1) +
    Math2.distance(p1, p2) +
    Math2.distance(p2, p3);
  const steps = Math.max(2, Math.ceil(chord / Math.max(1, sampleDistance)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const u2 = u * u;
    const t2 = t * t;
    const x =
      u2 * u * p0.x +
      3 * u2 * t * p1.x +
      3 * u * t2 * p2.x +
      t2 * t * p3.x;
    const y =
      u2 * u * p0.y +
      3 * u2 * t * p1.y +
      3 * u * t2 * p2.y +
      t2 * t * p3.y;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      out.push({ x, y });
    }
  }
}

export class CardinalSpline {
  // Assisted-by: Antigravity:gemini-4-neon (2026-12-14)
  static samplePoints(
    p: Vector2[],
    tension = 0.5,
    closed = true,
    sampleDistance = 10
  ): Vector2[] {
    if (p.length === 0) {
      return [];
    }

    const out: Vector2[] = [{ x: p[0].x, y: p[0].y }];

    if (tension !== 0 && p.length > 2) {
      const tensionPoints = this.getTensionPoints(p, tension, closed);
      const tensionLength = tensionPoints.length;

      if (!closed && tensionLength > 1) {
        sampleQuadratic(
          out[out.length - 1],
          tensionPoints[0],
          tensionPoints[1],
          sampleDistance,
          out
        );
      }

      for (let n = closed ? 0 : 2; n < tensionLength - 1; n += 3) {
        const cp1 = tensionPoints[n];
        const cp2 = tensionPoints[n + 1];
        const point = tensionPoints[n + 2];
        if (
          this.allAreFinite([
            cp1.x,
            cp1.y,
            cp2.x,
            cp2.y,
            point.x,
            point.y,
          ])
        ) {
          sampleCubic(
            out[out.length - 1],
            cp1,
            cp2,
            point,
            sampleDistance,
            out
          );
        }
      }

      if (!closed && tensionLength > 0) {
        sampleQuadratic(
          out[out.length - 1],
          tensionPoints[tensionLength - 1],
          p[p.length - 1],
          sampleDistance,
          out
        );
      }
    } else {
      for (let n = 1; n < p.length; n++) {
        out.push({ x: p[n].x, y: p[n].y });
      }
    }

    return out;
  }

  private static allAreFinite(args: number[]) {
    for (let i = 0; i < args.length; i++) {
      if (args[i] !== undefined && !Number.isFinite(args[i])) {
        return false;
      }
    }
    return true;
  }

  static getTensionPoints(points: Vector2[], tension: number, closed: boolean) {
    if (closed) {
      return this.getTensionPointsClosed(points, tension);
    }
    return this.expandPoints(points, tension);
  }

  static getTensionPointsClosed(p: Vector2[], tension: number) {
    const len = p.length;
    const firstControlPoints = this.getControlPoints(
      p[len - 1],
      p[0],
      p[1],
      tension
    );
    const lastControlPoints = this.getControlPoints(
      p[len - 2],
      p[len - 1],
      p[0],
      tension
    );
    const middle = this.expandPoints(p, tension);
    return [firstControlPoints[1]]
      .concat(middle)
      .concat([
        lastControlPoints[0],
        p[len - 1],
        lastControlPoints[1],
        firstControlPoints[0],
        p[0],
      ]);
  }

  static expandPoints(p: Vector2[], tension: number) {
    const allPoints: Vector2[] = [];

    for (let n = 1; n < p.length - 1; n++) {
      const [cp1, cp2] = this.getControlPoints(
        p[n - 1],
        p[n],
        p[n + 1],
        tension
      );
      if (isNaN(cp1.x)) {
        continue;
      }
      allPoints.push(cp1, p[n], cp2);
    }

    return allPoints;
  }

  static getControlPoints(
    p0: Vector2,
    p1: Vector2,
    p2: Vector2,
    t: number
  ): [Vector2, Vector2] {
    const d01 = Math2.distance(p0, p1);
    const d12 = Math2.distance(p1, p2);

    const d = d01 + d12;
    if (d <= 0) {
      return [{ ...p0 }, { ...p0 }];
    }

    const fa = (t * d01) / d;
    const fb = (t * d12) / d;
    const p02 = Math2.subtract(p2, p0);

    const cp1 = Math2.subtract(p1, Math2.multiply(p02, fa));
    const cp2 = Math2.add(p1, Math2.multiply(p02, fb));

    return [cp1, cp2];
  }
}
