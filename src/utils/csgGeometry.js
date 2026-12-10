import * as THREE from 'three';
import { Evaluator, Brush, SUBTRACTION, ADDITION } from 'three-bvh-csg';
import { createBoxGeometry } from './geometryBuilder.js';

function createGeometryForChild(child) {
  if (child.type === 'csg' && child.children) {
    return evaluateCSGGeometry(child.children);
  }

  if (child.primitiveType === 'box') {
    return createBoxGeometry(child.parameters);
  } else if (child.primitiveType === 'sphere') {
    return new THREE.SphereGeometry(child.parameters?.radius || 0.75, 32, 32);
  } else if (child.primitiveType === 'cylinder') {
    return new THREE.CylinderGeometry(
      child.parameters?.radiusTop ?? 0.5,
      child.parameters?.radiusBottom ?? 0.5,
      child.parameters?.height || 1.4,
      32
    );
  } else if (child.primitiveType === 'cone') {
    return new THREE.ConeGeometry(
      child.parameters?.radius || 0.6,
      child.parameters?.height || 1.4,
      32
    );
  } else if (child.primitiveType === 'torus') {
    return new THREE.TorusGeometry(
      child.parameters?.radius || 0.6,
      child.parameters?.tube || 0.25,
      16,
      32
    );
  } else if (child.primitiveType === 'icosahedron') {
    return new THREE.IcosahedronGeometry(
      child.parameters?.radius || 0.75,
      Math.floor(child.parameters?.detail || 0)
    );
  }

  return new THREE.BoxGeometry(1, 1, 1);
}

export function evaluateCSGGeometry(children) {
  if (!children || children.length === 0) return null;

  try {
    const evaluator = new Evaluator();
    evaluator.useGroups = false;

    const brushes = children.map(child => {
      const geo = createGeometryForChild(child);
      if (!geo || geo.drawRange.count === 0) return null;
      const brush = new Brush(geo);

      brush.position.set(...(child.position || [0, 0, 0]));
      brush.rotation.set(...(child.rotation || [0, 0, 0]));
      brush.scale.set(...(child.scale || [1, 1, 1]));
      brush.updateMatrixWorld();

      return {
        brush,
        booleanMode: child.booleanMode || 'solid'
      };
    }).filter(Boolean);

    const solids = brushes.filter(({ booleanMode }) => booleanMode !== 'hole');
    const holes = brushes.filter(({ booleanMode }) => booleanMode === 'hole');
    if (solids.length === 0) return null;
    let resultBrush = solids[0].brush;
    if (brushes.length === 1) return resultBrush.geometry.applyMatrix4(resultBrush.matrixWorld);
    for (const { brush } of solids.slice(1)) resultBrush = evaluator.evaluate(resultBrush, brush, ADDITION);
    for (const { brush } of holes) resultBrush = evaluator.evaluate(resultBrush, brush, SUBTRACTION);

    return resultBrush.geometry;
  } catch (e) {
    console.error("CSG evaluation error:", e);
    return null;
  }
}
