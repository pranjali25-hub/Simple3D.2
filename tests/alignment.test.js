import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BoxGeometry, Mesh, Scene, Vector3 } from 'three';
import { measureBounds, measurePlanes, pickedPlane, planMove, planPlacement, worldBounds } from '../src/utils/alignment.js';
import { useStore } from '../src/store/useStore.js';
import { objectMatrix } from '../src/utils/objectTransform.js';
import { createBoxGeometry } from '../src/utils/geometryBuilder.js';
import { evaluateCSGGeometry } from '../src/utils/csgGeometry.js';
import { exportSceneStl } from '../src/utils/exportStl.js';
import { DEFAULT_PRESENTATION_SETTINGS, DEFAULT_PROJECT_VIEW, encodeProject, decodeProject } from '../src/utils/projectFile.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-6, a+' vs '+b);
const box = (id,x) => ({
  id,name:id,type:'primitive',primitiveType:'box',booleanMode:'solid',
  parameters:{width:2,height:1,depth:1,filletRadius:0.1}, position:[x,-4,0],scale:[1,1,1],rotation:[0,0,0],
});
function mesh(obj) {
  const m = new Mesh(obj.children ? evaluateCSGGeometry(obj.children) : createBoxGeometry(obj.parameters));
  m.matrixAutoUpdate = false;
  m.matrix.copy(objectMatrix(obj));
  m.userData.editorId = obj.id;
  return m;
}
const bounds = obj => worldBounds(mesh(obj));
function geometry(objects) {
  const roots = new Map(Object.values(objects).map(o=>[o.id,mesh(o)]));
  const boxes = new Map([...roots].map(([id,m])=>[id,worldBounds(m)]));
  return {boxes,roots};
}
function stack(objects) {
  return planPlacement(geometry(objects),['a','b'],['top'],1,1,0,true,false);
}
const store = useStore.getState;
function load(objects) {
  store().loadProject({objects,view:DEFAULT_PROJECT_VIEW,presentationSettings:DEFAULT_PRESENTATION_SETTINGS});
  Object.keys(objects).forEach(id=>store().selectObject(id,true));
}
test('world bounds align unequal rotated, mirrored and sheared parts below ground on every axis',()=>{
  const a = bounds(box('a',-3));
  const b = bounds({...box('b',2),rotation:[0.2,0.8,0],scale:[-2,0.6,1.5],geometryTransform:[[1,0,0],[0.3,1,0],[0,0,1]]});
  for (const axis of [0,1,2]) for (const side of ['min','center','max']) {
    const delta = planMove(measureBounds(a,b,axis,side,side),0);
    const next = b.clone().translate(delta);
    close(measureBounds(a,next,axis,side,side).distance,0);
    close(delta.getComponent((axis+1)%3),0);
  }
  assert.ok(b.max.y < 0);
});
test('gap on either side, overlap, rounding and invalid values',()=>{
  const a = bounds(box('a',0));
  for (const x of [-4,4]) {
    const b = bounds(box('b',x));
    const m = measureBounds(a,b,0,x<0?'min':'max',x<0?'max':'min');
    close(m.distance,2);
    close(planMove(m,'0.555').x,Math.sign(x)*-1.44);
    close(planMove(m,'-0.25').x,Math.sign(x)*-2.25);
    for(const bad of ['',NaN,Infinity,'abc','1e400']) assert.equal(planMove(m,bad),null);
  }
});
test('parallel picked planes move only along transformed normal and reject cross faces',()=>{
  const part = mesh({...box('a',0),rotation:[0.3,0.5,0.6],scale:[2,3,1]});
  part.updateWorldMatrix(true,false);
  const a = pickedPlane({object:part,point:new Vector3(),face:{normal:new Vector3(1,0,0)}});
  const b = {normal:a.normal.clone().negate(), point:a.normal.clone().multiplyScalar(-4)};
  const delta = planMove(measurePlanes(a,b),'0.75');
  close(delta.length(),4.75);
  close(measurePlanes(a,{...b,point:b.point.clone().add(delta)}).distance,0.75);
  assert.equal(measurePlanes(a,{...b,normal:new Vector3(0,1,0)}),null);
});
test('ignore unused vertices outside the active draw range',()=>{
  const m = new Mesh(new BoxGeometry(2,2,2));
  m.geometry.setDrawRange(0,6);
  close(worldBounds(m).min.x,1);
  m.geometry.setDrawRange(0,0);
  assert.equal(worldBounds(m),null);
});
test('multi-part alignment is atomic and undoable, including a filleted cut group, save/reload and STL',()=>{
  const group = {...box('b',5),type:'csg',parameters:{},children:[
    box('base',0),{...box('cut',0),booleanMode:'hole',scale:[0.2,3,0.4]},
  ]};
  const objects={a:box('a',0),b:group,c:box('c',8)};
  load(objects);
  const moves=['b','c'].map(id=>({id,delta:planMove(measureBounds(bounds(objects.a),bounds(objects[id]),0,'max','min'),'0.25')}));
  store().applyAlignment(moves);
  assert.equal(store().historyIndex,1);
  assert.deepEqual(store().objects.a,objects.a);
  const saved = decodeProject(encodeProject({...store(),view:DEFAULT_PROJECT_VIEW}));
  for(const id of ['b','c']) close(bounds(saved.objects[id]).min.x,1.25);
  const scene=new Scene();
  scene.add(mesh(saved.objects.b));
  const g=new STLLoader().parse(exportSceneStl(scene).buffer);
  close(new Box3().setFromBufferAttribute(g.attributes.position).min.x,1.25);
  store().undo(); assert.deepEqual(store().objects,objects);
  store().redo(); close(store().objects.c.position[0],2.25);
});
test('invalid and unchanged batches leave history intact',()=>{
  load({a:box('a',0),b:box('b',2)});
  store().applyAlignment([{id:'b',delta:new Vector3()}]);
  store().applyAlignment([{id:'b',delta:new Vector3(2,0,0)},{id:'a',delta:null}]);
  assert.equal(store().historyIndex,0);
  assert.equal(store().objects.b.position[0],2);
});

