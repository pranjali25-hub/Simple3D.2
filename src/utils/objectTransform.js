import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

export function localGeometryMatrix(transform) {
  if (!transform) return new Matrix4();
  const [x, y, z] = transform;
  return new Matrix4().set(
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    0, 0, 0, 1,
  );
}

function rotationQuaternion(rotation = [0, 0, 0]) {
  return new Quaternion().setFromEuler(new Euler(...rotation));
}

export function objectMatrix(object) {
  return new Matrix4().compose(
    new Vector3(...(object.position ?? [0, 0, 0])),
    rotationQuaternion(object.rotation),
    new Vector3(...(object.scale ?? [1, 1, 1])),
  ).multiply(localGeometryMatrix(object.geometryTransform));
}

export function inheritGroupTransform(group, child) {
  const worldMatrix = objectMatrix(group).multiply(objectMatrix(child));
  const position = new Vector3().setFromMatrixPosition(worldMatrix);
  if (!group.geometryTransform && group.rotation.every(value => value === 0)
      && group.scale.every(value => value === 1)) {
    return { ...child, position: position.toArray() };
  }

  const basis = [0, 1, 2].map(axis => new Vector3().setFromMatrixColumn(worldMatrix, axis));
  const lengths = basis.map(axis => axis.length());
  const determinant = worldMatrix.determinant();
  const isOrthogonal = determinant !== 0 && [[0, 1], [0, 2], [1, 2]].every(([a, b]) =>
    Math.abs(basis[a].dot(basis[b])) <= 1e-12 * lengths[a] * lengths[b]
  );
  const rotation = new Quaternion();
  const scale = new Vector3();
  if (isOrthogonal) {
    worldMatrix.decompose(position, rotation, scale);
  } else {
    rotation.copy(rotationQuaternion(group.rotation)).multiply(rotationQuaternion(child.rotation));
    scale.set((lengths[0] || 1) * (determinant < 0 ? -1 : 1), lengths[1] || 1, lengths[2] || 1);
  }

  const angles = new Euler().setFromQuaternion(rotation);
  const restored = { ...child, position: position.toArray(), rotation: [angles.x, angles.y, angles.z], scale: scale.toArray() };
  delete restored.geometryTransform;
  // Keep any shear caused by non-uniform scaling in the editable object's local geometry.
  const geometry = objectMatrix(restored).invert().multiply(worldMatrix);
  const columns = [0, 1, 2].map(axis => new Vector3().setFromMatrixColumn(geometry, axis).toArray());
  if (columns.some((column, axis) => column.some((value, row) => Math.abs(value - Number(axis === row)) > 1e-12))) {
    restored.geometryTransform = columns;
  }
  return restored;
}
