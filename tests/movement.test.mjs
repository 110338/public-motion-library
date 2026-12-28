import test from 'node:test';
import assert from 'node:assert/strict';
import { createRig, SIDES, add, sub } from '../src/performer/rig.js';
import { inspectPose } from '../src/performer/body.js';
import { motionMarkers, travelAt, LOCOMOTION } from '../src/performer/locomotion.js';
import { MOTIONS, markersBetween, movementInfo, sampleMotion } from '../src/library/compose.js';
import { bakeMotion, splitMotion, openMotion, externalTravel } from '../src/library/tracks.js';
import { createPlayer, CUES } from '../examples/events.js';
import { classify } from '../src/library/intake.js';
import { catalog } from '../scripts/catalog.mjs';

const rig=createRig('heng','full');
function near(value,target,eps=1e-7) {
  assert.ok(Math.abs(value-target)<eps,value+' vs '+target);
}
function samePoint(p,q,eps) {
  near(Math.hypot(...sub(p,q)),0,eps);
}

test('the old walk retains its pace, the faster run has two distinct flights and both loop across a world seam',()=>{
  for (const [id,seconds,distance] of [['walk',1.16,1.02],['walk-wave',2.32,2.04],['run',.72,1.90]]) {
    const spec=MOTIONS[id];
    assert.equal(spec.duration,seconds);
    const markers=motionMarkers(spec);
    assert.equal(markers.length,id==='walk-wave'?8:4);
    assert.equal(markers[0].side,'left');
    assert.deepEqual(markers.filter(m=>m.type==='contact').slice(0,2).map(m=>m.side),SIDES);
    near(travelAt(spec,seconds*3),distance*3);
    const first=sampleMotion(rig,id,0),last=sampleMotion(rig,id,seconds,{},'travel');
    for(const [i,p] of first.positions.entries()) samePoint(add(p,[0,0,distance]),last.positions[i]);
    const run=id==='run';
    for(const fraction of [.40,.90]) {
      const pose=sampleMotion(rig,id,seconds*fraction);
      assert.equal(inspectPose(rig,pose).support.length===0,run);
    }
    for(const mark of markers) {
      const p=sampleMotion(rig,id,mark.at);
      near(inspectPose(rig,p).soles[mark.side].height,0,1e-6);
    }
  }
});

test('jumps have a continuous ballistic flight, a stationary launch sole and a stationary landing sole',()=>{
  for(const id of ['jump','jump-forward']) {
    const clip=MOTIONS[id],distance=id==='jump'?0:.84;
    const at=t=>sampleMotion(rig,id,t,{},'travel');
    const h=t=>at(t).root[1];
    const {takeoff,land}=clip.flight,apex=(takeoff+land)/2;
    near(h(takeoff),h(land));
    near(h(apex)-h(takeoff),.237402);
    for(const t of [.65,.73,apex,.91,.98]) {
      near((h(t-.01)+h(t+.01)-2*h(t))/.0001,-9.81,1e-6);
      assert.equal(inspectPose(rig,at(t)).support.length,0);
    }
    for(const t of [takeoff,land]) {
      const dt=1e-6;
      near((h(t)-h(t-dt))/dt,(h(t+dt)-h(t))/dt,.0001);
      for (const side of SIDES) near(inspectPose(rig,at(t)).soles[side].height,0);
    }
    near(at(clip.duration).root[2],distance);
    near(travelAt(clip,apex),distance/2);
    near(travelAt(clip,100),distance);
    near(at(clip.duration).root[1],rig.height);
  }
});

test('pivots move one foot at a time, lead with the eyes and finish facing the new direction',()=>{
  for(const [id,spec] of Object.entries(LOCOMOTION)) if(spec.turnDegrees) {
    const direction=Math.sign(spec.turnDegrees);
    const start=sampleMotion(rig,id,.08),end=sampleMotion(rig,id,spec.duration);
    assert.ok(start.angles.head[1]*direction>0);
    assert.equal(start.angles.hips[1],0);
    near(end.angles.hips[1],spec.turnDegrees);
    const markers=motionMarkers(spec);
    assert.equal(markers.filter(m=>m.type==='contact').length,Math.abs(spec.turnDegrees)/45);
    assert.equal(markers[0].side,direction===1?'left':'right');
    for(let i=0;i<markers.length-1;i+=2) {
      const t=(markers[i].at+markers[i+1].at)*.5;
      const state=inspectPose(rig,sampleMotion(rig,id,t));
      assert.equal(state.support.length,1);
      assert.notEqual(state.support[0],markers[i].side);
    }
    for(const foot of SIDES) {
      const {heel,toe}=inspectPose(rig,end).soles[foot];
      const a=spec.turnDegrees*Math.PI/180;
      samePoint(sub(toe,heel),[.26*Math.sin(a),0,.26*Math.cos(a)]);
    }
  }
});

test('markers are emitted once per event across dropped frames and wraparounds',()=>{
  assert.deepEqual(markersBetween('walk',-1,0),[{type:'contact',side:'left',at:0}]);
  const all=markersBetween('run',-1,2.16);
  assert.equal(all.length,13);
  assert.deepEqual([[-1,.72],[.72,1.44],[1.44,2.16]].flatMap(args=>markersBetween('run',...args)),all);
  assert.deepEqual(markersBetween('jump',.5,12).map(m=>m.type),['takeoff','apex','land','absorb']);
  assert.deepEqual(markersBetween('turn-left-90',1.24,1.8),[]);
  assert.throws(()=>markersBetween('walk',1,-1));
  assert.throws(()=>markersBetween('walk',0,Infinity));
  assert.throws(()=>markersBetween('run',Number.MAX_VALUE,Number.MAX_VALUE));
  assert.throws(()=>markersBetween('unknown',0,1));
  assert.throws(()=>sampleMotion(rig,'walk',1,{},'both'));
});

