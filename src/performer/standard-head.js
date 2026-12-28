import { PART_DATA } from './standard-parts.js';
import { add, sub, clamp, createRig, DIGITS, SIDES, signOf } from './rig.js';
import { solveFrame, multiplyVec3 } from '../core/fk.js';

const cache=new Map();
export function part(key) {
  if (cache.has(key)) return cache.get(key);
  const bytes=Uint8Array.from(atob(PART_DATA[key]),ch=>ch.charCodeAt(0));
  const view=new DataView(bytes.buffer),count=view.getUint16(0,true);
  const faces=Array.from({length:view.getUint16(2,true)},(_,i)=>view.getUint16(4+15*count+i*2,true));
  const points=Array.from({length:count},(_,i)=>{
    const p=4+15*i;
    return {
      v:[0,2,4].map(k=>view.getInt16(p+k,true)/16384),
      n:[6,7,8].map(k=>view.getInt8(p+k)/127),
      color:'#'+[9,10,11].map(k=>bytes[p+k].toString(16).padStart(2,'0')).join(''),
      a:bytes[p+12], b:bytes[p+13], weight:bytes[p+14]/255,
    };
  });
  const patch={count,faces,points};
  cache.set(key,patch);
  return patch;
}

const profile=(d,w)=>Math.exp(-((d/w)**2));
const scale=.96;

// Expressions use face-local landmarks from the selected source mesh.
export function faceTargets(key,[x,y,z]) {
  const s=Math.sign(x),d=Math.abs(x)-.033, blink=x>0?'blinkLeft':'blinkRight';
  const targets={};
  if (key==='brows') {
    targets.browRaise=[0,.009,0];
    targets.browKnit=[-.004*s,-.005+.19*d,.001];
  } else if (key==='eyes') {
    const iris=clamp((z-.067)/.026);
    targets.lookLeft=[.005*iris,0,-.0003*iris];
    targets.lookRight=[-.005*iris,0,-.0003*iris];
    targets.lookUp=[0,.003*iris,0];
    targets.lookDown=[0,-.004*iris,0];
    targets[blink]=[0,(.097-y)*.54,-.006];
  } else if (key==='face'&&z>.06) {
    const eye=profile(d,.023)*profile(y-.097,.017);
    const corner=profile(Math.abs(x)-.026,.018)*profile(y-.022,.017);
    const cheek=profile(d-.008,.026)*profile(y-.058,.018);
    const lip=clamp((.024-y)/.006)*clamp((z-.066)/.018);
    const brow=profile(d,.023)*profile(y-.119,.011);
    targets[blink]=[0,clamp((.096-y)*1.16,-.01,.008)*eye,.002*eye];
    targets.browRaise=[0,.006*brow,0];
    targets.browKnit=[-.002*s*brow,-.003*brow,0];
    targets.smile=[s*.004*corner,.009*corner+.003*cheek,.002*cheek];
    targets.frown=[-.001*s*corner,-.008*corner,0];
    targets.jawOpen=[0,-.014*lip,-.003*lip];
  }
  return targets;
}

export function portraitParts(mesh,rig) {
  const offset=rig.bind.head;
  const mixNormal=(a,b,t)=>a+(b-a)*t;
  mesh.loft('neck','#dba67b',[[-.033,.039,.038,.002],[.02,.039,.037,.002],
    [.052,.038,.037,.002,0,'upperNeck'],[.073,.037,.036,.002,0,'upperNeck'],
    [.114,.032,.032,0,0,'head']],{n:32});
  for (const key of ['face','brows','eyes','hair']) {
    const {count,faces,points}=part(key);
    mesh.patch(count,faces,i=>{
      const {v,n,color}=points[i];
      const neck=key==='face'?clamp((.046-v[1])/.073)*clamp((.081-v[2])/.026):0;
      const point=add(offset,[scale*v[0],scale*v[1]+.002,scale*v[2]+.013]);
      if (neck) {
        const r=Math.hypot(point[0]/.051,(point[2]-.002)/.05);
        const fit=1-clamp(neck*2.95)*Math.max(0,1-1/r);
        point[0]*=fit;point[2]=.002+(point[2]-.002)*fit;
        point[1]-=.021*neck**3;
      }
      const normal=neck?[mixNormal(n[0],point[0]*19,neck),n[1]*(1-neck),mixNormal(n[2],(point[2]-.002)*20,neck)]:n;
      const weight=clamp((-v[1]+.017)/.076)*neck;
      return {point,color,normal,skin:weight?['head','neck',weight]:'head',targets:faceTargets(key,v)};
    });
  }
}

// Bake a relaxed hand into the palm in the basic model. Never allocate
// phantom finger joints, transfer their weights or animate them at runtime.
export function handParts(mesh,rig,glove) {
  const template=rig.layers.hands?rig:createRig(rig.id,'full');
  const rest=new Float64Array(template.frameStride);
  if(!rig.layers.hands) for(const side of SIDES) {
    // A small natural cascade. Even with no articulated fingers the hand
    // must fit the same contact plane as the extended, weight-bearing palm.
    DIGITS.forEach((digit,i)=>{
      const f=[3,3,4,5,6][i],spread=signOf(side)*[-36,-4,-1,2,5][i];
      const start=template.joints[template.nameToIndex.get(side+digit+'1')].start;
      rest.set([spread,f,0,0,f*.9,0,0,f*.4,0],start);
    });
  }
  const fk=rig.layers.hands?null:solveFrame(template,rest);
  for(const side of SIDES) {
    const {count,faces,points}=part(side),hand=side+'Hand';
    mesh.oval(hand,glove??'#d99e75',[0,.002,-.004],[.023,.022,.018],{n:20,rows:12,skin:[hand,side+'LowerArm',.37]});
    mesh.patch(count,faces,i=>{
      const {v,n,a,b,weight}=points[i],color=glove??points[i].color;
      const point=add(v,rig.bind[hand]);
      const cuff=clamp((v[1]+.006)/.025);
      if(cuff) {
        const r=Math.hypot(v[0],v[2]);
        const fit=1-cuff*Math.max(0,1-.023/r);
        point[0]=rig.bind[hand][0]+v[0]*fit;
        point[2]=rig.bind[hand][2]+v[2]*fit;
        if (v[1]>0) return {point,color,normal:n,skin:[hand,side+'LowerArm',clamp(v[1]/.011)]};
      }
      const bone=j=>template.joints[j].name;
      if (!fk) return {point,color,normal:n,skin:[bone(a),bone(b),weight]};
      const rotate=(j,normal)=>normal?multiplyVec3(fk.rotations[j],n):
        add(fk.positions[j],multiplyVec3(fk.rotations[j],sub(point,template.bind[bone(j)])));
      const mix=normal=>{
        const l=rotate(a,normal),r=rotate(b,normal);
        return l.map((x,k)=>x+(r[k]-x)*weight);
      };
      return {point:mix(false),normal:mix(true),color,skin:hand};
    });
  }
}
