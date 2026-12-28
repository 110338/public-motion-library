import test from 'node:test';
import assert from 'node:assert/strict';
import { createRig } from '../src/performer/rig.js';
import { solvePose,inspectPose,neutral } from '../src/performer/body.js';
import { buildModel } from '../src/performer/model.js';
import { MOTIONS,sampleMotion,composeControls } from '../src/library/compose.js';
import { bakeMotion,splitMotion,joinMotion,openMotion,fingerprints } from '../src/library/tracks.js';
import { enrichMotion } from '../src/library/enrich.js';
import { classify } from '../src/library/intake.js';
import { exportGlb } from '../src/library/gltf.js';
import { createPlayer } from '../examples/events.js';
import { checkEntry } from '../scripts/catalog.mjs';
import { HUMANOID_SLOTS, REQUIRED_SLOTS } from '../src/core/humanoid.js';
import { distance3 } from '../src/core/fk.js';
import { deform } from '../viewer/stage.js';

const basic=createRig(),full=createRig('heng','full');
const wave=bakeMotion(full,'wave');
const one=splitMotion(wave);

test('each optional layer is independent, and a basic rig carries no unused fingers or morph targets',()=>{
  for(let mask=0;mask<8;mask++) {
    const flags={face:!!(mask&1),muscles:!!(mask&2),hands:!!(mask&4)};
    const rig=createRig('heng',flags), mesh=buildModel(rig);
    assert.deepEqual(rig.joints.slice(0,23).map(j=>j.name),HUMANOID_SLOTS.map(j=>j.name));
    assert.equal(rig.joints.length,flags.hands?53:23);
    assert.equal(Object.keys(mesh.deltas).length,11*flags.face+5*flags.muscles);
    assert.ok(mesh.joints.every((joint,i)=>joint<rig.joints.length&&(mesh.weights[i]>0||joint===0)));
    for(let i=0;i<mesh.weights.length;i+=4) assert.ok(Math.abs(mesh.weights[i]+mesh.weights[i+1]-1)<1e-6);
    const pose=sampleMotion(rig,'wave',1.16);
    const pos=new Float32Array(mesh.vertices.length),nor=new Float32Array(mesh.normals.length);
    deform(rig,mesh,pose,pos,nor);
    assert.ok(pos.every(Number.isFinite)&&nor.every(Number.isFinite));
    assert.ok(Math.abs(Math.min(...pos.filter((_,i)=>i%3===1)))<1e-6);
    assert.throws(()=>createRig('heng',{fingers:true}));
  }
});

test('all clips keep their exact body samples when extras are detached on both characters',()=>{
  for (const name of ['heng','xiu']) {
    const a=createRig(name),b=createRig(name,'full');
    for (const id of Object.keys(MOTIONS)) {
      const bundle=bakeMotion(b,id);
      assert.deepEqual(splitMotion(bundle).body,bakeMotion(a,id),name+' '+id);
      assert.deepEqual(joinMotion(splitMotion(bundle)),bundle);
      const simple=openMotion(bundle), detailed=openMotion(bundle,'full');
      const i=Math.floor(simple.body.frameCount*.55);
      assert.deepEqual(simple.frame(i).positions,detailed.frame(i).positions.slice(0,23));
    }
  }
});

test('a 17-joint v1 motion without any extras plays at both quality levels',()=>{
  const body=structuredClone(one.body);
  const names=new Set(REQUIRED_SLOTS), indices=[];
  const joints=body.skeleton.joints;
  body.skeleton.joints=joints.filter(j=>names.has(j.name));
  body.skeleton.jointCount=17;
  let offset=0;
  for (const j of joints) {
    if (names.has(j.name)) {
      while(j.parent&&!names.has(j.parent)) j.parent=joints.find(q=>q.name===j.parent).parent;
      j.channels.forEach((_,i)=>indices.push(offset+i));
    }
    offset+=j.channels.length;
  }
  body.samples=body.samples.map(row=>indices.map(i=>row[i]));
  assert.equal(openMotion(body).rig.joints.length,17);
  assert.deepEqual(openMotion(body).frame(5),openMotion(body,'full').frame(5));
});

