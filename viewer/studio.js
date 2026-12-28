import { createRig,clamp } from '../src/performer/rig.js';
import { buildModel } from '../src/performer/model.js';
import { estimateBalance } from '../src/performer/balance.js';
import { balanceTrail,drawPlan } from './guides.js';
import { inspectPose } from '../src/performer/body.js';
import { motionMarkers, travelAt } from '../src/performer/locomotion.js';
import { CLIPS } from '../src/performer/clips.js';
import { OPTIONAL,selectLayers } from '../src/library/layers.js';
import { MOTIONS,sampleMotion } from '../src/library/compose.js';
import { installCommunity, pathAt } from '../src/library/community.js';
import { balanceStance, openStance } from '../src/performer/figure-pose.js';
import { referencePose } from '../src/performer/reference.js';
import { SLOT_BY_NAME } from '../src/core/humanoid.js';
import { exportGlb, exportFigureGlb, exportReferenceGlb } from '../src/library/gltf.js';
import { enrichMotion } from '../src/library/enrich.js';
import { readSource, classify } from '../src/library/intake.js';
import { bakeMotion, splitMotion } from '../src/library/tracks.js';
import { CUES, createPlayer } from '../examples/events.js';
import { stage } from './stage.js';

const $=id=>document.getElementById(id);
const community=installCommunity(communityIndex,communityBytes);
const library={...MOTIONS,...community};
let rig,mesh,person='xian',motion='walk',time=0,playing=false,bones=false;
let study='',paper=false,gravity=false,support=false,customFace=false;
const historyLine=balanceTrail();
let cycles=0,markers=[];
let player=null,trialTime=0,trail=[];
let shot='full',yaw=-.24,pitch=.095,zoom=1,last=performance.now();
const render=stage($('bg'),$('gl'),$('bones'));
let landmarks=false,points=[],selected='',reference=false,frameBounds;
let bank='local',previousShot;
const localIds=Object.keys(MOTIONS),externalIds=Object.keys(community);
const accessNames=Object.values(communityIndex.native).flatMap(n=>n.tracks);
const byClip=new Map(externalIds.map(id=>[id,accessNames.filter(row=>row.id===id).map(r=>r.name).join(' ')]));
function drawList() {
  const external=bank==='community',query=$('search').value.toLowerCase().trim(),group=$('category').value;
  const matches=external?externalIds.filter(id=>{
    const s=library[id];
    const words=[s.title,id,s.original,s.group,s.source.author,s.source.title,byClip.get(id)]
      .join(' ').toLowerCase().replaceAll(/[_-]/g,' ');
    return (!group||s.group===group)&&query.split(/[\s_-]+/).every(word=>words.includes(word));
  }):localIds;
  mark('bank',bank);
  $('filters').hidden=!external;
  $('total').textContent=matches.length+' 段';
  $('list').replaceChildren();
  if(!matches.length) {
    const empty=document.createElement('p');empty.textContent='没有匹配的动作，试试其他名称或类别。';$('list').append(empty);
  }
  for (const name of new Set(matches.map(id=>library[id].group))) {
    const title=document.createElement('h3'),section=document.createElement('section');
    title.textContent=name;
    section.className=external?'external':name==='组合'?'combo':'';
    for (const id of matches.filter(k=>library[k].group===name)) {
      const s=library[id],b=document.createElement('button');
      b.textContent=s.title;b.dataset.id=id;b.title=s.original??id;
      if(external) {
        const label=document.createElement('span');label.textContent=(s.loop?'↻ ':'')+s.duration.toFixed(2)+'s';
        b.append(label);
      }
      section.append(b);
    }
    $('list').append(title,section);
  }
  mark('list',player?'':motion);
  $('list').scrollTop=0;
  return matches;
}
function visibleSource(spec) {
  const isExternal=!!spec.community;
  $('origin').hidden=!isExternal||reference;
  $('all').textContent=isExternal?'下载「'+spec.group+'」'+categoryClips().length+' 段 · GLB':
    '下载内置 '+localIds.length+' 段 · GLB';
  if(!isExternal)return;
  $('nativeName').textContent=spec.original;
  $('author').textContent=spec.source.author+' ↗';
  $('author').href=spec.source.url;
  const notes=['来源 CC0',spec.joints===53?'原片指法':'补配手型'];
  if(spec.tags.includes('prop'))notes.push('需配道具');
  if(spec.tags.includes('seat'))notes.push('需配座椅');
  if(spec.tags.includes('ledge'))notes.push('平台 1 m');
  if(spec.tags.includes('water'))notes.push('水面高 1.45 m');
  if(spec.tags.includes('air'))notes.push('空中片段');
  if(spec.path)notes.push('可选位移');
  $('sourceInfo').textContent=notes.join(' · ');
}
function categoryClips() {
  return externalIds.filter(id=>community[id].group===library[motion].group);
}
function syncViews() {
  const inspecting=!!study&&!reference;
  document.body.classList.toggle('inspection',inspecting);
  mark('views',reference||player?'':study||'motion');
  for(const el of $('views').querySelectorAll('button'))el.hidden=el.dataset.id!=='motion'&&(!mesh.measure||!!player);
  $('views').hidden=!!player;
  $('studyFoot').hidden=!inspecting;
  $('stanceSave').hidden=!inspecting;
  $('studyHint').textContent=study==='measure'?'相邻刻度为一个头高 · 拖动转向':'拖动旋转人物 · 滚轮缩放';
  $('playStudy').textContent='▶　播放'+library[motion].title;
  $('faceHint').textContent=mesh.measure?'打开五官与表情，关闭显示素面':'视线、眉眼、嘴型与眨眼';
  $('faceSource').disabled=inspecting||reference||!rig.layers.face;
  $('handSource').disabled=inspecting||reference||!rig.layers.hands;
  $('reference').textContent=reference?(study?'返回造型':'返回动作'):'T 姿势';
  $('model').textContent='T 姿势 GLB';
  $('stanceSave').textContent=study==='balance'?'下载当前造型 · GLB':'下载直立站姿 · GLB';
  mark('list',player||inspecting||reference?'':motion);
}

