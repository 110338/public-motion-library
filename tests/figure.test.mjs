import test from 'node:test';
import assert from 'node:assert/strict';
import { readCommunity } from '../scripts/community/read.mjs';
import { createRig, add } from '../src/performer/rig.js';
import { buildModel } from '../src/performer/model.js';
import { distance3 } from '../src/core/fk.js';
import { balanceStance, openStance } from '../src/performer/figure-pose.js';
import { estimateBalance } from '../src/performer/balance.js';
import { supportPatches } from '../src/performer/contact.js';
import { inspectPose } from '../src/performer/body.js';
import { MOTIONS, sampleMotion } from '../src/library/compose.js';
import { exportFigureGlb } from '../src/library/gltf.js';
import { balanceTrail } from '../viewer/guides.js';
import { deform } from '../viewer/stage.js';

const bank=readCommunity(),mask={muscles:true,hands:true};
const figures=['xian','che'];
function probe(person,layer) {
  const rig=createRig(person,layer),mesh=buildModel(rig);
  const pos=new Float32Array(mesh.vertices.length),nor=pos.slice();
  function contacts(pose,tags=[]) {
    deform(rig,mesh,pose,pos,nor);
    const patches=supportPatches(rig,mesh,pos,pose,tags);
    for (const p of patches) {
      assert.ok(p.points.length>0);
      for (const [x,y,z] of p.points)assert.ok(Number.isFinite(x)&&y===0&&Number.isFinite(z));
    }
    return patches;
  }
  function take(id,t) {
    return contacts(sampleMotion(rig,id,t),bank[id]?['community',...bank[id].tags]:[]);
  }
  return {rig,mesh,pos,contacts,take};
}
const ids=list=>list.map(v=>v.id).sort();

test('the drawing figures stay close to eight heads, with a grounded open and contrapposto stance',()=>{
  for(const person of figures)for(const layer of ['basic',mask,'full']){
    const {rig,mesh,contacts}=probe(person,layer);
    const {height,head}=mesh.measure;
    assert.ok(height>1.66&&height<1.68&&height/head>7.9&&height/head<8.1);
    for (const make of [openStance,balanceStance]) {
      const pose=make(rig),diag=inspectPose(rig,pose);
      assert.equal(diag.limits.length,0);
      assert.ok(diag.lengthError<1e-12&&diag.ankleError<1e-9);
      assert.deepEqual(ids(contacts(pose)),['leftFoot','rightFoot']);
      const balance=estimateBalance(rig,pose);
      assert.ok(make===openStance?balance.distance<.002:balance.offset[0]<-.03);
    }
  }
});

test('the two figure exports keep the preview skin, root and correctives, without drawing helpers',()=>{
  for(const person of figures)for(const view of ['balance','measure']){
    const {rig,mesh,pos,contacts}=probe(person,mask);
    const pose=view==='measure'?openStance(rig):balanceStance(rig);
    contacts(pose);
    const data=Buffer.from(exportFigureGlb(rig,mesh,view));
    const end=20+data.readUInt32LE(12),doc=JSON.parse(data.subarray(20,end)),m=doc.meshes[0];
    assert.equal(doc.extras.referencePose,view);
    assert.equal(doc.extras.standingHeight,mesh.measure.height);
    assert.equal(doc.animations,undefined);
    assert.equal(doc.nodes.length,rig.joints.length+1);
    assert.equal(doc.meshes.length,1);
    assert.deepEqual(doc.nodes[0].translation,pose.root);
    assert.deepEqual(doc.extras.characterSource.parts,['hands']);
    const at=i=>end+8+doc.bufferViews[i].byteOffset;
    const prim=m.primitives[0],p=doc.accessors[prim.attributes.POSITION];
    const actual=Float32Array.from({length:3*p.count},(_,i)=>data.readFloatLE(at(p.bufferView)+4*i));
    for (const [j,{POSITION}] of prim.targets.entries()) {
      const s=doc.accessors[POSITION].sparse;
      for(let i=0;i<s.count;i++){
        const k=data.readUInt16LE(at(s.indices.bufferView)+2*i);
        for(let axis=0;axis<3;axis++)actual[3*k+axis]+=m.weights[j]*data.readFloatLE(at(s.values.bufferView)+4*(3*i+axis));
      }
    }
    assert.equal(actual.length,pos.length);
    let max=0;
    for(let i=0;i<actual.length;i++)max=Math.max(max,Math.abs(actual[i]-pos[i]));
    assert.ok(max<1e-6);
  }
});

