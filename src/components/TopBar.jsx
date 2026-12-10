import React from 'react';
import { Box, Camera, Clipboard, Redo2, SlidersHorizontal, Sun, Undo2 } from 'lucide-react';
import { useStore } from '../store/useStore';
import { captureCanvas } from '../utils/exporter';
import RightToolbox from './RightToolbox';
import ProjectMenu from './ProjectMenu';

export default function TopBar({ panel, onPanelChange }) {
  const canUndo = useStore(state => state.historyIndex > 0);
  const canRedo = useStore(state => state.historyIndex < state.history.length - 1);
  const canPaste = useStore(state => state.clipboard.length > 0);

  const toggle = next => onPanelChange(panel === next ? null : next);
  const action = key => useStore.getState()[key]();

  return (
    <header className="editor-toolbar">
      <div className="editor-brand">
        <span className="editor-logo"><Box size={19} strokeWidth={1.8} /></span>
        <h1>Simple 3D</h1>
      </div>
      <ProjectMenu />
      <RightToolbox />
      <div className="editor-toolbar-end">
        <div className="editor-history" aria-label="History and clipboard">
          <button className="editor-button editor-icon-button" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={() => action('undo')}><Undo2 size={16} /></button>
          <button className="editor-button editor-icon-button" aria-label="Redo" title="Redo" disabled={!canRedo} onClick={() => action('redo')}><Redo2 size={16} /></button>
          <button className="editor-button editor-icon-button" aria-label="Paste" title="Paste" disabled={!canPaste} onClick={() => action('pasteClipboard')}><Clipboard size={16} /></button>
        </div>
        <button className="editor-button" aria-label="Studio" title="Studio" aria-pressed={panel === 'studio'} onClick={() => toggle('studio')}>
          <Sun size={16} /><span>Studio</span>
        </button>
        <button className="editor-button" aria-label="Advanced" title="Advanced" aria-pressed={panel === 'advanced'} onClick={() => toggle('advanced')}>
          <SlidersHorizontal size={16} /><span>Advanced</span>
        </button>
        <button className="editor-button editor-capture" aria-label="Capture" title="Capture PNG"
          onClick={() => captureCanvas(document.querySelector('.editor-viewport canvas'))}>
          <Camera size={16} /><span>Capture</span>
        </button>
      </div>
    </header>
  );
}
