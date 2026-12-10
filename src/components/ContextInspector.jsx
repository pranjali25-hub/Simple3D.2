import React, { useLayoutEffect, useRef, useState } from 'react';
import { Box, Copy, CopyPlus, Layers, Radius, Scissors, SlidersHorizontal, Trash2, X } from 'lucide-react';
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

export default function ContextInspector({ onAdvanced }) {
  const anchor = useStore(state => state.contextAnchor);
  const ids = useStore(state => state.uiState.selectedObjectIds);
  const objects = useStore(state => state.objects);
  const mode = useStore(state => state.uiState.activeTool);
  const fillet = useStore(state => state.filletSelection?.feature);
  const ref = useRef(null);
  const [placement, setPlacement] = useState(null);
  const selection = ids.map(id => objects[id]).filter(Boolean);
  const object = selection.length === 1 ? selection[0] : null;
  const filletMode = mode === 'fillet' && object?.primitiveType === 'box';

  useLayoutEffect(() => {
    const element = ref.current;
    if (!anchor || !element) return;
    const place = () => {
      const toolbar = document.querySelector('.editor-toolbar');
      const footer = document.querySelector('.editor-status');
      const margin = 12;
      const top = (toolbar?.getBoundingClientRect().bottom ?? 50) + 10;
      const bottom = (footer?.getBoundingClientRect().top ?? innerHeight) - 10;
      const { width, height } = element.getBoundingClientRect();
      const gap = 18;
      const preferred = anchor.x < innerWidth / 2 ? anchor.x - width - gap : anchor.x + gap;
      const alternate = anchor.x < innerWidth / 2 ? anchor.x + gap : anchor.x - width - gap;
      const maxLeft = innerWidth - width - margin;
      const left = preferred >= margin && preferred <= maxLeft ? preferred : Math.max(margin, Math.min(maxLeft, alternate));
      const y = Math.max(top, Math.min(bottom - height, anchor.y - 14));
      setPlacement({ left, top: y, maxHeight: Math.max(80, bottom - top) });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    window.addEventListener('resize', place);
    return () => {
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
        <Icon size={16} className="text-teal-300 shrink-0" />
        <h2 title={title}>{title}</h2>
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
