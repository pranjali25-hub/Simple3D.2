import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Html, Line, TransformControls } from '@react-three/drei';
import { Box3, Vector3 } from 'three';
import { useThree } from '@react-three/fiber';
import { useStore } from '../store/useStore';

const axes = ['X', 'Y', 'Z'];
const axisColors = ['#f87171', '#4ade80', '#60a5fa'];
const formatMeasure = (value) => Number(value.toFixed(3)).toString();

function RulerMark({ axis, start, end, label, offsetAxis, tickSize }) {
  const color = axisColors[axis];
  const midpoint = start.map((value, index) => (value + end[index]) / 2);
  const ticks = [start, end].flatMap(point => [-1, 1].map(sign =>
    point.map((value, index) => value + (index === offsetAxis ? sign * tickSize : 0))
  ));

  return (
    <>
      <Line points={[start, end]} color={color} lineWidth={2} depthTest={false} renderOrder={10} raycast={() => null} />
      <Line points={ticks} segments color={color} lineWidth={2} depthTest={false} renderOrder={10} raycast={() => null} />
      <Html position={midpoint} center pointerEvents="none" zIndexRange={[9, 0]}>
        <span aria-hidden="true" className="pointer-events-none block whitespace-nowrap rounded bg-black/85 px-2 py-0.5 font-mono text-[11px] font-semibold shadow" style={{ color }}>
          {label}
        </span>
      </Html>
    </>
  );
}

function TransformRuler({ mode, position, rotation, scale, startPosition, bounds }) {
  if (mode === 'translate') {
    let start = startPosition;
    return axes.map((axis, index) => {
      const end = start.map((value, coordinate) => coordinate === index ? position[index] : value);
      const lineStart = start;
      start = end;
      const delta = position[index] - startPosition[index];
      if (Math.abs(delta) < 0.0005) return null;
      const change = formatMeasure(delta);
      return <RulerMark key={axis} axis={index} start={lineStart} end={end} label={`${axis} ${formatMeasure(position[index])} (Δ ${delta > 0 ? '+' : ''}${change})`} offsetAxis={(index + 1) % 3} tickSize={0.035} />;
    });
  }

  if (mode !== 'scale' || !bounds) return null;
  const { min, max } = bounds;
  const lower = min.map((value, index) => Math.min(value * scale[index], max[index] * scale[index]));
  const upper = max.map((value, index) => Math.max(value * scale[index], min[index] * scale[index]));
  const size = upper.map((value, index) => value - lower[index]);
  const gap = Math.min(0.5, Math.max(0.06, Math.max(...size) * 0.09));
  const starts = [
    [lower[0], lower[1] - gap, upper[2]],
    [upper[0] + gap, lower[1], upper[2]],
    [upper[0] + gap, lower[1] - gap, lower[2]],
  ];

  return (
    <group position={position} rotation={rotation}>
      {axes.map((axis, index) => {
        const start = starts[index];
        const end = start.map((value, coordinate) => coordinate === index ? upper[index] : value);
        return <RulerMark key={axis} axis={index} start={start} end={end} label={`${axis} ${formatMeasure(size[index])}`} offsetAxis={index === 1 ? 0 : 1} tickSize={gap * 0.35} />;
      })}
    </group>
  );
}

export default function EditableMesh({ object, geometryVersion, children }) {
  const [mesh, setMesh] = useState(null);
  const controls = useRef(null);
  const dragStart = useRef(null);
  const { gl } = useThree();
  const mode = useStore(state => state.uiState.activeTool);
  const isPrimary = useStore(state => state.uiState.selectedObjectIds.at(-1) === object.id);
  const bounds = useStore(state => state.selectedBounds?.id === object.id ? state.selectedBounds : null);
  const preview = useStore(state => state.transformPreview?.id === object.id ? state.transformPreview : null);
  const { position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } = preview ?? object;

  useLayoutEffect(() => {
    if (!isPrimary || !mesh) return;
    const box = new Box3();
    const point = new Vector3();
    for (const child of mesh.children) {
      const geometry = child.geometry;
      const vertices = geometry?.getAttribute('position');
      if (!vertices) continue;
      const indices = geometry.getIndex();
      const { start, count } = geometry.drawRange;
      const end = Math.min(start + count, indices?.count ?? vertices.count);
      for (let i = start; i < end; i += 1) {
        point.fromBufferAttribute(vertices, indices ? indices.getX(i) : i);
        box.expandByPoint(point);
      }
    }
    const store = useStore.getState();
    store.setSelectedBounds(box.isEmpty() ? null : {
      id: object.id,
      min: box.min.toArray(),
      max: box.max.toArray(),
    });
    return () => {
      if (useStore.getState().selectedBounds?.id === object.id) store.setSelectedBounds(null);
    };
  }, [geometryVersion, isPrimary, mesh, object.id]);

  useEffect(() => {
    if (!isPrimary) return;
    const cancelDrag = () => {
      if (!dragStart.current) return;
      dragStart.current = null;
      controls.current?.onPointerUp({ button: 0, clientX: 0, clientY: 0 });
      useStore.getState().setTransformPreview(null);
    };
    const canvas = gl.domElement;
    canvas.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('blur', cancelDrag);
    return () => {
      canvas.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('blur', cancelDrag);
      cancelDrag();
    };
  }, [gl, isPrimary, mode]);

  const readTransform = () => ({
    position: mesh.position.toArray(),
    rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
    scale: mesh.scale.toArray(),
  });

  const startDrag = () => {
    dragStart.current = mesh.position.toArray();
  };

  const previewDrag = () => {
    if (!dragStart.current) return;
    useStore.getState().setTransformPreview({ id: object.id, startPosition: dragStart.current, ...readTransform() });
  };

  const finishDrag = () => {
    if (!dragStart.current) return;
    dragStart.current = null;
    useStore.getState().updateObjectTransform(object.id, readTransform());
  };

  return (
    <>
      <group ref={setMesh} position={position} rotation={rotation} scale={scale} onClick={event => {
        event.stopPropagation();
        useStore.getState().selectObject(object.id, event.shiftKey);
      }}>
        {children}
      </group>
      {isPrimary && mesh && (
        <TransformControls ref={controls} object={mesh} mode={mode} size={0.8}
          onMouseDown={startDrag} onObjectChange={previewDrag} onMouseUp={finishDrag} />
      )}
      {isPrimary && (preview || mode === 'scale') && (
        <TransformRuler mode={mode} position={position} rotation={rotation} scale={scale}
          startPosition={preview?.startPosition} bounds={bounds} />
      )}
    </>
  );
}
