import React from 'react';
import { useStore } from '../store/useStore';
import { ALL_EDGES, BOX_CORNERS, BOX_EDGES, getFeatureRadius, getMaximumFillet } from '../utils/boxFillet';
import { formatMeasure } from '../utils/precision';
import { MeasureField } from './TransformFields';

export default function FilletPanel({ object, active, compact = false }) {
  const selection = useStore(state => state.filletSelection?.objectId === object.id ? state.filletSelection.feature : null);
  const preview = useStore(state => state.filletPreview?.objectId === object.id ? state.filletPreview.parameters : null);
  const feature = active ? selection ?? ALL_EDGES : ALL_EDGES;
  const max = getMaximumFillet(object.parameters);
  const radius = getFeatureRadius(preview ?? object.parameters, feature);

  const select = event => {
    const value = event.target.value;
    const target = [...BOX_EDGES, ...BOX_CORNERS].find(item => item.id === value) ?? ALL_EDGES;
    useStore.getState().selectFilletFeature(object.id, target);
  };

  return (
    <section aria-label="Fillet properties" className="grid gap-2">
      {compact && <div className="text-xs font-semibold text-teal-300">{feature.label}</div>}
      {!compact && <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-white">Fillet</h3>
        {!active && (
          <button type="button" onClick={() => useStore.getState().setActiveTool('fillet')}
            className="editor-button">
            Edit edges and corners
          </button>
        )}
      </div>}
      {active && !compact && (
        <label className="editor-field">
          Feature
          <select value={feature.id} onChange={select} className="editor-number">
            <option value={ALL_EDGES.id}>All edges</option>
            <optgroup label="Edges">
              {BOX_EDGES.map(edge => <option key={edge.id} value={edge.id}>{edge.label}</option>)}
            </optgroup>
            <optgroup label="Corners">
              {BOX_CORNERS.map(corner => <option key={corner.id} value={corner.id}>{corner.label}</option>)}
            </optgroup>
          </select>
        </label>
      )}
      <MeasureField key={feature.id} label={active ? 'Fillet radius' : 'All edges radius'} value={radius}
        min={0} max={max} disabled={!max} readOnly={!!preview} placeholder="Mixed"
        onCommit={value => useStore.getState().applyFillet(object.id, feature, value)} />
      {active && (
        <p className="text-[10px] leading-relaxed text-gray-300">
          {max === 0 ? 'This box is too small for a 0.01 radius.' :
            feature.edges.length === 3 ? 'A corner edits its three adjoining edges.' :
            'Drag an edge or corner left or right, or enter a radius here.'}
          {max > 0 && ` Max ${formatMeasure(max)} before scaling.`}
        </p>
      )}
    </section>
  );
}