test('segment-weighted balance shifts sides, follows world travel, responds to an arm, and ignores detail toggles',()=>{
  for(const person of [...figures,'studio','heng','xiu']){
    const rig=createRig(person,'full'),basic=createRig(person,'basic');
    const center=(r,id,t,mode)=>estimateBalance(r,sampleMotion(r,id,t,{},mode));
    const left=center(rig,'walk',.29),right=center(rig,'walk',.87);
    assert.ok(left.offset[0]>.02&&right.offset[0]<-.02);
    assert.ok(center(rig,'jump',.82).center[1]>center(rig,'jump',0).center[1]+.15);
    assert.deepEqual(left,center(basic,'walk',.29));
    const moving=center(rig,'walk',.29,'travel');
    assert.ok(distance3(add(left.center,[0,0,MOTIONS.walk.stride/4]),moving.center)<1e-10);
    assert.ok(Math.abs(moving.distance-left.distance)<1e-10);
    const pose=sampleMotion(rig,'walk',.29);
    pose.points.rightHand=add(pose.points.rightHand,[.1,0,0]);
    const delta=estimateBalance(rig,pose).center[0]-left.center[0];
    assert.ok(delta>.001&&delta<.002);
    assert.equal(left.projection[1],0);
    assert.equal(left.origin[1],0);
  }
});

test('the red history is deterministic across frame rates, reverse seeking, switching clips and live playback',()=>{
  const rig=createRig('xian',mask),trail=balanceTrail();
  const frame=(track,t,id='walk')=>track.clip(rig,id,'in-place',t,estimateBalance(rig,sampleMotion(rig,id,t)).center);
  for(let i=0;i<100;i++)frame(trail,i/60);
  for(const [t,id] of [[.77,'walk'],[.72,'run'],[.43,'run'],[0,'jump']]){
    const a=frame(trail,t,id);
    assert.ok(a.length<=21);
    assert.deepEqual(a,frame(balanceTrail(),t,id));
  }
  assert.deepEqual(trail.live(1,[1,2,3]),[[1,2,3]]);
  assert.deepEqual(trail.live(1.8,[4,5,6]),[[4,5,6]]);
  assert.deepEqual(trail.live(.1,[1,1,1]),[[1,1,1]]);
  trail.clear();
  assert.equal(frame(trail,0).length,1);
});

test('green shadows track individual heels, full soles and toe-off; the entire running or jump flight is clear',()=>{
  for(const person of [...figures,'studio','heng','xiu']){
    const {take,rig,contacts}=probe(person,mask);
    const regions=new Set(),feet=new Set();
    for(let i=0;i<60;i++){
      const steps=take('walk',MOTIONS.walk.duration*i/60);
      assert.ok(steps.length);
      for(const patch of steps)regions.add(patch.region);
      if(steps.length===1)feet.add(steps[0].id);
    }
    assert.deepEqual([...feet].sort(),['leftFoot','rightFoot']);
    assert.deepEqual([...regions].sort(),['forefoot','heel','sole']);
    for(const id of ['jump','jump-forward']){
      const {takeoff,land}=MOTIONS[id].flight;
      assert.equal(take(id,takeoff).length,2);
      assert.equal(take(id,land).length,2);
      for(let i=1;i<22;i++)assert.deepEqual(take(id,takeoff+(land-takeoff)*i/22),[]);
    }
    for(const phase of [.4,.9])assert.deepEqual(take('run',phase*MOTIONS.run.duration),[]);
    const pose=sampleMotion(rig,'idle',0);
    for(const tag of ['air','water'])assert.deepEqual(contacts(pose,[tag]),[]);
  }
});

test('palm, knee and seat contacts come from the posed surface on both drawing figures',()=>{
  for(const person of figures)for(const layer of ['basic',mask,'full']){
    const {take}=probe(person,layer);
    for(let i=0;i<=62;i++){
      assert.deepEqual(ids(take('m-push-ups',i/60)),['leftFoot','leftHand','rightFoot','rightHand']);
      const crawl=ids(take('m-crawling',i/60));
      assert.ok(crawl.some(k=>k.endsWith('Knee'))&&crawl.some(k=>k.endsWith('Hand')),person+' crawl '+i+' '+crawl);
    }
    for(let i=0;i<240;i+=5)assert.deepEqual(ids(take('m-sit-floor-idle',i/60)),
      ['leftFoot','leftHand','pelvis','rightFoot','rightHand']);
    for(let i=0;i<105;i+=3)assert.deepEqual(ids(take('m-sit-ups',i/60)),['leftFoot','pelvis','rightFoot']);
    const kneel=ids(take('q-fixing-kneeling',2.6));
    assert.ok(kneel.includes('leftFoot')&&kneel.includes('rightKnee'));
    for(const id of ['m-jump-idle','q-jump-loop','q-swim-idle-loop'])assert.deepEqual(take(id,.18),[]);
  }
});
