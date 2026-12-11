import React from 'react';
import { Grid3X3, RotateCw } from 'lucide-react';
import { useStore } from '../store/useStore';

export default function BottomBar() {
  const count = useStore(state => Object.keys(state.objects).length);
  const selected = useStore(state => state.uiState.selectedObjectIds.length);
  const mode = useStore(state => state.uiState.activeTool);
  const showGrid = useStore(state => state.presentationSettings.showGrid);
  const orbit = useStore(state => state.presentationSettings.autoRotate);
  const hint = !['fillet', 'align'].includes(mode) && selected === 0 ? 'Click an object to select it · Drag the canvas to orbit' : {
    align: 'Click parts to select several · No Shift needed · Esc to finish',
    translate: 'Drag an axis to move · Shift-click to add to selection',
    rotate: 'Drag a ring to rotate · Shift-click to add to selection',
    scale: 'Drag an axis handle to resize · Type a size for an exact fit',
    fillet: 'Hover an edge or corner · Drag left or right to round it',
  }[mode];

  return (
    <footer className="editor-status">
      <span className="editor-status-count">{count} {count === 1 ? 'object' : 'objects'}{selected > 0 && ` · ${selected} selected`}</span>
      <span className="editor-tool-hint">{hint}</span>
      <div className="editor-view-controls">
        <button className="editor-button editor-icon-button" aria-label="Toggle grid" title="Toggle grid" aria-pressed={showGrid}
          onClick={() => useStore.getState().updatePresentationSettings({ showGrid: !showGrid })}><Grid3X3 size={15} /></button>
        <button className="editor-button editor-icon-button" aria-label="Auto rotate" title="Auto rotate" aria-pressed={orbit}
          onClick={() => useStore.getState().updatePresentationSettings({ autoRotate: !orbit })}><RotateCw size={15} /></button>
      </div>
    </footer>
  );
}
