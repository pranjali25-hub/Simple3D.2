import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FolderOpen, X } from 'lucide-react';
import { useStore } from '../store/useStore';
import {
  decodeProject, DEFAULT_PRESENTATION_SETTINGS, DEFAULT_PROJECT_VIEW, encodeProject, MAX_PROJECT_BYTES,
} from '../utils/projectFile';
import { PROJECT_SAVE_FORMAT, STL_SAVE_FORMAT, projectBaseName, saveFilename, saveFileToLocation } from '../utils/saveProject';

function hasSceneToReplace(state) {
  const view = state.readProjectView();
  return Object.keys(state.objects).length > 0
    || JSON.stringify(state.presentationSettings) !== JSON.stringify(DEFAULT_PRESENTATION_SETTINGS)
    || ['position', 'target'].some(key => view[key].some((axis, index) => Math.abs(axis - DEFAULT_PROJECT_VIEW[key][index]) > 1e-6))
    || Math.abs(view.zoom - DEFAULT_PROJECT_VIEW.zoom) > 1e-6;
}

export default function ProjectMenu() {
  const root = useRef(null);
  const trigger = useRef(null);
  const fileInput = useRef(null);
  const dialog = useRef(null);
  const saveDialog = useRef(null);
  const nameInput = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState(null);
  const [filename, setFilename] = useState('Simple 3D');
  const [draftName, setDraftName] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saveFormat, setSaveFormat] = useState(null);
  const [saving, setSaving] = useState(false);
  const canChooseLocation = typeof window.showSaveFilePicker === 'function';

  useEffect(() => {
    if (!expanded) return;
    const closeOutside = event => {
      if (!root.current?.contains(event.target)) setExpanded(false);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    return () => document.removeEventListener('pointerdown', closeOutside, true);
  }, [expanded]);

  useEffect(() => {
    if (pending && !dialog.current.open) dialog.current.showModal();
  }, [pending]);

  useLayoutEffect(() => {
    if (!saveFormat) return;
    saveDialog.current.showModal();
    nameInput.current.focus();
    nameInput.current.select();
  }, [saveFormat]);

  const showSaveDialog = format => {
    setExpanded(false);
    setNotice(null);
    setSaveError('');
    setDraftName(filename);
    setSaveFormat(format);
  };

  const closeSaveDialog = () => {
    saveDialog.current.close();
    setSaveFormat(null);
    trigger.current?.focus();
  };

  const isStl = saveFormat === STL_SAVE_FORMAT;
  const save = async chooseLocation => {
    if (saving) return;
    setSaveError('');
    let suggestedName;
    try {
      suggestedName = saveFilename(draftName, saveFormat);
    } catch (error) {
      setSaveError(error.message);
      nameInput.current.focus();
      return;
    }

    let url;
    let link;
    setSaving(true);
    try {
      const store = useStore.getState();
      if (isStl && !store.exportSceneStl) throw new Error('Wait for the model to load before exporting STL.');
      const data = isStl ? store.exportSceneStl() : encodeProject({ ...store, view: store.readProjectView() });
      const blob = new Blob([data], { type: saveFormat.type });
      let savedName = suggestedName;
      if (chooseLocation) {
        savedName = await saveFileToLocation(options => window.showSaveFilePicker(options), suggestedName, blob, saveFormat);
        if (savedName === null) return;
      } else {
        url = URL.createObjectURL(blob);
        link = document.createElement('a');
        link.href = url;
        link.download = savedName;
        document.body.append(link);
        link.click();
      }
      if (!isStl) setFilename(projectBaseName(savedName));
      setNotice({ message: chooseLocation ? 'Saved ' + savedName + '.' : 'Download started for ' + savedName + '.' });
      closeSaveDialog();
    } catch (error) {
      setSaveError(error.message || (isStl ? 'The STL could not be exported.' : 'The project could not be saved.'));
    } finally {
      link?.remove();
      if (url) window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSaving(false);
    }
  };

  const open = ({ project, name }) => {
    useStore.getState().loadProject(project);
    setFilename(projectBaseName(name) || 'Simple 3D');
    dialog.current?.close();
    setPending(null);
    setNotice({ message: `Opened ${name}.` });
    trigger.current?.focus();
  };

  const read = async event => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try {
      if (file.size > MAX_PROJECT_BYTES) throw new Error('Project files must be 16 MB or smaller.');
      const project = decodeProject(await file.text());
      const entry = { project, name: file.name };
      if (hasSceneToReplace(useStore.getState())) setPending(entry);
      else open(entry);
    } catch (error) {
      setNotice({ error: true, message: error.message || 'The project could not be opened.' });
      trigger.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    dialog.current?.close();
    setPending(null);
    trigger.current?.focus();
  };

  return (
    <div className="editor-project" ref={root} onKeyDown={event => {
      if (expanded && event.key === 'Escape') {
        setExpanded(false);
        trigger.current?.focus();
        event.stopPropagation();
      }
    }}>
      <button type="button" className="editor-button editor-project-button" aria-expanded={expanded} aria-label="Project"
        title="Project files" ref={trigger} onClick={() => setExpanded(!expanded)}>
        <FolderOpen size={16} /><span>Project</span><ChevronDown size={12} />
      </button>
      {expanded && (
        <div className="editor-project-menu" aria-label="Project actions">
          <button className="editor-button" type="button" onClick={() => showSaveDialog(PROJECT_SAVE_FORMAT)} disabled={busy}>
            <Download size={16} /> Save project
          </button>
          <button className="editor-button" type="button" disabled={busy} onClick={() => {
            setExpanded(false);
            fileInput.current?.click();
          }}>
            <FolderOpen size={16} /> Open project
          </button>
          <button className="editor-button" type="button" onClick={() => showSaveDialog(STL_SAVE_FORMAT)} disabled={busy}>
            <Download size={16} /> Export STL
          </button>
        </div>
      )}
      <input ref={fileInput} type="file" accept={PROJECT_SAVE_FORMAT.extension + ',.json,' + PROJECT_SAVE_FORMAT.type}
        aria-label="Project file" hidden onChange={read} />
      {notice && (
        <div className="editor-project-notice">
          <span role={notice.error ? 'alert' : 'status'}>{notice.message}</span>
          <button type="button" className="editor-button editor-icon-button" aria-label="Dismiss project message" onClick={() => setNotice(null)}><X size={15} /></button>
        </div>
      )}
      <dialog className="editor-project-dialog" ref={saveDialog} aria-labelledby="save-project-title"
        onCancel={event => { event.preventDefault(); if (!saving) closeSaveDialog(); }}>
        <h2 id="save-project-title">{isStl ? 'Export STL' : 'Save project as'}</h2>
        <label className="editor-save-name" htmlFor="project-save-name">File name</label>
        <div className="editor-save-filename">
          <input id="project-save-name" ref={nameInput} type="text" value={draftName} disabled={saving}
            aria-describedby="project-save-extension" spellCheck={false} onChange={event => {
              setDraftName(event.target.value);
              setSaveError('');
            }} />
          <span id="project-save-extension">{saveFormat?.extension ?? PROJECT_SAVE_FORMAT.extension}</span>
        </div>
        {isStl && <p>Exports the solid meshes in your scene, including grouped cuts. STL carries no units and uses Z as up.</p>}
        <p>{canChooseLocation
          ? 'Choose a folder or download using your browser settings.'
          : 'Downloads use your browser settings. Enable “Ask where to save” there to choose a folder.'}</p>
        {saveError && <p className="editor-save-error" role="alert">{saveError}</p>}
        <div className="editor-save-actions">
          <button className="editor-button" type="button" disabled={saving} onClick={closeSaveDialog}>Cancel</button>
          <button className={'editor-button' + (canChooseLocation ? '' : ' editor-primary')} type="button"
            disabled={saving} onClick={() => save(false)}><Download size={15} /> Download</button>
          {canChooseLocation && <button className="editor-button editor-primary" type="button" disabled={saving}
            onClick={() => save(true)}><FolderOpen size={15} /> {saving ? 'Saving…' : 'Choose location…'}</button>}
        </div>
      </dialog>
      {pending && (
        <dialog className="editor-project-dialog" ref={dialog} aria-labelledby="open-project-title"
          onCancel={event => { event.preventDefault(); cancel(); }}>
          <h2 id="open-project-title">Replace the current scene?</h2>
          <p>Opening <strong>{pending.name}</strong> replaces the scene in this tab. Save a project file first to keep a copy of your current work.</p>
          <div className="flex justify-end gap-2">
            <button className="editor-button" type="button" autoFocus onClick={cancel}>Cancel</button>
            <button className="editor-button editor-primary" type="button" onClick={() => open(pending)}>Replace scene</button>
          </div>
        </dialog>
      )}
    </div>
  );
}