function inspect(view) {
  if(!mesh.measure||!['balance','measure'].includes(view))return;
  if(player){player=null;markTrialMode(false);document.body.classList.remove('trying');}
  setReference(false);
  study=view;playing=false;frameBounds=null;
  syncViews();camera('full');
}

function setReference(on) {
  reference=on;frameBounds=null;
  document.body.classList.toggle('calibration',on);
  $('reference').classList.toggle('active',on);
  $('reference').setAttribute('aria-pressed',on);
  for(const id of ['save','json','all','prev','next','seek','toggle','speed']) $(id).disabled=on;
  $('markers').hidden=on;
  const noPath=library[motion].community&&!library[motion].path;
  if(noPath)$('mode').value='in-place';
  $('mode').disabled=on||!!noPath;
  $('reference').textContent=on?'返回动作':'T 姿势';
  $('faceSource').disabled=on||!rig.layers.face;
  $('handSource').disabled=on||!rig.layers.hands;
  if (on) {
    previousShot={playing,shot,yaw,pitch,zoom};
    playing=false;camera('full');yaw=0;pitch=.02;
    $('slug').textContent='REFERENCE / T';
    $('title').textContent='绑定姿势';
    $('subtitle').textContent='选择「T 姿势 GLB」下载';
    $('phase').textContent='';
    $('origin').hidden=true;
  }
  syncViews();
}
function jointLabel(name) {
  const body=SLOT_BY_NAME.get(name);
  if (body) return body.label;
  const match=/^(left|right)(Thumb|Index|Middle|Ring|Little)([123])$/.exec(name);
  const fingers={Thumb:'拇指',Index:'食指',Middle:'中指',Ring:'无名指',Little:'小指'};
  return match?(match[1]==='left'?'左':'右')+fingers[match[2]]+' · '+match[3]:name;
}
const contactName={Hand:'手掌',Knee:'膝',Elbow:'肘部',Leg:'腿部',Shoulder:'肩部',trunk:'躯干',pelvis:'骨盆',head:'头部',
  sole:'脚掌',heel:'脚跟',forefoot:'前掌',edge:'脚侧',instep:'脚背',Forearm:'前臂',Thigh:'大腿'};
