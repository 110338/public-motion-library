import { SIDES, add, sub, smooth, clamp, mix, signOf } from '../src/performer/rig.js';
import { placeControls, blend } from '../src/performer/body.js';
import { yawVector } from '../src/performer/feet.js';
import { composeControls, MOTIONS } from '../src/library/compose.js';

const zero=[0,0,0];
const arc=t=>Math.sin(Math.PI*clamp(t))**2;
const speed=spec=>(spec.stride??0)/spec.duration;

// A short transfer between two flat-ground clips. Work in coordinates
// relative to the old heading. World-space anchors stay fixed until liftoff.
// This is an example controller, separate from the reusable motion records.
export function stepBetween(at,next,fade) {
  const old=MOTIONS[at.id],target=MOTIONS[next];
  if(!fade||!old.stride&&!target.stride||old.stride&&speed(old)===speed(target)) return null;
  const from=placeControls(at.c,zero,-at.heading);
  const phase=(at.time/old.duration*(old.cycles??1)+1e-9)%1;
  const support=old.stride&&phase>=.5?'right':'left';
  const lead=support==='left'?'right':'left';
  const run=next==='run',stop=!target.stride;
  const z=from[support].step[2];
  const duration=(stop?.45:!old.stride?.34:clamp(.35+z*.2,.32,.40))*clamp(fade/.22,.95,1.2);
  const offset=stop?0:((lead==='left'?0:.5)+(run?.10:.27))*target.duration/(target.cycles??1);
  const to=composeControls(next,offset);
  const distance=stop?clamp(.21+z*.4+(at.id==='run'?.05:0),.13,.34):
    Math.min((speed(old)+speed(target))*.5*duration,(run?.54:.47)+z*.75);
  const startSpeed=Math.min(speed(old),2.7*distance/duration);
  const endSpeed=speed(target);
  const position=add(at.position,yawVector([0,0,distance],at.heading));
  const land=stop?.50:run?.68:old.stride?.67:.56;
  const release=stop?land:run?.48:.56;
  const heel=clamp((distance-z-.09)/.32)*26;

  function sample(seconds) {
    const u=clamp(seconds/duration),w=smooth(u);
    const forward=distance*w+duration*u*(1-u)*((1-u)*startSpeed-u*endSpeed);
    const c=blend(from,to,w);
    c.drop+=(stop?.032:.025)*arc(u);
    c.shift+=signOf(support)*.021*Math.sin(2*Math.PI*u)*arc(u);
    for(const side of SIDES) {
      const departing=side===support;
      const p=departing?clamp((u-release)/(1-release)):clamp(u/land);
      const a=from[side],b=to[side],leg=c[side];
      const origin=a.step,goal=add(b.step,[0,0,distance]);
      leg.step=sub(blend(origin,goal,smooth(p)),[0,0,forward]);
      leg.step[1]+=(departing?.048:.061*clamp(1-origin[1]/.15))*arc(p);
      if(departing) {
        const roll=mix(a.pitch,heel,smooth(u/release));
        leg.pitch=mix(roll,b.pitch,smooth(p));
      } else leg.pitch=mix(a.pitch,b.pitch,smooth(p));
    }
    return {c:placeControls(c,zero,at.heading),
      position:add(at.position,yawVector([0,0,forward],at.heading)),
      heading:at.heading,id:next,time:0,transition:true};
  }
  return {duration,position,offset,sample};
}
