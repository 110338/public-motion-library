import { SIDES, clamp, mix, smooth, signOf } from './rig.js';
import { neutral, blend, solvePose } from './body.js';
import { HANDS } from './hands.js';
import { blink } from './face.js';

// One canonical time in seconds for real-time playback, keyframe export and the viewer.
export const CLIPS = {
  idle:    {title:'呼吸待机', group:'全身', duration:4.2, loop:true},
  walk:    {title:'自然行走', group:'全身', duration:1.16, loop:true, stride:1.02},
  squat:   {title:'屈膝下蹲', group:'全身', duration:2.6},
  bow:     {title:'俯身致意', group:'全身', duration:2.2},
  nod:     {title:'点头回应', group:'神态', duration:1.55},
  shake:   {title:'摇头婉拒', group:'神态', duration:1.9},
  glance:  {title:'侧目回看', group:'神态', duration:2.4},
  startle: {title:'惊讶后仰', group:'神态', duration:1.95},
  smile:   {title:'抬眼微笑', group:'神态', duration:2.65},
  wave:    {title:'抬手招呼', group:'手势', duration:2.65},
  point:   {title:'伸手指向', group:'手势', duration:2.35},
  stop:    {title:'举掌示停', group:'手势', duration:2.15},
  offer:   {title:'双手递出', group:'手势', duration:2.7},
  grip:    {title:'伸手抓握', group:'手指', duration:2.6},
  fist:    {title:'握拳松开', group:'手指', duration:2.45},
  count:   {title:'依次展指', group:'手指', duration:3.6},
};

const tau=2*Math.PI;
const arc=(t,a,b,c,d)=>smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)));
const curl=(part,hand,u)=>{ part.fingers=blend(part.fingers,HANDS[hand],u); };

function walking(c,phase,stride) {
  c.lean=4;
  c.nod=-3;
  c.shift=.034*Math.sin(tau*(phase-.04));
  c.drop=.025+.027*Math.cos(2*tau*(phase-.02));
  c.tilt=2*Math.sin(tau*(phase-.12));
  const swing=Math.cos(tau*(phase-.035));
  c.twist=-6.5*swing;
  c.turn=-c.twist*.72;
  for (const side of SIDES) {
    const s=signOf(side), f=(phase+(s<0?.5:0))%1;
    const u=clamp((f-.54)/.46);
    // In-place. Adding stride*phase outside the clip gives zero slip during stance.
    c[side].step=[s*.012*Math.sin(Math.PI*u)**2,.094*Math.sin(Math.PI*u)**1.55,stride*(.27-f+smooth(u))];
    c[side].arm=[0,-8-20*s*swing,10,0,24-7*s*swing,74,2,2*s*swing];
  }
}

