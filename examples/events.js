import { stepBetween } from './steps.js';
import { blend, solvePose, placeControls } from '../src/performer/body.js';
import { composeControls, MOTIONS } from '../src/library/compose.js';
import { travelAt } from '../src/performer/locomotion.js';
import { yawVector } from '../src/performer/feet.js';
import { add, smooth } from '../src/performer/rig.js';

// Example only. Game rules and outcomes stay in the caller.
export const CUES = {
  rest:'idle', move:'walk', walk:'walk', run:'run', jump:'jump', jumpForward:'jump-forward',
  turnLeft:'turn-left-90', turnRight:'turn-right-90', turnBack:'turn-left-180',
  turnBackRight:'turn-right-180', pass:'walk-wave', acknowledge:'nod-smile', warn:'look-stop',
  lower:'squat', greet:'wave', thank:'bow', agree:'nod', decline:'shake', notice:'glance',
  surprise:'startle', delight:'smile', indicate:'point', halt:'stop', present:'offer',
  grasp:'grip', clench:'fist', enumerate:'count',
};

const zero=[0,0,0];

// Event and sample times share a monotonic clock, in seconds. The caller may
// choose world travel or apply pose.motion.position externally, never both.
export function createPlayer(rig, bindings=CUES, fade=.22, mode='in-place') {
  if (!Number.isFinite(fade)||fade<0) throw new RangeError('Invalid fade');
  if (!['in-place','travel'].includes(mode)) throw new RangeError('Invalid movement mode');
  let id='idle',start=0,last=0,from=null,heading=0,origin=zero,offset=0,queued=null,step=null;

  function state(now) {
    const age=now-start, clip=MOTIONS[id];
    if(step&&age<0) return step.sample(age+step.duration);
    const done=!clip.loop&&now>=start+clip.duration;
    const current=done?'idle':id;
    const time=done?now-(start+clip.duration):Math.max(0,age)+offset;
    const facing=heading+(done?clip.turnDegrees??0:0);
    const position=add(origin,yawVector([0,0,travelAt(clip,age)],heading));
    let c=placeControls(composeControls(current,time),zero,facing);
    if (from&&age<fade&&!done) {
      const target=c;
      c=blend(from,c,smooth(age/fade));
      if (clip.stride) {
        // Same gait, new upper-body gesture. Keep the running foot clock.
        for(const side of ['left','right']) for(const key of ['pitch','heading','step']) c[side][key]=target[side][key];
        for(const name of ['yaw','shift','drop','back']) c[name]=target[name];
      }
    }
    return {c,position,heading:facing,id:current,time,transition:false};
  }

  function begin(next,now) {
    const at=state(now);
    const prior=MOTIONS[at.id],target=MOTIONS[next];
    step=stepBetween(at,next,fade);
    offset=step?.offset??0;
    if(!step&&prior.stride&&target.stride) {
      const phase=at.time/prior.duration*(prior.cycles??1)%1;
      offset=phase*target.duration/(target.cycles??1);
    }
    from=step?null:at.c;
    heading=at.heading;origin=step?.position??at.position;id=next;
    start=now+(step?.duration??0);
  }

  function advance(now) {
    if (!Number.isFinite(now)||now<last) throw new RangeError('Use a monotonic clock');
    last=now;
    while(queued&&now>=queued.when) {
      const {next,when}=queued;
      queued=null;
      request(next,when);
    }
  }

  function request(next,now) {
    const clip=MOTIONS[id];
    if(next===id&&clip.loop) {queued=null;return;}
    let when=start;
    if(clip.flight||clip.turnDegrees) when+=clip.duration;
    // If the runner is pushing off or airborne, wait for the next strike.
    if(id==='run'&&now>=start&&fade) {
      const half=(now-start+offset)/clip.duration%.5;
      if(half>.145&&half<.5-1e-8) when=now+(.5-half)*clip.duration;
    }
    if (when>now) queued={next,when};
    else {queued=null;begin(next,now);}
  }

  return {
    trigger(event,now) {
      const next=Object.hasOwn(bindings,event)?bindings[event]:null;
      if (!Object.hasOwn(MOTIONS,next)) return false;
      advance(now);
      request(next,now);
      return true;
    },
    sample(now) {
      advance(now);
      const {c,...motion}=state(now);
      const pose=solvePose(rig,mode==='travel'?placeControls(c,motion.position):c);
      return {...pose,motion:{...motion,mode,facingDegrees:c.yaw,queuedId:queued?.next??null}};
    },
  };
}
