import React, { useEffect, useState } from 'react';
import { Html, Line } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Raycaster, Vector2, Vector3 } from 'three';
import { useStore } from '../store/useStore';
import { BOX_CORNERS, BOX_EDGES, getBoxDimensions, getEdgeRadii, getFeatureRadius, getMaximumFillet } from '../utils/boxFillet';
import { formatMeasure, roundMeasure } from '../utils/precision';
import { localGeometryMatrix, objectMatrix } from '../utils/objectTransform';

const PICK_DISTANCE = 12;
const guideCache = new WeakMap();

function buildGuides(parameters) {
  const half = getBoxDimensions(parameters).map(size => size / 2);
  const radii = getEdgeRadii(parameters);

  const guides = [...BOX_CORNERS, ...BOX_EDGES].map(feature => {
    const { signs, edges } = feature;
    const isCorner = edges.length > 1;
    const radius = Math.min(...edges.map(id => radii[id]));
    const inset = radius * (1 - 1 / Math.sqrt(isCorner ? 3 : 2));
    const point = signs.map((sign, axis) => sign * (half[axis] - inset));
    if (isCorner) return { feature, points: [point], isCorner };

    const axis = signs.indexOf(0);
    const points = [-1, 1].map(end => {
      const corner = BOX_CORNERS.find(({ signs: cornerSigns }) =>
        signs.every((sign, i) => cornerSigns[i] === (sign || end))
      );
      const trim = Math.max(...corner.edges.filter(id => id !== feature.id).map(id => radii[id]));
      const endpoint = [...point];
      endpoint[axis] = end * Math.max(0, half[axis] - trim);
      return endpoint;
    });
    return { feature, points, isCorner };
  });
  guideCache.set(parameters, guides);
  return guides;
}

function closestPoint(pointer, start, end) {
  const direction = end.clone().sub(start);
  const fraction = direction.lengthSq() > 0
    ? Math.max(0, Math.min(1, pointer.clone().sub(start).dot(direction) / direction.lengthSq()))
    : 0;
  return { fraction, distance: start.clone().addScaledVector(direction, fraction).distanceTo(pointer) };
}

function pickFeature(event, canvas, camera, scene) {
  const rect = canvas.getBoundingClientRect();
  const pointer = new Vector2(event.clientX - rect.left, event.clientY - rect.top);
  const toScreen = ({ x, y }) => new Vector2((x + 1) * rect.width / 2, (1 - y) * rect.height / 2);
  camera.updateWorldMatrix(true, false);

  const candidates = [];
  const { objects } = useStore.getState();
  const models = scene.children.filter(model => model.userData.editorId && model.visible);
  for (const model of models) {
    const object = objects[model.userData.editorId];
    if (object?.primitiveType !== 'box' || getMaximumFillet(object.parameters) === 0) continue;
    model.updateWorldMatrix(true, true);
    const matrix = object.geometryTransform
      ? model.matrixWorld.clone().multiply(localGeometryMatrix(object.geometryTransform))
      : model.matrixWorld;
    const guides = guideCache.get(object.parameters) ?? buildGuides(object.parameters);
    for (const { feature, points, isCorner } of guides) {
      const world = points.map(point => new Vector3(...point).applyMatrix4(matrix));
      const projected = world.map(point => point.clone().project(camera));
      if (projected.some(point => point.z < -1 || point.z > 1)) continue;
      const start = toScreen(projected[0]);
      const end = toScreen(projected[1] ?? projected[0]);
      const { distance, fraction } = closestPoint(pointer, start, end);
      if (distance > (isCorner ? PICK_DISTANCE - 2 : PICK_DISTANCE)) continue;
      // Convert the fraction on the projected edge back to its world position.
      const eyeZ = world.map(point => -point.clone().applyMatrix4(camera.matrixWorldInverse).z);
      const linear = eyeZ.length === 1 ? 0 : fraction * eyeZ[0] / ((1 - fraction) * eyeZ[1] + fraction * eyeZ[0]);
      const point = world[0].clone().lerp(world[1] ?? world[0], linear);
      candidates.push({ objectId: object.id, model, feature, point, score: distance - (isCorner ? 3 : 0) });
    }
  }

  const solids = models.filter(model => model.userData.booleanMode !== 'hole');
  const raycaster = new Raycaster();
  for (const { point, model, feature, objectId } of candidates.sort((a, b) => a.score - b.score)) {
    raycaster.setFromCamera(point.clone().project(camera), camera);
    const distance = raycaster.ray.origin.distanceTo(point);
    const unitsPerPixel = 2 * distance * Math.tan(camera.fov * Math.PI / 360) / rect.height;
    const occluders = model.userData.booleanMode === 'hole' ? [...solids, model] : solids;
    const firstHit = raycaster.intersectObjects(occluders, true)[0];
    if (!firstHit || firstHit.distance >= distance - unitsPerPixel * 4) return { objectId, feature };
  }
  return null;
}

