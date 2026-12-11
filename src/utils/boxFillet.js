import { MODEL_STEP, roundMeasure } from './precision.js';

export const BOX_EDGES = [
  ['topRight', 'Top right', [1, 1, 0]],
  ['topLeft', 'Top left', [-1, 1, 0]],
  ['bottomRight', 'Bottom right', [1, -1, 0]],
  ['bottomLeft', 'Bottom left', [-1, -1, 0]],
  ['topFront', 'Top front', [0, 1, 1]],
  ['topBack', 'Top back', [0, 1, -1]],
  ['bottomFront', 'Bottom front', [0, -1, 1]],
  ['bottomBack', 'Bottom back', [0, -1, -1]],
  ['frontRight', 'Front right', [1, 0, 1]],
  ['frontLeft', 'Front left', [-1, 0, 1]],
  ['backRight', 'Back right', [1, 0, -1]],
  ['backLeft', 'Back left', [-1, 0, -1]],
].map(([id, label, signs]) => ({ id, label, signs, edges: [id] }));

export const BOX_CORNERS = [1, -1].flatMap(y => [1, -1].flatMap(z => [1, -1].map(x => {
  const signs = [x, y, z];
  const label = `${y > 0 ? 'Top' : 'Bottom'} ${z > 0 ? 'front' : 'back'} ${x > 0 ? 'right' : 'left'}`;
  const edges = BOX_EDGES.filter(edge => edge.signs.every((sign, axis) => sign === 0 || sign === signs[axis]));
  return { id: label.toLowerCase().replaceAll(' ', '-'), label, signs, edges: edges.map(edge => edge.id) };
})));

export const ALL_EDGES = { id: 'all', label: 'All edges', edges: BOX_EDGES.map(edge => edge.id) };

export const getBoxDimensions = ({ width, height, depth } = {}) =>
  [width, height, depth].map(size => Number.isFinite(size) && size > 0 ? size : 1.2);

// Resize straight spans instead of stretching the blends. Retain existing scale
// magnitudes so older models keep their original corner profiles.
export function resizeBox(object, requestedScale) {
  if (!requestedScale || object.primitiveType !== 'box' || object.geometryTransform) return null;
  const dimensions = getBoxDimensions(object.parameters);
  const parameters = { ...object.parameters };
  const scale = [...requestedScale];
  let resized = false;
  dimensions.forEach((dimension, axis) => {
    const previous = Math.abs(object.scale[axis]);
    const next = Math.abs(requestedScale[axis]);
    if (!previous || !next || previous === next) return;
    const size = Math.max(MODEL_STEP, roundMeasure(dimension * next));
    if (!Number.isFinite(size)) return;
    const base = Math.max(MODEL_STEP, size / previous);
    if (!Number.isFinite(base)) return;
    parameters[['width','height','depth'][axis]] = base;
    scale[axis] = Math.sign(requestedScale[axis]) * (base === MODEL_STEP ? size / base : previous);
    resized = true;
  });
  return resized ? { parameters, scale } : null;
}

export const getMaximumFillet = parameters => {
  const half = Math.min(...getBoxDimensions(parameters)) / 2;
  // Keep a flat face between opposite blends at the largest selectable radius.
  return Math.max(0, roundMeasure(Math.floor((half - MODEL_STEP / 10) / MODEL_STEP) * MODEL_STEP));
};

export function getEdgeRadii(parameters) {
  const limit = getMaximumFillet(parameters);
  return Object.fromEntries(BOX_EDGES.map(({ id }) => {
    const stored = parameters.advancedFillet ? parameters.edgeRadii?.[id] : parameters.filletRadius ?? 0.1;
    return [id, Math.min(limit, Math.max(0, Number.isFinite(stored) ? roundMeasure(stored) : 0))];
  }));
}

export function getFeatureRadius(parameters, feature) {
  const radii = getEdgeRadii(parameters);
  const first = radii[feature.edges[0]];
  return feature.edges.every(id => radii[id] === first) ? first : null;
}

export function withFilletRadius(parameters, feature, value) {
  const radius = Math.min(getMaximumFillet(parameters), Math.max(0, roundMeasure(value)));
  const edgeRadii = getEdgeRadii(parameters);
  if (feature.edges.every(id => edgeRadii[id] === radius)) return parameters;
  if (feature.id === ALL_EDGES.id) {
    return { ...parameters, advancedFillet: false, filletRadius: radius, edgeRadii: {} };
  }

  for (const id of feature.edges) edgeRadii[id] = radius;
  return { ...parameters, advancedFillet: true, edgeRadii };
}
