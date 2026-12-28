import { MOTION_FORMAT } from '../core/pack.js';
import { HUMANOID_RIG, REQUIRED_SLOTS, SLOT_BY_NAME } from '../core/humanoid.js';
import { compileMotion, solveFrame, roundNumber } from '../core/fk.js';
import { sha256Hex, stableStringify } from '../core/hash.js';
import { FACE } from '../performer/face.js';
import { OPTIONAL, fingerSlot, muscleSlot, selectLayers } from './layers.js';
import { travelAt } from '../performer/locomotion.js';
import { pathAt, provenance } from './community.js';
import { motionSpec, sampleMotion, movementInfo } from './compose.js';

export const LAYER_FORMAT='motion.layers/1';

function check(ok,why) { if (!ok) throw new Error(why); }
function checkRows(samples,count,width,weights=false) {
  check(Array.isArray(samples)&&samples.length===count,'帧数不一致');
  for (const row of samples) {
    check(Array.isArray(row)&&row.length===width&&row.every(x=>
      Number.isFinite(x)&&(!weights||(x>=0&&x<=1))),'通道数、数值或权重越界');
  }
}

function checkJoints(joints,hand=false) {
  const names=new Set(joints.map(j=>j.name));
  check(joints.length===names.size,'关节名称重复');
  if (!hand) check(REQUIRED_SLOTS.every(n=>names.has(n)),'基础骨架未包含 17 个必需槽位');
  for (const {name,parent,rest,channels} of joints) {
    check(Array.isArray(rest)&&rest.length===3&&rest.every(Number.isFinite),'关节偏移无效');
    check(Array.isArray(channels)&&channels.length>0&&channels.length===new Set(channels).size&&
      channels.every(c=>/^[XYZ](position|rotation)$/.test(c)),'关节通道无效');
    if (hand) {
      check(fingerSlot(name)&&channels.every(c=>c.endsWith('rotation')),'未知手指或平移通道');
      const prev=name.endsWith('1')?name.match(/^(left|right)/)[0]+'Hand':name.slice(0,-1)+(Number(name.at(-1))-1);
      check(parent===prev,'手指父子关系错误');
    } else {
      check(SLOT_BY_NAME.has(name),'未知基础关节 '+name);
      let prev=SLOT_BY_NAME.get(name).parent;
      while(prev&&!names.has(prev)) prev=SLOT_BY_NAME.get(prev).parent;
      check(parent===prev,'身体父子关系错误 '+name);
    }
  }
}

function validateBody(body) {
  check(body?.format===MOTION_FORMAT&&body.standard===HUMANOID_RIG&&body.units==='m'&&
    body.upAxis==='Y'&&body.bodyType==='humanoid'&&body.rotationUnits==='degrees'&&body.skeleton?.root==='hips','无法识别的身体动作');
  check(Number.isInteger(body.frameCount)&&body.frameCount>=2&&body.frameCount<=100000&&
    Number.isFinite(body.durationSec)&&body.durationSec>0&&typeof body.loop==='boolean'&&Number.isFinite(body.fps)&&body.fps>=1&&body.fps<=240&&
    Math.abs(body.durationSec-(body.frameCount-(body.lastFrameAtEnd===true?1:0))/body.fps)<.05,'采样或时长无效');
  check(body.skeleton.jointCount===body.skeleton.joints?.length&&body.skeleton.joints[0]?.name==='hips','骨架数量或根关节无效');
  check(body.skeleton.joints[0].channels.some(c=>c.endsWith('position')),'缺少根位移');
  if (body.lastFrameAtEnd!==undefined) check(!body.loop&&body.lastFrameAtEnd===true&&
    Math.abs(body.durationSec-(body.frameCount-1)/body.fps)<1e-6,'末帧时刻标记无效');
  const info=body.movement;
  if (info!==undefined) {
    check(['in-place','travel'].includes(info?.mode)&&Number.isFinite(info.distanceMeters)&&
      info.distanceMeters>=0&&Number.isFinite(info.yawDegrees)&&Array.isArray(info.markers),'位移信息无效');
    if (info.pathXZ!==undefined) {
      check(Array.isArray(info.pathXZ)&&info.pathXZ.length>=2&&info.pathXZ.length<=100001&&
        info.pathXZ.every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite))&&
        info.pathXZ[0].every(v=>v===0)&&Math.abs(Math.hypot(...info.pathXZ.at(-1))-info.distanceMeters)<1e-6,
        '水平轨迹无效');
    }
    let last=-1;
    for (const mark of info.markers) {
      check(Number.isFinite(mark?.at)&&mark.at>=0&&mark.at<=body.durationSec&&mark.at>=last&&
        ['contact','lift','load','takeoff','apex','land','absorb','settled'].includes(mark.type)&&
        (!['contact','lift'].includes(mark.type)||['left','right'].includes(mark.side)),'动作标记无效');
      last=mark.at;
    }
    if (info.flight!==undefined) {
      check(!body.loop&&!!info.flight,'腾空范围无效');
      const {takeoff,land,ramp,distance}=info.flight;
      check([takeoff,land,ramp,distance].every(Number.isFinite)&&takeoff>=ramp&&
        ramp>0&&land>takeoff&&land+ramp<=body.durationSec&&distance===info.distanceMeters,'腾空范围无效');
    }
  }
  checkJoints(body.skeleton.joints);
  const compiled=compileMotion(body);
  checkRows(body.samples,body.frameCount,compiled.frameStride);
}

