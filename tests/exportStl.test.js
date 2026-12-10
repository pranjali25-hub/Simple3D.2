import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BoxGeometry, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Raycaster, Scene, Vector3,
} from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { computeMeshVolume } from 'three-bvh-csg';
import { evaluateCSGGeometry } from '../src/utils/csgGeometry.js';
import { exportSceneStl } from '../src/utils/exportStl.js';
import { createBoxGeometry } from '../src/utils/geometryBuilder.js';

function addModel(scene, geometry, id, booleanMode = 'solid') {
  const model = new Group();
  model.userData = { editorId: id, booleanMode };
  model.add(new Mesh(geometry));
  scene.add(model);
  return model;
}

function parse(bytes) {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const count = new DataView(buffer).getUint32(80, true);
  assert.equal(bytes.byteLength, 84 + count * 50);
  return new STLLoader().parse(buffer);
}

test('STL includes only visible model solids and applies world transforms with outward normals', () => {
  const editor = new Scene();
  const model = addModel(editor, new BoxGeometry(2, 4, 6), 'solid');
  model.position.set(5, 7, 9);
  model.scale.x = -1;
  addModel(editor, new BoxGeometry(30, 30, 30), 'cutter', 'hole');
  addModel(editor, new BoxGeometry(40, 40, 40), 'hidden').visible = false;
  editor.add(new Mesh(new BoxGeometry(50, 50, 50)));
  const geometry = parse(exportSceneStl(editor));

  geometry.computeBoundingBox();
  assert.deepEqual(geometry.boundingBox.min.toArray(), [4, -12, 5]);
  assert.deepEqual(geometry.boundingBox.max.toArray(), [6, -6, 9]);
  assert.equal(geometry.getAttribute('position').count, 36);
  assert.equal(computeMeshVolume(geometry), 48);
  const point = new Vector3().fromBufferAttribute(geometry.getAttribute('position'), 0);
  const normal = new Vector3().fromBufferAttribute(geometry.getAttribute('normal'), 0);
  assert.ok(point.sub(new Vector3(5, -9, 7)).dot(normal) > 0);
});

test('STL preserves a transformed Boolean through-cut and its rounded edges', () => {
  const editor = new Scene();
  const parameters = { width: 2, height: 2, depth: 2, filletRadius: 0.28 };
  const cutter = {
    primitiveType: 'cylinder', booleanMode: 'hole', parameters: { radiusTop: 0.3, radiusBottom: 0.3, height: 3 },
  };
  const solid = { primitiveType: 'box', parameters };
  const cut = evaluateCSGGeometry([solid, cutter]);
  const rounded = createBoxGeometry(parameters);
  const model = addModel(editor, cut, 'group');
  model.position.set(4, 2, -2);
  model.rotation.y = 0.35;
  model.scale.set(2, 1.5, 0.8);
  const exported = parse(exportSceneStl(editor));
  const mesh = new Mesh(exported, new MeshBasicMaterial({ side: DoubleSide }));
  const volume = computeMeshVolume(exported);
  assert.ok(Math.abs(volume - computeMeshVolume(cut) * 2.4) < 1e-5);
  assert.ok(computeMeshVolume(cut) < computeMeshVolume(rounded));
  assert.ok(computeMeshVolume(rounded) < 8);
  assert.equal(new Raycaster(new Vector3(4, 2, 5), new Vector3(0, 0, -1)).intersectObject(mesh).length, 0);
  assert.ok(new Raycaster(new Vector3(4.85, 2, 5), new Vector3(0, 0, -1)).intersectObject(mesh).length > 0);
});

test('STL respects draw ranges and discards degenerate facets', () => {
  const editor = new Scene();
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([
    10, 0, 0, 11, 0, 0, 11, 1, 0,
    0, 0, 0, 1, 0, 0, 1, 1, 0,
    0, 0, 0, 1, 0, 0, 2, 0, 0,
    20, 0, 0, 21, 0, 0, 21, 1, 0,
  ], 3));
  geometry.setDrawRange(3, 6);
  const model = addModel(editor, geometry, 'in-range');
  const wrapper = new Group();
  wrapper.position.x = 2;
  wrapper.add(model.children[0]);
  model.add(wrapper);
  const exported = parse(exportSceneStl(editor));
  assert.equal(exported.getAttribute('position').count, 3);
  exported.computeBoundingBox();
  assert.equal(exported.boundingBox.min.x, 2);
  assert.equal(exported.boundingBox.max.x, 3);
});

test('STL refuses empty, cutter-only and unrepresentable scenes', () => {
  const editor = new Scene();
  assert.throws(() => exportSceneStl(editor), /Add a solid shape/);
  addModel(editor, new BoxGeometry(), 'cutter', 'hole');
  assert.throws(() => exportSceneStl(editor), /Add a solid shape/);
  addModel(editor, new BoxGeometry(), 'huge').position.x = 1e40;
  assert.throws(() => exportSceneStl(editor), /outside the STL range/);
});
