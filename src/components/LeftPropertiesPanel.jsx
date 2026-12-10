import React from 'react';
import { SlidersHorizontal, Sun, X } from 'lucide-react';
import { useStore } from '../store/useStore';
import { formatMeasure, MODEL_STEP } from '../utils/precision';
import { getBoxDimensions } from '../utils/boxFillet';
import { BooleanModeButtons, GroupButton } from './ContextInspector';
import FilletPanel from './FilletPanel';
import TransformFields, { MeasureField } from './TransformFields';

const materials = [
  ['metalness', 'Metalness', 0, 1],
  ['roughness', 'Roughness', 0, 1],
  ['clearcoat', 'Clearcoat', 0, 1],
  ['transmission', 'Transmission', 0, 1],
  ['ior', 'Index of refraction', 1, 2.33],
];
const radius = ['radius', 'Radius', 0.1, 5];
const height = ['height', 'Height', 0.1, 5];
const shapeParameters = {
  sphere: [radius],
  cylinder: [['radiusTop', 'Top radius', 0, 3], ['radiusBottom', 'Bottom radius', 0, 3], height],
  cone: [radius, height],
  torus: [radius, ['tube', 'Tube thickness', 0.05, 2]],
  icosahedron: [radius, ['detail', 'Subdivisions', 0, 5, 1]],
};

function Dial({ label, value, min, max, onChange }) {
  return (
    <label className="editor-field">
      <span className="flex justify-between gap-2">
        {label}<span className="font-mono text-teal-300">{formatMeasure(value)}</span>
      </span>
      <input type="range" className="editor-range" min={min} max={max} step={MODEL_STEP}
        value={value} onChange={event => onChange(Number(event.target.value))} />
    </label>
  );
}

function StudioSettings() {
  const settings = useStore(state => state.presentationSettings);
  const update = useStore(state => state.updatePresentationSettings);
  const rig = settings.studioRig;
  return (
    <>
      <section className="editor-drawer-section">
        <h3>Lighting</h3>
        {[
          ['keyLightIntensity', 'Key light', 20],
          ['edgeLightIntensity', 'Edge light', 15],
          ['fillLightIntensity', 'Fill light', 5],
        ].map(([key, label, max]) => <Dial key={key} label={label} value={rig[key]} min={0} max={max}
          onChange={value => update({ studioRig: { ...rig, [key]: value } })} />)}
      </section>
      <section className="editor-drawer-section">
        <h3>Background</h3>
        <div className="grid grid-cols-2 gap-3">
          {[['bgGradientTop', 'Top'], ['bgGradientBottom', 'Bottom']].map(([key, label]) => (
            <label key={key} className="editor-color">{label}<input type="color" value={settings[key]}
              onChange={event => update({ [key]: event.target.value })} /></label>
          ))}
        </div>
      </section>
      <section className="editor-drawer-section">
        <h3>Image settings</h3>
        {[
          ['exposure', 'Exposure', 0.1, 3],
          ['contrast', 'Contrast', 0.5, 1.5],
          ['saturation', 'Saturation', 0, 2],
        ].map(([key, label, min, max]) => <Dial key={key} label={label} value={settings[key]} min={min} max={max}
          onChange={value => update({ [key]: value })} />)}
      </section>
    </>
  );
}

function AdvancedObject({ object }) {
  const store = useStore.getState();
  const { parameters, materialParams, primitiveType } = object;
  const isBox = primitiveType === 'box';
  const fields = isBox
    ? getBoxDimensions(parameters).map((value, axis) => {
      const key = ['width', 'height', 'depth'][axis];
      return [key, 'Base ' + key, MODEL_STEP, undefined, MODEL_STEP, value];
    })
    : (shapeParameters[primitiveType] ?? []).map(([key, label, min, max, step = MODEL_STEP]) =>
      [key, label, min, max, step, parameters[key]]);
  const updateMaterial = (key, value) => {
    const latest = useStore.getState().objects[object.id];
    if (latest) store.updateObjectMeta(object.id, { materialParams: { ...latest.materialParams, [key]: value } });
  };

  return (
    <>
      <section className="editor-drawer-section">
        <label className="editor-field">Object name
          <input className="editor-number" value={object.name} onChange={event => store.updateObjectMeta(object.id, { name: event.target.value })} />
        </label>
        <BooleanModeButtons object={object} />
      </section>
      <details className="editor-drawer-section" open>
        <summary>Transform</summary>
        <TransformFields object={object} />
      </details>
      {fields.length > 0 && <details className="editor-drawer-section" open>
        <summary>Shape parameters</summary>
        <div className="editor-field-grid">
          {fields.map(([key, label, min, max, step, value]) => (
            <MeasureField key={key} label={label} value={value} min={min} max={max} step={step}
              onCommit={next => store.updateObjectParameters(object.id, { [key]: next })} />
          ))}
        </div>
      </details>}
      {isBox && <details className="editor-drawer-section">
        <summary>Edge and corner fillets</summary>
        <FilletPanel object={object} active />
      </details>}
      {object.booleanMode !== 'hole' && <details className="editor-drawer-section">
        <summary>Material</summary>
        <label className="editor-color">Base color
          <input type="color" value={materialParams?.color ?? '#e2e8f0'} onChange={event => updateMaterial('color', event.target.value)} />
        </label>
        {materials.map(([key, label, min, max]) => <Dial key={key} label={label} value={materialParams?.[key] ?? min}
          min={min} max={max} onChange={value => updateMaterial(key, value)} />)}
      </details>}
      {object.type === 'csg' && <section className="editor-drawer-section">
        <button type="button" className="editor-button" onClick={store.ungroupSelected}>Ungroup objects</button>
      </section>}
    </>
  );
}

export default function LeftPropertiesPanel({ panel, onClose }) {
  const ids = useStore(state => state.uiState.selectedObjectIds);
  const objects = useStore(state => state.objects);
  const selection = ids.map(id => objects[id]).filter(Boolean);
  const studio = panel === 'studio';
  const title = studio ? 'Studio' : 'Advanced properties';
  const Icon = studio ? Sun : SlidersHorizontal;

  return (
    <aside className="editor-drawer" aria-label={title}>
      <div className="editor-panel-header">
        <Icon size={17} className="text-teal-300" />
        <h2>{title}</h2>
        <button className="editor-button editor-icon-button" aria-label={studio ? 'Close Studio' : 'Close Advanced'}
          onClick={onClose}><X size={16} /></button>
      </div>
      <div className="editor-drawer-body">
        {studio ? <StudioSettings /> : selection.length === 1 ? (
          <AdvancedObject key={selection[0].id} object={selection[0]} />
        ) : selection.length > 1 ? (
          <section className="editor-drawer-section"><h3>{selection.length} objects selected</h3><GroupButton selection={selection} /></section>
        ) : <p className="editor-dim p-4">Select an object to edit its geometry and material.</p>}
      </div>
    </aside>
  );
}
