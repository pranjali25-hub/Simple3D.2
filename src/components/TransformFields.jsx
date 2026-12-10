import React, { useState } from 'react';
import { useStore } from '../store/useStore';
import { formatMeasure, MODEL_STEP, roundMeasure } from '../utils/precision';

const axes = ['X', 'Y', 'Z'];
const sizeLabels = ['Width (X)', 'Height (Y)', 'Depth (Z)'];

export function MeasureField({ label, value, onCommit, min, max, step = MODEL_STEP, disabled = false, readOnly = false, placeholder }) {
  const [draft, setDraft] = useState(null);

  return (
    <label className="editor-field">
      {label}
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        readOnly={readOnly}
        placeholder={placeholder}
        value={draft ?? (disabled || value == null ? '' : step === 1 ? Math.round(value) : formatMeasure(value))}
        onChange={event => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== null && draft.trim() !== '') {
            const number = step === 1 ? Math.round(Number(draft)) : roundMeasure(Number(draft));
            if (Number.isFinite(number)) onCommit(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, number)));
          }
          setDraft(null);
        }}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.blur();
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setDraft(null);
          }
        }}
        className="editor-number"
      />
    </label>
  );
}

export default function TransformFields({ object, mode }) {
  const bounds = useStore(state => state.selectedBounds?.id === object.id ? state.selectedBounds : null);
  const preview = useStore(state => state.transformPreview?.id === object.id ? state.transformPreview : null);
  const { position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } = preview ?? object;
  const baseSize = bounds?.max.map((coordinate, index) => coordinate - bounds.min[index]);

  const updateAxis = (key, index, value) => {
    const values = { position, scale, rotation }[key];
    useStore.getState().updateObjectTransform(object.id, {
      [key]: values.map((existing, axis) => axis === index ? value : existing),
    });
  };

  return (
    <section aria-label="Transform" className="space-y-3">
      {mode !== 'scale' && mode !== 'rotate' && <fieldset className="editor-field-grid">
        <legend>Position</legend>
        {axes.map((axis, index) => (
          <MeasureField key={axis} label={axis} value={position[index]} readOnly={!!preview}
            onCommit={value => updateAxis('position', index, value)} />
        ))}
      </fieldset>}
      {mode !== 'rotate' && <fieldset className="editor-field-grid">
        <legend>Size</legend>
        {sizeLabels.map((label, index) => (
          <MeasureField key={label} label={label} value={(baseSize?.[index] ?? 0) * Math.abs(scale[index])}
            readOnly={!!preview} disabled={!baseSize?.[index]} min={MODEL_STEP}
            onCommit={value => {
              const nextScale = value / baseSize[index];
              if (Number.isFinite(nextScale)) updateAxis('scale', index, scale[index] < 0 ? -nextScale : nextScale);
            }} />
        ))}
      </fieldset>}
      {mode === 'rotate' && <fieldset className="editor-field-grid">
        <legend>Rotation (degrees)</legend>
        {axes.map((axis, index) => (
          <MeasureField key={axis} label={axis} value={rotation[index] * 180 / Math.PI} readOnly={!!preview}
            onCommit={value => updateAxis('rotation', index, value * Math.PI / 180)} />
        ))}
      </fieldset>}
    </section>
  );
}
