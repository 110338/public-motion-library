import { createRig,clamp } from '../src/performer/rig.js';
import { buildModel } from '../src/performer/model.js';
import { inspectPose } from '../src/performer/body.js';
import { CLIPS } from '../src/performer/clips.js';
import { OPTIONAL,selectLayers } from '../src/library/layers.js';
import { MOTIONS,sampleMotion } from '../src/library/compose.js';
import { exportGlb } from '../src/library/gltf.js';
import { enrichMotion } from '../src/library/enrich.js';
import { readSource, classify } from '../src/library/intake.js';
import { bakeMotion, splitMotion } from '../src/library/tracks.js';
import { stage } from './stage.js';

const $=id=>document.getElementById(id);
const ids=Object.keys(MOTIONS);
let rig,mesh,person='heng',motion='wave',time=.98,playing=true,bones=false;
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
  pitch=shot==='full'?.095:.02;
  mark('camera',shot);
}
function overrides() {
  const o={};
  if ($('faceSource').value && rig.layers.face) o.face=$('faceSource').value;
  if ($('handSource').value && rig.layers.hands) o.rightFingers=$('handSource').value;
  return o;
}
function select(id) {
  motion=id;time=0;
  mark('list',id);
  const spec=MOTIONS[id];
  $('slug').textContent=String(ids.indexOf(id)+1).padStart(2,'0')+' / '+id.toUpperCase();
  $('title').textContent=spec.title;
  $('subtitle').textContent=spec.duration.toFixed(2)+' 秒 · '+(spec.loop?'循环':'单次');
  $('faceSource').value='';$('handSource').value='';
}
function draw() {
  const ruler=$('viewport'),ratio=Math.min(2,window.devicePixelRatio||1);
  const width=Math.round(ruler.clientWidth*ratio),height=Math.round(ruler.clientHeight*ratio);
  const pose=sampleMotion(rig,motion,time,overrides());
  const spec=MOTIONS[motion];
  render(rig,mesh,pose,{width,height,yaw,pitch,shot,zoom,bones,offset:(spec.stride??0)*time/spec.duration});
  const diag=inspectPose(rig,pose);
  $('time').textContent=time.toFixed(2)+' s';
  $('seek').value=Math.round(time/spec.duration*1000);
  $('contact').textContent=diag.support.length===2?'双脚':diag.support.includes('left')?'左脚':diag.support.includes('right')?'右脚':'腾空';
  $('limits').textContent=diag.limits.length?'已限幅 '+diag.limits.length+' 项':'范围内';
  $('bend').textContent=Math.round(-pose.angles.rightLowerArm[0])+'°';
  $('toggle').textContent=playing?'Ⅱ':'▶';
}
function frame(now) {
  if (playing) {
    time=(time+Math.min(.1,(now-last)/1000)*Number($('speed').value))%MOTIONS[motion].duration;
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
click('list',id=>{select(id);playing=true;});
for (const key of OPTIONAL) $(key).onchange=()=>{changeModel();draw();};
$('toggle').onclick=()=>{playing=!playing;draw();};
$('seek').oninput=()=>{playing=false;time=Number($('seek').value)*MOTIONS[motion].duration/1000;draw();};
$('skeleton').onclick=()=>{
  bones=!bones;$('skeleton').classList.toggle('active',bones);
  $('skeleton').setAttribute('aria-pressed',bones);draw();
};
$('reset').onclick=()=>{camera('full');draw();};
document.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!['SELECT','BUTTON','INPUT'].includes(e.target.tagName)){e.preventDefault();$('toggle').click();}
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
function download(format) {
  const bits=format==='glb'?exportGlb(rig,mesh,[motion],30,overrides()):JSON.stringify(bakeMotion(rig,motion,30,overrides()));
  saveBlob(bits,[person,motion,'body',...OPTIONAL.filter(k=>rig.layers[k])].join('-')+'.'+format,format);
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
  saveBlob(exportGlb(rig,mesh),[person,'all','body',...OPTIONAL.filter(k=>rig.layers[k])].join('-')+'.glb','glb');
  $('note').textContent='已导出 '+ids.length+' 段原动作，保留所选分层。';
};
$('json').onclick=()=>download('json');
window.addEventListener('resize',draw);
changeModel();select(motion);time=.92;camera('full');draw();requestAnimationFrame(frame);
