import React, { useLayoutEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { Box3, Vector3 } from 'three';
import { useStore } from '../store/useStore';
import { worldBounds } from '../utils/alignment';
import { formatMeasure } from '../utils/precision';

const passive = { depthTest: false, depthWrite: false, renderOrder: 12, raycast: () => null };

function Outline({ box, color, delta }) {
  const corners = Array.from({ length: 8 }, (_, i) => new Vector3(
    (i & 1 ? box.max : box.min).x, (i & 2 ? box.max : box.min).y, (i & 4 ? box.max : box.min).z
  ));
  const points = [];
  corners.forEach((p, i) => {
    for (const bit of [1,2,4]) if (!(i & bit)) points.push(p, corners[i | bit]);
  });
  const size = box.min.distanceTo(box.max) / 45;
  return <Line {...passive} segments points={points} position={delta} color={color} lineWidth={1.5}
    dashed={!!delta} dashSize={size} gapSize={size * 0.6} />;
}

export default function AlignmentGuides({ objects, ids }) {
  const scene = useThree(s => s.scene);
  const camera = useThree(s => s.camera);
  const controls = useThree(s => s.controls);
  const bounds = useStore(s => s.alignmentBounds);
  const guide = useStore(s => s.alignmentGuide);
  useLayoutEffect(() => {
    const boxes = new Map();
    const roots = new Map();
    for (const root of scene.children) {
      const id = root.userData.editorId;
      if (!ids.includes(id)) continue;
      const box = worldBounds(root);
      if (box) { boxes.set(id, box); roots.set(id,root); }
    }
    const fit = () => {
      if (!controls || !boxes.size) return;
      const area = new Box3();
      boxes.forEach(box => area.union(box));
      for (const {id,delta} of useStore.getState().alignmentGuide?.moves ?? []) {
        if (boxes.has(id)) area.union(boxes.get(id).clone().translate(delta));
      }
      const direction = camera.position.clone().sub(controls.target).normalize();
      const halfAngle = camera.getEffectiveFOV() * Math.PI / 360;
      const angle = Math.min(halfAngle, Math.atan(camera.aspect * Math.tan(halfAngle)));
      const distance = area.min.distanceTo(area.max) * 0.7 / Math.sin(angle);
      area.getCenter(controls.target);
      camera.position.copy(controls.target).addScaledVector(direction, distance);
      controls.update();
    };
    useStore.setState({ alignmentBounds: { objects, boxes, ids, roots, fit } });
  }, [scene, objects, ids, camera, controls]);
  useLayoutEffect(() => () => useStore.setState({ alignmentBounds: null }), []);
  if (bounds?.ids !== ids || bounds.objects !== objects) return null;
  const m = guide?.measurement;
  const fixed = guide?.fixed ?? ids.slice(0,1);
  return <>
    {[...bounds.boxes].map(([id,box]) => {
      const base = fixed.includes(id);
      const label = box.getCenter(new Vector3());
      const move = guide?.moves.find(m=>m.id===id);
      if (move) label.add(move.delta);
      return <React.Fragment key={id}>
        <Outline box={box} color={base ? '#009b87' : '#3479ed'} />
        {guide?.numbers && ids.length <= 12 && <Html center position={label} pointerEvents="none" zIndexRange={[8,0]}>
          <span style={{pointerEvents:'none',background:base?'#006b60':'#2453ab'}} className="alignment-label whitespace-nowrap">
            {base ? 'Fixed' : 'Move'} · {guide.numbers.get(id)}
          </span>
        </Html>}
      </React.Fragment>;
    })}
    {guide?.moves.map(({id,delta}) => bounds.boxes.has(id) &&
      <Outline key={'preview-'+id} box={bounds.boxes.get(id)} color="#ea7c16" delta={delta} />)}
    {!m && guide?.point && <Html center position={guide.point} pointerEvents="none" zIndexRange={[9,0]}>
      <div className="rounded-full bg-teal-500 border-2 border-white w-3 h-3"/>
    </Html>}
    {m && <>
      {Math.abs(m.distance)>1e-9 && <Line {...passive} points={[m.start,m.end]} lineWidth={3} color="#f59e0b"/>}
      <Html center position={m.start.clone().lerp(m.end,0.5)} zIndexRange={[9,0]}>
        <button className="alignment-label" title="Edit distance"
          onPointerDown={event => event.stopPropagation()}
          onPointerUp={event => event.stopPropagation()}
          onClick={event => {
            // Html lives inside the canvas event container. Don't pick the mesh behind it.
            event.stopPropagation();
            guide.edit();
          }}>
          {formatMeasure(m.distance)}
        </button>
      </Html>
    </>}
  </>;
}
