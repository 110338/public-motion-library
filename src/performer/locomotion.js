import { SIDES, signOf, clamp, smooth, mix } from './rig.js';
import { yawVector } from './feet.js';
import { blink } from './face.js';
import { HANDS } from './hands.js';

const GRAVITY=9.81;
const TAU=2*Math.PI;

function gait(title,duration,stride,stance) {
  return {title,group:'走与跑',duration,loop:true,stride,stance};
}
function jump(title,distance) {
  return {title,group:'跳跃',duration:1.6,flight:{takeoff:.60,land:1.04,ramp:.11,distance}};
}
function pivot(degrees) {
  return {title:(degrees>0?'左转':'右转')+Math.abs(degrees)+'°',group:'转身',
    duration:Math.abs(degrees)===90?1.24:2.04,turnDegrees:degrees};
}

export const LOCOMOTION={
  walk:gait('自然行走',1.16,1.02,.58),
  run:gait('跑步',.72,1.90,.33),
  jump:jump('原地跳',0),
  'jump-forward':jump('向前跳',.84),
  'turn-left-90':pivot(90), 'turn-right-90':pivot(-90),
  'turn-left-180':pivot(180), 'turn-right-180':pivot(-180),
};

const ease=(t,a,b)=>smooth((t-a)/(b-a));
const hold=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
const bell=t=>Math.sin(Math.PI*clamp(t))**2;

// Hermite endpoints specify velocity in metres per second.
function hermite(t,duration,a,b,va,vb) {
  const u=clamp(t/duration);
  return mix(a,b,smooth(u))+duration*u*(1-u)*((1-u)*va-u*vb);
}

// The game may apply this distance externally, or have it baked into the hips.
// During the flight the horizontal velocity is constant. Takeoff and braking
// ramps preserve the position and velocity at both boundaries.
export function travelAt(spec,seconds) {
  const t=Math.max(0,seconds);
  if (spec.stride) return spec.stride*t/spec.duration;
  if (!spec.flight) return 0;
  const {takeoff,land,ramp,distance}=spec.flight;
  const v=distance/(land-takeoff+ramp);
  if(t<takeoff) return v*Math.max(0,t-takeoff+ramp)**2/(2*ramp);
  if(t<land) return v*(t-takeoff+ramp/2);
  return distance-v*Math.max(0,land+ramp-t)**2/(2*ramp);
}

// A quarter turn is two steps. A U-turn has a second pair without a reset.
function pivotSteps(spec) {
  const quarters=Math.abs(spec.turnDegrees)/90, dir=Math.sign(spec.turnDegrees);
  const first=dir>0?'left':'right';
  const step=(spec.duration-.32)/ (2*quarters);
  return Array.from({length:2*quarters},(_,i)=>({
    side:i%2===0?first:(first==='left'?'right':'left'),
    start:.16+i*step+.05, end:.16+(i+1)*step-.05,
    from:Math.floor(i/2)*dir*90, delta:dir*90,
  }));
}

// Timestamps are relative to the clip, in seconds. Loop endpoints are excluded.
export function motionMarkers(spec) {
  const events=[];
  const push=(at,type,side)=>events.push({at:Math.round(at*1e6)/1e6,type,...(side?{side}:{})});
  if(spec.stride) {
    const cycles=spec.cycles??1;
    for(let i=0;i<cycles;i++) {
      SIDES.forEach((side,index)=>{
        const phase=index*.5;
        push((i+phase)*spec.duration/cycles,'contact',side);
        push((i+(phase+spec.stance)%1)*spec.duration/cycles,'lift',side);
      });
    }
  }
  if(spec.flight) {
    const {takeoff,land}=spec.flight;
    push(.35,'load');push(takeoff,'takeoff');push((takeoff+land)/2,'apex');push(land,'land');push(1.25,'absorb');
  }
  if(spec.turnDegrees) {
    for(const move of pivotSteps(spec)) {
      push(move.start,'lift',move.side);
      push(move.end,'contact',move.side);
    }
    push(spec.duration,'settled');
  }
  return events.sort((a,b)=>a.at-b.at);
}

function stridePose(c,spec,phase) {
  const running=spec===LOCOMOTION.run;
  const {stance,stride,duration}=spec;
  const swing=Math.cos(TAU*(phase-(running?.028:.035)));
  c.yaw=-(running?5.8:3.6)*swing;
  c.twist=(running?14:9.5)*Math.cos(TAU*(phase-.055));
  c.turn=-(c.yaw+c.twist)*.82;
  c.blink=0;
  c.lean=running?12:4;
  c.nod=running?-9:-3;
  c.shift=(running?.024:.037)*Math.sin(TAU*(phase-(running?-.065:.04)));
  c.tilt=-(running?4:2.5)*Math.sin(TAU*(phase-.01));
  if(running) {
    const t=phase%.5*duration, ground=stance*duration, air=duration*.5-ground;
    const rise=t<ground ? -GRAVITY*air*ground/(2*Math.PI)*Math.sin(Math.PI*t/ground)
      : GRAVITY*(t-ground)*(ground+air-t)/2;
    c.drop=.040-rise;
    c.jaw=.13+.04*Math.sin(TAU*phase);
    c.knit=.17;
  } else {
    c.drop=.013+.016*Math.cos(2*TAU*(phase-.045));
  }
  for(const side of SIDES) {
    const s=signOf(side), f=(phase+(s<0?.5:0))%1;
    const part=c[side], u=clamp((f-stance)/(1-stance));
    const liftPhase=running?u+.132*Math.sin(Math.PI*u):u;
    const zPhase=running?u-.025*Math.sin(Math.PI*u):u;
    const heel=running?5:12, toe=running?32:24;
    if(f<stance) {
      part.pitch=-heel*(1-ease(f,0,running?.076:.108))+toe*ease(f,running?.185:.405,stance);
    } else {
      part.pitch=toe+(running?15:5)*ease(u,0,.16)
        -(toe+(running?15:5)+heel)*ease(u,.16,running?.88:.82);
    }
    part.step=[
      s*((running?-.039:-.022)+.018*bell(u)),
      (running?.205:.052)*bell(liftPhase),
      stride*((running?.10:.27)-f+smooth(zPhase)),
    ];
    part.arm=running?
      [2,-5-36*s*swing,12,-7,88-6*s*swing,70,1,1]:
      [0,-8-18*s*swing,9,-2,23-7*s*swing,74,2,2*s*swing];
    if(running) part.fingers=HANDS.grip.map((x,i)=>mix(HANDS.relax[i],x,.48));
  }
}

