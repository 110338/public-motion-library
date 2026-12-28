import { DEG2RAD, multiplyVec3, solveFrame } from '../core/fk.js';
import { add, clamp, createRig, DIGITS, mix, SIDES, signOf } from '../performer/rig.js';
import { CLIPS, sampleControls } from '../performer/clips.js';
import { articulateHand, HANDS } from '../performer/hands.js';
import { blink, expression } from '../performer/face.js';
import { solePoints } from '../performer/feet.js';

// Opt in at the entry point. Importing the basic player never loads asset bytes.
export const COMMUNITY=Object.create(null);

function check(ok) {
  if(!ok) throw new RangeError('Invalid motion.community/1 data');
}

export function installCommunity(index,bytes) {
  check(index?.format==='motion.community/1'&&index.fps===30&&bytes instanceof Uint8Array);
  const rig=createRig('heng','full');
  check(rig.joints.length===index.order?.length&&rig.joints.every((j,i)=>index.order[i]===j.name));
  const bank=Object.create(null), data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let end=0;
  function block({offset,frames,dynamic,joints}) {
    check(offset===end&&[23,53].includes(joints)&&Number.isInteger(frames)&&frames>=2);
    check(Array.isArray(dynamic)&&dynamic.every((i,n)=>Number.isInteger(i)&&i>=0&&i<joints&&(!n||i>dynamic[n-1])));
    const stride=10+8*dynamic.length, base=offset+8*(joints-dynamic.length);
    end=base+stride*frames;
    check(end<=bytes.byteLength);
    let moving=base+10, fixed=offset;
    const tracks=Array.from({length:joints},(_,i)=>{
      if (dynamic.includes(i)) {moving+=8;return [moving-8,stride];}
      fixed+=8;return [fixed-8,0];
    });
    return {base,stride,tracks,data};
  }
  for (const entry of index.clips) {
    const {id,frames}=entry;
    check(/^[qkml]-[a-z0-9-]+$/.test(id)&&!bank[id]&&typeof entry.loop==='boolean');
    const curves=block(entry), {base,stride}=curves;
    const alternate=Object.create(null);
    for(const [who,other] of Object.entries(entry.corrections??{})) {
      check(other.frames===frames&&other.joints===entry.joints);
      alternate[who]=block(other);
    }
    for(const heights of Object.values(entry.floorMm??{})) {
      check(heights.length===(frames-1)*2+1&&heights.every(h=>Number.isInteger(h)&&Math.abs(h)<4000));
    }
    const origin=index.native[entry.rig];
    const source=index.sources[origin.source];
    check(source.license==='CC0-1.0'&&origin.tracks.some(c=>c.id===id&&c.name===entry.original&&!c.variant));
    const travel=entry.travel?Array.from({length:frames},(_,i)=>[
      data.getInt16(base+i*stride+6,true)/4096,data.getInt16(base+i*stride+8,true)/4096,
    ]):null;
    const clip={...entry,community:true,source,duration:(frames-1)/index.fps,path:travel};
    // Keep the binary backing store out of JSON metadata.
    Object.defineProperty(clip,'curves',{value:{...curves,alternate}});
    bank[id]=clip;
  }
  check(end===bytes.byteLength&&Object.keys(bank).length>0);
  for(const key of Object.keys(COMMUNITY)) delete COMMUNITY[key];
  Object.assign(COMMUNITY,bank);
  return COMMUNITY;
}

export function provenance(clip,rig,overrides={}) {
  const {author,url,title,license,sha256}=clip.source;
  const fingers=clip.joints===53?'retargeted':'procedural';
  return {id:clip.id,clip:clip.original,rig:clip.rig,author,url,title,sourceLicense:license,
    archiveSha256:sha256,processing:'retargeted',tags:clip.tags,
    ...(rig.layers.hands?{fingers:{left:overrides.leftFingers??fingers,right:overrides.rightFingers??fingers}}:{}),
    ...(rig.layers.face?{face:overrides.face??'procedural'}:{}),
    ...(rig.layers.muscles?{muscles:'procedural'}:{})};
}