function FilletHighlight({ guide, radius, selected }) {
  const { points, isCorner } = guide;
  const at = points[0].map((value, axis) => (value + (points[1]?.[axis] ?? value)) / 2);
  return (
    <>
      {!isCorner && <Line points={points} color={selected ? '#0ea5a4' : '#13c5bb'} lineWidth={4}
        depthTest={false} renderOrder={12} raycast={() => null} />}
      {(isCorner || selected) && (
        <Html position={at} center zIndexRange={[7, 1]} style={{ pointerEvents: 'none' }}>
          {isCorner && <span aria-hidden="true" className="block h-3 w-3 rotate-45 rounded-sm border-2 border-white bg-teal-500 shadow" />}
          {selected && <span aria-hidden="true" className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-white shadow">{radius == null ? 'Mixed' : formatMeasure(radius)}</span>}
        </Html>
      )}
    </>
  );
}

export default function FilletHandles() {
  const { gl, camera, scene } = useThree();
  const [hovered, setHovered] = useState(null);
  const active = useStore(state => state.uiState.activeTool === 'fillet');
  const selection = useStore(state => state.filletSelection);
  const target = hovered ?? selection;
  const object = useStore(state => target ? state.objects[target.objectId] : null);
  const preview = useStore(state => target && state.filletPreview?.objectId === target.objectId ? state.filletPreview.parameters : null);

  useEffect(() => {
    if (!active) return;
    const canvas = gl.domElement;
    let drag = null;
    let ignoreClick = false;
    const hover = next => {
      setHovered(previous => previous?.objectId === next?.objectId && previous?.feature === next?.feature ? previous : next);
      canvas.style.cursor = next ? 'ew-resize' : '';
    };
    const hit = event => pickFeature(event, canvas, camera, scene);
    const stop = event => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const pointerDown = event => {
      if (event.target !== canvas || drag) return;
      ignoreClick = false;
      if (event.button !== 0 || event.shiftKey) return;
      const picked = hit(event);
      if (!picked) {
        hover(null);
        return;
      }
      const { objectId, feature } = picked;
      const store = useStore.getState();
      const { parameters } = store.objects[objectId];
      stop(event);
      canvas.setPointerCapture(event.pointerId);
      const radii = getEdgeRadii(parameters);
      drag = {
        objectId, feature, pointer: event.pointerId, x: event.clientX, max: getMaximumFillet(parameters),
        initial: Math.max(...feature.edges.map(id => radii[id])), value: null,
      };
      ignoreClick = true;
      hover(picked);
      store.selectObject(objectId);
      store.selectFilletFeature(objectId, feature, { x: event.clientX, y: event.clientY });
    };

    const pointerMove = event => {
      if (!drag) {
        if (event.target === canvas && !event.buttons) hover(hit(event));
        else hover(null);
        return;
      }
      if (event.pointerId !== drag.pointer) return;
      stop(event);
      const offset = event.clientX - drag.x;
      if (drag.value === null && Math.abs(offset) < 3) return;
      const value = Math.min(drag.max, Math.max(0, roundMeasure(drag.initial + offset * drag.max / 125)));
      if (drag.value === value) return;
      drag.value = value;
      useStore.getState().previewFillet(drag.objectId, drag.feature, value);
    };

    const endDrag = (event, commit) => {
      if (!drag || (event.pointerId !== undefined && drag.pointer !== event.pointerId)) return;
      const { objectId, pointer, feature, value } = drag;
      drag = null;
      if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
      if (commit && value !== null) useStore.getState().applyFillet(objectId, feature, value);
      else useStore.getState().cancelFillet(objectId);
    };
    const pointerUp = event => {
      if (!drag || drag.pointer !== event.pointerId) return;
      stop(event);
      endDrag(event, true);
    };
    const cancel = event => endDrag(event, false);
    const click = event => {
      if (!ignoreClick || event.target !== canvas) return;
      ignoreClick = false;
      stop(event);
    };
    const leave = () => {
      if (!drag) hover(null);
    };

    // Capture first so OrbitControls never sees a pointer started on a fillet.
    window.addEventListener('pointerdown', pointerDown, true);
    window.addEventListener('pointermove', pointerMove, true);
    window.addEventListener('pointerup', pointerUp, true);
    window.addEventListener('pointercancel', cancel, true);
    window.addEventListener('blur', cancel);
    canvas.addEventListener('lostpointercapture', cancel);
    canvas.addEventListener('pointerleave', leave);
    window.addEventListener('click', click, true);

    return () => {
      window.removeEventListener('pointerdown', pointerDown, true);
      window.removeEventListener('pointermove', pointerMove, true);
      window.removeEventListener('pointerup', pointerUp, true);
      window.removeEventListener('pointercancel', cancel, true);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('click', click, true);
      canvas.removeEventListener('lostpointercapture', cancel);
      canvas.removeEventListener('pointerleave', leave);
      hover(null);
      endDrag({}, false);
    };
  }, [active, gl, camera, scene]);

  if (!active || !object || !target || target.feature.id === 'all') return null;
  const parameters = preview ?? object.parameters;
  const guides = guideCache.get(parameters) ?? buildGuides(parameters);
  const guide = guides.find(item => item.feature.id === target.feature.id);
  const selected = selection?.objectId === target.objectId && selection.feature.id === target.feature.id;

  return (
    <group matrix={objectMatrix(object)} matrixAutoUpdate={false} matrixWorldNeedsUpdate>
      <FilletHighlight guide={guide} radius={getFeatureRadius(parameters, target.feature)} selected={selected} />
    </group>
  );
}