test('JSON clocks preserve the last turn and carry travel only once',()=>{
  for(const id of Object.keys(LOCOMOTION)) for(const mode of ['in-place','travel']) {
    const spec=MOTIONS[id];
    const data=bakeMotion(rig,id,60,{},mode);
    const {body}=splitMotion(data),play=openMotion(data);
    const n=body.frameCount-1;
    near(body.fps*body.durationSec,n+Number(!!spec.loop));
    assert.equal(!!body.lastFrameAtEnd,!spec.loop);
    assert.deepEqual(body.movement,movementInfo(spec,mode));
    assert.equal(!!body.cycle,!!spec.stride&&mode==='in-place');
    for(const i of [0,Math.round(n/2),n]) {
      const p=sampleMotion(rig,id,i/body.fps,{},mode);
      play.frame(i).positions.forEach((v,j)=>samePoint(v,p.positions[j],.00001));
    }
  }
  for(const edit of [b=>b.movement.mode='bad',b=>b.movement.flight.land=4,b=>b.lastFrameAtEnd=false,
    b=>b.movement.markers.reverse(),b=>b.movement.markers[0].at=NaN,b=>b.movement.distanceMeters=-1]) {
    const body=bakeMotion(createRig(),'jump-forward');
    edit(body);
    assert.throws(()=>splitMotion(body));
  }
});

test('a standalone JSON consumer can keep the same world path without applying travel twice',()=>{
  for (const id of ['walk','walk-wave','run','jump-forward','jump','turn-left-90']) {
    const spec=MOTIONS[id];
    for(const mode of ['in-place','travel']) {
      const body=bakeMotion(createRig(),id,60,{},mode);
      for(const phase of [.1,.39,.7,1,1.9,3.49]) {
        const t=phase*spec.duration;
        const local=spec.loop?(phase%1)*spec.duration:t;
        const frame=sampleMotion(rig,id,local,{},mode),world=sampleMotion(rig,id,t,{},'travel');
        samePoint(add(frame.root,[0,0,externalTravel(body,t)]),world.root);
      }
      assert.throws(()=>externalTravel(body,-1));
    }
  }
});

test('events keep a pending turn through a jump, then travel along the new heading even on a dropped frame',()=>{
  for (const mode of ['in-place','travel']) for(const [event,x,z,yaw] of [
    ['turnLeft',1,0,90],['turnRight',-1,0,-90],['turnBack',0,-1,180],['turnBackRight',0,-1,-180],
  ]) {
    const player=createPlayer(rig,CUES,.22,mode);
    player.trigger('jumpForward',0);
    player.trigger('greet',.7);
    player.trigger(event,.82);
    assert.equal(player.sample(.94).motion.id,'jump-forward');
    const end=1.6+MOTIONS[CUES[event]].duration;
    const done=player.sample(end+.08);
    near(done.motion.facingDegrees,yaw);
    samePoint(done.motion.position,[0,0,.84]);
    player.trigger('walk',end+.08);
    const a=player.sample(end+.8),b=player.sample(end+.8+1.16);
    samePoint(sub(b.motion.position,a.motion.position),[x*1.02,0,z*1.02]);
    samePoint(sub(b.root,a.root),mode==='travel'?[x*1.02,0,z*1.02]:[0,0,0]);
  }
});

test('starting, braking and changing gait at different phases keep the loaded sole fixed in world space',()=>{
  for (const body of ['heng','xiu']) for(const [from,to] of [
    ['rest','walk'],['walk','run'],['run','walk'],['run','rest'],['walk','turnRight'],['walk','pass'],
  ]) {
    const r=createRig(body);
    for (let phase=0;phase<12;phase++) {
      const player=createPlayer(r,CUES,.22,'travel');
      player.trigger(from,0);
      const t=.6+phase/12*MOTIONS[CUES[from]].duration;
      let previous=player.sample(t),a=inspectPose(r,previous);
      player.trigger(to,t);
      for(let i=0;i<=60;i++) {
        const pose=player.sample(t+i/75),b=inspectPose(r,pose);
        assert.equal(pose.limits.length,0);
        assert.ok(b.ankleError<1e-7&&b.floor>=-1e-8);
        for(const side of SIDES) for(const edge of ['heel','toe']) {
          const u=a.soles[side][edge],v=b.soles[side][edge];
          if (u[1]<1e-8&&v[1]<1e-8) samePoint(u,v,1e-6);
        }
        const delta=Math.max(...pose.values.map((n,j)=>Math.abs(n-previous.values[j])));
        assert.ok(delta<(i?800/75:1e-6),from+' to '+to+' at '+i+' = '+delta);
        a=b;previous=pose;
      }
      assert.equal(previous.motion.id,CUES[to]);
    }
  }
});

test('the catalog recognizes both sampling rates and both travel modes without multiplying its entries',async()=>{
  const list=await catalog();
  assert.equal(list.filter(e=>e.id.startsWith('heng/')).length,Object.keys(MOTIONS).length);
  for (const fps of [30,60]) for (const mode of ['travel','in-place']) {
    const motion=bakeMotion(rig,'run',fps,{},mode);
    assert.equal((await classify(motion,list)).kind,'duplicate');
    assert.equal((await classify(motion.body,list)).match,'heng/run');
    const changed=bakeMotion(rig,'run',fps,{face:'smile'},mode);
    assert.equal((await classify(changed,list)).kind,'extension');
  }
});
