import assert from 'node:assert/strict';
import test from 'node:test';
import { Object3D } from 'three';
import { computeMeshVolume } from 'three-bvh-csg';
import { useStore } from '../src/store/useStore.js';
import { evaluateCSGGeometry } from '../src/utils/csgGeometry.js';
import { objectMatrix } from '../src/utils/objectTransform.js';
import { decodeProject, DEFAULT_PRESENTATION_SETTINGS, DEFAULT_PROJECT_VIEW, encodeProject } from '../src/utils/projectFile.js';

const store = useStore.getState;
const project = { presentationSettings: DEFAULT_PRESENTATION_SETTINGS, view: DEFAULT_PROJECT_VIEW };
const materialParams = { color: '#e2e8f0', metalness: 1, roughness: 0.33, clearcoat: 0, transmission: 0, ior: 1.5 };
const plate = {
  id: 'plate', name: 'Plate', type: 'primitive', primitiveType: 'box', booleanMode: 'solid',
  position: [2, 0, -0.5], rotation: [0, 0, 0], scale: [1, 1, 1],
  materialParams,
  parameters: { width: 2, height: 2, depth: 2, filletRadius: 0.2, advancedFillet: true, edgeRadii: { topFront: 0.26 } },
};
const drill = {
  id: 'drill', name: 'Drill', type: 'primitive', primitiveType: 'cylinder', booleanMode: 'hole',
  position: [2.25, 0, -0.4], rotation: [0, 0, 0.12], scale: [1, 1, 1],
  materialParams,
  parameters: { radiusTop: 0.22, radiusBottom: 0.22, height: 4 },
};

function groupScene(objects) {
  store().loadProject({ ...project, objects: Object.fromEntries(objects.map(object => [object.id, object])) });
  for (const object of objects) store().selectObject(object.id, true, { x: 0, y: 0 });
  store().groupSelected();
  return Object.values(store().objects)[0];
}

function modelTransform(model) {
  const node = new Object3D();
  node.position.fromArray(model.position);
  node.rotation.set(...model.rotation);
  node.scale.fromArray(model.scale);
  node.updateMatrix();
  return node.matrix;
}

function assertMatrix(actual, expected) {
  actual.elements.forEach((value, axis) => assert.ok(
    Math.abs(value - expected.elements[axis]) < 1e-9, 'Matrix element ' + axis,
  ));
}

test('ungroup keeps translated solid and hole positions and is reversible', () => {
  const group = groupScene([plate, drill]);
  store().updateObjectTransform(group.id, { position: [4, -2, 0.25] });
  const moved = store().objects[group.id];
  const before = store().historyIndex;
  store().ungroupSelected();

  const restored = Object.values(store().objects);
  assert.deepEqual(restored.map(object => object.position.map(axis => Number(axis.toFixed(2)))),
    [[6, -2, -0.25], [6.25, -2, -0.15]]);
  assert.deepEqual(restored.map(object => object.booleanMode), ['solid', 'hole']);
  assert.deepEqual(restored[0].parameters, plate.parameters);
  assert.equal(store().historyIndex, before + 1);
  store().undo();
  assert.deepEqual(store().objects[group.id], moved);
  store().redo();
  assert.deepEqual(Object.values(store().objects), restored);
});

test('rigid and uniformly scaled groups preserve full transforms without deforming geometry', () => {
  const group = groupScene([plate, drill]);
  store().updateObjectTransform(group.id, { position: [4, -2, 1], rotation: [0.15, -0.47, 0], scale: [1.5, 1.5, 1.5] });
  const parent = modelTransform(store().objects[group.id]);
  store().ungroupSelected();
  Object.values(store().objects).forEach((object, index) => {
    assert.equal(object.geometryTransform, undefined);
    assertMatrix(modelTransform(object), parent.clone().multiply(modelTransform(group.children[index])));
  });
  assert.equal(JSON.parse(encodeProject({ ...project, objects: store().objects })).version, 1);
});

test('non-uniform scaling preserves a rotated cutter through ungroup, saving and regroup', () => {
  const group = groupScene([plate, drill]);
  store().updateObjectTransform(group.id, { position: [4, -2, 1], rotation: [0.21, 0.36, -0.12], scale: [2, 0.7, 1.3] });
  const parent = modelTransform(store().objects[group.id]);
  const before = evaluateCSGGeometry(group.children).applyMatrix4(parent);
  store().ungroupSelected();
  const restored = Object.values(store().objects);
  restored.forEach((object, index) => assertMatrix(
    objectMatrix(object), parent.clone().multiply(modelTransform(group.children[index])),
  ));
  assert.ok(restored.find(object => object.booleanMode === 'hole').geometryTransform);

  const json = encodeProject({ ...project, objects: store().objects });
  assert.equal(JSON.parse(json).version, 2);
  assert.deepEqual(decodeProject(json).objects, store().objects);
  const regrouped = groupScene(Object.values(decodeProject(json).objects));
  const after = evaluateCSGGeometry(regrouped.children);
  const volumeBefore = computeMeshVolume(before);
  const volumeAfter = computeMeshVolume(after);
  assert.ok(Math.abs(volumeBefore - volumeAfter) < 1e-4, 'Expected ' + volumeBefore + ', got ' + volumeAfter);
  before.dispose();
  after.dispose();
});

test('ungrouping a nested group preserves its pose before ungrouping its children', () => {
  const inner = groupScene([plate, drill]);
  store().updateObjectTransform(inner.id, { position: [1, 2, 3], rotation: [0, 0.4, 0], scale: [1, 2, 3] });
  const movedInner = store().objects[inner.id];
  const outer = groupScene([movedInner, { ...plate, id: 'extra', name: 'Extra' }]);
  store().updateObjectTransform(outer.id, { position: [5, 0, 0], scale: [-1, 2, 1] });
  const parent = modelTransform(store().objects[outer.id]).multiply(modelTransform(movedInner));
  store().ungroupSelected();
  const nested = Object.values(store().objects).find(object => object.type === 'csg');
  assertMatrix(objectMatrix(nested), parent);

  store().selectObject(nested.id, false, { x: 0, y: 0 });
  store().ungroupSelected();
  const children = Object.values(store().objects).filter(object => object.name !== 'Extra');
  children.forEach((object, index) => assertMatrix(
    objectMatrix(object), parent.clone().multiply(modelTransform(inner.children[index])),
  ));
});
