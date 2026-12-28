import { solveFrame, multiplyVec3 } from '../core/fk.js';
import { SIDES, signOf, add } from './rig.js';

// T-pose is a calibration fixture, never an extra action in the library.
// +Z faces the camera. Palms face the floor; thumbs point forwards.
export function referencePose(rig) {
  const values=new Float64Array(rig.frameStride),angles={};
  values[1]=rig.bindHeight;
  for (const {name} of rig.joints) angles[name]=[0,0,0];
  for(const side of SIDES) {
    const s=signOf(side);
    const turn=(name,z,x,y)=>{
      values.set([z,x,y],rig.joints[rig.nameToIndex.get(name)].start);
      angles[name]=[x,y,z];
    };
    turn(side+'UpperArm',90*s,0,0);
    turn(side+'LowerArm',0,0,90*s);
    if (rig.layers.hands) turn(side+'Thumb1',-s*31,24,-s*18);
  }
  const frame=solveFrame(rig,values);
  const points=Object.fromEntries(rig.joints.map(({name},i)=>[name,frame.positions[i]]));
  const tips=Object.fromEntries(Object.entries(rig.ends).map(([k,v])=>
    [k,add(points[k],multiplyVec3(frame.rotations[rig.nameToIndex.get(k)],v))]));
  return {...frame,points,tips,root:points.hips,values,angles,shapes:{},limits:[]};
}