test('a simple upload gains missing layers on its own clock without overwriting existing data',()=>{
  const plain=bakeMotion(basic,'squat',24);
  const faceOnly=enrichMotion(plain,'smile',{face:true});
  const layered=enrichMotion(faceOnly,'wave');
  const p=splitMotion(layered);
  assert.deepEqual(p.body,plain);
  assert.deepEqual(p.face,splitMotion(faceOnly).face);
  assert.equal(p.hands.samples.length,plain.frameCount);
  const f=openMotion(layered,'full').frame(Math.floor(plain.frameCount/2));
  assert.ok(f.shapes.leftQuad>.7 && f.shapes.rightBiceps<.12 && f.shapes.smile>.9);
  assert.deepEqual(enrichMotion(layered,'nod'),layered);
});

test('malformed or mismatched tracks, unsafe values, and world rules are rejected',()=>{
  for (const change of [
    x=>x.layers.face.samples.pop(), x=>x.layers.face.samples[0][0]=1.2, x=>x.layers.face.names[0]='invalid',
    x=>x.layers.hands.joints[0].parent='hips', x=>x.layers.hands.joints[1].channels.push('Xposition'),
    x=>x.layers.hands.samples[0][1]=Infinity, x=>x.body.samples[0][0]=NaN, x=>x.body.fps=-1,
    x=>x.body.skeleton.joints[1].parent='head',x=>x.layers.invalid={}, x=>x.worldRules={},
    x=>x.layers.muscles.names[0]='smile',
  ]) {
    const copy=structuredClone(wave);change(copy);
    assert.throws(()=>splitMotion(copy));
  }
});

test('a renamed file is a duplicate, a missing track can be added, and a new take is distinct',async()=>{
  const base={id:'plain',keys:await fingerprints(one.body)};
  const complete={id:'detailed',keys:await fingerprints(wave)};
  assert.equal((await classify({...one.body,title:'renamed'},[complete])).kind,'duplicate');
  const extra=await classify(wave,[base]);
  assert.equal(extra.kind,'extension');
  assert.deepEqual(extra.changes.sort(),['face','hands','muscles']);
  assert.equal((await classify(wave,[base,complete])).kind,'duplicate');
  assert.equal((await classify(bakeMotion(basic,'nod'),[complete])).kind,'new');
  assert.throws(()=>checkEntry({id:'wave',version:'1.0.0'},'wave','1.0.0'));
});

test('motions retain planted feet, fixed lengths and bounded joint angles across both proportions',()=>{
  for (const person of ['heng','xiu']) {
    const rig=createRig(person,'full');
    for(const [id,clip] of Object.entries(MOTIONS)){
      const count=Math.ceil(clip.duration*60);
      let previous, previousFoot={};
      for(let i=0;i<=count;i++){
        const t=clip.duration*i/count;
        const pose=sampleMotion(rig,id,t,{},'travel');
        const q=inspectPose(rig,pose);
        assert.ok(q.lengthError<1e-8&&q.ankleError<1e-8&&q.floor>=-1e-8,id);
        assert.ok(Math.abs(rig.height-composeControls(id,t).drop-pose.root[1])<1e-8,id+' reach');
        const inAir=id==='run'?(i/count%.5)>clip.stance+1e-10:
          clip.flight&&t>clip.flight.takeoff+1e-9&&t<clip.flight.land-1e-9;
        assert.equal(q.floor>1e-8,!!inAir,id+' flight '+t);
        assert.equal(q.limits.length,0,id);
        if(!clip.stride&&!clip.flight&&!clip.turnDegrees) assert.ok(q.inside,id);
        const contacts={};
        for (const side of ['left','right']) {
          for(const edge of ['heel','toe']) {
            const foot=q.soles[side][edge], key=side+edge;
            if (foot[1]>1e-8) continue;
            if(previousFoot[key]) assert.ok(distance3(foot,previousFoot[key])<1e-7,id+' '+key+' slip at '+t);
            contacts[key]=foot;
          }
        }
        previousFoot=contacts;
        if(previous) {
          const delta=Math.max(...pose.values.map((x,k)=>Math.abs(x-previous[k])));
          const cap=id==='run'||clip.flight?760:500;
          assert.ok(delta*count/clip.duration<cap,id+' speed');
        }
        previous=pose.values;
      }
      if(clip.loop) assert.deepEqual(sampleMotion(rig,id,0).values,sampleMotion(rig,id,clip.duration).values);
    }
  }
});

