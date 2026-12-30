import { Group, Point, util, type FabricObject } from 'fabric';

export interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Scene box of an object's geometry, without the on-screen stroke.
 *
 * Fabric counts the stroke in `left`/`top` and in `getBoundingRect()`, but our
 * hairline changes with the zoom level. `left`/`top` is therefore read as the
 * edge of the geometry itself, which gives the same cut at any zoom.
 */
export function geometryBounds(obj: FabricObject): Bounds {
  const { strokeWidth } = obj;
  obj.strokeWidth = 0;
  try {
    const { tl, tr, br, bl } = obj.calcACoords();
    const corners = [tl, tr, br, bl];
    const parent = obj.group?.calcTransformMatrix();
    return util.makeBoundingBoxFromPoints(
      parent ? corners.map((p) => new Point(p).transform(parent)) : corners,
    );
  } finally {
    obj.strokeWidth = strokeWidth;
  }
}

/** Drop the stroke of an imported shape without moving its geometry. */
export function dropStroke(obj: FabricObject): void {
  if (obj instanceof Group) {
    obj.getObjects().forEach(dropStroke);
    return;
  }
  const center = obj.getRelativeCenterPoint();
  obj.set({ strokeWidth: 0 });
  obj.setPositionByOrigin(center, 'center', 'center');
  obj.setCoords();
}

/**
 * Scale objects from `from` and move them so that point lands on `to`. Sizes
 * are exact for objects at right angles; others keep their shape and place.
 */
export function scaleAbout(
  objects: FabricObject[],
  from: { x: number; y: number },
  sx: number,
  sy: number,
  to: { x: number; y: number } = from,
): void {
  for (const obj of objects) {
    const before = geometryBounds(obj);
    // At a quarter turn the object's own axes are swapped.
    const swapped = Math.abs(Math.sin(util.degreesToRadians(obj.angle ?? 0))) > Math.SQRT1_2;
    obj.set({
      scaleX: (obj.scaleX ?? 1) * (swapped ? sy : sx),
      scaleY: (obj.scaleY ?? 1) * (swapped ? sx : sy),
    });
    const after = geometryBounds(obj);
    const target = new Point(
      to.x + (before.left + before.width / 2 - from.x) * sx,
      to.y + (before.top + before.height / 2 - from.y) * sy,
    );
    obj.set({
      left: (obj.left ?? 0) + target.x - (after.left + after.width / 2),
      top: (obj.top ?? 0) + target.y - (after.top + after.height / 2),
    });
    obj.setCoords();
  }
}