// Signed X/Z travel in metres. A cycle may go sideways or backwards.
export function pathAt(path,cycles,loop) {
  if (!path) return [0,0];
  const t=Math.max(0,cycles), turns=loop?Math.floor(t):0;
  const frame=(path.length-1)*clamp(t-turns);
  const i=Math.floor(frame), j=Math.min(i+1,path.length-1);
  return path[i].map((v,k)=>mix(v,path[j][k],frame-i)+turns*path.at(-1)[k]);
}

function readQuat(data,start) {
  const q=[0,2,4,6].map(k=>data.getInt16(start+k,true)/32767);
  const n=Math.hypot(...q);
  check(n>.999&&n<1.001);
  return q.map(x=>x/n);
}

export function slerpQuaternions(a,b,u) {
  let dot=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
  if (dot<0) {b=b.map(x=>-x);dot=-dot;}
  if (dot>.99999) {
    const q=a.map((x,i)=>mix(x,b[i],u));
    const n=Math.hypot(...q);
    return q.map(x=>x/n);
  }
  const angle=Math.acos(dot), den=Math.sin(angle);
  const l=Math.sin((1-u)*angle)/den, r=Math.sin(u*angle)/den;
  return a.map((x,i)=>x*l+b[i]*r);
}

// Inverse of fk.eulerMatrix. The ankles use XZY. All other joints use ZXY.
export function localAngles([x,y,z,w],ankle=false) {
  const r00=1-2*(y*y+z*z), r01=2*(x*y-z*w), r02=2*(x*z+y*w);
  const r10=2*(x*y+z*w), r11=1-2*(x*x+z*z), r12=2*(y*z-x*w);
  const r20=2*(x*z-y*w), r21=2*(y*z+x*w), r22=1-2*(x*x+y*y);
  const {abs,atan2,asin}=Math;
  const m=ankle?-r01:r21;
  const singular=abs(m)>1-1e-12;
  const middle=asin(clamp(m,-1,1));
  const angles=ankle?
    [singular?atan2(-r12,r22):atan2(r21,r11),singular?0:atan2(r02,r00),middle]:
    [middle,singular?0:atan2(-r20,r22),singular?atan2(r10,r00):atan2(-r01,r11)];
  return angles.map(v=>v/DEG2RAD);
}

function detailControls(clip,phase) {
  const t=phase*clip.duration, beat=2*Math.PI*phase;
  const has=tag=>clip.tags.includes(tag);
  const energy=Math.sin(Math.PI*phase)**2;
  return {
    look:0,lift:0,
    blink:clip.duration>1.34?blink(t,clip.duration*.55):0,
    smile:has('smile')?.26+.45*energy:has('talk')?.15:.03,
    knit:has('hurt')?.78*energy:0,
    frown:has('hurt')?.6*energy:0,
    jaw:has('talk')?(.36+.21*Math.sin(beat*6)+.13*Math.cos(beat*11))*energy:
        has('smile')?.19*energy:has('hurt')?.24*energy:0,
    breath:.36-.29*Math.cos(beat),
  };
}

// A conservative contact envelope for a rigid-length character. Prone clips
// may be supported by the back, head or knees. Optional fingers never move the hips.
function supportPlane(rig,fk,p) {
  let floor=Math.min(p.hips[1]-.125,p.chest[1]-.118,p.upperChest[1]-.112);
  const at=(name,offset)=>p[name][1]+multiplyVec3(fk.rotations[rig.nameToIndex.get(name)],offset)[1];
  floor=Math.min(floor,at('head',[0,.098,0])-.132);
  for (const side of SIDES) {
    const boot=solePoints(rig,fk,side);
    const hand=side+'Hand';
    floor=Math.min(floor,boot.height,p[side+'Foot'][1]-.059,
      p[side+'LowerLeg'][1]-.068,p[side+'LowerArm'][1]-.047,p[hand][1]-.027,
      at(hand,[0,-.09,0])-.02,at(hand,[0,-.168,-.012])-.012);
  }
  return floor;
}

