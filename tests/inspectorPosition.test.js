import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectorPosition } from '../src/utils/inspectorPosition.js';

const anchor = {x:600,y:240};
const size = {width:278,height:210};
const place = (manual, point=anchor) => inspectorPosition(point,manual,size,1200,76,640);

test('starts beside the selection and can return to automatic placement',()=>{
  assert.equal(place(null).left,618);
  assert.equal(place(null,{x:1180,y:300}).left,884);
  assert.equal(place(null,{x:20,y:300}).left,38);
});
test('manual position survives changes of selection and stays inside all four edges',()=>{
  const manual = {left:72,top:100};
  assert.deepEqual(place(manual),place(manual,{x:1000,y:500}));
  assert.deepEqual(place({left:-100,top:-600}),{left:12,top:76,maxHeight:564});
  assert.deepEqual(place({left:1800,top:900}),{left:910,top:430,maxHeight:564});
});
test('resizing and taller fillet controls leave the handle accessible',()=>{
  const result=inspectorPosition(anchor,{left:910,top:425},{width:278,height:520},320,120,405);
  assert.deepEqual(result,{left:30,top:120,maxHeight:285});
});
