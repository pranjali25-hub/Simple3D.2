import React, { useEffect, useRef, useState } from 'react';
import { Box, ChevronDown, Circle, Cylinder, Gem, LifeBuoy, Maximize, Move, Plus, Radius, RotateCw, Ruler, Triangle } from 'lucide-react';
import { useStore } from '../store/useStore';
import { roundMeasure } from '../utils/precision';

const tools = [
  ['translate', 'Move', Move],
  ['rotate', 'Rotate', RotateCw],
  ['scale', 'Scale', Maximize],
  ['fillet', 'Fillet', Radius],
  ['align', 'Align', Ruler],
];

const shapes = [
  ['box', 'Box', Box, { width: 1.2, height: 1.2, depth: 1.2, filletRadius: 0, advancedFillet: false, edgeRadii: {} }],
  ['sphere', 'Sphere', Circle, { radius: 0.75 }],
  ['cylinder', 'Cylinder', Cylinder, { radiusTop: 0.5, radiusBottom: 0.5, height: 1.4 }],
  ['cone', 'Cone', Triangle, { radius: 0.6, height: 1.4 }],
  ['torus', 'Torus', LifeBuoy, { radius: 0.6, tube: 0.25 }],
  ['icosahedron', 'Icosahedron', Gem, { radius: 0.75, detail: 0 }],
];

export default function RightToolbox() {
  const activeTool = useStore(state => state.uiState.activeTool);
  const setActiveTool = useStore(state => state.setActiveTool);
  const [expanded, setExpanded] = useState(false);
  const addRef = useRef(null);

  useEffect(() => {
    if (!expanded) return;
    const closeOutside = event => {
      if (!addRef.current?.contains(event.target)) setExpanded(false);
    };
    const escape = event => {
      if (event.key === 'Escape') {
        setExpanded(false);
        addRef.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('keydown', escape);
    };
  }, [expanded]);

  const spawn = ([primitiveType, name, , parameters]) => {
    const store = useStore.getState();
    const id = `${primitiveType}-${Math.random().toString(36).slice(2, 11)}`;
    const offset = Object.keys(store.objects).length ? roundMeasure((Math.random() - 0.5) * 1.5) : 0;
    store.addObject({
      id, type: 'primitive', primitiveType, name, booleanMode: 'solid',
      position: [offset, 0, offset], rotation: [0, 0, 0], scale: [1, 1, 1], parameters: { ...parameters },
    });
    store.selectObject(id, activeTool === 'align');
    if (activeTool !== 'align') store.openContext();
    setExpanded(false);
  };

  return (
    <>
      <div className="editor-add" ref={addRef}>
        <button type="button" className="editor-button editor-add-button" aria-expanded={expanded} aria-label="Add shape"
          onClick={() => setExpanded(!expanded)}>
          <Plus size={16} /><span>Add shape</span><ChevronDown size={13} />
        </button>
        {expanded && (
          <div className="editor-shape-menu" aria-label="Shapes">
            {shapes.map(shape => {
              const [id, label, Icon] = shape;
              return (
                <button type="button" key={id} className="editor-shape" onClick={() => spawn(shape)}>
                  <Icon size={18} strokeWidth={1.7} /><span>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="editor-tool-group" aria-label="Modeling tools">
        {tools.map(([id, label, Icon]) => (
          <button key={id} type="button" className="editor-button" aria-label={label} aria-pressed={activeTool === id}
            title={label} onClick={() => setActiveTool(id)}>
            <Icon size={16} /><span>{label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
