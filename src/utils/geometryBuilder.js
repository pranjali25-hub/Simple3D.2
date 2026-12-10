import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { BOX_CORNERS, BOX_EDGES, getBoxDimensions, getEdgeRadii } from './boxFillet.js';

const SEGMENTS = 8;
const QUARTER_TURN = Math.PI / 2;

function centerOf(vertices) {
  const center = new Vector3();
  for (const vertex of vertices) center.add(vertex.point);
  return center.multiplyScalar(1 / vertices.length);
}

function orderFace(vertices, normal) {
  const center = centerOf(vertices);
  const reference = Math.abs(normal.x) > 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = reference.cross(normal).normalize();
  const v = new Vector3().crossVectors(normal, u);
  const angle = ({ point }) => Math.atan2(point.dot(v) - center.dot(v), point.dot(u) - center.dot(u));
  return vertices.sort((a, b) => angle(a) - angle(b));
}

// Adjacent faces reuse the same intersection vertex, so the cut leaves a closed mesh.
function clipFaces(faces, normal, limit, epsilon, makeVertex) {
  const distances = new Map();
  for (const face of faces) {
    for (const vertex of face.vertices) {
      if (!distances.has(vertex)) distances.set(vertex, vertex.point.dot(normal) - limit);
    }
  }
  if (![...distances.values()].some(distance => distance > epsilon)) return faces;

  const cap = new Set();
  const intersections = new Map();
  const result = [];
  for (const face of faces) {
    const polygon = [];
    let previous = face.vertices.at(-1);
    for (const current of face.vertices) {
      const a = distances.get(previous);
      const b = distances.get(current);
      if ((a > epsilon) !== (b > epsilon)) {
        const key = previous.id < current.id ? `${previous.id}:${current.id}` : `${current.id}:${previous.id}`;
        let shared = intersections.get(key);
        if (!shared) {
          if (Math.abs(a) <= epsilon) shared = previous;
          else if (Math.abs(b) <= epsilon) shared = current;
          else shared = makeVertex(previous.point.clone().lerp(current.point, a / (a - b)));
          intersections.set(key, shared);
        }
        polygon.push(shared);
        cap.add(shared);
      }
      if (b <= epsilon) {
        polygon.push(current);
        if (Math.abs(b) <= epsilon) cap.add(current);
      }
      previous = current;
    }

    const vertices = [...new Set(polygon)];
    if (vertices.length >= 3) result.push({ vertices, normal: face.normal });
  }

  if (cap.size >= 3) result.push({ vertices: orderFace([...cap], normal), normal });
  return result;
}

function triangulateFaces(faces, dimensions, epsilon) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const adjacent = new Map();
  for (const { vertices, normal } of faces) {
    for (const vertex of vertices) {
      if (!adjacent.has(vertex)) adjacent.set(vertex, []);
      adjacent.get(vertex).push(normal);
    }
  }

  for (const { vertices, normal } of faces) {
    const center = centerOf(vertices);
    const u = Math.abs(normal.x) > Math.abs(normal.z) ? 2 : 0;
    const v = Math.abs(normal.y) > 0.7 ? (u === 2 ? 0 : 2) : 1;
    const smoothNormals = vertices.map(vertex => {
      const smooth = new Vector3();
      for (const neighbor of adjacent.get(vertex)) {
        if (normal.dot(neighbor) > 0.8) smooth.add(neighbor);
      }
      return smooth.normalize();
    });

    const addVertex = (point, direction) => {
      positions.push(point.x, point.y, point.z);
      normals.push(direction.x, direction.y, direction.z);
      uvs.push(point.getComponent(u) / dimensions[u] + 0.5, point.getComponent(v) / dimensions[v] + 0.5);
    };

    const along = new Vector3();
    const nextAlong = new Vector3();
    for (let i = 0; i < vertices.length; i += 1) {
      const j = (i + 1) % vertices.length;
      const a = vertices[i].point;
      const b = vertices[j].point;
      along.subVectors(a, center);
      nextAlong.subVectors(b, center);
      if (along.cross(nextAlong).dot(normal) <= epsilon * epsilon) continue;
      addVertex(center, normal);
      addVertex(a, smoothNormals[i]);
      addVertex(b, smoothNormals[j]);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return geometry;
}

// Approximate circular edges and spherical corners with tangent planes. Cutting the
// convex box directly avoids coplanar CSG cutters and keeps unequal blends closed.
export function createBoxGeometry(parameters = {}) {
  const dimensions = getBoxDimensions(parameters);
  const radii = getEdgeRadii(parameters);
  if (Object.values(radii).every(radius => radius === 0)) return new BoxGeometry(...dimensions);

  const half = dimensions.map(size => size / 2);
  const epsilon = Math.max(...dimensions) * 1e-9;
  let nextId = 0;
  const makeVertex = point => ({ id: nextId++, point });
  const corners = BOX_CORNERS.map(({ signs }) => ({
    signs,
    vertex: makeVertex(new Vector3(...signs.map((sign, axis) => sign * half[axis]))),
  }));

  let faces = [0, 1, 2].flatMap(axis => [-1, 1].map(sign => {
    const normal = new Vector3().setComponent(axis, sign);
    const vertices = corners.filter(corner => corner.signs[axis] === sign).map(corner => corner.vertex);
    return { vertices: orderFace(vertices, normal), normal };
  }));

  const applyTangent = (components, radius) => {
    const normal = new Vector3(...components);
    const limit = components.reduce((sum, value, axis) => sum + Math.abs(value) * (half[axis] - radius), radius);
    faces = clipFaces(faces, normal, limit, epsilon, makeVertex);
  };

  for (const edge of BOX_EDGES) {
    const radius = radii[edge.id];
    if (radius === 0) continue;
    const axes = [0, 1, 2].filter(axis => edge.signs[axis] !== 0);
    for (let i = 1; i < SEGMENTS; i += 1) {
      const angle = QUARTER_TURN * i / SEGMENTS;
      const components = [0, 0, 0];
      components[axes[0]] = edge.signs[axes[0]] * Math.cos(angle);
      components[axes[1]] = edge.signs[axes[1]] * Math.sin(angle);
      applyTangent(components, radius);
    }
  }

  for (const { edges, signs } of BOX_CORNERS) {
    const radius = Math.min(...edges.map(id => radii[id]));
    if (radius === 0) continue;
    for (let row = 1; row < SEGMENTS; row += 1) {
      const elevation = QUARTER_TURN * row / SEGMENTS;
      for (let column = 1; column < SEGMENTS; column += 1) {
        const azimuth = QUARTER_TURN * column / SEGMENTS;
        const components = [
          Math.cos(elevation) * Math.cos(azimuth),
          Math.sin(elevation),
          Math.cos(elevation) * Math.sin(azimuth),
        ];
        applyTangent(components.map((value, axis) => value * signs[axis]), radius);
      }
    }
  }

  return triangulateFaces(faces, dimensions, epsilon);
}
