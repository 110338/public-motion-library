import { createRig,clamp } from '../src/performer/rig.js';
import { buildModel } from '../src/performer/model.js';
import { inspectPose } from '../src/performer/body.js';
import { motionMarkers, travelAt } from '../src/performer/locomotion.js';
import { CLIPS } from '../src/performer/clips.js';
import { OPTIONAL,selectLayers } from '../src/library/layers.js';
import { MOTIONS,sampleMotion } from '../src/library/compose.js';
import { exportGlb } from '../src/library/gltf.js';
import { enrichMotion } from '../src/library/enrich.js';
import { readSource, classify } from '../src/library/intake.js';
import { bakeMotion, splitMotion } from '../src/library/tracks.js';
import { CUES, createPlayer } from '../examples/events.js';
import { stage } from './stage.js';

const $=id=>document.getElementById(id);
const ids=Object.keys(MOTIONS);
let rig,mesh,person='heng',motion='run',time=0,playing=true,bones=false;
let cycles=0,markers=[];
let player=null,trialTime=0,trail=[];
let shot='full',yaw=-.24,pitch=.095,zoom=1,last=performance.now();
const render=stage($('bg'),$('gl'),$('bones'));
function mark(parent,id) {
  for (const b of $(parent).querySelectorAll('button')) {
    const on=b.dataset.id===id;
    b.classList.toggle('active',on);
    b.setAttribute('aria-pressed',on);
  }
}
function changeModel() {
  const options=Object.fromEntries(OPTIONAL.map(k=>[k,$(k).checked]));
  rig=createRig(person,options);
  mesh=buildModel(rig);
  if(player) restart();
  mark('people',person);
  mark('levels',OPTIONAL.every(k=>options[k])?'full':OPTIONAL.some(k=>options[k])?'custom':'basic');
  $('count').textContent=rig.joints.length+' 骨';
  $('faceSource').disabled=!options.face;
  $('handSource').disabled=!options.hands;
  $('note').textContent=Object.keys(mesh.deltas).length+' 个修形 · '+(mesh.indices.length/3).toLocaleString()+' 个三角面';
}
function camera(next) {
  shot=next; zoom=1;
  yaw=shot==='face'?0:shot==='right'?-.35:shot==='left'?.35:-.24;
  if (shot==='full'&&(MOTIONS[motion].stride||MOTIONS[motion].flight)) yaw=-1.19;
  pitch=shot==='full'?.095:.02;
  mark('camera',shot);
}
function overrides() {
  const o={};
  if ($('faceSource').value && rig.layers.face) o.face=$('faceSource').value;
  if ($('handSource').value && rig.layers.hands) o.rightFingers=$('handSource').value;
  return o;
}
const phaseText={contact:'着地',lift:'离地',load:'蓄力',takeoff:'起跳',apex:'最高点',land:'落地',absorb:'缓冲',settled:'转定'};
const sideText={left:'左脚',right:'右脚'};
function seekTo(at) {
  playing=false;
  time=clamp(at,0,MOTIONS[motion].duration);
  draw();
}
function select(id) {
  player=null;document.body.classList.remove('trying');
  markTrialMode(false);
  motion=id;time=0;cycles=0;
  camera('full');
  mark('list',id);
  const spec=MOTIONS[id];
  $('slug').textContent=String(ids.indexOf(id)+1).padStart(2,'0')+' / '+id.toUpperCase();
  $('title').textContent=spec.title;
  $('subtitle').textContent=spec.duration.toFixed(2)+' 秒 · '+(spec.loop?'循环':'单次');
  $('faceSource').value='';$('handSource').value='';
  $('markers').replaceChildren();
  markers=motionMarkers(spec).map(({at,type,side})=>{
    const label=(sideText[side]??'')+phaseText[type];
    const button=document.createElement('button');
    button.textContent=label;
    button.title=at.toFixed(3)+' s';
    button.onclick=()=>seekTo(at);
    $('markers').append(button);
    return {at,button,label};
  });
}
function markTrialMode(active) {
  $('tryEvents').classList.toggle('active',active);
  $('tryEvents').setAttribute('aria-pressed',active);
  $('tryEvents').textContent=active?'退出试走':'连续试走';
}
function restart() {
  player=createPlayer(rig,CUES,.22,'travel');
  trialTime=0;trail=[[0,0,0]];last=performance.now();
  document.body.classList.add('trying');
  markTrialMode(true);
  mark('list','');
  camera('full');
  yaw=-.84;pitch=.20;
}
function trial(width,height) {
  const pose=player.sample(trialTime);
  const {id,position,heading,transition,queuedId}=pose.motion;
  const prev=trail.at(-1);
  if(Math.hypot(position[0]-prev[0],position[2]-prev[2])>.035) {
    trail.push(position);
    if(trail.length>280) trail.shift();
  }
  render(rig,mesh,pose,{width,height,yaw,pitch,shot,zoom,bones,follow:position,air:true,trail});
  const diag=inspectPose(rig,pose);
  $('slug').textContent='EVENTS / '+id.toUpperCase();
  $('title').textContent=transition?'换步 · '+MOTIONS[id].title:MOTIONS[id].title;
  $('subtitle').textContent='X '+position[0].toFixed(2)+' m　Z '+position[2].toFixed(2)+' m';
  $('phase').textContent=queuedId?'下一步 · '+MOTIONS[queuedId].title:
    transition?'转移重心':diag.support.length===2?'双脚支撑':diag.support.length?sideText[diag.support[0]]+'支撑':'腾空';
  showContact(diag);
  $('metric').textContent='前进方向';
  const direction=MOTIONS[id].turnDegrees?pose.motion.facingDegrees:heading;
  $('bend').textContent=((Math.round(direction)%360+360)%360)+'°';
  for(const b of $('trial').querySelectorAll('[data-id]')) {
    b.classList.toggle('active',CUES[b.dataset.id]===id);
    b.classList.toggle('queued',CUES[b.dataset.id]===queuedId);
    b.setAttribute('aria-pressed',CUES[b.dataset.id]===id);
  }
}
function showContact(diag) {
  $('contact').textContent=diag.support.length===2?'双脚':diag.support.length?sideText[diag.support[0]]:'腾空';
  $('limits').textContent=diag.limits.length?'已限幅 '+diag.limits.length+' 项':'范围内';
}
function draw() {
  const ruler=$('viewport'),ratio=Math.min(2,window.devicePixelRatio||1);
  const width=Math.round(ruler.clientWidth*ratio),height=Math.round(ruler.clientHeight*ratio);
  if(player) return trial(width,height);
  const mode=$('mode').value,spec=MOTIONS[motion];
  const pose=sampleMotion(rig,motion,time,overrides(),mode);
  const distance=mode==='travel'?travelAt(spec,spec.duration):0;
  const offset=mode==='in-place'?travelAt(spec,time+cycles*spec.duration):0;
  render(rig,mesh,pose,{width,height,yaw,pitch,shot,zoom,bones,offset,distance,air:!!spec.flight});
  const diag=inspectPose(rig,pose);
  $('time').textContent=time.toFixed(2)+' s';
  $('seek').value=Math.round(time/spec.duration*1000);
  showContact(diag);
  const active=markers.findLast(m=>m.at<=time+1e-9);
  for(const m of markers) m.button.classList.toggle('past',m===active);
  const feet=$('contact').textContent;
  $('phase').textContent=spec.turnDegrees||spec.stride?feet+(feet==='腾空'?'':'支撑'):
    spec.flight?(active?.label??'准备'):'';
  if (spec.turnDegrees) {
    $('metric').textContent='转身角度';
    $('bend').textContent=Math.round(Math.abs(pose.angles.hips[1]))+'° / '+Math.abs(spec.turnDegrees)+'°';
  } else if (spec.stride||spec.flight?.distance) {
    $('metric').textContent=mode==='travel'?'已前进':'建议外部位移';
    $('bend').textContent=travelAt(spec,time).toFixed(2)+' / '+travelAt(spec,spec.duration).toFixed(2)+' m';
  } else if (spec.flight) {
    $('metric').textContent='髋部高度变化';
    $('bend').textContent=((pose.root[1]-rig.height)*100).toFixed(1)+' cm';
  } else {
    $('metric').textContent='右肘弯曲';
    $('bend').textContent=Math.round(-pose.angles.rightLowerArm[0])+'°';
  }
  $('toggle').textContent=playing?'Ⅱ':'▶';
}
function frame(now) {
  if (player) {
    trialTime+=clamp((now-last)/1000,0,.10);
    draw();
  } else if (playing) {
    const spec=MOTIONS[motion];
    time+=clamp((now-last)/1000,0,.1)*Number($('speed').value);
    if(time>=spec.duration) {
      if (spec.loop&&(!spec.stride||$('mode').value==='in-place')) {time-=spec.duration;cycles++;}
      else {time=spec.duration;playing=false;}
    }
    draw();
  }
  last=now;
  requestAnimationFrame(frame);
}
function click(group,fn) {
  $(group).onclick=e=>{if (e.target.dataset.id) {fn(e.target.dataset.id);draw();}};
}
for (const name of new Set(Object.values(MOTIONS).map(v=>v.group))) {
  const title=document.createElement('h3'),group=document.createElement('section');
  title.textContent=name;
  if (name==='组合') group.className='combo';
  for (const id of ids.filter(k=>MOTIONS[k].group===name)) {
    const b=document.createElement('button');b.textContent=MOTIONS[id].title;b.dataset.id=id;group.append(b);
  }
  $('list').append(title,group);
}
$('total').textContent=ids.length+' 段';
for(const [id,sources] of [['faceSource',['smile','glance','shake','startle','nod','idle']],['handSource',['wave','fist','count','point','grip','offer']]]) {
  $(id).add(new Option('跟随原动作',''));
  for(const source of sources) $(id).add(new Option(CLIPS[source].title,source));
  $(id).onchange=draw;
}
click('people',id=>{person=id;changeModel();});
click('levels',id=>{for(const key of OPTIONAL) $(key).checked=selectLayers(id)[key];changeModel();});
click('camera',camera);
click('trial',event=>player.trigger(event,trialTime));
$('tryEvents').onclick=()=>{
  if(player){select(motion);playing=true;}
  else restart();
  draw();
};
$('restart').onclick=()=>{restart();draw();};
$('leave').onclick=()=>$('tryEvents').click();
click('list',id=>{select(id);playing=true;});
for (const key of OPTIONAL) $(key).onchange=()=>{changeModel();draw();};
$('toggle').onclick=()=>{
  if(time>=MOTIONS[motion].duration){time=0;cycles=0;}
  last=performance.now();playing=!playing;draw();
};
$('seek').oninput=()=>seekTo(Number($('seek').value)*MOTIONS[motion].duration/1000);
$('prev').onclick=()=>seekTo(time-1/60);
$('next').onclick=()=>seekTo(time+1/60);
$('mode').onchange=()=>{time=0;cycles=0;last=performance.now();playing=true;draw();};
$('front').onclick=()=>{camera('full');yaw=0;draw();};
$('profile').onclick=()=>{camera('full');yaw=-Math.PI/2;pitch=.04;draw();};
$('skeleton').onclick=()=>{
  bones=!bones;$('skeleton').classList.toggle('active',bones);
  $('skeleton').setAttribute('aria-pressed',bones);draw();
};
$('reset').onclick=()=>{camera('full');if(player){yaw=-.84;pitch=.2;}draw();};
document.addEventListener('keydown',e=>{
  if($('intake').open||['SELECT','INPUT'].includes(e.target.tagName)) return;
  if(player) {
    const event={ArrowUp:'walk',ArrowDown:'rest',ArrowLeft:'turnLeft',ArrowRight:'turnRight',KeyR:'run',KeyJ:'jumpForward'}[e.code];
    if(event&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey) {
      e.preventDefault();player.trigger(event,trialTime);draw();
    }
    return;
  }
  const button={Space:'toggle',ArrowLeft:'prev',ArrowRight:'next'}[e.code];
  if(button&&!(e.code==='Space'&&e.target.tagName==='BUTTON')){e.preventDefault();$(button).click();}
});
const canvas=$('bones');
let grab;
canvas.onpointerdown=e=>{grab=[e.clientX,e.clientY,yaw,pitch];canvas.setPointerCapture(e.pointerId);};
canvas.onpointermove=e=>{
  if(!grab)return;
  yaw=grab[2]-(e.clientX-grab[0])*.012;
  pitch=clamp(grab[3]+(e.clientY-grab[1])*.009,-1.3,1.3);draw();
};
canvas.onlostpointercapture=()=>{grab=null;};
canvas.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.0015),.5,2.8);draw();};
function filename(id,format) {
  return [person,id,'body',...OPTIONAL.filter(k=>rig.layers[k]),$('mode').value].join('-')+'.'+format;
}
function download(format) {
  const mode=$('mode').value;
  const bits=format==='glb'?exportGlb(rig,mesh,[motion],60,overrides(),mode):
    JSON.stringify(bakeMotion(rig,motion,60,overrides(),mode));
  saveBlob(bits,filename(motion,format),format);
}
function saveBlob(bits,name,format='json') {
  const url=URL.createObjectURL(new Blob([bits],{type:format==='glb'?'model/gltf-binary':'application/json'}));
  const link=document.createElement('a');
  link.download=name;
  link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
$('checkFile').onclick=()=>$('intake').showModal();
$('dialogClose').onclick=()=>$('intake').close();
let sequence=0;
$('file').onchange=async()=>{
  const seq=++sequence;
  const file=$('file').files[0];
  $('parts').replaceChildren();
  if (!file) return;
  $('status').textContent='正在读取…';
  try {
    if (file.size>32*1024*1024) throw new Error('文件超过 32 MB，请使用本地命令行处理。');
    const {motion:data,warnings}=readSource(file.name,await file.text());
    const tracks=splitMotion(data);
    const result=await classify(data,libraryIndex);
    if(seq!==sequence) return;
    const {body}=tracks;
    const labels={body:'基础身体',hands:'手指',face:'表情',muscles:'肌肉'};
    const status=result.kind==='duplicate'?'已有相同数据 · '+result.match:
      result.kind==='extension'?'可补充 '+result.match+' · '+result.changes.map(k=>labels[k]).join('、'):
      '目录中未发现相同数据';
    $('status').textContent=[status,body.skeleton.joints.length+' 根身体骨骼 · '+body.frameCount+' 帧 · '+body.durationSec.toFixed(2)+' 秒',...warnings].join('\n');
    for (const [key,track] of Object.entries(tracks)) {
      const b=document.createElement('button');
      b.textContent='下载'+labels[key];
      b.onclick=()=>saveBlob(JSON.stringify(track),key+'.json');
      $('parts').append(b);
    }
    const missing=OPTIONAL.filter(k=>rig.layers[k]&&!tracks[k]);
    if(missing.length) {
      const add=document.createElement('button');
      add.className='primary';
      add.textContent='用「'+MOTIONS[motion].title+'」补齐'+missing.map(k=>labels[k]).join('、')+' · 下载 JSON';
      add.onclick=()=>{
        const enriched=enrichMotion(data,motion,rig.layers,overrides());
        saveBlob(JSON.stringify(enriched),'enhanced-'+motion+'.json');
      };
      $('parts').append(add);
    }
  } catch(error) {
    if(seq===sequence) $('status').textContent='无法读取 · '+error.message;
  }
};
$('save').onclick=()=>download('glb');
$('all').onclick=()=>{
  saveBlob(exportGlb(rig,mesh,ids,60,{},$('mode').value),filename('all','glb'),'glb');
  $('note').textContent='已导出 '+ids.length+' 段原动作，保留所选分层。';
};
$('json').onclick=()=>download('json');
window.addEventListener('resize',draw);
changeModel();select(motion);time=.29;draw();last=performance.now();requestAnimationFrame(frame);
