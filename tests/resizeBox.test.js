import test from 'node:test';
import assert from 'node:assert/strict';
import { resizeBox, getEdgeRadii } from '../src/utils/boxFillet.js';
import { createBoxGeometry } from '../src/utils/geometryBuilder.js';
import { useStore } from '../src/store/useStore.js';
import { decodeProject, encodeProject, DEFAULT_PRESENTATION_SETTINGS, DEFAULT_PROJECT_VIEW } from '../src/utils/projectFile.js';

const box = {
  id:'box', type:'primitive', primitiveType:'box', name:'Box', booleanMode:'solid',
  position:[0,0,0], rotation:[0,0,0], scale:[1,1,1],
  parameters:{width:2,height:2,depth:2,filletRadius:0.25,advancedFillet:false,edgeRadii:{}},
};
const project={objects:{box}, view:DEFAULT_PROJECT_VIEW,presentationSettings:DEFAULT_PRESENTATION_SETTINGS};
const store=useStore.getState;

test('size and gizmo scales rebuild a rounded box with one undo and a stable file round trip',()=>{
  store().loadProject(project);
  store().updateObjectTransform('box',{scale:[2,1,1.25]});
  const next=store().objects.box;
  assert.deepEqual(next.scale,[1,1,1]);
  assert.deepEqual(next.parameters,{...box.parameters,width:4,depth:2.5});
  assert.deepEqual(getEdgeRadii(next.parameters),getEdgeRadii(box.parameters));
  const geom=createBoxGeometry(next.parameters);
  geom.computeBoundingBox();
  assert.deepEqual(geom.boundingBox.max.toArray(),[2,1,1.25]);
  const saved=decodeProject(encodeProject({...project,objects:store().objects}));
  assert.deepEqual(saved.objects.box.parameters,next.parameters);
  store().undo(); assert.deepEqual(store().objects.box,box);
  store().redo(); assert.deepEqual(store().objects.box,next);
});
test('legacy mirrored size and per-edge settings survive, including a sign flip',()=>{
  const old={...box,scale:[-2,0.5,1],parameters:{...box.parameters,advancedFillet:true,edgeRadii:{topFront:0.21,topRight:0.12}}};
  const resized=resizeBox(old,[3,0.5,1]);
  assert.deepEqual(resized.scale,[2,0.5,1]);
  assert.equal(resized.parameters.width,3);
  assert.deepEqual(getEdgeRadii(resized.parameters),getEdgeRadii(old.parameters));
});
test('small dimensions temporarily limit fillets and restore them on enlargement',()=>{
  const small=resizeBox(box,[0.1,1,1]);
  assert.equal(getEdgeRadii(small.parameters).topFront,0.09);
  const large=resizeBox({...box,...small},[10,1,1]);
  assert.equal(getEdgeRadii(large.parameters).topFront,0.25);
  const tiny=resizeBox({...box,scale:[3,1,1]},[0.005,1,1]);
  assert.equal(tiny.parameters.width*tiny.scale[0],0.01);
  encodeProject({...project,objects:{box:{...box,...tiny}}});
});
test('no parameter rewrite on group, non-box, sheared or unchanged transforms',()=>{
  for(const obj of [{type:'csg'},{primitiveType:'cone'},{...box,geometryTransform:[[1,0,0],[0.2,1,0],[0,0,1]]}])
    assert.equal(resizeBox(obj,[3,1,1]),null);
  assert.equal(resizeBox(box,[1,1,1]),null);
});
