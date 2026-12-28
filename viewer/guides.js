// The drawing layer is deliberately independent of the mesh and GLB writer.
import { estimateBalance } from '../src/performer/balance.js';
import { ankleGuides } from '../src/performer/contact.js';
import { sampleMotion } from '../src/library/compose.js';

const tail=.64;
export function balanceTrail() {
  let samples=[],signature='',lastRig;
  return {
    clear(){samples=[];signature='';},
    live(t,point) {
      if(signature!=='live'||samples.at(-1)?.time>t)samples=[];
      signature='live';
      if(samples.length&&samples.at(-1).time===t)samples.pop();
      samples.push({time:t,point});
      while(samples.length>1&&samples[0].time<t-tail)samples.shift();
      return samples.map(s=>s.point);
    },
    // A clock-based history rather than one point per rendered frame. Dragging
    // the playhead backward recomputes just the preceding section of the take.
    clip(rig,id,mode,t,point) {
      const key=id+'/'+mode;
      const from=Math.max(0,Math.ceil((t-tail)*30)),to=Math.ceil(t*30);
      if(lastRig!==rig||signature!==key)samples=[];
      signature=key;lastRig=rig;
      const previous=new Map(samples.map(s=>[s.i,s.point]));
      samples=[];
      for(let i=from;i<to;i++) {
        const p=previous.get(i)??estimateBalance(rig,sampleMotion(rig,id,i/30,{},mode)).center;
        samples.push({i,point:p});
      }
      return [...samples.map(s=>s.point),point];
    },
  };
}

function line(ctx,p,q,width,color) {
  ctx.lineWidth=width;ctx.strokeStyle=color;
  ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);ctx.stroke();
}
function dot(ctx,[x,y],r,color) {
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle=color;ctx.fill();
}
function footprint(ctx,points,map) {
  ctx.beginPath();
  points.forEach((v,i)=>i?ctx.lineTo(...map(v)):ctx.moveTo(...map(v)));
  if(points.length===1)ctx.lineTo(...map(points[0]));
  ctx.closePath();
}
export function drawSupport(back,over,patches,screen,unit,paper) {
  const color=paper?'#009651':'#30f38d';
  for(const layer of [back,over]) {
    const behind=layer===back;
    layer.save();
    layer.lineJoin='round';layer.lineCap='round';
    for(const {points} of patches) {
      const p=screen(points[0]);
      footprint(layer,points,screen);
      if(behind) {
        layer.shadowColor=color;layer.shadowBlur=13*unit;
        layer.fillStyle=color+'b8';layer.strokeStyle=color+'9c';layer.lineWidth=11*unit;
        layer.fill();layer.stroke();
        if(points.length<3)dot(layer,p,6*unit,color+'c0');
      } else {
        // A thin contact edge stays readable even in an orthographic front view.
        layer.fillStyle=color+'59';layer.strokeStyle=color+'cf';layer.lineWidth=3*unit;
        layer.fill();layer.stroke();
        if(points.length<3)dot(layer,p,3.2*unit,color);
      }
    }
    layer.restore();
  }
}

export function drawGravity(ctx,screen,measure,trail,unit,paper) {
  const {center,projection,origin}=measure;
  const p=screen(center),q=screen(projection),a=screen(origin);
  const red=paper?'#da2437':'#ff4359';
  ctx.save();
  ctx.lineCap='round';ctx.lineJoin='round';
  for(let j=1;j<trail.length;j++) {
    ctx.globalAlpha=.86*j/trail.length;
    line(ctx,screen(trail[j-1]),screen(trail[j]),(1.6+2.2*j/trail.length)*unit,red);
  }
  ctx.globalAlpha=1;
  line(ctx,p,q,6.6*unit,red+'27');
  line(ctx,p,q,2.55*unit,red+'df');
  if(Math.hypot(q[0]-a[0],q[1]-a[1])>9*unit){
    ctx.setLineDash([3.5*unit,3*unit]);
    line(ctx,a,q,1.8*unit,red+'e6');
    ctx.setLineDash([]);
    dot(ctx,a,3.4*unit,paper?'#536279':'#e9eef5');
    dot(ctx,a,1.8*unit,'#33415b');
  }
  ctx.shadowColor=red;ctx.shadowBlur=8*unit;
  ctx.beginPath();ctx.ellipse(q[0],q[1],10*unit,4.4*unit,0,0,Math.PI*2);
  ctx.strokeStyle=red;ctx.lineWidth=1.8*unit;ctx.stroke();
  dot(ctx,q,2.8*unit,red);
  dot(ctx,p,9.5*unit,red+'62');
  ctx.shadowBlur=0;
  dot(ctx,p,7.1*unit,red);dot(ctx,p,4.4*unit,'#fff8f5');dot(ctx,p,2.4*unit,red);
  ctx.restore();
}