export function sampleControls(id,time) {
  if (!Object.hasOwn(CLIPS,id)) throw new RangeError('Unknown clip '+id);
  if (!Number.isFinite(time)) throw new RangeError('Expected seconds');
  const {duration,loop,stride}=CLIPS[id];
  const t=clamp(time/duration,0,Number.MAX_VALUE);
  const u=loop?t%1:clamp(t);
  const sec=u*duration;
  const c=neutral();
  const body=arc(u,.015,.37,.62,.985), head=arc(u,.015,.255,.65,.935);
  const eyes=arc(u,.01,.112,.60,.76);
  const pulse=(a,b,d,e)=>arc(u,a,b,d,e);
  const pose=(side,arm,hand,k=body,kHand=arc(u,.16,.405,.68,.94))=>{
    const part=c[side];
    part.arm=blend(part.arm,arm,k);
    curl(part,hand,kHand);
  };
  c.breath=.5-.5*Math.cos(tau*u);
  c.blink=blink(sec,id==='idle'?2.1:.16);
  switch(id) {
    case 'idle':
      c.shift=.013*Math.sin(tau*u); c.tilt=1.2*Math.sin(tau*u);
      c.turn=4*Math.sin(tau*u); c.look=.24*Math.sin(tau*u);
      c.nod=1.2*c.breath; c.smile=.12*c.breath;
      break;
    case 'walk':
      c.blink=0;
      walking(c,u,stride);
      break;
    case 'squat':
      c.drop=.327*body; c.back=.182*body; c.lean=35*body; c.nod=-21*head;
      c.knit=.44*head; c.lift=-.26*eyes;
      for (const side of SIDES) pose(side,[5,88,12,-1,16,25,7,0],'relax');
      break;
    case 'bow':
      c.lean=36*body; c.back=.092*body; c.nod=14*head; c.drop=.041*body;
      c.smile=.46*head; c.lift=-.82*eyes;
      for (const side of SIDES) pose(side,[0,26,8,1,10,79,0,0],'relax');
      break;
    case 'nod':
      c.nod=19*pulse(.04,.245,.27,.48)+11*pulse(.39,.56,.59,.88)-3*pulse(.0,.07,.09,.19);
      c.lean=3.6*body; c.smile=.46*head; c.lift=-.38*eyes;
      break;
    case 'shake':
      c.turn=23*Math.sin(2*tau*(u-.04))*pulse(0,.18,.66,1);
      c.look=-c.turn/58; c.bank=-3*body; c.knit=.55*head; c.frown=.53*body;
      break;
    case 'glance':
      c.look=.98*eyes; c.turn=48*head; c.twist=23*body; c.shift=.026*body;
      c.brow=.48*head; c.bank=-4*head; c.blink=blink(sec,1.63);
      break;
    case 'startle': {
      const jolt=pulse(.025,.168,.39,.945);
      c.lean=-10*jolt; c.drop=.063*pulse(.045,.21,.31,.83);
      c.back=.035*jolt; c.nod=-6*head; c.jaw=.9*jolt; c.brow=jolt; c.blink=blink(sec,.84);
      for (const side of SIDES) pose(side,[10,12,26,5,87,26,1,-7],'open',jolt,jolt);
      break;
    }
    case 'smile':
      c.lift=-.62*pulse(0,.08,.13,.30);
      c.nod=8*pulse(.01,.13,.17,.46)-4*body; c.bank=6.5*body;
      c.smile=pulse(.16,.42,.66,1); c.brow=.52*head;
      c.jaw=.21*body; c.blink=blink(sec,.445);
      break;
    case 'wave': {
      const sway=Math.sin(tau*2.25*(u-.28))*pulse(.23,.34,.64,.79);
      const raised=pulse(.005,.315,.696,.996);
      pose('right',[8,26,48,52+7*sway,120+3*sway,49,2,-16*sway],'open',raised,pulse(.10,.29,.73,.934));
      c.turn=-8*head; c.bank=5*head; c.twist=-4*body; c.shift=-.023*body;
      c.smile=.95*pulse(.03,.27,.66,1); c.brow=.5*head; c.look=-.18*eyes;
      break;
    }
    case 'point':
      c.turn=-19*head; c.look=-.63*eyes; c.twist=-9*body; c.lean=4*body;
      c.knit=.3*head; c.shift=-.028*body;
      pose('right',[5,79,23,9,13,65,0,2],'point',body,pulse(.18,.38,.66,.89));
      break;
    case 'stop':
      c.knit=.65*head; c.frown=.35*head; c.drop=.015*body; c.lean=-4*body;
      pose('left',[7,41,23,19,84,22,-50,0],'open',pulse(0,.26,.69,1),pulse(.025,.19,.68,.94));
      break;
    case 'offer':
      c.lean=10*body; c.back=.029*body; c.nod=5*head; c.lift=-.72*eyes; c.smile=.68*body;
      for (const side of SIDES) pose(side,[2,45,14,-8,60,132,1,1],'cup');
      break;
    case 'grip': {
      const reach=pulse(0,.37,.54,.97);
      c.nod=13*head; c.lift=-.79*eyes; c.look=-.47*eyes; c.turn=-11*head;
      c.lean=8*reach;
      pose('right',[3,59,12,-9,40,78,2,0],'open',reach,pulse(.1,.335,.68,.97));
      curl(c.right,'grip',pulse(.38,.54,.76,.965));
      break;
    }
    case 'fist': {
      const k=pulse(.28,.465,.63,.805);
      pose('right',[4,17,25,16,105,23,0,0],'open',pulse(0,.26,.8,1),pulse(.04,.23,.75,.95));
      curl(c.right,'fist',k);
      c.knit=.65*k; c.turn=-9*body; c.lift=-.34*body;
      break;
    }
    case 'count': {
      pose('right',[6,21,32,39,128,35,0,0],'fist',pulse(0,.195,.818,1),pulse(0,.153,.84,1));
      const h=c.right.fingers;
      [1,2,3,4,0].forEach((i,j)=>{
        const k=pulse(.18+j*.107,.275+j*.107,.84,1);
        h[i]=mix(h[i],HANDS.open[i],k);
        if (!i) h[5]=mix(h[5],HANDS.open[5],k);
      });
      h[6]=mix(h[6],.85,pulse(.2,.55,.84,1));
      c.look=-.5*eyes; c.turn=-12*head; c.smile=.6*body;
      break;
    }
  }
  return c;
}

export const sampleClip=(rig,id,time)=>solvePose(rig,sampleControls(id,time));
