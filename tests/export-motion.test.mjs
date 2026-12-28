import test from 'node:test';
import assert from 'node:assert/strict';
import { createRig, add, sub, times, SIDES } from '../src/performer/rig.js';
import { inspectPose } from '../src/performer/body.js';
import { buildModel } from '../src/performer/model.js';
import { LOCOMOTION, travelAt } from '../src/performer/locomotion.js';
import { MOTIONS, sampleMotion, movementInfo } from '../src/library/compose.js';
import { exportGlb } from '../src/library/gltf.js';

// Decode the shipped bytes independently of the animation solver. Follow
// glTF's quaternion interpolation and the skin's inverse bind matrices.
function product([x,y,z,w],[a,b,c,d]) {
  return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c];
}
function rotate(q,v) {
  const [x,y,z,w]=q;
  return product(product(q,[...v,0]),[-x,-y,-z,w]).slice(0,3);
}
function normalize(q) {
  return times(q,1/Math.hypot(...q));
}
function evaluate(a,b,t) {
  if (a.length===3) return add(a,times(sub(b,a),t));
  let dot=a.reduce((sum,x,i)=>sum+x*b[i],0);
  if (dot<0) {dot=-dot;b=times(b,-1);}
  if (dot>.9995) return normalize(add(a,times(sub(b,a),t)));
  const angle=Math.acos(dot);
  return times(add(times(a,Math.sin((1-t)*angle)),times(b,Math.sin(t*angle))),1/Math.sin(angle));
}
function load(bytes) {
  const length=new DataView(bytes.buffer).getUint32(12,true);
  const doc=JSON.parse(new TextDecoder().decode(bytes.slice(20,20+length)));
  function data(id) {
    const acc=doc.accessors[id],buffer=doc.bufferViews[acc.bufferView];
    const size={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[acc.type];
    const Type={5126:Float32Array,5123:Uint16Array,5121:Uint8Array}[acc.componentType];
    const values=new Type(bytes.buffer,28+length+buffer.byteOffset,size*acc.count);
    return i=>Array.from(values.subarray(i*size,(i+1)*size));
  }
  const parent=[];
  doc.nodes.forEach((n,i)=>n.children?.forEach(c=>{parent[c]=i;}));
  const attributes=doc.meshes[0].primitives[0].attributes;
  const vertices=data(attributes.POSITION),joints=data(attributes.JOINTS_0),weights=data(attributes.WEIGHTS_0);
  const inverse=data(doc.skins[0].inverseBindMatrices);
  const boots=SIDES.map(side=>{
    const node=doc.nodes.findIndex(n=>n.name===side+'Foot'),local=[];
    for(let i=0;i<doc.accessors[attributes.POSITION].count;i++) {
      if(joints(i)[0]!==node||weights(i)[0]!==1||vertices(i)[1]>1e-6) continue;
      local.push(add(vertices(i),inverse(node).slice(12,15)));
    }
    assert.ok(local.length>=24);
    const bottom=Math.min(...local.map(v=>v[1]));
    const sorted=local.filter(v=>v[1]<bottom+1e-6).sort((a,b)=>a[2]-b[2]);
    assert.ok(sorted.length>=24);
    return {node,side,heel:sorted[0],toe:sorted.at(-1),local};
  });
  function decode(animation) {
    const tracks={};
    for (const c of animation.channels) {
      const s=animation.samplers[c.sampler];
      assert.equal(s.interpolation,'LINEAR');
      tracks[c.target.node+c.target.path]=data(s.output);
    }
    const {input}=animation.samplers[0],clock=data(input);
    const stamps=Array.from({length:doc.accessors[input].count},(_,i)=>clock(i)[0]);
    const sample=(i,u)=>{
      const poses={};
      const track=(k,fallback)=>tracks[k]?evaluate(tracks[k](i),tracks[k](i+1),u):fallback;
      function world(n) {
        if(poses[n]) return poses[n];
        const p=track(n+'translation',doc.nodes[n].translation);
        const q=track(n+'rotation',[0,0,0,1]);
        if(parent[n]==null) return poses[n]={p,q};
        const a=world(parent[n]);
        return poses[n]={p:add(a.p,rotate(a.q,p)),q:product(a.q,q)};
      }
      return boots.map(({node,side,heel,toe,local})=>{
        const {p,q}=world(node);
        return {side,heel:add(p,rotate(q,heel)),toe:add(p,rotate(q,toe)),
          floor:p[1]+Math.min(...local.map(v=>rotate(q,v)[1]))};
      });
    };
    return {stamps,sample};
  }
  return {doc,decode};
}

for(const person of ['heng','xiu','studio','xian','che']) for(const mode of ['in-place','travel']) {
  test(person+' '+mode+' GLB preserves contacts, jump trajectory and turns between keys',t=>{
    const rig=createRig(person,person==='heng'?'full':'basic');
    const ids=[...Object.keys(LOCOMOTION),'walk-wave'];
    const {doc,decode}=load(exportGlb(rig,buildModel(rig),ids,60,{},mode));
    let error=0,drift=0,below=0,location;
    for(const animation of doc.animations) {
      const {name:id}=animation,spec=MOTIONS[id];
      const {stamps,sample}=decode(animation);
      const movement=movementInfo(spec,mode);
      assert.deepEqual(animation.extras.movement,movement);
      for(const marker of movement.markers) assert.ok(stamps.some(x=>Math.abs(x-marker.at)<1e-6));
      for(let i=0;i<stamps.length-1;i++) {
        assert.ok(stamps[i]<stamps[i+1]);
        for(const u of [0,.25,.5,.75,...(i===stamps.length-2?[1]:[])]) {
          const seconds=stamps[i]+(stamps[i+1]-stamps[i])*u;
          const external=mode==='travel'?0:travelAt(spec,seconds);
          const target=inspectPose(rig,sampleMotion(rig,id,seconds,{},'travel')).soles;
          const shoes=sample(i,u);
          for (const foot of shoes) for(const edge of ['heel','toe']) {
            const goal=target[foot.side][edge],actual=add(foot[edge],[0,0,external]);
            const distance=Math.hypot(...sub(actual,goal));
            below=Math.max(below,-foot.floor);
            if (goal[1]<1e-7) drift=Math.max(drift,distance);
            if (distance>error) {error=distance;location=id+' @ '+seconds.toFixed(4);}
            if (u===0||u===1) assert.ok(distance<.00001,id+' key at '+seconds+' = '+distance);
          }
        }
      }
    }
    const mm=x=>(x*1000).toFixed(3);
    t.diagnostic('max error '+mm(error)+' mm ('+location+'), support '+mm(drift)+' mm, below floor '+mm(below)+' mm');
    assert.ok(error<.00125&&drift<.00035&&below<.0003);
  });
}
