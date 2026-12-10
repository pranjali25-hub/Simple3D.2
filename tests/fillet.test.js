import assert from 'node:assert/strict';
import test from 'node:test';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { computeMeshVolume, HalfEdgeMap } from 'three-bvh-csg';
import { useStore } from '../src/store/useStore.js';
import { ALL_EDGES, BOX_CORNERS, BOX_EDGES, getEdgeRadii, withFilletRadius } from '../src/utils/boxFillet.js';
import { evaluateCSGGeometry } from '../src/utils/csgGeometry.js';
import { createBoxGeometry } from '../src/utils/geometryBuilder.js';
import { formatMeasure, roundMeasure } from '../src/utils/precision.js';

const box = { width: 2, height: 2, depth: 2, filletRadius: 0 };

test('each of the twelve edge radii removes material from a closed box', () => {
  const radius = 0.3;
  const expectedVolume = 8 - 2 * radius ** 2 * (1 - Math.PI / 4);
  for (const edge of BOX_EDGES) {
    const geometry = createBoxGeometry(withFilletRadius(box, edge, radius));
    assert.equal(new HalfEdgeMap(geometry).unmatchedEdges, 0, edge.label);
    assert.ok(Math.abs(computeMeshVolume(geometry) - expectedVolume) < 0.002, edge.label);
  }
});

test('uniform, mixed, and corner fillets create closed meshes', () => {
  const uniform = withFilletRadius(box, ALL_EDGES, 0.3);
  const perEdge = withFilletRadius(uniform, BOX_EDGES[0], 0.15);
  const corner = withFilletRadius(box, BOX_CORNERS[0], 0.3);
  const thinBox = {
    width: 0.37, height: 2, depth: 1,
    advancedFillet: true,
    edgeRadii: { topFront: 0.18, topRight: 0.1, frontRight: 0.12, backLeft: 0.02 },
  };
  assert.equal(getEdgeRadii(perEdge).topLeft, 0.3);
  assert.ok(BOX_CORNERS[0].edges.every(id => getEdgeRadii(corner)[id] === 0.3));
  for (const parameters of [uniform, perEdge, corner, thinBox]) {
    const geometry = createBoxGeometry(parameters);
    assert.equal(new HalfEdgeMap(geometry).unmatchedEdges, 0);
    assert.ok(computeMeshVolume(geometry) < parameters.width * parameters.height * parameters.depth);
  }
});

test('union and through-cut preserve the volume change from the existing fillets', () => {
  const solid = (parameters, position = [0, 0, 0]) => ({ primitiveType: 'box', parameters, position, booleanMode: 'solid' });
  const cutter = {
    primitiveType: 'cylinder', parameters: { height: 3, radiusTop: 0.3, radiusBottom: 0.3 },
    booleanMode: 'hole', position: [0, 0, 0],
  };
  const extension = solid({ ...box, width: 0.5, height: 1, depth: 1 }, [1.1, 0, 0]);
  const uniform = withFilletRadius(box, ALL_EDGES, 0.3);
  const corner = withFilletRadius(box, BOX_CORNERS[0], 0.3);
  for (const parameters of [uniform, corner]) {
    const sourceVolume = computeMeshVolume(createBoxGeometry(parameters));
    const cut = evaluateCSGGeometry([cutter, solid(parameters)]);
    assert.ok(cut?.drawRange.count > 0);
    const cutVolume = computeMeshVolume(cut);
    assert.ok(Math.abs(sourceVolume - cutVolume - Math.PI * 0.3 ** 2 * 2) < 0.02);

    const ray = new Raycaster(new Vector3(0, 3, 0), new Vector3(0, -1, 0));
    assert.equal(ray.intersectObject(new Mesh(cut, new MeshBasicMaterial({ side: DoubleSide }))).length, 0);
    const combinedVolume = computeMeshVolume(evaluateCSGGeometry([solid(parameters), extension, cutter]));
    assert.ok(Math.abs(combinedVolume - cutVolume - 0.35) < 0.01);
  }
});

test('fillet drag previews commit as one undo action', () => {
  const store = useStore.getState;
  store().addObject({ id: 'box', primitiveType: 'box', parameters: box });
  const edge = BOX_EDGES[0];
  const previousHistorySize = store().history.length;
  store().previewFillet('box', edge, 0.12);
  store().previewFillet('box', edge, 0.18);
  assert.equal(store().history.length, previousHistorySize);
  assert.equal(getEdgeRadii(store().objects.box.parameters)[edge.id], 0);
  store().applyFillet('box', edge, 0.18);
  assert.equal(store().history.length, previousHistorySize + 1);
  assert.equal(getEdgeRadii(store().objects.box.parameters)[edge.id], 0.18);
  store().undo();
  assert.equal(getEdgeRadii(store().objects.box.parameters)[edge.id], 0);
});

test('numeric model values round and display to hundredths', () => {
  assert.equal(roundMeasure(1.875), 1.88);
  assert.equal(roundMeasure(-1.005), -1.01);
  assert.equal(formatMeasure(1.2), '1.20');
  assert.equal(formatMeasure(-0.001), '0.00');
});
