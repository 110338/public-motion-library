import { jointQuaternion, solveFrame, multiplyVec3 } from '../src/core/fk.js';
import { motionSpec, sampleMotion } from '../src/library/compose.js';
import { localAngles, slerpQuaternions } from '../src/library/community.js';
import { add, mix, smooth } from '../src/performer/rig.js';
import { solePoints } from '../src/performer/feet.js';

// Load the community catalog before creating the player. These short chains
// describe playback only. The game decides when the chair or tool is present.
export const ACTIONS={
  rest:['q-idle-loop'],
  talk:['q-idle-talking-loop'],
  sit:['q-sitting-enter','q-sitting-idle-loop'],
  listen:['q-sitting-idle-loop'],
  chat:['q-sitting-talking-loop'],
  stand:['q-sitting-exit','q-idle-loop'],
  wave:['m-waving','q-idle-loop'],
  pickup:['q-pickup-table','q-idle-loop'],
  cast:['m-fishing-cast','m-fishing-idle'],
  bite:['m-fishing-bite','m-fishing-tug','m-fishing-reeling'],
  catch:['m-fishing-catch','q-idle-loop'],
};

// Cross-fade local rotations, never Cartesian joint positions or Euler branches.
// This example is for related stationary actions. Use events.js for travel.
function transition(rig,a,b,u) {
  const values=new Float64Array(rig.frameStride),angles={},shapes={};
  for(let k=0;k<3;k++)values[k]=mix(a.values[k],b.values[k],u);
  for(const joint of rig.joints) {
    const {name,parent,start}=joint;
    const q=slerpQuaternions(jointQuaternion(joint,a.values),jointQuaternion(joint,b.values),u);
    const foot=name.endsWith('Foot');
    const [x,y,z]=angles[name]=localAngles(q,foot);
    values.set(foot?[x,z,y]:[z,x,y],start+(parent?0:3));
  }
  for(const key of Object.keys(b.shapes))shapes[key]=mix(a.shapes[key],b.shapes[key],u);
  const pose=solveFrame(rig,values);
  const floor=f=>Math.min(solePoints(rig,f,'left').height,solePoints(rig,f,'right').height);
  const dy=mix(floor(a),floor(b),u)-floor(pose);
  values[1]+=dy;
  const points={},tips={};
  rig.joints.forEach(({name},i)=>{
    const p=pose.positions[i];
    p[1]+=dy;points[name]=p;
    if(rig.ends[name])tips[name]=add(p,multiplyVec3(pose.rotations[i],rig.ends[name]));
  });
  return {...pose,values,points,tips,root:points.hips,angles,shapes,limits:[]};
}

export function createActionPlayer(rig,bindings=ACTIONS,fade=.16) {
  if(!Number.isFinite(fade)||fade<0)throw new RangeError('Invalid transition duration');
  const chains=new Map();
  for(const [event,ids] of Object.entries(bindings)){
    if(!Array.isArray(ids)||!ids.length)throw new RangeError('Empty event '+event);
    const chain=ids.map(id=>({id,...motionSpec(id)}));
    if(chain.slice(0,-1).some(c=>c.loop))throw new RangeError('A loop cannot precede another clip');
    chains.set(event,chain);
  }
  if(!chains.has('rest'))throw new RangeError('Define a rest event');
  let sequence=chains.get('rest'),index=0,start=0,last=0,from=null;
  function clock(now) {
    if(!Number.isFinite(now)||now<last)throw new RangeError('Use monotonic seconds');
    last=now;
    while(index+1<sequence.length&&now>=start+sequence[index].duration) {
      const previous=sequence[index++];
      from=sampleMotion(rig,previous.id,previous.duration);
      start+=previous.duration;
    }
  }
  function poseAt(now) {
    const {id,duration}=sequence[index],time=now-start;
    const target=sampleMotion(rig,id,time);
    const blend=Math.min(duration*.45,fade);
    const mixing=!!from&&time<blend;
    const pose=mixing?transition(rig,from,target,smooth(time/blend)):target;
    return {...pose,motion:{id,time,transition:mixing,next:sequence[index+1]?.id??null}};
  }
  return {
    trigger(event,now) {
      const next=chains.get(event);
      if(!next)return false;
      clock(now);
      const current=sequence[index];
      if(current.loop&&current.id===next[0].id)return true;
      from=poseAt(now);
      sequence=next;index=0;start=now;
      return true;
    },
    sample(now){clock(now);return poseAt(now);},
  };
}
