import React, { useState } from 'react';
import { useStore } from '../store/useStore';

const axes = ['X', 'Y', 'Z'];
const sizeLabels = ['Width (X)', 'Height (Y)', 'Depth (Z)'];

function MeasureField({ label, value, onCommit, positive = false, disabled = false, readOnly = false }) {
  const [draft, setDraft] = useState(null);

  return (
    <label className="flex min-w-0 flex-col gap-1 text-[10px] text-gray-300">
      {label}
      <input
        type="number"
        step="0.01"
        disabled={disabled}
        readOnly={readOnly}
        value={draft ?? (disabled ? '' : Number(value.toFixed(3)))}
        onChange={event => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== null && draft.trim() !== '') {
            const number = Number(draft);
            if (Number.isFinite(number) && (!positive || number > 0)) onCommit(number);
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
        className="w-full rounded bg-workspace-button px-2 py-1 font-mono text-xs text-white focus:outline focus:outline-1 focus:outline-indigo-400 disabled:opacity-40"
      />
    </label>
  );
}

export default function TransformFields({ object }) {
  const bounds = useStore(state => state.selectedBounds?.id === object.id ? state.selectedBounds : null);
  const preview = useStore(state => state.transformPreview?.id === object.id ? state.transformPreview : null);
  const { position = [0, 0, 0], scale = [1, 1, 1] } = preview ?? object;
  const baseSize = bounds?.max.map((coordinate, index) => coordinate - bounds.min[index]);

  const updateAxis = (key, index, value) => {
    const values = key === 'position' ? position : scale;
    useStore.getState().updateObjectTransform(object.id, {
      [key]: values.map((existing, axis) => axis === index ? value : existing),
    });
  };

  return (
    <section aria-label="Transform" className="space-y-2">
      <fieldset className="grid grid-cols-3 gap-2">
        <legend className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-300">Position</legend>
        {axes.map((axis, index) => (
          <MeasureField key={axis} label={axis} value={position[index]} readOnly={!!preview}
            onCommit={value => updateAxis('position', index, value)} />
        ))}
      </fieldset>
      <fieldset className="grid grid-cols-3 gap-2">
        <legend className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-300">Size</legend>
        {sizeLabels.map((label, index) => (
          <MeasureField key={label} label={label} value={(baseSize?.[index] ?? 0) * Math.abs(scale[index])}
            readOnly={!!preview} disabled={!baseSize?.[index]} positive
            onCommit={value => {
              const nextScale = value / baseSize[index];
              if (Number.isFinite(nextScale)) updateAxis('scale', index, scale[index] < 0 ? -nextScale : nextScale);
            }} />
        ))}
      </fieldset>
    </section>
  );
}
