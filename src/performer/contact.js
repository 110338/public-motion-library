// Footprint of the skin near the y=0 plane. No force, pressure, seat,
// prop or terrain data are assumed. Return patches in world metres so the
// full view and the plan view always depict the same points.
import { multiplyVec3 } from '../core/fk.js';
import { add, SIDES } from './rig.js';
import { HEEL, TOE } from './feet.js';

const cache=new WeakMap();
function labelsFor(rig,mesh) {
  if(cache.has(mesh))return cache.get(mesh);
  const names=[],labels=new Uint8Array(mesh.vertices.length/3);
  for(let i=0;i<labels.length;i++) {
    const j=mesh.joints[4*i+(mesh.weights[4*i+1]>.5?1:0)];
    const {name}=rig.joints[j];
    const side=name.startsWith('left')?'left':name.startsWith('right')?'right':'';
    const part=name.slice(side.length);
    let region=part;
    if(side) {
      if(part==='Foot'||part==='Toes')region=side+'Foot';
      else if(part==='Hand'||/\d$/.test(part))region=side+'Hand';
      else if(part.endsWith('Leg')){
        const d=mesh.vertices[3*i+1]-rig.bind[side+'LowerLeg'][1];
        region=d>.27?'pelvis':side+(Math.abs(d)<.12?'Knee':d>.12?'Thigh':'Leg');
      } else if(part.endsWith('Arm')){
        const d=mesh.vertices[3*i+1]-rig.bind[side+'LowerArm'][1];
        region=side+(d>.15?'Shoulder':d<-.118?'Forearm':'Elbow');
      } else region='trunk';
    } else if(['spine','hips'].includes(part))region='pelvis';
    else if(part!=='head')region='trunk';
    if(!names.includes(region))names.push(region);
    labels[i]=names.indexOf(region);
  }
  const index={labels,names};
  cache.set(mesh,index);
  return index;
}

function hull(points) {
  if(points.length<3)return points;
  points.sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
  const cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
  function half(list){
    const chain=[];
    for(const p of list) {
      while(chain.length>1&&cross(chain.at(-2),chain.at(-1),p)<=1e-10)chain.pop();
      chain.push(p);
    }
    chain.pop();
    return chain;
  }
  return [...half(points),...half(points.reverse())];
}

export function supportPatches(rig,mesh,xyz,pose,tags=[]) {
  if(tags.includes('water')||tags.includes('air'))return [];
  const {labels,names}=labelsFor(rig,mesh);
  const minimum=names.map(()=>Infinity),points=names.map(()=>[]);
  for(let i=0;i<labels.length;i++){
    const k=labels[i];
    minimum[k]=Math.min(minimum[k],xyz[3*i+1]);
  }
  // Require contact before expanding a patch to the nearby skin. The ~1 mm
  // floor fitting error on imported takes should not make planted palms flicker.
  const epsilon=tags.includes('plant')?.006:tags.includes('floor')?.004:tags.includes('community')?.002:.0001;
  const active=minimum.map(y=>y<=epsilon&&y>=-.025);
  if(!active.some(Boolean))return [];
  for(let i=0;i<labels.length;i++){
    const k=labels[i];
    if(active[k]&&xyz[3*i+1]<=minimum[k]+.010)
      points[k].push([xyz[3*i],0,xyz[3*i+2]]);
  }
  const result=[];
  for(let i=0;i<names.length;i++){
    if(!points[i].length)continue;
    const id=names[i];
    let region='contact';
    if(id.endsWith('Foot')) {
      const rotation=pose.rotations[rig.nameToIndex.get(id)];
      const slope=multiplyVec3(rotation,TOE)[1]-multiplyVec3(rotation,HEEL)[1];
      region=rotation[4]<-.4?'instep':Math.abs(rotation[3])>.76?'edge':
        Math.abs(slope)<.013?'sole':slope>0?'heel':'forefoot';
    }
    result.push({id,region,points:hull(points[i])});
  }
  return result;
}

export function ankleGuides(rig,pose) {
  return SIDES.map(side=>{
    const key=side+'Foot',rotation=pose.rotations[rig.nameToIndex.get(key)];
    return [HEEL,TOE].map(v=>{
      const q=add(pose.points[key],multiplyVec3(rotation,v));
      return [q[0],0,q[2]];
    });
  });
}
