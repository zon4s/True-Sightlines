/// <reference types="vite/client" />

declare module "simplify-js" {
  import { Vector2 } from "@owlbear-rodeo/sdk";
  export default function simplify(
    points: Vector2[],
    tolerance?: number,
    highestQuality?: boolean
  ): Vector2[];
}
