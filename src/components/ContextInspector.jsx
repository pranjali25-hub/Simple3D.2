import React, { useLayoutEffect, useRef, useState } from 'react';
import { Box, Copy, CopyPlus, GripVertical, Layers, Radius, Scissors, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { inspectorPosition } from '../utils/inspectorPosition';
import { useStore } from '../store/useStore';
import FilletPanel from './FilletPanel';
import TransformFields from './TransformFields';

export function BooleanModeButtons({ object }) {
  return (
    <div className="editor-segment" aria-label="Boolean mode">
      {['solid', 'hole'].map(mode => (
        <button key={mode} type="button" className="editor-button" aria-pressed={(object.booleanMode ?? 'solid') === mode}
          onClick={() => useStore.getState().updateObjectMeta(object.id, { booleanMode: mode })}>
          {mode === 'solid' ? 'Solid' : 'Hole'}
        </button>
      ))}
    </div>
  );
}

export function GroupButton({ selection }) {
  const hasSolid = selection.some(object => object.booleanMode !== 'hole');
  return (
    <div className="grid gap-2">
      <button type="button" className="editor-button editor-primary" disabled={!hasSolid}
        onClick={() => useStore.getState().groupSelected()}>
        <Layers size={15} /> Group / Combine
      </button>
      {!hasSolid && <p className="editor-dim">Select at least one solid to combine these objects.</p>}
    </div>
  );
}

export default function ContextInspector({ onAdvanced, location }) {
  const anchor = useStore(state => state.contextAnchor);
  const ids = useStore(state => state.uiState.selectedObjectIds);
  const objects = useStore(state => state.objects);
  const mode = useStore(state => state.uiState.activeTool);
  const fillet = useStore(state => state.filletSelection?.feature);
  const ref = useRef(null);
  const drag = useRef(null);
  const [placement, setPlacement] = useState(null);
  const selection = ids.map(id => objects[id]).filter(Boolean);
  const object = selection.length === 1 ? selection[0] : null;
  const filletMode = mode === 'fillet' && object?.primitiveType === 'box';

  const place = () => {
    if (!anchor || !ref.current) return;
    const top = (document.querySelector('.editor-toolbar')?.getBoundingClientRect().bottom ?? 50) + 10;
    const bottom = (document.querySelector('.editor-status')?.getBoundingClientRect().top ?? innerHeight) - 10;
    setPlacement(inspectorPosition(anchor, location.current, ref.current.getBoundingClientRect(), innerWidth, top, bottom));
  };

  const move = position => {
    location.current = position;
    place();
  };

  useLayoutEffect(() => {
    const element = ref.current;
    if (!anchor || !element) return;
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    window.addEventListener('resize', place);
    return () => {
      drag.current = null;
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [anchor, mode, selection.length]);

  if (!anchor || !selection.length) return null;

  const store = useStore.getState();
  const title = filletMode && fillet?.id !== 'all' && fillet ? 'Edge and corner fillet' :
    object ? object.name : `${selection.length} objects selected`;
  const Icon = filletMode ? Radius : object?.type === 'csg' || !object ? Layers : Box;

  return (
    <aside className="editor-context" aria-label="Object properties" ref={ref} style={placement ?? { visibility: 'hidden' }}>
      <div className="editor-panel-header">
        <h2>
          <button type="button" className="inspector-grip" aria-label={'Move properties panel · '+title}
            title="Drag to move · Double-click to reset · Arrow keys to nudge"
            onPointerDown={e=>{
              if (e.button !== 0 || !e.isPrimary) return;
              const {left,top} = ref.current.getBoundingClientRect();
              drag.current = { id:e.pointerId, x:e.clientX-left, y:e.clientY-top };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={e=>{
              const start = drag.current;
              if (start?.id !== e.pointerId) return;
              move({left:e.clientX-start.x, top:e.clientY-start.y});
            }}
            onLostPointerCapture={()=>{ drag.current = null; }}
            onDoubleClick={()=>move(null)}
            onKeyDown={e=>{
              if (e.key === 'Home') { e.preventDefault(); move(null); return; }
              const offset = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
              if (!offset) return;
              e.preventDefault();
              const step = e.shiftKey ? 32 : 8;
              move({left:placement.left+offset[0]*step, top:placement.top+offset[1]*step});
            }}>
            <GripVertical size={15} className="shrink-0" />
            <Icon size={16} className="text-teal-300 shrink-0" />
            <span className="truncate">{title}</span>
          </button>
        </h2>
        <button className="editor-button editor-icon-button" aria-label="Advanced properties" title="Advanced properties" onClick={onAdvanced}>
          <SlidersHorizontal size={15} />
        </button>
        <button className="editor-button editor-icon-button" aria-label="Close properties" title="Close properties" onClick={store.closeContext}><X size={15} /></button>
      </div>
      <div className="editor-context-content">
        {filletMode ? <FilletPanel key={object.id} object={object} active compact /> : object ? (
          <TransformFields key={object.id} object={object} mode={mode} />
        ) : <GroupButton selection={selection} />}
      </div>
      {!filletMode && (
        <div className="editor-context-actions">
          {object && <BooleanModeButtons object={object} />}
          {object?.type === 'csg' && (
            <button type="button" className="editor-button editor-icon-button" aria-label="Ungroup objects" title="Ungroup objects" onClick={store.ungroupSelected}><Scissors size={15} /></button>
          )}
          <span className="grow" />
          <button type="button" className="editor-button editor-icon-button" aria-label="Copy selection" title="Copy" onClick={store.copySelected}><Copy size={15} /></button>
          <button type="button" className="editor-button editor-icon-button" aria-label="Duplicate selection" title="Duplicate" onClick={store.duplicateSelected}><CopyPlus size={15} /></button>
          <button type="button" className="editor-button editor-icon-button editor-danger" aria-label="Delete selection" title="Delete" onClick={() => ids.forEach(store.removeObject)}><Trash2 size={15} /></button>
        </div>
      )}
    </aside>
  );
}
