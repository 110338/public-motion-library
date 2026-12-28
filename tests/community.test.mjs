import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {files,readCommunity} from '../scripts/community/read.mjs';
import {createRig} from '../src/performer/rig.js';
import {buildModel} from '../src/performer/model.js';
import {referencePose} from '../src/performer/reference.js';
import {distance3,multiplyVec3} from '../src/core/fk.js';
import {inspectPose} from '../src/performer/body.js';
import {deform} from '../viewer/stage.js';
import {installCommunity,pathAt} from '../src/library/community.js';
import {MOTIONS,sampleMotion} from '../src/library/compose.js';
import {bakeMotion,openMotion,externalDisplacement,fingerprints,splitMotion} from '../src/library/tracks.js';
import {exportGlb,exportReferenceGlb} from '../src/library/gltf.js';
import {createActionPlayer} from '../examples/community-events.js';

const {index,bytes}=files(),bank=readCommunity();
const people=['xian','che','studio','heng','xiu'];
const sha=b=>createHash('sha256').update(b).digest('hex');
function decode(data) {
  const b=Buffer.from(data.buffer,data.byteOffset,data.byteLength);
  assert.equal(b.readUInt32LE(0),0x46546c67);
  assert.equal(b.readUInt32LE(4),2);
  assert.equal(b.readUInt32LE(8),b.length);
  const end=20+b.readUInt32LE(12);
  const doc=JSON.parse(b.subarray(20,end));
  assert.equal(doc.buffers.length,1);
  assert.equal(doc.buffers[0].uri,undefined);
  for(const img of doc.images??[])assert.equal(img.uri,undefined);
  assert.equal(b.readUInt32LE(end+4),0x004e4942);
  assert.equal(end+8+b.readUInt32LE(end),b.length);
  const field=id=>{
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView];
    const n={MAT4:16,VEC3:3,VEC4:4,SCALAR:1}[a.type];
    const offset=end+8+v.byteOffset+(a.byteOffset??0);
    return i=>Array.from({length:n},(_,k)=>b.readFloatLE(offset+4*(i*n+k)));
  };
  return {doc,field};
}

test('complete provenance and routing for every original take, including variants',()=>{
  assert.deepEqual(index.sources,JSON.parse(fs.readFileSync(new URL('../community/sources.json',import.meta.url))));
  assert.equal(Object.keys(bank).length,171);
  assert.equal(Object.keys(MOTIONS).length,26);
  assert.equal(new Set(index.clips.map(c=>c.group)).size,16);
  const ids=[],decisions={};
  for(const [name,entry] of Object.entries(index.native)) {
    assert.equal(entry.file,'native/'+name+'.glb');
    const binary=fs.readFileSync(new URL('../community/'+entry.file,import.meta.url));
    const {doc}=decode(binary);
    assert.equal(sha(binary),entry.sha256);
    assert.equal(index.sources[entry.source].license,'CC0-1.0');
    assert.equal(doc.skins.length,name==='kinemiq'?3:1);
    for(const skin of doc.skins) {
      assert.deepEqual(skin.joints,doc.skins[0].joints);
      assert.equal(doc.accessors[skin.inverseBindMatrices].count,skin.joints.length);
    }
    assert.deepEqual(doc.animations.map(a=>a.name),entry.tracks.map(t=>t.name));
    for(const [i,take] of entry.tracks.entries()){
      const type=take.variant??take.nativeOnly??'kept';
      decisions[type]=(decisions[type]??0)+1;
      assert.equal(doc.animations[i].extras.sourceFile,take.file);
      assert.ok(doc.animations[i].channels.length);
      if(take.id){
        assert.ok(bank[take.id]);
        if(!take.variant)ids.push(take.id);
      }else assert.ok(take.nativeOnly);
    }
  }
  assert.deepEqual(decisions,{kept:171,'root-motion':10,large:22,retarget:25,static:9,scale:4,detached:5,calibration:3});
  assert.deepEqual(ids.sort(),Object.keys(bank).sort());
  const blocks=index.clips.map(({offset},i)=>sha(bytes.subarray(offset,index.clips[i+1]?.offset??bytes.length)));
  assert.equal(new Set(blocks).size,171);
});

test('bad catalog, truncated bytes and unlicensed sources cannot replace the active library',()=>{
  assert.throws(()=>installCommunity(index,bytes.subarray(0,bytes.length-1)),RangeError);
  for(const damage of [
    x=>x.order.reverse(),
    x=>x.clips[0].offset++,
    x=>x.clips[0].dynamic.push(77),
    x=>x.sources.quaternius.license='unknown',
    x=>x.clips.find(c=>c.floorMm).floorMm.studio.pop(),
    x=>x.clips.find(c=>c.corrections).corrections.xiu.frames++,
  ]) {
    const copy=structuredClone(index);
    damage(copy);
    assert.throws(()=>installCommunity(copy,bytes),RangeError);
  }
  assert.equal(Object.keys(bank).length,171);
  assert.throws(()=>sampleMotion(createRig(),'q-roll',Infinity));
});

