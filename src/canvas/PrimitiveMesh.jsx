import React, { useEffect, useMemo } from 'react';
import EditableMesh from './EditableMesh';
import { useStore } from '../store/useStore';
import { createBoxGeometry } from '../utils/geometryBuilder';
import { resizeBox } from '../utils/boxFillet';
import { getProceduralTextures } from '../utils/textureGenerator';

export default function PrimitiveMesh({ object }) {
  const isHole = object.booleanMode === 'hole';

  // Get procedural textures (cached singleton)
  const textures = useMemo(() => getProceduralTextures(), []);

  const { primitiveType, materialParams } = object;
  const filletPreview = useStore(state => state.filletPreview?.objectId === object.id ? state.filletPreview : null);
  const parameters = filletPreview?.parameters ?? object.parameters;
  const previewScale = useStore(state => state.uiState.activeTool === 'scale' &&
    state.transformPreview?.id === object.id ? state.transformPreview.scale : null);
  const resize = useMemo(() => resizeBox(object, previewScale), [object, previewScale]);
  const boxGeometry = useMemo(() => {
    if (primitiveType !== 'box') return null;
    if (!resize) return createBoxGeometry(parameters);
    // The gizmo controls the outer scale. Compensate inside so its drag math
    // and size ruler keep the same starting bounds throughout the gesture.
    const geometry = createBoxGeometry(resize.parameters);
    geometry.scale(...resize.scale.map((value,i) => previewScale[i] ? value / previewScale[i] : 1));
    return geometry;
  }, [primitiveType, parameters, resize, previewScale]);
  useEffect(() => () => boxGeometry?.dispose(), [boxGeometry]);

  // Fallback if migrating old objects
  const matParams = materialParams || {
    color: '#e2e8f0',
    metalness: 1.0,
    roughness: 0.33,
    clearcoat: 0.0,
    transmission: 0.0,
    ior: 1.5,
  };

  const renderMaterial = () => {
    if (isHole) {
      return (
        <meshPhysicalMaterial
          color="#ef4444"
          roughness={0.5}
          metalness={0}
          transparent
          opacity={0.3}
          wireframe
          depthWrite={false}
        />
      );
    }

    // Apply procedural roughness maps for metallic grain effect when metalness is high
    const extraProps = {};
    if (matParams.metalness > 0.5 && textures.microNormal) {
      extraProps.normalMap = textures.microNormal;
      extraProps.normalScale = [0.05, 0.05]; // Extremely subtle microtexture
    }

    return (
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
        {...extraProps}
      />
    );
  };

  const renderGeometry = () => {
    if (boxGeometry) {
      return <mesh geometry={boxGeometry} castShadow receiveShadow>{renderMaterial()}</mesh>;
    }
    if (primitiveType === 'sphere') {
      return (
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[parameters.radius || 0.75, 128, 128]} />
          {renderMaterial()}
        </mesh>
      );
    }
    if (primitiveType === 'cylinder') {
      return (
        <mesh castShadow receiveShadow>
          <cylinderGeometry 
            args={[parameters.radiusTop ?? 0.5, parameters.radiusBottom ?? 0.5, parameters.height || 1.4, 64]}
          />
          {renderMaterial()}
        </mesh>
      );
    }
    if (primitiveType === 'cone') {
      return (
        <mesh castShadow receiveShadow>
          <coneGeometry 
            args={[parameters.radius || 0.6, parameters.height || 1.4, 64]} 
          />
          {renderMaterial()}
        </mesh>
      );
    }
    if (primitiveType === 'torus') {
      return (
        <mesh castShadow receiveShadow>
          <torusGeometry 
            args={[parameters.radius || 0.6, parameters.tube || 0.25, 32, 64]} 
          />
          {renderMaterial()}
        </mesh>
      );
    }
    if (primitiveType === 'icosahedron') {
      return (
        <mesh castShadow receiveShadow>
          <icosahedronGeometry 
            args={[parameters.radius || 0.75, Math.floor(parameters.detail || 0)]} 
          />
          {renderMaterial()}
        </mesh>
      );
    }
    return null;
  };

  return (
    <EditableMesh object={object} geometryVersion={parameters}>
      {renderGeometry()}
    </EditableMesh>
  );
}