// A legacy motion.json is already a complete basic motion. Never rewrite its bytes on disk.
export function splitMotion(data) {
  check(data?.scope==null||data.scope==='motion-only','只接受动作数据');
  const bundle=data?.format===LAYER_FORMAT;
  const body=bundle?data.body:data;
  check(body?.worldRules==null&&data?.worldRules==null&&(body?.scope==null||body.scope==='motion-only'),'只接受动作数据');
  validateBody(body);
  if (!bundle) return {body};
  check(data.scope==='motion-only'&&data.worldRules===null,'缺少 motion-only 声明');
  check(data.layers&&typeof data.layers==='object'&&!Array.isArray(data.layers),'分层格式无效');
  const result={body};
  for (const [name,track] of Object.entries(data.layers)) {
    check(OPTIONAL.includes(name)&&track&&track.worldRules==null,'未知层或包含世界规则 '+name);
    if (name==='hands') {
      check(track.joints.length>0,'手指层为空');
      checkJoints(track.joints,true);
      const joints=body.skeleton.joints.concat(track.joints);
      compileMotion({skeleton:{joints}});
      checkRows(track.samples,body.frameCount,track.joints.reduce((n,j)=>n+j.channels.length,0));
    } else {
      const names=track.names;
      check(Array.isArray(names)&&names.length>0&&new Set(names).size===names.length&&
        names.every(n=>name==='face'?FACE.includes(n):muscleSlot(n)),'未知或重复的形态键');
      checkRows(track.samples,body.frameCount,names.length,true);
    }
    result[name]=track;
  }
  return result;
}

export function joinMotion({body,...layers}) {
  // Keep the same layer order when JSON is split and rejoined by the CLI.
  const entries=Object.entries(layers).sort(([a],[b])=>OPTIONAL.indexOf(a)-OPTIONAL.indexOf(b));
  const bundle={format:LAYER_FORMAT,scope:'motion-only',worldRules:null,body,layers:Object.fromEntries(entries)};
  splitMotion(bundle);
  return Object.keys(layers).length?bundle:body;
}

