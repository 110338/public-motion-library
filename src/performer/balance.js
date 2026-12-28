// Approximate whole-body centre of mass, in metres. P. de Leva (1996),
// J Biomech 29, 1223–1230, table 4. doi:10.1016/0021-9290(95)00178-6
// Columns: mass % F/M, longitudinal fraction % F/M from the first endpoint.
// Upper/middle/lower trunk replace the whole trunk; never double-count it.
// Each left/right entry describes ONE limb. See docs/figure.md for landmarks.
import { multiplyVec3 } from '../core/fk.js';
import { add, mix, SIDES } from './rig.js';
import { HEEL, TOE } from './feet.js';

const sections=[
  [6.68,6.94,58.94,59.76],
  [15.45,15.96,20.77,29.99],
  [14.65,16.33,45.12,45.02],
  [12.47,11.17,49.20,61.15],
  [2.55,2.71,57.54,57.72],
  [1.38,1.62,45.59,45.74],
  [.56,.61,74.74,79.00],
  [14.78,14.16,36.12,40.95],
  [4.81,4.33,44.16,44.59],
  [1.29,1.37,40.14,44.15],
];

const tables=[0,.5,1].map(t=>sections.map(([f,m,u,v])=>[mix(f,m,t),mix(u,v,t)/100]));
const mid=(a,b)=>a.map((v,i)=>(v+b[i])*.5);
export function estimateBalance(rig,pose) {
  const p=pose.points;
  const figure=rig.id==='che'||rig.id==='xian';
  // The other characters use the average reference, independent of clothing.
  const table=tables[rig.id==='xian'?0:rig.id==='che'?2:1];
  const at=(name,v)=>add(p[name],multiplyVec3(pose.rotations[rig.nameToIndex.get(name)],v));
  const moment=[0,0,0];
  let total=0;
  function part(i,a,b) {
    const [weight,fraction]=table[i];
    for(let j=0;j<3;j++)moment[j]+=weight*mix(a[j],b[j],fraction);
    total+=weight;
  }
  part(0,at('head',[0,figure?.158:.201,.016]),at('head',[0,figure?-.02:.012,.018]));
  part(1,at('upperChest',[0,.012,0]),p.chest);
  part(2,p.chest,p.spine);
  part(3,p.spine,mid(p.leftUpperLeg,p.rightUpperLeg));
  for(const side of SIDES) {
    const hand=side+'Hand',foot=side+'Foot';
    part(4,p[side+'UpperArm'],p[side+'LowerArm']);
    part(5,p[side+'LowerArm'],p[hand]);
    // Use the same wrist→third metacarpal landmark with or without fingers.
    part(6,p[hand],at(hand,[side==='left'?-.01:.01,-.093,0]));
    part(7,p[side+'UpperLeg'],p[side+'LowerLeg']);
    part(8,p[side+'LowerLeg'],p[foot]);
    part(9,at(foot,[0,-.04,HEEL[2]]),at(foot,[0,-.04,TOE[2]]));
  }
  // Published rows are rounded. Normalising also preserves translation invariance.
  const center=moment.map(x=>x/total);
  const origin=mid(p.leftFoot,p.rightFoot);
  origin[1]=0;
  const projection=[center[0],0,center[2]];
  const offset=[center[0]-origin[0],center[2]-origin[2]];
  return {center,projection,origin,offset,distance:Math.hypot(...offset)};
}
