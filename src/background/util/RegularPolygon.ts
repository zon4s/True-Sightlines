import { Math2, Vector2 } from "@owlbear-rodeo/sdk";

export class RegularPolygon {
  static getPoints(radius: number, subdivisions: number): Vector2[] {
    const points: Vector2[] = [];
    for (let division = 0; division < subdivisions; division++) {
      points.push(
        Math2.rotate(
          { x: 0, y: -radius },
          { x: 0, y: 0 },
          (360 / subdivisions) * division
        )
      );
    }
    return points;
  }
}
