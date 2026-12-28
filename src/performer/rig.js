import { selectLayers } from '../library/layers.js';
import { HUMANOID_SLOTS } from '../core/humanoid.js';
import { CHARACTER_BY_ID } from '../core/characters.js';
import { compileRig, solveFrame } from '../core/fk.js';

export const SIDES = ['left','right'];
export const DIGITS = ['Thumb','Index','Middle','Ring','Little'];
export const signOf = side => side === 'left' ? 1 : -1;
export const clamp = (v, a=0, b=1) => Math.max(a, Math.min(b,v));
export const add = (a,b) => a.map((x,i) => x+b[i]);
export const sub = (a,b) => a.map((x,i) => x-b[i]);
export const times = (a,k) => a.map(x => x*k);
export const mix = (a,b,t) => a+(b-a)*t;
export const smooth = t => clamp(t)**2*(3-2*clamp(t));

// Y up, +Z forward. Rest pose is arms down, palms back. All offsets in metres.
// End-joint scales change segment length. Preserve the v1 names and parent order.
export function createRig(id='heng', options='basic') {
  const layers=selectLayers(options);
  const character = CHARACTER_BY_ID.get(id);
  if (!character) throw new RangeError('Unknown character '+id);
  const scales = character.jointScale;
  const offsets = {
    hips:[0,0,0], spine:[0,.108,0], chest:[0,.14,0], upperChest:[0,.14,0],
    neck:[0,.088,0], upperNeck:[0,.039,0], head:[0,.041,0],
  };
  const extra = [], ends = {};
  for (const side of SIDES) {
    const s=signOf(side);
    for (const [name,offset] of Object.entries({
      Clavicle:[.042*s,.006,0], UpperArm:[.139*s,-.001,0], LowerArm:[0,-.282,0],
      Hand:[0,-.247,0], UpperLeg:[.094*s,-.035,0], LowerLeg:[0,-.422,0],
      Foot:[0,-.419,0], Toes:[0,-.054,.124],
    })) offsets[side+name]=times(offset,scales[side+name]??1);
    if (!layers.hands) continue;
    const fingerBase=[[-.035,-.027,-.009],[-.030,-.089,0],[-.010,-.093,0],[.010,-.088,0],[.029,-.079,0]];
    const lengths=[[.035,.030,.024],[.040,.024,.018],[.044,.027,.019],[.041,.025,.018],[.032,.019,.017]];
    DIGITS.forEach((digit,i)=>{
      let parent=side+'Hand';
      for (let j=0;j<3;j++) {
        const name=side+digit+(j+1);
        const [x,y,z]=fingerBase[i];
        offsets[name]=j===0?[s*x,y,z]:[0,-lengths[i][j-1],0];
        extra.push({name,parent});
        parent=name;
      }
      ends[parent]=[0,-lengths[i][2],0];
    });
  }
  const joints=[...HUMANOID_SLOTS,...extra].map(({name,parent})=>{
    const order=name.endsWith('Foot')?'XZY':'ZXY';
    const channels=Array.from(order,axis=>axis+'rotation');
    if (!parent) channels.unshift('Xposition','Yposition','Zposition');
    return {name,parent,rest:offsets[name],channels};
  });
  const rig=compileRig(joints);
  const rest=solveFrame(rig,new Float64Array(rig.frameStride));
  const bind=Object.fromEntries(joints.map(({name},i)=>[name,rest.positions[i]]));
  // Straight legs in the bind pose. Animated neutral keeps the knees soft.
  const bindHeight=.08-bind.leftFoot[1];
  const height=bindHeight-.012;
  return Object.assign(rig,{id,layers,character,offsets,ends,bind,bindHeight,height});
}
