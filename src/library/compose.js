import { CLIPS, sampleControls } from '../performer/clips.js';
import { solvePose } from '../performer/body.js';
import { clamp } from '../performer/rig.js';

// A recipe picks existing channels. No copied keyframes, no game logic.
// Body is a reference pose including the root and foot targets. Parts override it.
export const PARTS=['head','leftArm','rightArm','face','leftFingers','rightFingers'];
export const RECIPES={
  'walk-wave': {title:'边走边招手',duration:2.32,loop:true,stride:2.04,
    body:'walk',rightArm:'wave',rightFingers:'wave',head:'wave',face:'wave',cycles:2},
  'nod-smile': {title:'微笑点头',duration:2.1,body:'nod',face:'smile'},
  'look-stop': {title:'转头举掌',duration:2.25,body:'glance',leftArm:'stop',leftFingers:'stop',face:'stop'},
};
export const MOTIONS={...CLIPS,...Object.fromEntries(Object.entries(RECIPES).map(([key,v])=>[key,{...v,group:'组合'}]))};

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

export const sampleMotion=(rig,id,time,overrides)=>solvePose(rig,composeControls(id,time,overrides));
