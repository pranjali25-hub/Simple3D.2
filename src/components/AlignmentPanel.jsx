import React, { useLayoutEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Ruler, X } from 'lucide-react';
import { useStore } from '../store/useStore';
import { measureBounds, measurePlanes, parallel, planMove, combinedBounds, planPlacement } from '../utils/alignment';
import { formatMeasure } from '../utils/precision';

const labels = [['Left', 'Center', 'Right'], ['Bottom', 'Center', 'Top'], ['Back', 'Center', 'Front']];
const sides = ['min', 'center', 'max'];

export default function AlignmentPanel({ ids }) {
  const objects = useStore(s => s.objects);
  const bounds = useStore(s => s.alignmentBounds);
  const [roles,setRoles] = useState({});
  const [mode,setMode] = useState('Place');
  const [axis,setAxis] = useState(0);
  const [individual,setIndividual] = useState(false);
  const [collapsed,setCollapsed] = useState(false);
  const [fixed,moving] = useMemo(()=>{
    const locked = ids.filter((id,i)=>roles[id] ?? (i===0));
    return [locked,ids.filter(id=>!locked.includes(id))];
  },[ids,roles]);
  useLayoutEffect(()=>{
    setRoles(prev=>Object.fromEntries(ids.map((id,i)=>[id,prev[id] ?? (i===0)])));
  },[ids]);
  const numbers = useMemo(()=>new Map(Object.keys(objects).map((id,i)=>[id,i+1])),[objects]);
  const select = useStore(s=>s.selectObject);
  const key = JSON.stringify([fixed,moving]);
  const ready = bounds?.ids === ids && ids.every(id => bounds.boxes.has(id));
  useLayoutEffect(()=>{
    if (fixed.length && moving.length && ready) return;
    useStore.setState({alignmentGuide:{fixed,numbers,moves:[]}});
    return ()=>useStore.setState({alignmentGuide:null});
  },[fixed,moving,ready,numbers]);
  const close = () => useStore.getState().setActiveTool('translate');
  return (
    <aside className="editor-drawer alignment-panel" aria-label="Align and measure">
      <div className="editor-panel-header">
        <Ruler size={16} className="text-teal-300" /><h2>Align & measure</h2>
        <button className="editor-button editor-icon-button" aria-label={collapsed ? 'Expand measurements' : 'Collapse measurements'}
          aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <ChevronDown size={16}/> : <ChevronUp size={16}/>}
        </button>
        <button className="editor-button editor-icon-button" aria-label="Finish alignment" onClick={close}><X size={16}/></button>
      </div>
      <div className="editor-drawer-body" hidden={collapsed}>
        <section className="editor-drawer-section">
          <div className="flex items-center justify-between">
            <strong>{ids.length} selected</strong>
            <button className="editor-button" disabled={!ready || !ids.length} onClick={()=>bounds.fit()}>Fit view</button>
            <button className="editor-button" disabled={!ids.length} onClick={()=>select(null)}>Clear</button>
          </div>
          <p className="editor-dim">Select parts here or in the scene. Click Fixed or Move to change each part’s role.</p>
          <div className="alignment-list">
            {Object.values(objects).map(obj=>{
              const locked = fixed.includes(obj.id);
              const name = numbers.get(obj.id)+' · '+obj.name;
              return <div className="flex items-center" key={obj.id}>
                <label className="flex-1 min-w-0">
                  <input type="checkbox" checked={ids.includes(obj.id)} onChange={()=>select(obj.id,true)}/>
                  <span className="truncate">{name}</span>
                </label>
                {ids.includes(obj.id) && <button className="alignment-role" data-fixed={locked}
                  aria-label={(locked?'Move ':'Fix ')+name} onClick={()=>setRoles({...roles,[obj.id]:!locked})}>
                  {locked?'Fixed':'Move'}
                </button>}
              </div>;
            })}
            {!numbers.size && <p className="editor-dim">Add at least two shapes to start.</p>}
          </div>
          {ids.length>0 && <div className="flex justify-between items-center">
            <span>{fixed.length} fixed · {moving.length} moving</span>
            <button className="editor-button" onClick={()=>setRoles(Object.fromEntries(ids.map(id=>[id,!fixed.includes(id)])))}>Swap roles</button>
          </div>}
          {!fixed.length || !moving.length ? <p className="editor-dim">Choose at least one fixed part and one moving part.</p> :
            !ready ? <p className="editor-dim">Select parts with visible geometry.</p> : <>
              <div className="editor-segment">
                {['Place','Align','Faces'].map(value=><button key={value} className="editor-button"
                  aria-label={value==='Align'?'Align by axis':value} aria-pressed={mode===value} onClick={()=>setMode(value)}>{value}</button>)}
              </div>
              {mode==='Place' ? <Placement key={key} bounds={bounds} fixed={fixed} moving={moving} numbers={numbers}/> : <>
                {mode==='Align' && <>
                  <div className="editor-segment">
                    {['X','Y','Z'].map((value,i) => <button key={value} className="editor-button" aria-pressed={axis===i} onClick={()=>setAxis(i)}>{value}</button>)}
                  </div>
                  {moving.length>1 && <label><input type="checkbox" checked={individual} onChange={e=>setIndividual(e.target.checked)}/> Align each part separately</label>}
                </>}
                <DistanceEditor key={key+mode+axis+individual} boxes={bounds.boxes} fixed={fixed} others={moving}
                  axis={mode==='Faces'?3:axis} setCollapsed={setCollapsed} individual={individual} />
              </>}
            </>}
        </section>
      </div>
    </aside>
  );
}