function jumpPose(c,spec,t) {
  const {takeoff,land,distance}=spec.flight;
  const air=land-takeoff, elapsed=t-takeoff, u=clamp(elapsed/air);
  const speed=GRAVITY*air/2, rise=GRAVITY*air**2*u*(1-u)/2;
  const coil=hold(t,.035,.35,.35,takeoff), absorb=hold(t,land,1.25,1.25,1.6);
  // Join push-off and impact at the actual ballistic velocity, not zero.
  const launchHeight=.007;
  let h;
  if(t<.35) h=-.201*coil;
  else if(t<takeoff) h=hermite(t-.35,takeoff-.35,-.201,launchHeight,0,speed);
  else if(t<land) h=launchHeight+rise;
  else if(t<1.25) h=hermite(t-land,1.25-land,launchHeight,-.185,-speed,0);
  else h=-.185*absorb;
  c.drop=-h;
  c.back=.103*coil+.094*absorb;
  c.lean=28*coil+25*absorb+(distance?15:3)*hold(t,.38,.59,.90,1.23);
  c.nod=-.68*c.lean+6*bell(u);
  c.lift=.32*hold(t,.08,.34,.55,.83)-.44*hold(t,.78,.96,1.09,1.37);
  c.knit=.55*coil+.37*absorb;
  c.blink=blink(t,1.042);
  const reach=hold(t,.29,.689,.733,1.25);
  // Roll through the toes. Match the pitch rate at release and landing, and
  // let ankle clearance catch up with the moving hips over a few frames.
  const edge=Math.min(t-takeoff,land-t);
  const roll=edge<0?20*clamp(1+edge/.16)**2:
    20+8*(1-clamp(1-edge/.064)**2)-14*bell(u);
  const clearance=rise+.094*bell(u)-speed*Math.max(0,edge)*clamp(1-edge/.08)**2;
  const footZ=distance*smooth(u)-travelAt(spec,t);
  for(const side of SIDES) {
    const part=c[side];
    part.pitch=roll;
    const s=signOf(side), tuck=bell(u);
    part.step=[s*.009*tuck,clearance+(.013+s*.009)*tuck,
      footZ+((distance?.039:-.063)+s*.039)*tuck];
    part.arm=[11*reach,-4-25*coil+(distance?117:131)*reach+46*absorb+s*2.5*tuck,
      6+18*reach+20*absorb+12*tuck,-5*reach,
      13+11*reach+8*absorb+8*tuck,76-46*reach,3*reach,0];
    part.fingers=HANDS.relax.map((x,i)=>mix(x,HANDS.open[i],.75*reach));
  }
}

function pivotPose(c,spec,t) {
  const moves=pivotSteps(spec);
  const dir=Math.sign(spec.turnDegrees);
  let yaw=0,transfer=0;
  for(const move of moves) {
    const {side,start,end,from,delta}=move, s=signOf(side);
    const u=clamp((t-start)/(end-start));
    const foot=c[side];
    if (t>=start) foot.heading=from+delta*smooth(u);
    const arc=bell(u);
    foot.step[1]+=.084*arc;
    const out=yawVector([s*.039*arc,0,.023*arc],from+delta*smooth(u));
    foot.step[0]+=out[0];foot.step[2]+=out[2];
    yaw+=delta*.5*ease(t,start-.104,end+.104);
    const weight=hold(t,start-.18,start+.045,end-.045,end+.18);
    const support=yawVector([-s*.076*weight,0,.009*weight],side===moves[0].side?from:from+delta);
    c.shift+=support[0];c.back-=support[2];transfer-=s*weight;
  }
  const follow=hold(t,.025,.30,spec.duration-.37,spec.duration-.04);
  const weight=hold(t,.055,.246,spec.duration-.245,spec.duration);
  c.yaw=yaw;
  c.drop=.028*weight+.012*Math.abs(transfer);
  c.lean=4*weight; c.tilt=-2.7*transfer;
  c.twist=dir*13*follow; c.turn=dir*24*hold(t,0,.244,spec.duration-.59,spec.duration-.13);
  c.look=dir*.9*hold(t,0,.11,spec.duration-.61,spec.duration-.35);
  c.nod=-2.5*follow; c.blink=blink(t,.128);
  for(const side of SIDES) {
    const s=signOf(side);
    c[side].arm=[0,-4+11*s*dir*follow+5*s*transfer,6+8*follow,0,
      13+12*follow+4*s*dir*follow,76,0,0];
  }
}

export function locomotion(c,spec,phase) {
  if(spec.stride) stridePose(c,spec,phase);
  else if(spec.flight) jumpPose(c,spec,phase*spec.duration);
  else pivotPose(c,spec,phase*spec.duration);
}
