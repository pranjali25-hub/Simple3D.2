import { BOX_EDGES } from './boxFillet.js';

const FORMAT = 'simple3d-project';
const BASE_VERSION = 1;
const GEOMETRY_TRANSFORM_VERSION = 2;
const MAX_GROUP_DEPTH = 64;
export const MAX_PROJECT_BYTES = 16 * 1024 * 1024;
export const DEFAULT_PROJECT_VIEW = { position: [3, 3, 5], target: [0, 0, 0], zoom: 1 };

export const DEFAULT_PRESENTATION_SETTINGS = {
  bgGradientTop: '#f8fafc',
  bgGradientBottom: '#e2e8f0',
  showGrid: true,
  autoRotate: false,
  pathTracing: false,
  exposure: 1,
  contrast: 1,
  saturation: 1,
  studioRig: { keyLightIntensity: 6, edgeLightIntensity: 3, fillLightIntensity: 1 },
};

const positive = Number.MIN_VALUE;
const minimumDimension = 0.01;
const shapeValues = {
  box: [['width', minimumDimension], ['height', minimumDimension], ['depth', minimumDimension]],
  sphere: [['radius', minimumDimension]],
  cylinder: [['radiusTop', 0], ['radiusBottom', 0], ['height', minimumDimension]],
  cone: [['radius', minimumDimension], ['height', minimumDimension]],
  torus: [['radius', minimumDimension], ['tube', minimumDimension]],
  icosahedron: [['radius', minimumDimension], ['detail', 0, 5]],
};

function invalid(path) {
  throw new Error(`Invalid project value at ${path}.`);
}

function record(value, path) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid(path);
  return value;
}

function number(value, path, min = -Infinity, max = Infinity) {
  if (!Number.isFinite(value) || value < min || value > max) invalid(path);
  return value;
}

function text(value, path) {
  if (typeof value !== 'string') invalid(path);
  return value;
}

function boolean(value, path) {
  if (typeof value !== 'boolean') invalid(path);
  return value;
}