test('every authored frame has finite positions, consistent bone lengths and valid shape weights',()=>{
  let count=0;
  for(const who of people){
    const rig=createRig(who,'full');
    for(const c of Object.values(bank)) {
      let first;
      for(let i=0;i<c.frames;i++) {
        const pose=sampleMotion(rig,c.id,i/30);
        const report=inspectPose(rig,pose);
        assert.ok(report.lengthError<1e-12,c.id);
        assert.ok(pose.values.every(Number.isFinite));
        assert.ok(Object.values(pose.shapes).every(x=>x>=0&&x<=1));
        if(!i)first=pose;
        if(i===c.frames-1&&c.loop)assert.deepEqual(pose.values,first.values);
        count++;
      }
    }
  }
  assert.equal(count,people.length*8825);
});

test('grounded takes stay above the floor, palms plant and layer toggles leave the body unchanged',()=>{
  for(const who of people){
    const rig=createRig(who,'full'),basic=createRig(who,'basic');
    const cases=[rig,basic].map(r=>{
      const mesh=buildModel(r),pos=new Float32Array(mesh.vertices.length),nor=new Float32Array(pos.length);
      return pose=>{
        deform(r,mesh,pose,pos,nor);
        let low=Infinity;
        for(let i=1;i<pos.length;i+=3)low=Math.min(low,pos[i]);
        return low;
      };
    });
    for(const c of Object.values(bank).filter(c=>c.floorMm)) {
      let first;
      for(let i=0;i<=2*(c.frames-1);i+=c.tags.includes('plant')?1:5) {
        const pose=sampleMotion(rig,c.id,i/60),plain=sampleMotion(basic,c.id,i/60);
        assert.deepEqual(pose.values.slice(0,basic.frameStride),plain.values);
        for(const [j,p] of [pose,plain].entries()){
          const min=cases[j](p);
          assert.ok(min>-.0001,who+' '+c.id+' contact '+min);
          if(c.tags.includes('plant'))assert.ok(min<.008);
        }
        if(!first)first=pose;
        if(c.id==='m-push-ups')for(const side of ['left','right']){
          const palm=pose.points[side+'Hand'];
          const long=pose.points[side+'Middle3'];
          assert.ok(Math.abs(palm[1]-long[1])<.005);
          assert.ok(palm[1]<.032);
          assert.ok(distance3(palm,first.points[side+'Hand'])<.002);
          assert.ok(distance3(pose.points[side+'Foot'],first.points[side+'Foot'])<.002);
        }
      }
    }
  }
});

test('signed paths survive JSON splitting, direction changes and repeated loops exactly once',()=>{
  const rig=createRig('studio','full');
  assert.equal(Object.values(bank).filter(c=>c.path).length,18);
  for(const c of Object.values(bank).filter(c=>c.path)) {
    const fixed=splitMotion(bakeMotion(rig,c.id,30,{},'in-place')).body;
    const moved=splitMotion(bakeMotion(rig,c.id,30,{},'travel')).body;
    for(const cycles of [0,.25,.8,1,2.5]) {
      const t=cycles*c.duration;
      const external=externalDisplacement(fixed,t);
      assert.deepEqual(external,pathAt(c.path,t/c.duration,c.loop));
      const within=c.loop?t%c.duration:Math.min(t,c.duration);
      const p=sampleMotion(rig,c.id,within,{},'travel'),q=sampleMotion(rig,c.id,within);
      externalDisplacement(moved,t).forEach((d,k)=>{
        assert.ok(Math.abs(p.root[k*2]+d-q.root[k*2]-external[k])<1e-6,c.id);
      });
    }
    assert.equal(fixed.source.sourceLicense,'CC0-1.0');
    assert.equal(fixed.source.clip,c.original);
  }
  assert.ok(bank['m-dodge-backward'].path.at(-1)[1]<-.8);
  assert.ok(bank['m-dodge-left'].path.at(-1)[0]>.6);
  assert.ok(bank['m-dodge-right'].path.at(-1)[0]<-.6);
});