function contactLabel(p) {
  const side=p.id.startsWith('left')?'左':p.id.startsWith('right')?'右':'';
  return side+contactName[p.region==='contact'?p.id.replace(/^(left|right)/,''):p.region];
}
function overlay(pose,options) {
  const spec=library[motion],still=reference||!!study;
  const tags=spec.community&&!still&&!player?['community',...spec.tags]:[];
  const balance=gravity?estimateBalance(rig,pose):null;
  const mode=$('mode').value;
  let history=[];
  if(gravity&&!still){
    if(player)history=historyLine.live(trialTime,balance.center);
    else history=historyLine.clip(rig,motion,mode,time+cycles*spec.duration,balance.center);
  }
  let patches=[];
  points=render(rig,mesh,pose,{...options,dark:!paper,ink:paper,landmarks,selected,
    support,balance,history,tags,onContact:list=>{patches=list;}});
  // One geometric test feeds both the green overlay and the permanent
  // foot readout, even if the overlay itself is switched off.
  const feet=patches.filter(p=>p.id.endsWith('Foot'));
  const airborne=tags.includes('air')||!spec.community||spec.flight||!!player;
  $('contact').textContent=tags.includes('water')?'水中':feet.length===2?'双脚':
    feet.length?sideText[feet[0].id.slice(0,-4)]:airborne&&!patches.length?'腾空':'未触地';
  $('readout').hidden=!gravity&&!support;
  $('massInfo').hidden=!gravity;
  $('contactInfo').hidden=!support;
  if(gravity) {
    $('massInfo').textContent='重心高 '+(balance.center[1]*100).toFixed(1)+' cm　距双踝中点 '+(balance.distance*100).toFixed(1)+' cm';
    const [dx,dz]=balance.offset.map(v=>(v*100).toFixed(1));
    $('massInfo').title='按身体分段质量估算。红点是重心，红圈是地面投影，白点是双踝中点。相对中点 X '+dx+' cm，Z '+dz+' cm';
  }
  if(support) {
    const text=tags.includes('water')?'水中 · 不估算地面支撑':
      patches.length?'接地 · '+[...new Set(patches.map(contactLabel))].join(' / '):
      airborne?'腾空 · 无接地':'未检测到接地';
    $('contactInfo').textContent=text+(tags.includes('seat')?' · 不含座椅':'');
  }
  $('planBox').hidden=!support;
  if(support)drawPlan($('plan'),rig,pose,patches,balance,yaw);

  const current=points.find(p=>p.name===selected);
  const name=current?.name;
  $('jointName').textContent=current?jointLabel(name):'点选关节看位置';
  $('jointCoord').textContent=current?current.p.map((v,i)=>'XYZ'[i]+' '+v.toFixed(3)).join('  ')+' m':'';
}

