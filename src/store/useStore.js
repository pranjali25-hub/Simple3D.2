import { create } from 'zustand';
import { resizeBox, withFilletRadius } from '../utils/boxFillet.js';
import { roundMeasure } from '../utils/precision.js';
import { DEFAULT_PRESENTATION_SETTINGS, DEFAULT_PROJECT_VIEW } from '../utils/projectFile.js';
import { inheritGroupTransform } from '../utils/objectTransform.js';

const recordHistory = (history, historyIndex, newObjects) => {
  const newHistory = history.slice(0, historyIndex + 1);
  newHistory.push(JSON.parse(JSON.stringify(newObjects)));
  if (newHistory.length > 30) newHistory.shift();
  return {
    history: newHistory,
    historyIndex: newHistory.length - 1
  };
};

export const useStore = create(set => ({
  presentationSettings: DEFAULT_PRESENTATION_SETTINGS,
  uiState: {
    selectedObjectIds: [],
    activeTool: "translate" 
  },
  objects: {},
  selectedBounds: null,
  alignmentBounds: null,
  alignmentGuide: null,
  pickAlignmentFace: null,
  contextAnchor: null,
  transformPreview: null,
  filletSelection: null,
  filletPreview: null,
  projectRevision: 0,
  importedProjectView: null,
  readProjectView: () => DEFAULT_PROJECT_VIEW,
  exportSceneStl: null,
  history: [{}],
  historyIndex: 0,
  clipboard: [],
  captureRenderTrigger: 0,

  // Actions
  triggerCaptureRender: () => set((state) => ({ captureRenderTrigger: state.captureRenderTrigger + 1 })),
  setProjectViewReader: readProjectView => set({ readProjectView }),
  setSceneStlExporter: exportSceneStl => set({ exportSceneStl }),
  loadProject: ({ objects, presentationSettings, view }) => set(state => ({
    objects,
    presentationSettings,
    importedProjectView: view,
    projectRevision: state.projectRevision + 1,
    history: [objects],
    historyIndex: 0,
    clipboard: [],
    selectedBounds: null,
    contextAnchor: null,
    transformPreview: null,
    filletSelection: null,
    filletPreview: null,
    uiState: { activeTool: 'translate', selectedObjectIds: [] },
  })),

  addObject: (obj) => set((state) => {
    // Migrate old objects missing materialParams
    if (!obj.materialParams) {
      obj.materialParams = {
        color: obj.primitiveType === 'box' ? '#e2e8f0' : obj.primitiveType === 'sphere' ? '#fbbf24' : '#059669',
        metalness: 1.0,
        roughness: 0.33,
        clearcoat: 0.0,
        transmission: 0.0,
        ior: 1.5,
      };
    }
    const newObjects = {
      ...state.objects,
      [obj.id]: obj
    };
    const hist = recordHistory(state.history, state.historyIndex, newObjects);
    return {
      objects: newObjects,
      ...hist
    };
  }),

  removeObject: (id) => set((state) => {
    const newObjects = { ...state.objects };
    delete newObjects[id];
    const hist = recordHistory(state.history, state.historyIndex, newObjects);
    return {
      objects: newObjects,
      ...hist,
      uiState: {
        ...state.uiState,
        selectedObjectIds: state.uiState.selectedObjectIds.filter(selectedId => selectedId !== id)
      }
    };
  }),

  setSelectedBounds: (bounds) => set({ selectedBounds: bounds }),
  applyAlignment: moves => set(state => {
    const objects = { ...state.objects };
    let changed = false;
    for (const { id, delta } of moves) {
      if (!objects[id] || !state.uiState.selectedObjectIds.includes(id) || !delta) return state;
      const position = objects[id].position.map((v, i) => v + delta.getComponent(i));
      if (!position.every(v => Number.isFinite(Math.fround(v)))) return state;
      if (delta.length() < 1e-9) continue;
      objects[id] = { ...objects[id], position };
      changed = true;
    }
    return changed ? { objects, ...recordHistory(state.history, state.historyIndex, objects) } : state;
  }),
  setTransformPreview: (preview) => set({ transformPreview: preview }),
  openContext: (anchor = { x: window.innerWidth * 0.64, y: window.innerHeight * 0.38 }) => set({ contextAnchor: anchor }),
  closeContext: () => set({ contextAnchor: null }),
  selectFilletFeature: (objectId, feature, anchor) => set(state => ({
    filletSelection: { objectId, feature },
    contextAnchor: anchor ?? state.contextAnchor,
  })),
  previewFillet: (objectId, feature, radius) => set(state => {
    const object = state.objects[objectId];
    if (object?.primitiveType !== 'box') return {};
    const parameters = withFilletRadius(object.parameters, feature, radius);
    return { filletPreview: { objectId, parameters } };
  }),
  cancelFillet: objectId => set(state => state.filletPreview?.objectId === objectId ? { filletPreview: null } : {}),
  applyFillet: (objectId, feature, radius) => set(state => {
    const object = state.objects[objectId];
    if (object?.primitiveType !== 'box') return {};
    const parameters = withFilletRadius(object.parameters, feature, radius);
    if (parameters === object.parameters) return { filletPreview: null };
    const objects = { ...state.objects, [objectId]: { ...object, parameters } };
    return {
      objects,
      filletPreview: null,
      ...recordHistory(state.history, state.historyIndex, objects),
    };
  }),

  updateObjectTransform: (id, transform) => set((state) => {
    const object = state.objects[id];
    const clearPreview = state.transformPreview?.id === id ? { transformPreview: null } : {};
    if (!object || Object.entries(transform).every(([key, value]) =>
      value.every((coordinate, index) => coordinate === object[key]?.[index])
    )) return clearPreview;
    const newObjects = {
      ...state.objects,
      [id]: {
        ...state.objects[id],
        ...transform,
        ...resizeBox(object, transform.scale)
      }
    };
    const hist = recordHistory(state.history, state.historyIndex, newObjects);
    return {
      objects: newObjects,
      ...clearPreview,
      ...hist
    };
  }),

  updateObjectParameters: (id, params) => set((state) => {
    if (!state.objects[id]) return {};
    const newObjects = {
      ...state.objects,
      [id]: {
        ...state.objects[id],
        parameters: {
          ...state.objects[id].parameters,
          ...params
        }
      }
    };
    const hist = recordHistory(state.history, state.historyIndex, newObjects);
    return {
      objects: newObjects,
      ...hist
    };
  }),

  updateObjectMeta: (id, meta) => set((state) => {
    if (!state.objects[id]) return {};
    const newObjects = {
      ...state.objects,
      [id]: {
        ...state.objects[id],
        ...meta
      }
    };
    const hist = recordHistory(state.history, state.historyIndex, newObjects);
    return {
      objects: newObjects,
      ...hist
    };
  }),

  selectObject: (id, multi = false, anchor) => set((state) => {
    if (!id) {
      return { contextAnchor: null, filletSelection: null, filletPreview: null, uiState: { ...state.uiState, selectedObjectIds: [] } };
    }
    let newSelection = [...state.uiState.selectedObjectIds];
    if (multi) {
      if (newSelection.includes(id)) {
        newSelection = newSelection.filter(selId => selId !== id);
      } else {
        newSelection.push(id);
      }
    } else {
      newSelection = [id];
    }
    const keepFillet = !anchor && newSelection.length === 1 && newSelection[0] === state.filletSelection?.objectId;
    return {
      contextAnchor: newSelection.length ? anchor ?? state.contextAnchor : null,
      filletSelection: keepFillet ? state.filletSelection : null,
      filletPreview: keepFillet ? state.filletPreview : null,
      uiState: { ...state.uiState, selectedObjectIds: newSelection },
    };
  }),

  setActiveTool: (tool) => set((state) => ({
    contextAnchor: ['fillet', 'align'].includes(tool) ? null : state.contextAnchor,
    uiState: {
      ...state.uiState,
      activeTool: tool
    }
  })),

  updatePresentationSettings: (settings) => set((state) => ({
    presentationSettings: {
      ...state.presentationSettings,
      ...settings
    }
  })),

  undo: () => set((state) => {
    if (state.historyIndex <= 0) return {};
    const newIndex = state.historyIndex - 1;
    const restoredObjects = JSON.parse(JSON.stringify(state.history[newIndex]));
    return {
      objects: restoredObjects,
      contextAnchor: null,
      filletSelection: null,
      filletPreview: null,
      historyIndex: newIndex,
      uiState: { ...state.uiState, selectedObjectIds: [] }
    };
  }),

  redo: () => set((state) => {
    if (state.historyIndex >= state.history.length - 1) return {};
    const newIndex = state.historyIndex + 1;
    const restoredObjects = JSON.parse(JSON.stringify(state.history[newIndex]));
    return {
      objects: restoredObjects,
      contextAnchor: null,
      filletSelection: null,
      filletPreview: null,
      historyIndex: newIndex,
      uiState: { ...state.uiState, selectedObjectIds: [] }
    };
  }),

  copySelected: () => set((state) => {
    const selectedIds = state.uiState.selectedObjectIds;
    if (selectedIds.length === 0) return {};
    const copiedObjs = selectedIds.map(id => state.objects[id]).filter(Boolean);
    if (copiedObjs.length === 0) return {};

    return {
      clipboard: JSON.parse(JSON.stringify(copiedObjs))
    };
  }),

  pasteClipboard: () => set((state) => {
    if (!state.clipboard || state.clipboard.length === 0) return {};

    const newObjects = { ...state.objects };
    const newSelectedIds = [];

    state.clipboard.forEach(clipObj => {
      const newId = `${clipObj.primitiveType || clipObj.type || 'obj'}-${Math.random().toString(36).substr(2, 9)}`;
      const newPos = [
        roundMeasure((clipObj.position?.[0] || 0) + 0.4),
        (clipObj.position?.[1] || 0),
        roundMeasure((clipObj.position?.[2] || 0) + 0.4)
      ];
      const pastedObj = {
        ...JSON.parse(JSON.stringify(clipObj)),
        id: newId,
        name: `${clipObj.name || 'Object'} (Copy)`,
        position: newPos
      };
      newObjects[newId] = pastedObj;
      newSelectedIds.push(newId);
    });

    const hist = recordHistory(state.history, state.historyIndex, newObjects);

    return {
      objects: newObjects,
      ...hist,
      uiState: {
        ...state.uiState,
        selectedObjectIds: newSelectedIds
      }
    };
  }),

  duplicateSelected: () => set((state) => {
    const selectedIds = state.uiState.selectedObjectIds;
    if (selectedIds.length === 0) return {};

    const selectedObjs = selectedIds.map(id => state.objects[id]).filter(Boolean);
    if (selectedObjs.length === 0) return {};

    const newObjects = { ...state.objects };
    const newSelectedIds = [];

    selectedObjs.forEach(obj => {
      const newId = `${obj.primitiveType || obj.type || 'obj'}-${Math.random().toString(36).substr(2, 9)}`;
      const newPos = [
        roundMeasure((obj.position?.[0] || 0) + 0.4),
        (obj.position?.[1] || 0),
        roundMeasure((obj.position?.[2] || 0) + 0.4)
      ];
      const dupObj = {
        ...JSON.parse(JSON.stringify(obj)),
        id: newId,
        name: `${obj.name || 'Object'} (Copy)`,
        position: newPos
      };
      newObjects[newId] = dupObj;
      newSelectedIds.push(newId);
    });

    const hist = recordHistory(state.history, state.historyIndex, newObjects);

    return {
      objects: newObjects,
      ...hist,
      uiState: {
        ...state.uiState,
        selectedObjectIds: newSelectedIds
      }
    };
  }),

  groupSelected: () => set((state) => {
    const selectedIds = state.uiState.selectedObjectIds;
    if (selectedIds.length < 2) return {};

    const selectedObjs = selectedIds.map(id => state.objects[id]).filter(Boolean);
    if (selectedObjs.length < 2) return {};

    const solids = selectedObjs.filter(o => o.booleanMode === "solid" || !o.booleanMode);
    if (solids.length === 0) return {};
    const holes = selectedObjs.filter(o => o.booleanMode === "hole");

    const sortedObjs = [...solids, ...holes];
    const primarySolid = solids[0];
    const csgId = `csg-${Math.random().toString(36).substr(2, 9)}`;

    const newCsgObj = {
      id: csgId,
      name: `Group (${primarySolid.name || 'Objects'})`,
      type: "csg",
      booleanMode: primarySolid.booleanMode || "solid",
      materialMode: primarySolid.materialMode || "polishedMetal",
      materialParams: primarySolid.materialParams ? JSON.parse(JSON.stringify(primarySolid.materialParams)) : undefined,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      children: JSON.parse(JSON.stringify(sortedObjs)),
      parameters: {}
    };

    const newObjects = { ...state.objects };
    selectedObjs.forEach(obj => {
      delete newObjects[obj.id];
    });
    newObjects[csgId] = newCsgObj;

    const hist = recordHistory(state.history, state.historyIndex, newObjects);

    return {
      objects: newObjects,
      ...hist,
      uiState: {
        ...state.uiState,
        selectedObjectIds: [csgId]
      }
    };
  }),

  ungroupSelected: () => set((state) => {
    const selectedIds = state.uiState.selectedObjectIds;
    if (selectedIds.length !== 1) return {};

    const csgObj = state.objects[selectedIds[0]];
    if (!csgObj || csgObj.type !== 'csg' || !csgObj.children) return {};

    const newObjects = { ...state.objects };
    delete newObjects[csgObj.id];

    const restoredIds = [];
    csgObj.children.forEach(child => {
      const newId = `${child.primitiveType || 'shape'}-${Math.random().toString(36).substr(2, 9)}`;
      const restoredObj = {
        ...inheritGroupTransform(csgObj, child),
        id: newId
      };
      newObjects[newId] = restoredObj;
      restoredIds.push(newId);
    });

    const hist = recordHistory(state.history, state.historyIndex, newObjects);

    return {
      objects: newObjects,
      ...hist,
      uiState: {
        ...state.uiState,
        selectedObjectIds: restoredIds
      }
    };
  })
}));
