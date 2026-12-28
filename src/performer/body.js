import { ankleTarget, plant, solePoints, yawVector } from './feet.js';
import { solveFrame, multiplyVec3, distance3 } from '../core/fk.js';
import { SIDES, signOf, clamp, add, sub, times, mix } from './rig.js';
import { HANDS, articulateHand } from './hands.js';
import { expression } from './face.js';

// Animation design ranges for this rig, in degrees. These are not clinical limits.
export const LIMITS = {
  UpperArm:[[-132,47],[-82,82],[-120,120]], LowerArm:[[-149,0],[-90,90],[0,0]],
  Hand:[[-65,65],[-62,62],[-34,34]], UpperLeg:[[-112,42],[-65,65],[-38,38]],
  LowerLeg:[[0,143],[0,0],[0,0]], Foot:[[-54,51],[-22,22],[-32,32]],
  head:[[-30,35],[-44,44],[-24,24]],
};

export function neutral() {
  return {
    yaw:0, shift:0, drop:0, back:0, lean:0, tilt:0, twist:0, nod:0, turn:0, bank:0, breath:0,
    blink:0, brow:0, knit:0, smile:0, frown:0, jaw:0, look:0, lift:0,
    ...Object.fromEntries(SIDES.map(side=>[side,{
      // lift, flexion, abduction, humeral rotation, elbow, forearm roll, wrist bend, deviation
      arm:[0,-4,6,0,13,76,0,0], fingers:[...HANDS.relax], step:[0,0,0], heading:0, pitch:0,
    }])),
  };
}

export function blend(a,b,u) {
  if (typeof a==='number') return mix(a,b,u);
  if (Array.isArray(a)) return a.map((v,i)=>blend(v,b[i],u));
  return Object.fromEntries(Object.keys(a).map(k=>[k,blend(a[k],b[k],u)]));
}

// Rotate and translate both the root and the foot anchors, then solve IK.
// Keeping the same local space for the body and contacts avoids double travel.
export function placeControls(c,origin,heading=0) {
  const root=add(origin,yawVector([c.shift,0,-c.back],heading));
  const placed={...c,shift:root[0],back:-root[2],yaw:c.yaw+heading};
  for (const side of SIDES) {
    const foot=c[side];
    placed[side]={...foot,heading:foot.heading+heading,step:add(origin,yawVector(foot.step,heading))};
  }
  return placed;
}

export function solvePose(rig,c) {
  const values=new Float64Array(rig.frameStride), angles={}, limits=[], targets={};
  const shapes=rig.layers.face?expression(c):{};
  if (rig.layers.muscles) shapes.inhale=clamp(c.breath);
  function turn(name,x,y=0,z=0) {
    const joint=rig.joints[rig.nameToIndex.get(name)];
    const ranges=LIMITS[name.replace(/^(left|right)/,'')];
    const rotation=[x,y,z].map((value,i)=>{
      if (!Number.isFinite(value)) throw new Error('Non-finite angle at '+name);
      const actual=ranges?clamp(value,...ranges[i]):value;
      if (actual!==value) limits.push({name,axis:'XYZ'[i],value,actual});
      return actual;
    });
    angles[name]=rotation;
    joint.channels.forEach((channel,j)=>{
      if (channel.endsWith('rotation')) values[joint.start+j]=rotation['XYZ'.indexOf(channel[0])];
    });
  }
  const root=[c.shift,rig.height-c.drop,-c.back];
  for (const side of SIDES) {
    const offset=yawVector(rig.offsets[side+'UpperLeg'],c.yaw);
    const target=ankleTarget(rig,side,c[side]);
    targets[side]=target;
    // Only lower the pelvis if needed. A normal step must never lengthen a bone.
    const reach=-rig.offsets[side+'LowerLeg'][1]-rig.offsets[side+'Foot'][1]-.002;
    const dx=target[0]-offset[0]-root[0], dz=target[2]-root[2];
    const maxY=target[1]-offset[1]+Math.sqrt(Math.max(0,reach**2-dx**2-dz**2));
    root[1]=Math.min(root[1],maxY);
  }
  values.set(root);
  turn('hips',0,c.yaw);
  for (const [bone,w] of [['spine',.50],['chest',.32],['upperChest',.18]]) {
    turn(bone,c.lean*w-(bone==='chest'?c.breath*1.45:0),c.twist*w,c.tilt*w);
  }
  for (const [bone,w] of [['neck',.34],['upperNeck',.22],['head',.44]]) {
    turn(bone,c.nod*w,c.turn*w,c.bank*w);
  }
  for (const side of SIDES) {
    const s=signOf(side);
    const [lift,flex,out,twist,elbow,roll,bend,deviate]=c[side].arm;
    turn(side+'Clavicle',0, -s*clamp(flex/90)*9, s*(lift+c.breath*1.65));
    turn(side+'UpperArm',-flex,s*twist,s*(out-lift-c.breath*1.65));
    turn(side+'LowerArm',-elbow,s*roll*.68);
    turn(side+'Hand',bend,s*roll*.32,s*deviate);
    if (rig.layers.hands) articulateHand(side,c[side].fingers,turn);
    plant(rig,side,root,targets[side],c.yaw,c[side],turn);
    // Corrective volume from actual joint angles. No muscle force estimate.
    if (!rig.layers.muscles) continue;
    shapes[side+'Biceps']=clamp((-angles[side+'LowerArm'][0]-12)/110);
    shapes[side+'Quad']=clamp((angles[side+'LowerLeg'][0]-18)/80);
  }
  const fk=solveFrame(rig,values), points={}, tips={};
  rig.joints.forEach(({name},i)=>{
    points[name]=fk.positions[i];
    if (rig.ends[name]) tips[name]=add(points[name],multiplyVec3(fk.rotations[i],rig.ends[name]));
  });
  return {...fk,points,tips,root,values,shapes,angles,limits,targets};
}

export function inspectPose(rig,p) {
  let lengthError=0, ankleError=p.targets?0:null, floor=Infinity;
  const support=[],soles={};
  const center=add(times(p.root,.42),times(p.points.chest,.22));
  for (const [i,{name,parentIndex,rest}] of rig.joints.entries()) {
    if (parentIndex<0) continue;
    lengthError=Math.max(lengthError, Math.abs(distance3(p.positions[i],p.positions[parentIndex])-Math.hypot(...rest)));
    if (!p.points[name].every(Number.isFinite)) throw new Error('Invalid position '+name);
  }
  for (const side of SIDES) {
    const ankle=p.points[side+'Foot'];
    if (p.targets) ankleError=Math.max(ankleError,distance3(ankle,p.targets[side]));
    const contact=solePoints(rig,p,side);
    soles[side]=contact;
    floor=Math.min(floor,contact.height);
    if (contact.height<.00001) support.push(side);
    for (const [name,w] of [['LowerArm',.04],['Hand',.02],['LowerLeg',.12]]) {
      p.points[side+name].forEach((x,i)=>center[i]+=x*w);
    }
  }
  // Static balance hint only. A walking body can pass outside its support polygon.
  const inside=support.length===2 && ['0','2'].every((axis,i)=>{
    const x=support.map(side=>p.points[side+'Foot'][axis]);
    return center[axis]>=Math.min(...x)-[.058,.078][i] && center[axis]<=Math.max(...x)+[.058,.19][i];
  });
  return {lengthError,ankleError,floor,support,soles,center,inside,limits:p.limits};
}