test('three clicks select three boxes and a stack centers on both without moving either base',()=>{
  const objects={a:box('a',-1), b:box('b',1), top:{...box('top',5),position:[5,3,8]}};
  load(objects);
  assert.deepEqual(store().uiState.selectedObjectIds,['a','b','top']);
  const plan=stack(objects);
  assert.deepEqual(plan.moves.map(m=>m.id),['top']);
  assert.ok(plan.contacts.every(c=>c.touches));
  store().applyAlignment(plan.moves);
  assert.deepEqual(store().objects.top.position,[0,-3,0]);
  assert.equal(stack(store().objects).moves.length,0);
  store().undo();
  assert.deepEqual(store().objects,objects);
});

test('all six directions work with unequal parts and arbitrary reference counts',()=>{
  const objects={a:box('a',-2),b:box('b',0),c:box('c',2),d:{...box('d',7),scale:[4,2,3]},e:box('e',8)};
  const g=geometry(objects);
  for(const axis of [0,1,2]) for (const sign of [-1,1]) {
    const plan=planPlacement(g,['a','b','c'],['d','e'],axis,sign,0.25,true,false);
    assert.equal(plan.moves.length,2);
    assert.deepEqual(plan.moves[0].delta,plan.moves[1].delta);
    const placed=g.boxes.get('d').clone().union(g.boxes.get('e')).translate(plan.moves[0].delta);
    const fixed=g.boxes.get('a').clone().union(g.boxes.get('c'));
    close(sign*(placed[sign>0?'min':'max'].getComponent(axis)-fixed[sign>0?'max':'min'].getComponent(axis)),0.25);
    for(const other of [0,1,2].filter(i=>i!==axis))
      close(placed.getCenter(new Vector3()).getComponent(other),fixed.getCenter(new Vector3()).getComponent(other));
    const flush=planPlacement(g,['b'],['d'],axis,sign,0,true,false);
    assert.ok(flush.contacts[0].touches);
  }
});

test('row mode spaces unequal parts in selection order and preserves perpendicular positions when requested',()=>{
  const objects={a:box('a',0),b:box('b',3),c:{...box('c',7),scale:[2,1,2]},d:{...box('d',8),position:[8,3,-1]}};
  load(objects);
  const plan=planPlacement(geometry(objects),['a'],['c','b','d'],0,-1,0.5,false,true);
  store().applyAlignment(plan.moves);
  assert.deepEqual(store().objects.c.position,[-3.5,-4,0]);
  assert.deepEqual(store().objects.b.position,[-7,-4,0]);
  assert.deepEqual(store().objects.d.position,[-9.5,3,-1]);
  store().undo();assert.deepEqual(store().objects,objects);
});

test('side placement then another direction uses the same operation with a larger fixed selection',()=>{
  const objects={a:box('a',0),b:box('b',5),top:box('top',7)};
  load(objects);
  const first=planPlacement(geometry(objects),['a'],['b'],0,1,0,true,false);
  store().applyAlignment(first.moves);
  assert.deepEqual(store().objects.b.position,[2,-4,0]);
  const next=stack(store().objects);
  assert.ok(next.contacts.every(c=>c.touches));
  store().applyAlignment(next.moves);
  assert.deepEqual(store().objects.top.position,[1,-3,0]);
});

test('stack reports short, separated and tilted supports instead of claiming contact',()=>{
  const objects={a:box('a',-1),b:box('b',1),top:box('top',4)};
  objects.b.position[1]-=0.25;
  const plan=stack(objects);
  close(plan.contacts[1].gap,0.25);
  assert.equal(plan.contacts[1].touches,false);
  objects.b=box('b',6);
  assert.ok(stack(objects).contacts.every(c=>!c.touches));
  objects.b=box('b',1);
  objects.top.rotation[0]=Math.PI/6;
  assert.ok(stack(objects).contacts.every(c=>!c.touches));
});