test('limits are enforced on the actual joints and muscle corrections follow flexion',()=>{
  const c=neutral(); c.right.arm[4]=193;
  const p=solvePose(full,c);
  assert.equal(p.limits[0].name,'rightLowerArm');
  assert.equal(p.angles.rightLowerArm[0],-149);
  assert.equal(p.shapes.rightBiceps,1);
  assert.ok(sampleMotion(full,'squat',1.3).shapes.leftQuad>.7);
});

test('composition changes only selected channels',()=>{
  const original=sampleMotion(full,'wave',1);
  const altered=sampleMotion(full,'wave',1,{face:'shake',rightFingers:'fist'});
  assert.deepEqual(original.positions.slice(0,23),altered.positions.slice(0,23));
  assert.notDeepEqual(original.tips.rightIndex3,altered.tips.rightIndex3);
  assert.ok(altered.shapes.frown>0);
  assert.deepEqual(composeControls('walk-wave',.51).left.step,composeControls('walk',.51).left.step);
  assert.throws(()=>sampleMotion(full,'wave',1,{hips:'squat'}));
});

test('an event can interrupt a fade continuously, unknown events are harmless and one-shots return to idle',()=>{
  const player=createPlayer(full);
  assert.equal(player.trigger('unknown',0),false);
  assert.equal(player.trigger('greet',.1),true);
  const p=player.sample(.23);
  player.trigger('agree',.23);
  assert.deepEqual(player.sample(.23).values,p.values);
  const finish=player.sample(.23+MOTIONS.nod.duration+.5);
  const idle=sampleMotion(full,'idle',.5);
  assert.ok(distance3(finish.root,idle.root)<1e-8);
  assert.throws(()=>player.sample(0));
});

test('GLB embeds one skin, valid accessors and synchronized channels for every clip',()=>{
  for (const rig of [basic,full]) {
    const bytes=exportGlb(rig,buildModel(rig));
    const view=new DataView(bytes.buffer);
    assert.equal(view.getUint32(0,true),0x46546c67);
    assert.equal(view.getUint32(8,true),bytes.length);
    const n=view.getUint32(12,true),doc=JSON.parse(new TextDecoder().decode(bytes.slice(20,20+n)));
    assert.equal(n+28+doc.buffers[0].byteLength,bytes.length);
    assert.equal(doc.skins[0].joints.length,rig.joints.length);
    const positions=doc.meshes[0].primitives[0].attributes.POSITION;
    assert.ok(Math.abs(doc.accessors[positions].min[1])<1e-6,'unanimated model rests on the floor');
    assert.deepEqual(doc.animations.map(a=>a.name),Object.keys(MOTIONS));
    const shapes=doc.meshes[0].weights?.length??0;
    for(const b of doc.bufferViews) assert.ok(b.byteOffset%4===0&&b.byteOffset+b.byteLength<=doc.buffers[0].byteLength);
    for(const a of doc.animations) {
      assert.equal(a.channels.some(c=>c.target.path==='weights'),rig.layers.face);
      for(const c of a.channels) {
        const s=a.samplers[c.sampler],input=doc.accessors[s.input],out=doc.accessors[s.output];
        assert.ok(Math.abs(input.max[0]-MOTIONS[a.name].duration)<1e-5);
        assert.equal(out.count,input.count*(c.target.path==='weights'?shapes:1));
      }
    }
  }
});