test('metadata cannot create a new take, overlays are independent, and GLB explicitly resets each joint',async()=>{
  const rig=createRig('studio','full');
  const id='q-idle-talking-loop',overrides={rightFingers:'fist',face:'smile'};
  const data=bakeMotion(rig,id,60),same=structuredClone(data);
  delete same.layers.face.source;
  same.body.source.author='different';
  assert.deepEqual(await fingerprints(data),await fingerprints(same));
  const alt=bakeMotion(rig,id,60,overrides);
  assert.deepEqual(alt.body,data.body);
  assert.notDeepEqual(alt.layers.face.samples,data.layers.face.samples);
  assert.notDeepEqual(alt.layers.hands.samples,data.layers.hands.samples);
  const checks=openMotion(alt,'full');
  for(const i of [0,20,55]){
    const p=sampleMotion(rig,id,i/60,overrides);
    checks.frame(i).positions.forEach((v,j)=>assert.ok(distance3(p.positions[j],v)<.00001));
  }
  const ids=[id,'m-push-ups','q-roll','m-death-b','q-walk-loop','idle'];
  const {doc,field}=decode(exportGlb(rig,buildModel(rig),ids,60));
  for(const a of doc.animations){
    const tracks=a.channels.filter(c=>c.target.path==='rotation');
    assert.deepEqual(tracks.map(c=>c.target.node),doc.skins[0].joints);
    if(a.name==='idle')continue;
    assert.equal(a.extras.source.id,a.name);
    for(const {sampler} of tracks) {
      const {output}=a.samplers[sampler];
      const read=field(output);
      let prev;
      for(let i=0;i<doc.accessors[output].count;i++){
        const q=read(i);
        assert.ok(Math.abs(Math.hypot(...q)-1)<1e-6);
        if(prev)assert.ok(q.reduce((sum,v,j)=>sum+v*prev[j],0)>=-1e-7);
        prev=q;
      }
    }
  }
});

test('ten independent T-pose GLBs contain clean, correctly bound meshes and no preview helpers',()=>{
  for(const who of people)for(const level of ['basic','full']) {
    const rig=createRig(who,level),mesh=buildModel(rig),pose=referencePose(rig);
    const {doc,field}=decode(exportReferenceGlb(rig,mesh));
    assert.equal(doc.animations,undefined);
    assert.equal(doc.nodes.length,rig.joints.length+1);
    assert.equal(doc.extras.referencePose,'T');
    assert.equal(doc.skins[0].joints.length,level==='basic'?23:53);
    assert.equal(doc.meshes[0].weights?.length??0,level==='basic'?0:16);
    if(['studio','xian','che'].includes(who))assert.equal(doc.extras.characterSource.sourceLicense,'CC0-1.0');
    assert.ok(Math.abs(pose.points.leftHand[1]-pose.points.leftUpperArm[1])<1e-10);
    const reach=rig.bind.leftUpperArm[0]-rig.offsets.leftLowerArm[1]-rig.offsets.leftHand[1];
    assert.ok(reach>.68);
    assert.ok(Math.abs(pose.points.leftHand[0]-reach)<1e-10&&Math.abs(pose.points.rightHand[0]+reach)<1e-10);
    const inverse=field(doc.skins[0].inverseBindMatrices);
    for(const [i,p] of pose.positions.entries()) {
      const m=inverse(i),r=pose.rotations[i];
      const point=[0,1,2].map(k=>p[0]*m[k]+p[1]*m[4+k]+p[2]*m[8+k]+m[12+k]);
      assert.ok(Math.hypot(...point)<1e-6);
      const axis=multiplyVec3(r,[.2,.5,.3]);
      for(let k=0;k<3;k++)assert.ok(Math.abs(axis[0]*m[k]+axis[1]*m[4+k]+axis[2]*m[8+k]-[.2,.5,.3][k])<1e-6);
    }
    const coords=new Float32Array(mesh.vertices.length);
    deform(rig,mesh,pose,coords,new Float32Array(coords.length));
    const read=field(doc.meshes[0].primitives[0].attributes.POSITION);
    for(let i=0;i<coords.length;i+=3)assert.ok(distance3(coords.slice(i,i+3),read(i/3))<1e-6);
  }
});

test('community event chains transition, finish and tolerate dropped frames',()=>{
  const rig=createRig('studio','full'),p=createActionPlayer(rig);
  const a=p.sample(.2);
  assert.equal(p.trigger('sit',.2),true);
  assert.ok(distance3(p.sample(.2).points.head,a.points.head)<1e-8);
  assert.equal(p.sample(.24).motion.transition,true);
  assert.equal(p.sample(6).motion.id,'q-sitting-idle-loop');
  p.trigger('chat',6);p.trigger('chat',6.4);
  assert.ok(p.sample(6.5).motion.time>.49);
  p.trigger('stand',7);
  assert.equal(p.sample(13).motion.id,'q-idle-loop');
  p.trigger('bite',14);
  assert.equal(p.sample(25).motion.id,'m-fishing-reeling');
  assert.equal(p.trigger('unknown',26),false);
  assert.throws(()=>p.sample(1));
  assert.throws(()=>createActionPlayer(rig,{rest:['q-idle-loop','wave']}));
});
