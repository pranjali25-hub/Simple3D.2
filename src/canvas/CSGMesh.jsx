import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import EditableMesh from './EditableMesh';
import { evaluateCSGGeometry } from '../utils/csgGeometry';

export default function CSGMesh({ object }) {
  const geometry = useMemo(() => evaluateCSGGeometry(object.children), [object.children]);
  useEffect(() => () => geometry?.dispose(), [geometry]);

  if (!geometry) return null;

  const matParams = object.materialParams || {
    color: '#e2e8f0',
    metalness: 1.0,
    roughness: 0.33,
    clearcoat: 0.0,
    transmission: 0.0,
    ior: 1.5,
  };

  const renderMaterial = () => (
    <meshPhysicalMaterial 
      color={matParams.color} 
      metalness={matParams.metalness}
      roughness={matParams.roughness}
      clearcoat={matParams.clearcoat}
      transmission={matParams.transmission}
      ior={matParams.ior}
      thickness={matParams.transmission > 0 ? 0.5 : 0}
      transparent={matParams.transmission > 0}
      envMapIntensity={1.2}
      side={THREE.DoubleSide} 
    />
  );

  return (
    <EditableMesh object={object} geometryVersion={geometry}>
      <mesh geometry={geometry} castShadow receiveShadow>
        {renderMaterial()}
      </mesh>
    </EditableMesh>
  );
}
