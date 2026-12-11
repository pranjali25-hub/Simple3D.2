import { Box3, Matrix3, Vector3 } from 'three';
import { roundMeasure } from './precision.js';

// Measure only drawn vertices. CSG buffers can retain unused triangles after cuts.
export function worldBounds(root) {
  root.updateWorldMatrix(true, true);
  const box = new Box3();
  const point = new Vector3();
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const { attributes: { position }, index, drawRange } = mesh.geometry;
    const end = Math.min(drawRange.start + drawRange.count, index?.count ?? position.count);
    for (let i = drawRange.start; i < end; i++) {
      point.fromBufferAttribute(position, index ? index.getX(i) : i);
      box.expandByPoint(point.applyMatrix4(mesh.matrixWorld));
    }
  });
  return box.isEmpty() ? null : box;
}

export function pickedPlane(event) {
  const normal = event.face.normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(event.object.matrixWorld));
  return { point: event.point.clone(), normal };
}

export function parallel(a, b) {
  return Math.abs(a.normal.dot(b.normal)) > 1 - 1e-8;
}

export function measurePlanes(a, b) {
  if (!parallel(a, b)) return null;
  const direction = a.normal.clone();
  const distance = b.point.clone().sub(a.point).dot(direction);
  return { direction, distance, start: b.point.clone().addScaledVector(direction, -distance), end: b.point };
}

export function measureBounds(fixed, moving, axis, from, to) {
  const direction = new Vector3().setComponent(axis, from === 'min' && to === 'max' ? -1 : 1);
  const coordinate = (box, side) => (side === 'center' ? box.getCenter(new Vector3()) : box[side]).getComponent(axis);
  const end = moving.getCenter(new Vector3()).setComponent(axis, coordinate(moving, to));
  const start = end.clone().setComponent(axis, coordinate(fixed, from));
  return { start, end, direction, distance: end.clone().sub(start).dot(direction) };
}

export function planMove(measurement, input) {
  if (String(input).trim() === '') return null;
  const target = roundMeasure(Number(input));
  if (!Number.isFinite(target) || Math.abs(target) > Number.MAX_SAFE_INTEGER / 100) return null;
  return measurement.direction.clone().multiplyScalar(target - measurement.distance);
}

// A bounding box alone can't verify contact over a cutout or a rounded edge.
function faceTriangles(root, axis, coordinate, delta) {
  const faces = [];
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const { attributes: { position }, index, drawRange } = mesh.geometry;
    const end = Math.min(drawRange.start + drawRange.count, index?.count ?? position.count);
    const vertices = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = drawRange.start; i + 2 < end; i += 3) {
      if (vertices.every((v,j) => {
        v.fromBufferAttribute(position, index ? index.getX(i+j) : i+j).applyMatrix4(mesh.matrixWorld);
        return Math.abs(v.getComponent(axis) - coordinate) < 1e-7;
      })) faces.push(vertices.map(v => {
        const shifted = v.clone().add(delta);
        return {x: shifted.getComponent((axis+1)%3), z: shifted.getComponent((axis+2)%3)};
      }));
    }
  });
  return faces;
}

// Separating axes of two projected triangles. Edge-only touch isn't support.
function overlap(a, b) {
  for (const tri of [a,b]) {
    for (let i = 0; i < 3; i++) {
      const p = tri[i], q = tri[(i+1)%3];
      const nx = q.z-p.z, nz = p.x-q.x;
      const project = v => (v.x-p.x)*nx + (v.z-p.z)*nz;
      const u = a.map(project), v = b.map(project);
      if (Math.min(Math.max(...u), Math.max(...v)) - Math.max(Math.min(...u), Math.min(...v))
          <= 1e-8 * Math.hypot(nx,nz)) return false;
    }
  }
  return true;
}


export function combinedBounds(boxes, ids) {
  const result = new Box3();
  for (const id of ids) result.union(boxes.get(id));
  return result;
}

// Place a rigid selection, or arrange individual parts in selection order.
// All coordinates use world bounds so off-center groups work like primitives.
export function planPlacement({boxes, roots}, fixed, moving, axis, sign, gap, center, row) {
  const reference = combinedBounds(boxes, fixed);
  const near = sign > 0 ? 'min' : 'max';
  const far = sign > 0 ? 'max' : 'min';
  const face = box => box[far].getComponent(axis);
  const parts = row ? moving.map(id=>[id]) : [moving];
  let cursor = face(reference);
  const moves = [];
  for (const ids of parts) {
    const part = combinedBounds(boxes, ids);
    const delta = center ? reference.getCenter(new Vector3()).sub(part.getCenter(new Vector3())) : new Vector3();
    delta.setComponent(axis, cursor + sign*gap - part[near].getComponent(axis));
    for (const id of ids) moves.push({id,delta});
    cursor = face(part)+delta.getComponent(axis);
  }
  const cache = new Map();
  function triangles(id, side, delta) {
    if (!cache.has(id)) cache.set(id,faceTriangles(roots.get(id),axis,boxes.get(id)[side].getComponent(axis),delta));
    return cache.get(id);
  }
  const contacts = fixed.map(id=>{
    const separation = gap + sign*(face(reference)-face(boxes.get(id)));
    if (Math.abs(separation)>1e-7) return {id,gap:separation,touches:false};
    const flat = triangles(id,far,new Vector3());
    const touches = moves.some(move=>{
      const edge = boxes.get(move.id)[near].getComponent(axis)+move.delta.getComponent(axis);
      if (Math.abs(edge-face(boxes.get(id)))>1e-7) return false;
      return triangles(move.id,near,move.delta).some(t=>flat.some(f=>overlap(t,f)));
    });
    return {id,gap:0,touches};
  });
  return { moves:moves.filter(m=>m.delta.length()>1e-9), contacts };
}