// Fixed-camera plan. The inset is drawn apart from the character, so a sole
// is still visible when a frontal camera makes the floor almost edge-on.
export function drawPlan(canvas,rig,pose,patches,balance,yaw) {
  const ctx=canvas.getContext('2d'),s=canvas.width/128;
  ctx.save();ctx.scale(s,s);
  ctx.clearRect(0,0,128,106);
  const feet=ankleGuides(rig,pose);
  const all=[...feet.flat(),...patches.flatMap(p=>p.points)];
  if(balance)all.push(balance.projection,balance.origin);
  const c=Math.cos(yaw),t=Math.sin(yaw);
  const plane=([x,,z])=>[c*x-t*z,t*x+c*z];
  const a=all.map(plane),mid=[0,1].map(j=>(Math.max(...a.map(p=>p[j]))+Math.min(...a.map(p=>p[j])))/2);
  const k=Math.min(180,...a.map(p=>Math.min(48/(Math.abs(p[0]-mid[0])+.045),37/(Math.abs(p[1]-mid[1])+.045))));
  const map=v=>{const p=plane(v);return [64+(p[0]-mid[0])*k,53+(p[1]-mid[1])*k];};
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const [heel,toe] of feet) {
    line(ctx,map(heel),map(toe),Math.max(2,.09*k),'#97acbf33');
    dot(ctx,map(toe),1.8,'#bdc8d1');
  }
  for(const patch of patches) {
    footprint(ctx,patch.points,map);
    ctx.fillStyle='#32e989c6';ctx.strokeStyle='#62feaa';ctx.lineWidth=1.8;ctx.fill();ctx.stroke();
    // Keep toe and fingertip contacts legible even when a long prone
    // figure makes a true-size patch smaller than a screen pixel.
    const [x,y]=map(patch.points[0]);
    if(patch.points.every(p=>{const [u,v]=map(p);return Math.hypot(u-x,v-y)<4;}))dot(ctx,[x,y],2.15,'#4bff9a');
  }
  if(balance) {
    const p=map(balance.projection),q=map(balance.origin);
    ctx.setLineDash([2.2,2.2]);line(ctx,q,p,1.4,'#ff8190');ctx.setLineDash([]);
    dot(ctx,q,2.4,'#d6dfea');dot(ctx,p,5.5,'#fe405445');dot(ctx,p,3.6,'#f5fafc');dot(ctx,p,2.6,'#ff384d');
  }
  ctx.restore();
}

// Equal intervals of a head length measured on the skin at rest. The last
// interval can be partial. No forced rescaling of the drawing to fit a grid.
export function drawRuler(ctx,screen,guide,width,unit,paper) {
  const {height,head}=guide;
  const x=screen([0,0,0])[0],y0=screen([0,0,0])[1],top=screen([0,height,0])[1];
  const edge=Math.min(width*.5-40*unit,(y0-top)*.288),left=x-edge,right=x+edge;
  ctx.save();
  ctx.font='500 '+Math.max(10,11*unit)+'px Menlo, monospace';
  ctx.textAlign='right';ctx.textBaseline='middle';
  const stroke=paper?'#234b74':'#b1d4e9';
  const tick=(y,label,solid)=>{
    ctx.setLineDash(solid?[]:[3*unit,4*unit]);
    line(ctx,[left,y],[right,y],.85*unit,stroke+(solid?'90':'52'));
    ctx.setLineDash([]);
    line(ctx,[left-4*unit,y],[left+3*unit,y],1.3*unit,stroke);
    if(width>640*unit||y>top+50*unit){ctx.fillStyle=stroke;ctx.fillText(label,left-8*unit,y);}
  };
  for(let i=0;i*head<height-.25*head;i++)tick(screen([0,height-i*head,0])[1],String(i),!i);
  tick(y0,(height/head).toFixed(2),true);
  ctx.restore();
}