// Bake the same controls as the live character. One frame clock for every layer.
// End points are exclusive for loops, inclusive for one-shots.
export function bakeMotion(rig,id,fps=30,overrides={},mode='in-place') {
  check(Number.isFinite(fps)&&fps>=1&&fps<=120,'采样率无效');
  const clip=motionSpec(id), movement=movementInfo(clip,mode);
  const intervals=Math.max(2,Math.round(clip.duration*fps)), count=intervals+(clip.loop?0:1);
  const frames=Array.from({length:count},(_,i)=>sampleMotion(rig,id,
    i/intervals*clip.duration,overrides,mode));
  const joints=rig.joints.map(({name,parent,rest,channels})=>({name,parent,rest:[...rest],channels:[...channels]}));
  const core=joints.filter(j=>!fingerSlot(j.name));
  const stride=core.reduce((n,j)=>n+j.channels.length,0);
  const samples=frames.map(p=>Array.from(p.values,v=>roundNumber(v)));
  const body={
    format:MOTION_FORMAT,standard:HUMANOID_RIG,bodyType:'humanoid',units:'m',upAxis:'Y',rotationUnits:'degrees',
    fps:intervals/clip.duration,frameCount:count,durationSec:clip.duration,loop:!!clip.loop,
    ...(!clip.loop?{lastFrameAtEnd:true}:{}),movement,
    ...(clip.community?{source:provenance(clip,{layers:{}})}:{}),
    skeleton:{root:'hips',jointCount:core.length,joints:core},samples:samples.map(row=>row.slice(0,stride)),
  };
  if (clip.stride&&mode==='in-place') body.cycle={translationMeters:[0,0,clip.stride]};
  const parts={body};
  if (rig.layers.hands) parts.hands={joints:joints.slice(core.length),samples:samples.map(row=>row.slice(stride))};
  for (const layer of ['face','muscles']) {
    const names=Object.keys(frames[0].shapes).filter(n=>muscleSlot(n)===(layer==='muscles'));
    if (names.length) parts[layer]={names,samples:frames.map(f=>names.map(n=>roundNumber(f.shapes[n])))};
  }
  if (clip.community) {
    const info=provenance(clip,rig,overrides);
    for(const name of OPTIONAL) if (parts[name]) {
      parts[name].source={id:clip.id,processing:info[name==='hands'?'fingers':name]};
    }
  }
  return joinMotion(parts);
}

// Add this signed X/Z vector to an exported frame, including completed cycles.
export function externalDisplacement(body,seconds) {
  check(Number.isFinite(seconds)&&seconds>=0,'时间无效');
  const info=body.movement;
  if (!info?.pathXZ) return [0,externalTravel(body,seconds)];
  const cycles=seconds/body.durationSec;
  const t=info.mode==='travel'?(body.loop?Math.floor(cycles):0):cycles;
  return pathAt(info.pathXZ,t,body.loop);
}

// Horizontal displacement to add to the sampled frame, in local +Z metres.
// With a travel loop each frame already includes the current cycle's advance.
export function externalTravel(body,seconds) {
  check(Number.isFinite(seconds)&&seconds>=0,'时间无效');
  const info=body.movement;
  if (info?.pathXZ) return externalDisplacement(body,seconds)[1];
  if (!info) return 0; // Earlier v1 packs define their own root conventions.
  if (info.mode==='travel') {
    return body.loop?Math.floor(seconds/body.durationSec+1e-9)*info.distanceMeters:0;
  }
  if (info.flight) return travelAt({flight:info.flight},seconds);
  const cycles=seconds/body.durationSec;
  return info.distanceMeters*(body.loop?cycles:Math.min(1,cycles));
}

// A consumer without morphs or fingers gets the exact original body samples.
export function openMotion(data,options='basic') {
  const flags=selectLayers(options);
  const {body,hands,...shapes}=splitMotion(data);
  const fingers=flags.hands&&hands;
  const joints=body.skeleton.joints.concat(fingers?hands.joints:[]);
  const rig=compileMotion({skeleton:{joints}});
  return {rig,body,frame(index) {
    check(Number.isInteger(index)&&index>=0&&index<body.frameCount,'帧序号越界');
    const values=fingers?body.samples[index].concat(hands.samples[index]):body.samples[index];
    const weights={};
    for (const [layer,track] of Object.entries(shapes)) if (flags[layer]) {
      track.names.forEach((n,i)=>{weights[n]=track.samples[index][i];});
    }
    return {...solveFrame(rig,values),shapes:weights};
  }};
}

export async function fingerprints(data) {
  const {body,...layers}=splitMotion(data);
  // Exclude filename, title, author and per-package metadata. Include rest axes,
  // root travel and frame rate: a new take of a similar gesture needs human review.
  const {fps,loop,samples,cycle,skeleton}=body;
  const joints=skeleton.joints.map(({name,parent,channels,rest})=>({name,parent,channels,rest}));
  const key=await sha256Hex(stableStringify({fps,loop:!!loop,samples,joints,travel:body.movement?.pathXZ??cycle?.translationMeters??null}));
  const result={body:key};
  for (const [name,{source,...track}] of Object.entries(layers)) result[name]=await sha256Hex(stableStringify(track));
  return result;
}

export function compareTracks(candidate,existing) {
  if (candidate.body!==existing.body) return 'new';
  return OPTIONAL.some(k=>candidate[k]&&candidate[k]!==existing[k])?'extension':'duplicate';
}
