import { COMMUNITY, sampleCommunity } from './community.js';
import { CLIPS, sampleControls } from '../performer/clips.js';
import { motionMarkers, travelAt } from '../performer/locomotion.js';
import { placeControls, solvePose } from '../performer/body.js';
import { clamp } from '../performer/rig.js';

// A recipe picks existing channels. No copied keyframes, no game logic.
// Body is a reference pose including the root and foot targets. Parts override it.
export const PARTS=['head','leftArm','rightArm','face','leftFingers','rightFingers'];
export const RECIPES={
  'walk-wave': {title:'边走边招手',duration:2*CLIPS.walk.duration,loop:true,stride:2*CLIPS.walk.stride,stance:CLIPS.walk.stance,
    body:'walk',rightArm:'wave',rightFingers:'wave',head:'wave',face:'wave',cycles:2},
  'nod-smile': {title:'微笑点头',duration:2.1,body:'nod',face:'smile'},
  'look-stop': {title:'转头举掌',duration:2.25,body:'glance',leftArm:'stop',leftFingers:'stop',face:'stop'},
};
export const MOTIONS={...CLIPS,...Object.fromEntries(Object.entries(RECIPES).map(([key,v])=>[key,{...v,group:'组合'}]))};

export function motionSpec(id) {
  if (Object.hasOwn(MOTIONS,id)) return MOTIONS[id];
  if (Object.hasOwn(COMMUNITY,id)) return COMMUNITY[id];
  throw new RangeError('Unknown motion '+id);
}

export function recipeFor(id,overrides={}) {
  if (!Object.hasOwn(MOTIONS,id)) throw new RangeError('Unknown motion '+id);
  const base=RECIPES[id]??{body:id,duration:CLIPS[id].duration,loop:CLIPS[id].loop};
  for (const [part,source] of Object.entries(overrides)) {
    if (!PARTS.includes(part)||!Object.hasOwn(CLIPS,source)) throw new RangeError('Unknown part or source '+part);
  }
  return {...base,...overrides};
}

export function composeControls(id,seconds,overrides) {
  const spec=recipeFor(id,overrides);
  const t=Math.max(0,seconds/spec.duration);
  const phase=spec.loop?t%1:clamp(t);
  const c=sampleControls(spec.body,phase*(spec.cycles??1)*CLIPS[spec.body].duration);
  const cache=new Map();
  for (const part of PARTS) {
    const src=spec[part];
    if (!src) continue;
    if (!cache.has(src)) cache.set(src,sampleControls(src,phase*CLIPS[src].duration));
    const source=cache.get(src);
    if (part==='face'||part==='head') {
      const names=part==='face'?['blink','brow','knit','smile','frown','jaw','look','lift']:['nod','turn','bank'];
      for (const name of names) c[name]=source[name];
    } else {
      const side=part.startsWith('left')?'left':'right';
      const key=part.endsWith('Arm')?'arm':'fingers';
      c[side][key]=source[side][key];
    }
  }
  return c;
}

export function movementInfo(clip,mode='in-place') {
  if (!['in-place','travel'].includes(mode)) throw new RangeError('Invalid movement mode');
  if (clip.community) return {
    mode, distanceMeters:clip.path?Math.hypot(...clip.path.at(-1)):0, yawDegrees:0, markers:[],
    ...(clip.path?{pathXZ:clip.path,method:clip.travel}:{}),
  };
  return {
    mode, distanceMeters:travelAt(clip,clip.duration), yawDegrees:clip.turnDegrees??0,
    ...(clip.flight?{flight:{...clip.flight}}:{}), markers:motionMarkers(clip),
  };
}

// Rotation is always animated. Travel controls whether horizontal motion
// lives in the animation or is applied by the caller's character controller.
export function sampleMotion(rig,id,time,overrides,mode='in-place') {
  if (Object.hasOwn(COMMUNITY,id)) return sampleCommunity(rig,COMMUNITY[id],time,overrides,mode);
  const c=composeControls(id,time,overrides);
  if (mode==='in-place') return solvePose(rig,c);
  if (mode!=='travel') throw new RangeError('Invalid movement mode');
  return solvePose(rig,placeControls(c,[0,0,travelAt(MOTIONS[id],time)]));
}

// Return each marker exactly once over (previous, current], even across a wrap.
// Pass -1 as previous on the first tick to receive contacts at time zero.
export function markersBetween(id,previous,current) {
  if (!Number.isFinite(previous) || !Number.isFinite(current) ||
      current<0 || previous>current) throw new RangeError('Invalid clip or time range');
  const spec=motionSpec(id), result=[], markers=motionMarkers(spec);
  if (!markers.length) return result;
  const start=spec.loop?Math.max(0,Math.floor(previous/spec.duration)):0;
  const end=spec.loop?Math.floor((current+1e-9)/spec.duration):0;
  if (!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end-start>10000) {
    throw new RangeError('Split long intervals into smaller chunks');
  }
  for (let i=start;i<=end;i++) for (const marker of markers) {
    const at=i*spec.duration+marker.at;
    if (at>previous+1e-9 && at<=current+1e-9) result.push({...marker,at});
  }
  return result;
}