function color(value, path) {
  if (!/^#[a-f\d]{6}$/i.test(text(value, path))) invalid(path);
  return value;
}

function vector(value, path) {
  if (!Array.isArray(value) || value.length !== 3) invalid(path);
  return value.map((axis, index) => number(axis, `${path}[${index}]`));
}

function geometryTransform(value, path) {
  if (!Array.isArray(value) || value.length !== 3) invalid(path);
  return value.map((column, axis) => vector(column, path + '[' + axis + ']'));
}

function hasGeometryTransform(objects) {
  return objects.some(object => object.geometryTransform || (object.children && hasGeometryTransform(object.children)));
}

function numbers(object, path, fields) {
  return Object.fromEntries(fields.map(([key, min, max]) => [
    key, number(object[key], `${path}.${key}`, min, max),
  ]));
}

function readPresentation(value) {
  const settings = record(value, 'studio settings');
  const rig = record(settings.studioRig, 'studio lights');
  return {
    bgGradientTop: color(settings.bgGradientTop, 'background top'),
    bgGradientBottom: color(settings.bgGradientBottom, 'background bottom'),
    showGrid: boolean(settings.showGrid, 'show grid'),
    autoRotate: boolean(settings.autoRotate, 'auto rotate'),
    pathTracing: boolean(settings.pathTracing, 'path tracing'),
    ...numbers(settings, 'image settings', [['exposure', 0.1, 3], ['contrast', 0.5, 1.5], ['saturation', 0, 2]]),
    studioRig: numbers(rig, 'studio lights', [['keyLightIntensity', 0, 20], ['edgeLightIntensity', 0, 15], ['fillLightIntensity', 0, 5]]),
  };
}

function readView(value) {
  const view = record(value, 'camera');
  const position = vector(view.position, 'camera position');
  const target = vector(view.target, 'camera target');
  if (position.every((coordinate, axis) => coordinate === target[axis])) invalid('camera position and target');
  return { position, target, zoom: number(view.zoom, 'camera zoom', positive) };
}

function readMaterial(value, path) {
  const material = record(value, path);
  return {
    color: color(material.color, `${path}.color`),
    ...numbers(material, path, [
      ['metalness', 0, 1], ['roughness', 0, 1], ['clearcoat', 0, 1], ['transmission', 0, 1], ['ior', 1, 2.33],
    ]),
  };
}

function readParameters(shape, value, path) {
  const source = record(value, path);
  if (!Object.hasOwn(shapeValues, shape)) invalid(`${path} shape type`);
  const parameters = numbers(source, path, shapeValues[shape]);
  if (shape === 'icosahedron' && !Number.isInteger(parameters.detail)) invalid(`${path}.detail`);
  if (shape === 'box') {
    parameters.filletRadius = number(source.filletRadius ?? 0.1, `${path}.filletRadius`, 0);
    parameters.advancedFillet = boolean(source.advancedFillet ?? false, `${path}.advancedFillet`);
    parameters.edgeRadii = {};
    const radii = record(source.edgeRadii ?? {}, `${path}.edgeRadii`);
    for (const { id } of BOX_EDGES) {
      if (Object.hasOwn(radii, id)) parameters.edgeRadii[id] = number(radii[id], `${path}.edgeRadii.${id}`, 0);
    }
  }
  return parameters;
}

function readObjects(values, path, depth = 0) {
  if (!Array.isArray(values) || depth > MAX_GROUP_DEPTH) invalid(path);
  const seen = new Set();
  return values.map((value, index) => {
    const at = `${path}[${index}]`;
    const source = record(value, at);
    const id = text(source.id, `${at}.id`);
    if (!/^[a-z\d][a-z\d_-]*$/i.test(id) || Object.hasOwn(Object.prototype, id) || seen.has(id)) invalid(`${at}.id`);
    seen.add(id);
    const mode = source.booleanMode ?? 'solid';
    if (mode !== 'solid' && mode !== 'hole') invalid(`${at}.booleanMode`);
    const object = {
      id, type: source.type, booleanMode: mode,
      name: text(source.name, `${at}.name`),
      position: vector(source.position, `${at}.position`),
      rotation: vector(source.rotation, `${at}.rotation`),
      scale: vector(source.scale, `${at}.scale`),
    };
    if (source.materialParams !== undefined) object.materialParams = readMaterial(source.materialParams, `${at}.material`);
    if (source.materialMode !== undefined) object.materialMode = text(source.materialMode, `${at}.materialMode`);
    if (source.geometryTransform !== undefined) object.geometryTransform = geometryTransform(source.geometryTransform, at + '.geometryTransform');
    if (source.type === 'primitive') {
      object.primitiveType = text(source.primitiveType, `${at}.primitiveType`);
      object.parameters = readParameters(object.primitiveType, source.parameters, `${at}.parameters`);
    } else if (source.type === 'csg') {
      object.parameters = {};
      object.children = readObjects(source.children, `${at}.children`, depth + 1);
      if (object.children.length < 2 || !object.children.some(child => child.booleanMode === 'solid')) invalid(`${at}.children`);
    } else {
      invalid(`${at}.type`);
    }
    return object;
  });
}

export function encodeProject({ objects, presentationSettings, view }) {
  const model = readObjects(Object.values(objects), 'objects');
  const document = {
    format: FORMAT, version: hasGeometryTransform(model) ? GEOMETRY_TRANSFORM_VERSION : BASE_VERSION,
    objects: model,
    presentationSettings: readPresentation(presentationSettings),
    view: readView(view),
  };
  const json = JSON.stringify(document, null, 2) + '\n';
  if (new TextEncoder().encode(json).byteLength > MAX_PROJECT_BYTES) throw new Error('The project file exceeds 16 MB.');
  return json;
}

export function decodeProject(json) {
  let value;
  try {
    value = JSON.parse(json.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('This file could not be read as a Simple 3D project.');
  }
  const document = record(value, 'project');
  if (document.format !== FORMAT) throw new Error('This file is not a Simple 3D project.');
  if (document.version !== BASE_VERSION && document.version !== GEOMETRY_TRANSFORM_VERSION) {
    throw new Error('This version of Simple 3D cannot open that project file.');
  }
  const objects = readObjects(document.objects, 'objects');
  if (document.version === BASE_VERSION && hasGeometryTransform(objects)) invalid('project version');
  return {
    objects: Object.fromEntries(objects.map(object => [object.id, object])),
    presentationSettings: readPresentation(document.presentationSettings),
    view: readView(document.view),
  };
}
