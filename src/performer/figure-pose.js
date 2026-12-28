// These are calibration views, not clips. Both are sampled on the real
// skeleton. The open stance gives an unforeshortened height to the ruler.
import { DEG2RAD, axisRotation, multiplyVec3, solveFrame } from '../core/fk.js';
import { SIDES, add } from './rig.js';
import { neutral, solvePose } from './body.js';

function repose(rig,pose) {
  const fk=solveFrame(rig,pose.values);
  const points=Object.fromEntries(rig.joints.map(({name},i)=>[name,fk.positions[i]]));
  const tips=Object.fromEntries(Object.entries(rig.ends).map(([name,v])=>
    [name,add(points[name],multiplyVec3(fk.rotations[rig.nameToIndex.get(name)],v))]));
  return {...pose,...fk,points,tips,root:points.hips};
}

export function openStance(rig) {
  const c=neutral();
  for(const side of SIDES) c[side].arm=[0,-6,15,0,11,76,0,-3];
  const pose=solvePose(rig,c);
  pose.values[1]=rig.bindHeight;
  for(const side of SIDES) for(const limb of ['UpperLeg','LowerLeg','Foot']) {
    const name=side+limb;
    const start=rig.joints[rig.nameToIndex.get(name)].start;
    pose.values.set([0,0,0],start);
    pose.angles[name]=[0,0,0];
    if(limb==='Foot') pose.targets[side]=[rig.bind[name][0],.08,0];
  }
  return repose(rig,pose);
}

// Weight on the right leg. Roll the pelvis around the support, then
// compensate in the spine and both femurs so neither sole is dragged.
export function balanceStance(rig) {
  const c=neutral(),roll=-6;
  Object.assign(c,{shift:-.055,drop:.006,lean:-3,tilt:6,twist:-18,nod:5,turn:27,bank:-6,breath:.35});
  Object.assign(c.left,{step:[.105,0,.105],heading:24,arm:[0,-8,15,-4,20,74,-6,-3]});
  Object.assign(c.right,{step:[-.013,0,-.023],heading:-9,arm:rig.id==='xian'?[12,-10.3,48.7,-65.7,113.7,94.3,8,21.3]:
    [12,-10.4,43.8,-65.6,112.5,91.6,9.2,24.1],fingers:[.18,.06,.12,.17,.22,.25,.31]});
  const offsets={...rig.offsets};
  for(const side of SIDES) {
    const name=side+'UpperLeg';
    offsets[name]=multiplyVec3(axisRotation('Z',roll*DEG2RAD),offsets[name]);
  }
  const pose=solvePose({...rig,offsets},c);
  for(const [name,deg] of [['hips',roll],['spine',-roll],['leftUpperLeg',-roll],['rightUpperLeg',-roll]]) {
    const joint=rig.joints[rig.nameToIndex.get(name)];
    pose.values[joint.start+joint.channels.indexOf('Zrotation')]+=deg;
    pose.angles[name][2]+=deg;
  }
  return repose(rig,pose);
}