export function sampleCommunity(rig,clip,seconds,overrides={},mode='in-place') {
  if (!Number.isFinite(seconds)||!['in-place','travel'].includes(mode)) throw new RangeError('Invalid time or mode');
  const cycles=Math.max(0,seconds/clip.duration), phase=clip.loop?cycles%1:clamp(cycles);
  const frame=phase*(clip.frames-1), a=Math.floor(frame), b=Math.min(a+1,clip.frames-1), u=frame-a;
  const {data,tracks,base,stride}=clip.curves.alternate[rig.id]??clip.curves;
  const angles={}, values=new Float64Array(rig.frameStride);
  const rootChannel=k=>mix(data.getInt16(base+stride*a+k,true),data.getInt16(base+stride*b+k,true),u)/4096;
  const [dx,dz]=mode==='travel'?pathAt(clip.path,cycles,clip.loop):[0,0];
  values[0]=rootChannel(0)+dx;
  values[2]=rootChannel(4)+dz;
  function set(name,x,y=0,z=0) {
    const joint=rig.joints[rig.nameToIndex.get(name)];
    angles[name]=[x,y,z];
    const start=joint.start+(joint.parent?0:3);
    values.set(name.endsWith('Foot')?[x,z,y]:[z,x,y],start);
  }
  for (let i=0;i<Math.min(tracks.length,rig.joints.length);i++) {
    const [offset,step]=tracks[i],name=rig.joints[i].name;
    const q=readQuat(data,offset+step*a);
    const value=step&&u?slerpQuaternions(q,readQuat(data,offset+step*b),u):q;
    set(name,...localAngles(value,name.endsWith('Foot')));
  }
  const controls=detailControls(clip,phase);
  const shapes=rig.layers.face?expression(controls):{};
  if(rig.layers.hands&&clip.joints===23) {
    const style=clip.tags.find(k=>Object.hasOwn(HANDS,k))??'relax';
    for (const side of SIDES) {
      if (clip.tags.includes('plant')||clip.tags.includes('brace')) {
        // Straight digits with a splayed thumb for palm support.
        DIGITS.forEach((key,i)=>{
          set(side+key+'1',i===0?4:1,0,signOf(side)*[-39,-9,-2,6,13][i]);
          set(side+key+'2',i===0?3:0);
          set(side+key+'3',0);
        });
      } else articulateHand(side,HANDS[style],set);
    }
  }
  for (const [part,id] of Object.entries(overrides)) {
    if(!Object.hasOwn(CLIPS,id)||!['face','leftFingers','rightFingers'].includes(part)) throw new RangeError('Unsupported overlay '+part);
    const src=sampleControls(id,phase*CLIPS[id].duration);
    if(part==='face') {
      if(rig.layers.face) Object.assign(shapes,expression(src));
    } else if (rig.layers.hands) {
      const side=part==='leftFingers'?'left':'right';
      articulateHand(side,src[side].fingers,set);
    }
  }
  const fk=solveFrame(rig,values);
  const points=Object.fromEntries(rig.joints.map(({name},i)=>[name,fk.positions[i]]));
  const ground=clip.floorMm?.[rig.id];
  if(ground) {
    // Authored support for rolling, lying down and palm plants. This curve
    // is independent of the active finger, face and muscle layers.
    const n=Math.floor(frame*2);
    values[1]=mix(ground[n],ground[Math.min(n+1,ground.length-1)],frame*2-n)/1000;
  } else values[1]=rootChannel(2)-(clip.tags.includes('water')?0:supportPlane(rig,fk,points));
  for(const p of fk.positions) p[1]+=values[1];
  const tips={};
  for (const [name,end] of Object.entries(rig.ends)) {
    tips[name]=add(points[name],multiplyVec3(fk.rotations[rig.nameToIndex.get(name)],end));
  }
  if (rig.layers.muscles) {
    shapes.inhale=controls.breath;
    // Dot product of adjacent bone directions gives flexion even when the
    // forearm is twisted or the local Euler representation changes branch.
    for (const side of SIDES) {
      const bend=name=>{
        const q=rig.nameToIndex.get(side+name), r=fk.rotations[q], parent=fk.rotations[rig.joints[q].parentIndex];
        return Math.acos(clamp(r[1]*parent[1]+r[4]*parent[4]+r[7]*parent[7],-1,1))/DEG2RAD;
      };
      shapes[side+'Biceps']=clamp((bend('LowerArm')-12)/110);
      shapes[side+'Quad']=clamp((bend('LowerLeg')-18)/80);
    }
  }
  return {...fk,angles,points,tips,values,root:points.hips,shapes,limits:[],source:clip.id};
}
