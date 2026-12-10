import assert from 'node:assert/strict';
import test from 'node:test';
import { computeMeshVolume } from 'three-bvh-csg';
import { useStore } from '../src/store/useStore.js';
import { evaluateCSGGeometry } from '../src/utils/csgGeometry.js';
import { decodeProject, DEFAULT_PRESENTATION_SETTINGS, DEFAULT_PROJECT_VIEW, encodeProject } from '../src/utils/projectFile.js';

const material = { color: '#5a87b0', metalness: 0.8, roughness: 0.24, clearcoat: 0.17, transmission: 0, ior: 1.5 };
const rig = { keyLightIntensity: 7.25, edgeLightIntensity: 1.25, fillLightIntensity: 0.9 };
const studio = { ...DEFAULT_PRESENTATION_SETTINGS, autoRotate: true, showGrid: false, contrast: 1.2, studioRig: rig };
const camera = { position: [4, 6, 7], target: [0.2, 0.5, 1], zoom: 1.2 };
const boxParameters = {
  width: 2, height: 2, depth: 2, filletRadius: 0.28, advancedFillet: true,
  edgeRadii: { topRight: 0.3, topFront: 0.24, frontRight: 0.3 },
};

function shape(primitiveType, parameters) {
  return {
    id: primitiveType, name: 'Caf\u00e9 ' + primitiveType, type: 'primitive', primitiveType, booleanMode: 'solid',
    position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], materialParams: material, parameters,
  };
}

function group(id, children) {
  return {
    id, name: id, type: 'csg', booleanMode: 'solid', position: [0, 0, 0], rotation: [0, 0, 0],
    scale: [1, 1, 1], materialMode: 'polishedMetal', materialParams: material, parameters: {}, children,
  };
}

const rounded = shape('box', boxParameters);
const hole = { ...shape('cylinder', { radiusTop: 0, radiusBottom: 0.3, height: 3 }), booleanMode: 'hole' };
const combined = group('rounded-cut', [rounded, hole]);
const project = {
  objects: {
    'rounded-cut': combined,
    sphere: shape('sphere', { radius: 0.77 }),
    cylinder: shape('cylinder', { radiusTop: 0.5, radiusBottom: 0, height: 1.21 }),
    cone: shape('cone', { radius: 0.8, height: 1.4 }),
    torus: shape('torus', { radius: 0.6, tube: 0.15 }),
    icosahedron: shape('icosahedron', { radius: 0.6, detail: 3 }),
    box: { ...rounded, position: [2.13, -1.17, 0.57], rotation: [0.1, -0.45, 0], scale: [-1.25, 0.8, 1.7] },
  },
  presentationSettings: studio,
  view: camera,
};

test('project files round-trip all authored shape, material, studio, and view values', () => {
  const json = encodeProject(project);
  assert.deepEqual(decodeProject(json), project);
  assert.deepEqual(decodeProject('\uFEFF' + json), project);
  assert.equal(encodeProject(decodeProject(json)), json);
});

test('nested and duplicated groups retain their child records and filleted CSG geometry', () => {
  const placedBox = { ...rounded, id: 'next-box', position: [1.75, 0, 0] };
  const nested = group('nested', [combined, placedBox]);
  const objects = { nested, 'nested-copy': { ...nested, id: 'nested-copy', position: [3, 0, 0] } };
  const recovered = decodeProject(encodeProject({ ...project, objects })).objects;
  assert.deepEqual(recovered, objects);
  const before = evaluateCSGGeometry(nested.children);
  const after = evaluateCSGGeometry(recovered.nested.children);
  assert.ok(before?.drawRange.count > 0);
  assert.equal(after.drawRange.count, before.drawRange.count);
  assert.ok(Math.abs(computeMeshVolume(after) - computeMeshVolume(before)) < 1e-8);
});

test('loading a blank project or repeated project resets transient editor state safely', () => {
  const blank = { objects: {}, presentationSettings: DEFAULT_PRESENTATION_SETTINGS, view: DEFAULT_PROJECT_VIEW };
  const reopened = decodeProject(encodeProject(project));
  const store = useStore.getState;
  store().addObject({ ...rounded, id: 'from-another-file' });
  store().selectObject('from-another-file');
  store().copySelected();
  store().setTransformPreview({ id: 'from-another-file', position: [4, 2, 1] });
  const previousRevision = store().projectRevision;
  store().loadProject(reopened);
  assert.equal(store().projectRevision, previousRevision + 1);
  assert.deepEqual(store().objects, reopened.objects);
  assert.deepEqual(store().presentationSettings, studio);
  assert.deepEqual(store().importedProjectView, camera);
  assert.deepEqual(store().uiState.selectedObjectIds, []);
  assert.deepEqual(store().clipboard, []);
  assert.equal(store().transformPreview, null);
  store().undo();
  assert.deepEqual(store().objects, reopened.objects);
  store().updateObjectTransform('torus', { position: [1, 2, 3] });
  store().undo();
  assert.deepEqual(store().objects.torus.position, [0, 0, 0]);
  store().loadProject(decodeProject(encodeProject(blank)));
  assert.deepEqual(store().objects, {});
  assert.deepEqual(store().importedProjectView, DEFAULT_PROJECT_VIEW);
});

test('invalid files are rejected without applying any scene changes', () => {
  const store = useStore.getState;
  const previousScene = store().objects;
  const data = JSON.parse(encodeProject(project));
  const changes = [
    payload => { payload.format = 'other-format'; },
    payload => { payload.version = 99; },
    payload => { payload.objects.push(payload.objects[0]); },
    payload => { payload.objects[0].id = '__proto__'; },
    payload => { payload.objects[0].children.pop(); },
    payload => { payload.objects[0].children[0].parameters.width = 0; },
    payload => { payload.objects[0].materialParams.color = 'invalid'; },
    payload => { payload.objects[1].position.push(1); },
    payload => { payload.objects[1].primitiveType = 'unsupported'; },
    payload => { payload.presentationSettings.studioRig.fillLightIntensity = 8; },
    payload => { payload.view.target = payload.view.position; },
  ];
  for (const change of changes) {
    const broken = structuredClone(data);
    change(broken);
    assert.throws(() => store().loadProject(decodeProject(JSON.stringify(broken))), /project file|project|Project/);
    assert.equal(store().objects, previousScene);
  }
  assert.throws(() => decodeProject('{"format":'), /could not be read/);
  assert.throws(() => decodeProject(encodeProject(project).replace('4,\n      6,', '1e999,\n      6,')), /camera position/);
  assert.equal(store().objects, previousScene);
});