const directions = [
  ['Left',0,-1], ['Above',1,1], ['Right',0,1],
  ['Back',2,-1], ['Below',1,-1], ['Front',2,1],
];

function Placement({bounds,fixed,moving,numbers}) {
  const [side,setSide] = useState(null);
  const [gap,setGap] = useState('0.00');
  const [center,setCenter] = useState(true);
  const [row,setRow] = useState(false);
  const plan = useMemo(()=>{
    if (!side || gap.trim()==='' || !Number.isFinite(Number(gap)) || Number(gap)<0 || Number(gap)>1e12) return null;
    const [,axis,sign] = side;
    return planPlacement(bounds,fixed,moving,axis,sign,Number(formatMeasure(Number(gap))),center,row);
  },[bounds,fixed,moving,side,gap,center,row]);
  useLayoutEffect(()=>{
    useStore.setState({alignmentGuide:{fixed,numbers,moves:plan?.moves ?? []}});
    return ()=>useStore.setState({alignmentGuide:null});
  },[fixed,numbers,plan]);
  return <>
    <div className="grid grid-cols-3 gap-1">
      {directions.map(d=><button className="editor-button" key={d[0]} aria-pressed={side===d} onClick={()=>setSide(d)}>{d[0]}</button>)}
    </div>
    {moving.length>1 && <label className="editor-field">Moving parts
      <select className="editor-number" value={row?'row':'together'} onChange={e=>setRow(e.target.value==='row')}>
        <option value="together">Keep together</option>
        <option value="row">Space in selection order</option>
      </select>
      {row && <span>Order from fixed parts · {moving.map(id=>numbers.get(id)).join(' → ')}</span>}
    </label>}
    <label className="flex items-center gap-2"><input type="checkbox" checked={center} onChange={e=>setCenter(e.target.checked)}/>Center across the other axes</label>
    <form className="grid gap-2" noValidate onSubmit={e=>{
      e.preventDefault();
      if (plan?.moves.length) useStore.getState().applyAlignment(plan.moves);
    }}>
      <label className="flex items-center gap-3">Gap
        <input className="editor-number" type="number" min="0" step="0.01" value={gap}
          onChange={e=>setGap(e.target.value)} onFocus={e=>e.target.select()}/>
      </label>
      {!plan ? <p className="editor-dim">{side?'Enter a nonnegative gap.':'Choose a direction to preview placement.'}</p> :
        <div role="status" className="alignment-result">
          <strong>{plan.moves.length?'Preview':'Placed'} · {side[0]}{center?' · Centered':''}</strong>
          {plan.contacts.map(c=><div key={c.id} className={c.touches?'text-teal-300':'text-amber-200'}>
            Part {numbers.get(c.id)} · {c.touches?'Flat contact · 0.00 gap':c.gap?formatMeasure(c.gap)+' axis gap':'No flat contact'}
          </div>)}
        </div>}
      <button className="editor-button editor-primary" disabled={!plan?.moves.length}>{plan && !plan.moves.length?'In position ✓':'Apply placement'}</button>
    </form>
  </>;
}