// Bound the whole take once. The camera stays fixed during a jump, roll or
// change of support. Only horizontal travel is followed for long tracks.
function framing(spec,pose,width,height) {
  if(shot!=='full'||(!spec.community&&!reference))return {};
  if(!frameBounds) {
    const low=[Infinity,Infinity,Infinity],high=low.map(()=>-Infinity);
    const samples=reference?0:Math.min(50,spec.frames-1);
    for(let i=0;i<=samples;i++){
      const f=reference?pose:sampleMotion(rig,motion,spec.duration*i/samples);
      for(let j=0;j<23;j++) {
        const name=rig.joints[j].name;
        const r=name==='head'?.23:name.endsWith('Hand')?.19:name.endsWith('Foot')?.16:.09;
        for(let k=0;k<3;k++){
          low[k]=Math.min(low[k],f.positions[j][k]-r);
          high[k]=Math.max(high[k],f.positions[j][k]+r);
        }
      }
    }
    frameBounds={center:low.map((v,k)=>(v+high[k])/2),size:high.map((v,k)=>v-low[k])};
  }
  const [sx,sy,sz]=frameBounds.size, center=frameBounds.center.slice();
  const advance=reference||$('mode').value!=='travel'?[0,0]:pathAt(spec.path,time/spec.duration,spec.loop);
  center[0]+=advance[0];center[2]+=advance[1];
  const span=sx*Math.abs(Math.cos(yaw))+sz*Math.abs(Math.sin(yaw));
  const floor=!reference&&spec.tags?.includes('floor');
  const projected=sy*Math.abs(Math.cos(pitch))+
    Math.abs(Math.sin(pitch))*(sz*Math.abs(Math.cos(yaw))+sx*Math.abs(Math.sin(yaw)));
  const factor=floor?Math.min(height/Math.max(1.12,projected*1.1),width/Math.max(1.45,span*1.16)):
    Math.min(height/Math.max(2.08,sy*1.19),width/Math.max(1.5,span*1.08));
  return {frameCenter:center,gridCenter:center,zoom:zoom*factor/Math.min(height/2.21,width/1.42)};
}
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
  mesh=buildModel(rig);frameBounds=null;
  historyLine.clear();
  if(study&&!mesh.measure) {
    study='';
    if(!reference){playing=true;camera('full');updateTitle(motion,library[motion]);}
    else previousShot.playing=true;
  }
  syncViews();
  if(player) restart();
  mark('people',person);
  mark('levels',OPTIONAL.every(k=>options[k])?'full':OPTIONAL.some(k=>options[k])?'custom':'basic');
  $('count').textContent=rig.joints.length+' 骨';

  $('note').textContent=Object.keys(mesh.deltas).length+' 个修形 · '+(mesh.indices.length/3).toLocaleString()+' 个三角面';
}
function camera(next) {
  shot=next; zoom=1;
  yaw=shot==='face'?0:shot==='right'?-.35:shot==='left'?.35:-.24;
  if (shot==='full'&&(library[motion].stride||library[motion].flight)) yaw=-.84;
  if (shot==='full'&&library[motion].community) yaw=-.60;
  if (reference&&shot==='full') yaw=0;
  pitch=shot==='full'?.095:.02;
  if(shot==='full'&&!reference&&library[motion].tags?.includes('floor')) {
    yaw=motion.startsWith('m-lie-')?1.3:motion.startsWith('m-sit-floor-')?-.25:-1.12;
    pitch=.21;
  }
  if (study&&!reference) {
    if(shot==='full')yaw=study==='balance'?-.29:0;
    pitch=study==='measure'?0:.054;
  }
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
  playing=false;cycles=0;
  time=clamp(at,0,library[motion].duration);
  draw();
}
function select(id) {
  study='';historyLine.clear();player=null;document.body.classList.remove('trying');
  markTrialMode(false);
  motion=id;time=0;cycles=0;last=performance.now();setReference(false);
  camera('full');
  mark('list',id);
  const spec=library[id];
  updateTitle(id,spec);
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
function updateTitle(id,spec) {
  visibleSource(spec);
  const serial=(spec.community?externalIds:localIds).indexOf(id)+1;
  $('slug').textContent=String(serial).padStart(spec.community?3:2,'0')+' / '+id.toUpperCase();
  $('title').textContent=spec.title;
  $('subtitle').textContent=spec.duration.toFixed(2)+' 秒 · '+(spec.loop?'循环':'单次');
}
function markTrialMode(active) {
  $('tryEvents').classList.toggle('active',active);
  $('tryEvents').setAttribute('aria-pressed',active);
  $('tryEvents').textContent=active?'退出试走':'连续试走';
}
function restart() {
  study='';historyLine.clear();setReference(false);
  player=createPlayer(rig,CUES,.22,'travel');
  trialTime=0;trail=[[0,0,0]];last=performance.now();
  document.body.classList.add('trying');
  markTrialMode(true);syncViews();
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
  overlay(pose,{width,height,yaw,pitch,shot,zoom,bones,follow:position,air:true,trail});
  const diag=inspectPose(rig,pose);
  $('slug').textContent='EVENTS / '+id.toUpperCase();
  $('title').textContent=transition?'换步 · '+library[id].title:library[id].title;
  $('subtitle').textContent='X '+position[0].toFixed(2)+' m　Z '+position[2].toFixed(2)+' m';
  $('phase').textContent=queuedId?'下一步 · '+library[queuedId].title:
    transition?'转移重心':diag.support.length===2?'双脚支撑':diag.support.length?sideText[diag.support[0]]+'支撑':'腾空';
  showContact(diag);
  $('metric').textContent='前进方向';
  const direction=library[id].turnDegrees?pose.motion.facingDegrees:heading;
  $('bend').textContent=((Math.round(direction)%360+360)%360)+'°';
  for(const b of $('trial').querySelectorAll('[data-id]')) {
    b.classList.toggle('active',CUES[b.dataset.id]===id);
    b.classList.toggle('queued',CUES[b.dataset.id]===queuedId);
    b.setAttribute('aria-pressed',CUES[b.dataset.id]===id);
  }
}
function showContact(diag,clip=null) {
  $('limitLabel').textContent=clip?.community?'数据来源':'关节范围';
  if(clip?.community) {
    $('limits').textContent='社区适配';
    return;
  }
  $('limits').textContent=diag.limits.length?'已限幅 '+diag.limits.length+' 项':'范围内';
}
function showFigure(width,height,ratio) {
  const measured=study==='measure',metric=mesh.measure;
  const pose=measured?openStance(rig):balanceStance(rig);
  const heads=metric.height/metric.head;
  $('slug').textContent=measured?'PROPORTIONS':person==='xian'?'FIGURE 01':'FIGURE 02';
  $('title').textContent=measured?heads.toFixed(2)+' 头身':rig.character.name+(person==='xian'?' · 女体':' · 男体');
  $('subtitle').textContent=measured?'直立 · 每格一个头高':'造型参考';
  $('phase').textContent=measured?'':heads.toFixed(2)+' 头身';
  $('metric').textContent='直立身高';$('bend').textContent=(metric.height*100).toFixed(1)+' cm';
  $('limitLabel').textContent='头顶至下颌';$('limits').textContent=(metric.head*100).toFixed(1)+' cm';
  const margin=shot==='full'?Math.max(0,54*ratio-height*.04):0;
  const available=height-margin;
  const scale=Math.min(available/(metric.height*1.115),width/(measured?1.23:1.16));
  const factor=shot==='full'?scale/Math.min(available/2.21,width/1.42):1;
  overlay(pose,{width,height,yaw,pitch:measured?0:pitch,shot,zoom:zoom*factor,bones,
    frameCenter:[measured?0:-.027,metric.height/2,0],bottomMargin:margin,
    ruler:measured&&shot==='full'?metric:null});
}

function draw() {
  $('pointInfo').hidden=!(bones||landmarks);
  const ruler=$('viewport'),ratio=Math.min(2,window.devicePixelRatio||1);
  const width=Math.round(ruler.clientWidth*ratio),height=Math.round(ruler.clientHeight*ratio);
  if(player) return trial(width,height);
  if(study&&!reference)return showFigure(width,height,ratio);
  const bottomMargin=shot==='full'?Math.max(0,60*ratio-height*.08):0;
  const spec=library[motion], mode=spec.community&&!spec.path?'in-place':$('mode').value;
  if(reference){
    const pose=referencePose(rig);
    overlay(pose,{width,height,yaw,pitch,shot,zoom,bones,bottomMargin,...framing(spec,pose,width,height-bottomMargin)});
    $('toggle').textContent='▶';$('time').textContent='—';
    $('metric').textContent='髋部高度';$('bend').textContent=rig.bindHeight.toFixed(3)+' m';
    $('limitLabel').textContent='姿势';$('limits').textContent='静态';
    return;
  }
  const pose=sampleMotion(rig,motion,time,overrides(),mode);
  const distance=mode==='travel'?travelAt(spec,spec.duration):0;
  const offset=mode==='in-place'?travelAt(spec,time+cycles*spec.duration):0;
  const [x,z]=spec.community&&mode==='in-place'?pathAt(spec.path,cycles+time/spec.duration,spec.loop):[0,0];
  overlay(pose,{width,height,yaw,pitch,shot,zoom,bones,offset:offset+z,offsetX:x,distance,air:!!spec.flight,bottomMargin,...framing(spec,pose,width,height-bottomMargin)});
  const diag=inspectPose(rig,pose);
  $('time').textContent=time.toFixed(2)+' s';
  $('seek').value=Math.round(time/spec.duration*1000);
  showContact(diag,spec);
  const active=markers.findLast(m=>m.at<=time+1e-9);
  for(const m of markers) m.button.classList.toggle('past',m===active);
  const feet=$('contact').textContent;
  $('phase').textContent=spec.turnDegrees||spec.stride?feet+(feet==='腾空'?'':'支撑'):
    spec.flight?(active?.label??'准备'):'';
  if (spec.community) {
    $('phase').textContent=spec.group;
    $('metric').textContent=spec.path?'位移 X / Z':'髋部高度';
    $('bend').textContent=spec.path?pathAt(spec.path,time/spec.duration,spec.loop).map(v=>v.toFixed(2)).join(' / ')+' m':
      pose.root[1].toFixed(2)+' m';
  } else if (spec.turnDegrees) {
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
    const spec=library[motion];
    time+=clamp((now-last)/1000,0,.1)*Number($('speed').value);
    if(time>=spec.duration) {
      if (spec.loop&&(!(spec.stride||spec.path)||$('mode').value==='in-place')) {time-=spec.duration;cycles++;}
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
$('localCount').textContent='内置 '+localIds.length;
$('communityCount').textContent='社区 '+externalIds.length;
for(const cat of new Set(Object.values(community).map(c=>c.group))) $('category').add(new Option(cat,cat));
function filter(pick=false) {
  const matches=drawList();
  if(pick&&matches.length&&!matches.includes(motion)) {
    select(matches[0]);playing=true;draw();
  }
}
click('bank',next=>{
  bank=next;
  $('search').value='';$('category').value='';
  drawList();
  select(bank==='local'?'run':externalIds[0]);playing=true;
});
$('search').oninput=()=>filter();
$('search').onkeydown=e=>{if(e.key==='Enter')filter(true);};
$('category').onchange=()=>filter(true);
drawList();
for(const [id,sources] of [['faceSource',['smile','glance','shake','startle','nod','idle']],['handSource',['wave','fist','count','point','grip','offer']]]) {
  $(id).add(new Option('跟随原动作',''));
  for(const source of sources) $(id).add(new Option(CLIPS[source].title,source));
  $(id).onchange=draw;
}
click('people',id=>{
  person=id;
  if(!customFace)$('face').checked=!['xian','che'].includes(id);
  changeModel();
});
click('views',view=>{
  if(view==='motion') {
    if(reference)$('reference').click();
    if(study)$('playStudy').click();
    return;
  }
  inspect(view);
});
$('playStudy').onclick=()=>{
  study='';setReference(false);updateTitle(motion,library[motion]);
  camera('full');playing=true;last=performance.now();draw();
};
$('stanceSave').onclick=()=>saveBlob(exportFigureGlb(rig,mesh,study),[person,study,...OPTIONAL.filter(k=>rig.layers[k])].join('-')+'.glb','glb');
for(const key of ['ink','gravity','support'])$(key).onclick=()=>{
  const on=$(key).getAttribute('aria-pressed')!=='true';
  $(key).setAttribute('aria-pressed',on);
  if(key==='ink'){paper=on;$('viewport').classList.toggle('paper',paper);}
  if(key==='gravity'){gravity=on;historyLine.clear();}
  if(key==='support')support=on;
  draw();
};
click('levels',id=>{customFace=true;for(const key of OPTIONAL) $(key).checked=selectLayers(id)[key];changeModel();});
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
for (const key of OPTIONAL) $(key).onchange=()=>{if(key==='face')customFace=true;changeModel();draw();};
$('toggle').onclick=()=>{
  if(time>=library[motion].duration){time=0;cycles=0;}
  last=performance.now();playing=!playing;draw();
};
$('seek').oninput=()=>seekTo(Number($('seek').value)*library[motion].duration/1000);
$('prev').onclick=()=>seekTo(time-1/60);
$('next').onclick=()=>seekTo(time+1/60);
$('mode').onchange=()=>{time=0;cycles=0;last=performance.now();playing=true;draw();};
$('front').onclick=()=>{camera('full');yaw=0;draw();};
$('profile').onclick=()=>{camera('full');yaw=-Math.PI/2;pitch=.04;draw();};
$('backView').onclick=()=>{camera('full');yaw=Math.PI;draw();};
$('reference').onclick=()=>{
  if(reference){
    setReference(false);
    ({playing,shot,yaw,pitch,zoom}=previousShot);
    mark('camera',shot);
    if(!study)updateTitle(motion,library[motion]);
    last=performance.now();
  } else setReference(true);
  draw();
};
$('model').onclick=()=>saveBlob(exportReferenceGlb(rig,mesh),[person,'T',...OPTIONAL.filter(k=>rig.layers[k])].join('-')+'.glb','glb');
$('dots').onclick=()=>{
  landmarks=!landmarks;$('dots').classList.toggle('active',landmarks);
  $('dots').setAttribute('aria-pressed',landmarks);draw();
};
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
  if(study&&!reference){
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();$('playStudy').click();}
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
canvas.onpointerup=e=>{
  if(!grab||Math.hypot(e.clientX-grab[0],e.clientY-grab[1])>6||!points.length)return;
  const rect=canvas.getBoundingClientRect(),ratio=canvas.width/rect.width;
  const x=(e.clientX-rect.left)*ratio,y=(e.clientY-rect.top)*ratio;
  const nearest=points.map(p=>({...p,d:Math.hypot(p.x-x,p.y-y)})).sort((a,b)=>a.d-b.d)[0];
  selected=nearest.d<=15*ratio?nearest.name:'';
  draw();
};
canvas.onlostpointercapture=()=>{grab=null;};
canvas.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.0015),.5,2.8);draw();};
function activeMode() {
  return $('mode').disabled?'in-place':$('mode').value;
}
function filename(id,format,mode=activeMode()) {
  return [person,id,'body',...OPTIONAL.filter(k=>rig.layers[k]),mode].join('-')+'.'+format;
}
function download(format) {
  const mode=activeMode();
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
      add.textContent='用「'+library[motion].title+'」补齐'+missing.map(k=>labels[k]).join('、')+' · 下载 JSON';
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
  const ids=library[motion].community?categoryClips():localIds;
  const name=library[motion].community?'community-'+library[motion].group:'all';
  saveBlob(exportGlb(rig,mesh,ids,60,{},activeMode()),filename(name,'glb'),'glb');
  $('note').textContent='已导出 '+ids.length+' 段动作，保留所选分层。';
};
$('json').onclick=()=>download('json');
window.addEventListener('resize',draw);
changeModel();
select(motion);
if(location.hash==='#support') {
  // Optional presentation link. Plain file opens stay on the clean study.
  bones=gravity=support=playing=true;
  for(const key of ['skeleton','gravity','support'])$(key).setAttribute('aria-pressed','true');
  $('skeleton').classList.add('active');
  time=.04;
} else inspect('balance');
draw();last=performance.now();requestAnimationFrame(frame);
