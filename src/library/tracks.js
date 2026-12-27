import { MOTION_FORMAT } from '../core/pack.js';
import { HUMANOID_RIG, REQUIRED_SLOTS, SLOT_BY_NAME } from '../core/humanoid.js';
import { compileMotion, solveFrame, roundNumber } from '../core/fk.js';
import { sha256Hex, stableStringify } from '../core/hash.js';
import { FACE } from '../performer/face.js';
import { OPTIONAL, fingerSlot, muscleSlot, selectLayers } from './layers.js';
import { MOTIONS, sampleMotion } from './compose.js';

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
    Number.isFinite(body.durationSec)&&typeof body.loop==='boolean'&&Number.isFinite(body.fps)&&body.fps>=1&&body.fps<=240&&
    Math.abs(body.durationSec-body.frameCount/body.fps)<.05,'采样或时长无效');
  check(body.skeleton.jointCount===body.skeleton.joints?.length&&body.skeleton.joints[0]?.name==='hips','骨架数量或根关节无效');
  check(body.skeleton.joints[0].channels.some(c=>c.endsWith('position')),'缺少根位移');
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
  const bundle={format:LAYER_FORMAT,scope:'motion-only',worldRules:null,body,layers};
  splitMotion(bundle);
  return Object.keys(layers).length?bundle:body;
}

// Bake the same controls as the live character. One frame clock for every layer.
// End points are exclusive for loops, inclusive for one-shots.
export function bakeMotion(rig,id,fps=30,overrides={}) {
  check(Number.isFinite(fps)&&fps>=1&&fps<=120,'采样率无效');
  const clip=MOTIONS[id], count=Math.max(2,Math.round(clip.duration*fps));
  const frames=Array.from({length:count},(_,i)=>sampleMotion(rig,id,
    i/(clip.loop?count:count-1)*clip.duration,overrides));
  const joints=rig.joints.map(({name,parent,rest,channels})=>({name,parent,rest,channels}));
  const core=joints.filter(j=>!fingerSlot(j.name));
  const stride=core.reduce((n,j)=>n+j.channels.length,0);
  const samples=frames.map(p=>Array.from(p.values,v=>roundNumber(v)));
  const body={
    format:MOTION_FORMAT,standard:HUMANOID_RIG,bodyType:'humanoid',units:'m',upAxis:'Y',rotationUnits:'degrees',
    fps:count/clip.duration,frameCount:count,durationSec:clip.duration,loop:!!clip.loop,
    skeleton:{root:'hips',jointCount:core.length,joints:core},samples:samples.map(row=>row.slice(0,stride)),
  };
  if (clip.stride) body.cycle={translationMeters:[0,0,clip.stride]};
  const parts={body};
  if (rig.layers.hands) parts.hands={joints:joints.slice(core.length),samples:samples.map(row=>row.slice(stride))};
  for (const layer of ['face','muscles']) {
    const names=Object.keys(frames[0].shapes).filter(n=>muscleSlot(n)===(layer==='muscles'));
    if (names.length) parts[layer]={names,samples:frames.map(f=>names.map(n=>roundNumber(f.shapes[n])))};
  }
  return joinMotion(parts);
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
  const key=await sha256Hex(stableStringify({fps,loop:!!loop,samples,joints,travel:cycle?.translationMeters??null}));
  const result={body:key};
  for (const [name,track] of Object.entries(layers)) result[name]=await sha256Hex(stableStringify(track));
  return result;
}

export function compareTracks(candidate,existing) {
  if (candidate.body!==existing.body) return 'new';
  return OPTIONAL.some(k=>candidate[k]&&candidate[k]!==existing[k])?'extension':'duplicate';
}