function DistanceEditor({ boxes, fixed, others, axis, setCollapsed, individual }) {
  const reference = combinedBounds(boxes,fixed);
  const moving = combinedBounds(boxes,others);
  const picking = axis === 3;
  const multiple = individual && others.length > 1 && !picking;
  const reverse = !picking && moving.min.getComponent(axis) + moving.max.getComponent(axis) <
    reference.min.getComponent(axis) + reference.max.getComponent(axis);
  const [from, setFrom] = useState(multiple || reverse ? 'min' : 'max');
  const [to, setTo] = useState(multiple ? 'min' : reverse ? 'max' : 'min');
  const [draft, setDraft] = useState(null);
  const [faces, setFaces] = useState([]);
  const [error, setError] = useState('');
  const reset = () => { setFaces([]); setDraft(null); setError(''); };
  useLayoutEffect(() => {
    if (!picking || faces.length === 2) return;
    const pickAlignmentFace = (id, plane) => {
      setCollapsed(false);
      if (!(faces.length ? others : fixed).includes(id)) return setError('Click the highlighted part indicated above.');
      if (faces.length && !parallel(faces[0], plane)) return setError('Choose a face parallel to the first one.');
      setError('');
      setFaces([...faces, plane]);
    };
    useStore.setState({ pickAlignmentFace });
    return () => useStore.setState({ pickAlignmentFace: null });
  }, [picking, faces, fixed, others]);

  const measures = picking ? (faces.length === 2 ? [measurePlanes(...faces)] : []) :
    !multiple ? [measureBounds(reference,moving,axis,from,to)] : others.map(id => measureBounds(reference, boxes.get(id), axis, from, to));
  const current = multiple ? '0.00' : measures.length ? formatMeasure(measures[0].distance) : '';
  const input = draft ?? current;
  const moves = measures.length ? others.map((id,i) => ({id, delta: planMove(measures[multiple ? i : 0], input)})) : [];
  const valid = moves.every(move => move.delta);
  const changed = valid && (draft !== null) && moves.some(move => move.delta.length() > 1e-9);
  useLayoutEffect(() => {
    useStore.setState({ alignmentGuide: {
      fixed, point: faces[0]?.point, measurement: multiple ? null : measures[0], moves: changed ? moves : [],
      edit: () => {
        setCollapsed(false);
        requestAnimationFrame(() => document.getElementById('align-distance')?.focus());
      },
    } });
    return () => useStore.setState({ alignmentGuide: null });
  }, [fixed, boxes, axis, from, to, draft, faces]);

  if (!measures.length) return <>
    <p role="status">{faces.length ? 'Click a parallel face on the blue part.' : 'Click a flat face on the teal part.'}</p>
    {error && <p role="alert" className="text-red-200">{error}</p>}
    {faces.length > 0 && <button className="editor-button" onClick={reset}>Pick again</button>}
  </>;

  return <>
    {picking ? <button className="editor-button" onClick={reset}>Pick faces again</button> : <>
      <p className="editor-dim">Align world bounds</p>
      <div className="editor-segment">
        {sides.map((side,i) => <button className="editor-button" key={side} aria-pressed={from===side && to===side}
          onClick={()=>{setFrom(side); setTo(side); setDraft('0.00');}}>{labels[axis][i]}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[from,to].map((value,i) => <label key={i} className="editor-field">{i ? 'Moving side' : 'Fixed side'}
          <select className="editor-number" value={value} onChange={e=>{
            (i ? setTo : setFrom)(e.target.value); setDraft(multiple ? '0.00' : null);
          }}>{sides.map((side,j)=><option key={side} value={side}>{labels[axis][j]}</option>)}</select>
        </label>)}
      </div>
    </>}
    <form className="grid gap-2" noValidate onSubmit={e=>{
      e.preventDefault();
      if (!changed) return;
      useStore.getState().applyAlignment(moves);
      setDraft(null);
      if (picking) setFaces([faces[0], { ...faces[1], point: faces[1].point.clone().add(moves[0].delta) }]);
    }}>
      <label className="editor-field" htmlFor="align-distance">{multiple ? 'Offset for each part' : 'Signed distance · current ' + current}</label>
      <div className="flex gap-2 items-center">
        <input id="align-distance" aria-label="Distance" type="number" className="editor-number" step="0.01"
          value={input} onChange={e=>setDraft(e.target.value)} onFocus={e=>e.target.select()}
          onKeyDown={e=>{if(e.key==='Escape'){setDraft(null);e.target.blur();}}}/>
        <button className="editor-button" type="button" onClick={()=>setDraft('0.00')}>Flush</button>
      </div>
      <p className="editor-dim">{picking ? 'Positive follows the fixed face normal.' :
        'Positive moves toward ' + labels[axis][from==='min' && to==='max' ? 0 : 2].toLowerCase() + ' from the fixed side.'} The dashed outline previews placement.</p>
      <button className="editor-button editor-primary" disabled={!changed}>Apply{multiple ? ' to ' + others.length + ' parts' : ''}</button>
    </form>
  </>;
}
