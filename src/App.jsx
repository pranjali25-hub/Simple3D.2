import React, { useEffect, useState } from 'react';
import Viewport from './components/Viewport';
import TopBar from './components/TopBar';
import LeftPropertiesPanel from './components/LeftPropertiesPanel';
import BottomBar from './components/BottomBar';
import ContextInspector from './components/ContextInspector';
import { useStore } from './store/useStore';

export default function App() {
  const [panel, setPanel] = useState(null);
  const projectRevision = useStore(state => state.projectRevision);

  useEffect(() => {
    setPanel(null);
  }, [projectRevision]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignore hotkeys if typing inside input / textarea / select elements
      const activeTag = e.target?.tagName?.toLowerCase();
      if (e.defaultPrevented || e.target?.closest?.('dialog[open]') || ['input', 'textarea', 'select'].includes(activeTag)) {
        return;
      }

      if (e.key === 'Escape') {
        setPanel(null);
        useStore.getState().closeContext();
        return;
      }

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const ctrlKey = isMac ? e.metaKey : e.ctrlKey;

      if (e.key === 'Enter' && activeTag !== 'button' && useStore.getState().uiState.selectedObjectIds.length > 0) {
        useStore.getState().selectObject(null);
        return;
      }

      // Undo: Ctrl + Z
      if (ctrlKey && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        useStore.getState().undo();
        return;
      }

      // Redo: Ctrl + Y or Ctrl + Shift + Z
      if ((ctrlKey && e.key.toLowerCase() === 'y') || (ctrlKey && e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        useStore.getState().redo();
        return;
      }

      // Copy: Ctrl + C
      if (ctrlKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        useStore.getState().copySelected();
        return;
      }

      // Paste: Ctrl + V
      if (ctrlKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        useStore.getState().pasteClipboard();
        return;
      }

      // Duplicate: Ctrl + D
      if (ctrlKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        useStore.getState().duplicateSelected();
        return;
      }

      // Delete: Delete or Backspace
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const selectedIds = useStore.getState().uiState.selectedObjectIds;
        if (selectedIds.length > 0) {
          e.preventDefault();
          selectedIds.forEach(id => useStore.getState().removeObject(id));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <main className="editor-shell">
      <div className="editor-viewport"><Viewport /></div>
      <TopBar panel={panel} onPanelChange={setPanel} />
      {!panel && <ContextInspector onAdvanced={() => setPanel('advanced')} />}
      {panel && <LeftPropertiesPanel panel={panel} onClose={() => setPanel(null)} />}
      <BottomBar />
    </main>
  );
}
