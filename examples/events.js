import { blend, solvePose } from '../src/performer/body.js';
import { composeControls, MOTIONS } from '../src/library/compose.js';
import { smooth } from '../src/performer/rig.js';

// Only an example binding. The caller owns event names, priorities and game state.
export const CUES = {
  rest:'idle', pass:'walk-wave', acknowledge:'nod-smile', warn:'look-stop', move:'walk', lower:'squat', greet:'wave', thank:'bow',
  agree:'nod', decline:'shake', notice:'glance', surprise:'startle', delight:'smile',
  indicate:'point', halt:'stop', present:'offer', grasp:'grip', clench:'fist', enumerate:'count',
};

// Event times and sample times use the same clock (seconds). A new signal may
// interrupt even an unfinished transition. Blend the controls before foot IK.
export function createPlayer(rig, bindings=CUES, fade=.22) {
  if (!Number.isFinite(fade)||fade<0) throw new RangeError('Invalid fade');
  let id='idle', start=0, last=0, from=null;
  function controls(now) {
    if (!Number.isFinite(now)||now<last) throw new RangeError('Use a monotonic clock');
    last=now;
    const age=now-start, clip=MOTIONS[id];
    if (!clip.loop && age>=clip.duration) return composeControls('idle',age-clip.duration);
    const goal=composeControls(id,age);
    return from && age<fade ? blend(from,goal,smooth(age/fade)) : goal;
  }
  return {
    trigger(event,now) {
      const next=Object.hasOwn(bindings,event)?bindings[event]:null;
      if (!Object.hasOwn(MOTIONS,next)) return false;
      from=controls(now);
      id=next;
      start=now;
      return true;
    },
    sample(now) {return solvePose(rig,controls(now));},
  };
}
