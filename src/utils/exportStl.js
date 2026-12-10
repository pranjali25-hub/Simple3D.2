import { Vector3 } from 'three';

const HEADER_BYTES = 84;
const FACET_BYTES = 50;

export function exportSceneStl(scene) {
  const meshes = [];
  let triangleLimit = 0;
  scene.updateMatrixWorld(true);
  for (const object of scene.children) {
    if (!object.visible || !object.userData.editorId || object.userData.booleanMode === 'hole') continue;
    object.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      const { index, drawRange } = mesh.geometry;
      const positions = mesh.geometry.getAttribute('position');
      if (!positions) return;
      const end = Math.min(drawRange.start + drawRange.count, index?.count ?? positions.count);
      const count = Math.floor((end - drawRange.start) / 3);
      if (count <= 0) return;
      triangleLimit += count;
      meshes.push({ mesh, index, positions, start: drawRange.start, count });
    });
  }

  if (triangleLimit === 0) throw new Error('Add a solid shape before exporting STL.');
  if (triangleLimit > 0xffffffff) throw new Error('This scene has too many triangles for one STL file.');

  const buffer = new ArrayBuffer(HEADER_BYTES + triangleLimit * FACET_BYTES);
  new Uint8Array(buffer).set(new TextEncoder().encode('Simple 3D STL'));
  const data = new DataView(buffer);
  const vertices = [new Vector3(), new Vector3(), new Vector3()];
  const edge = new Vector3();
  const normal = new Vector3();
  let triangleCount = 0;
  let offset = HEADER_BYTES;

  for (const { mesh, index, positions, start, count } of meshes) {
    const mirrored = mesh.matrixWorld.determinant() < 0;
    const order = mirrored ? [0, 2, 1] : [0, 1, 2];
    for (let face = start; face < start + count * 3; face += 3) {
      for (let corner = 0; corner < 3; corner += 1) {
        const slot = face + order[corner];
        const vertex = vertices[corner].fromBufferAttribute(positions, index ? index.getX(slot) : slot);
        vertex.applyMatrix4(mesh.matrixWorld);
        // The editor is Y-up. Export Z-up for slicers and other mesh tools.
        vertex.set(Math.fround(vertex.x), Math.fround(-vertex.z), Math.fround(vertex.y));
        if (!Number.isFinite(vertex.x) || !Number.isFinite(vertex.y) || !Number.isFinite(vertex.z)) {
          throw new Error('A shape has coordinates outside the STL range.');
        }
      }

      const [a, b, c] = vertices;
      normal.subVectors(b, a).cross(edge.subVectors(c, a));
      if (normal.lengthSq() === 0) continue;
      normal.normalize();
      for (const vector of [normal, a, b, c]) {
        data.setFloat32(offset, vector.x, true);
        data.setFloat32(offset + 4, vector.y, true);
        data.setFloat32(offset + 8, vector.z, true);
        offset += 12;
      }
      offset += 2; // STL attribute byte count is zero.
      triangleCount += 1;
    }
  }

  if (triangleCount === 0) throw new Error('The scene has no solid triangles to export.');
  data.setUint32(80, triangleCount, true);
  return new Uint8Array(buffer, 0, offset);
}
