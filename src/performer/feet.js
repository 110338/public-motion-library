import { DEG2RAD, axisRotation, multiply3, multiplyVec3 } from '../core/fk.js';
import { add, sub, clamp, signOf } from './rig.js';

// Measured from the ankle. The same profile defines the bind mesh and IK contacts.
export const SOLE = { height:.08, center:.059, radius:.130, width:.064 };
export const HEEL = [0,-SOLE.height,SOLE.center-SOLE.radius];
export const TOE = [0,-SOLE.height,SOLE.center+SOLE.radius];

export function yawVector(v,degrees) {
  return multiplyVec3(axisRotation('Y',degrees*DEG2RAD),v);
}

// Step gives the neutral sole position and minimum ground clearance. While
// rolling, pivot the rigid boot about its heel or toe without moving the pivot.
export function ankleTarget(rig,side,foot) {
  const width=rig.offsets[side+'UpperLeg'][0]+signOf(side)*.014;
  const pivot=foot.pitch>=0?TOE:HEEL;
  const offset=sub(pivot,multiplyVec3(axisRotation('X',foot.pitch*DEG2RAD),pivot));
  // While airborne, blend through a level foot. The heel/toe minimum alone
  // has a cusp at zero pitch, which creates a visible kink in the knee path.
  const sine=Math.sin(foot.pitch*DEG2RAD);
  const blend=Math.min(.092,Math.max(0,foot.step[1])*2.5);
  offset[1]+=SOLE.radius*(Math.hypot(sine,blend)-Math.abs(sine));
  return add(foot.step,yawVector(add([width,SOLE.height,0],offset),foot.heading));
}

// Solve in the foot's sagittal plane so the knee follows the foot around a
// turn. Re-express the rotations in the established v1 ZXY and XZY channels.
export function plant(rig,side,root,target,bodyYaw,foot,turn) {
  const hip=add(root,yawVector(rig.offsets[side+'UpperLeg'],bodyYaw));
  const [dx,dy,dz]=yawVector(sub(target,hip),-foot.heading);
  const upper=-rig.offsets[side+'LowerLeg'][1], lower=-rig.offsets[side+'Foot'][1];
  const d2=dx*dx+dy*dy+dz*dz;
  const knee=Math.acos(clamp((d2-upper**2-lower**2)/(2*upper*lower),-1,1));
  const roll=Math.atan2(dx,-dy);
  const pitch=-Math.atan2(dz,Math.hypot(dx,dy))-Math.atan2(lower*Math.sin(knee),upper+lower*Math.cos(knee));
  const swivel=(foot.heading-bodyYaw)*DEG2RAD;
  if (swivel===0) {
    turn(side+'UpperLeg',pitch/DEG2RAD,0,roll/DEG2RAD);
  } else {
    const m=multiply3(axisRotation('Y',swivel),multiply3(axisRotation('Z',roll),axisRotation('X',pitch)));
    turn(side+'UpperLeg',Math.asin(clamp(m[7],-1,1))/DEG2RAD,
      Math.atan2(-m[6],m[8])/DEG2RAD,Math.atan2(-m[1],m[4])/DEG2RAD);
  }
  turn(side+'LowerLeg',knee/DEG2RAD);
  if (!foot.pitch) {
    turn(side+'Foot',-(pitch+knee)/DEG2RAD,0,-roll/DEG2RAD);
  } else {
    const m=multiply3(axisRotation('X',-pitch-knee),
      multiply3(axisRotation('Z',-roll),axisRotation('X',foot.pitch*DEG2RAD)));
    turn(side+'Foot',Math.atan2(m[7],m[4])/DEG2RAD,Math.atan2(m[2],m[0])/DEG2RAD,
      Math.asin(clamp(-m[1],-1,1))/DEG2RAD);
  }
}

export function solePoints(rig,pose,side) {
  const i=rig.nameToIndex.get(side+'Foot');
  const at=p=>add(pose.positions[i],multiplyVec3(pose.rotations[i],p));
  const heel=at(HEEL), toe=at(TOE);
  return {heel,toe,height:Math.min(heel[1],toe[1])};
}
