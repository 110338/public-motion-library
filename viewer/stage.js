import { supportPatches } from '../src/performer/contact.js';
import { drawSupport, drawGravity, drawRuler } from './guides.js';
import { sub, add } from '../src/performer/rig.js';
import { multiplyVec3 } from '../src/core/fk.js';

function program(gl) {
  const vs=`#version 300 es
    layout(location=0) in vec3 point;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec3 tint;
    uniform mat3 view;
    uniform vec3 center;
    uniform vec2 scale;
    uniform float outline;
    out vec3 N;
    out vec3 color;
    out vec3 world,objectNormal;
    void main(){
      vec3 v=view*(point-center);
      if(outline>0.) {
        vec3 n=view*normalize(normal);
        v+=vec3(n.xy*outline,-outline*1.3);
      }
      gl_Position=vec4(v.xy*scale,-v.z*.16,1.);
      world=point;objectNormal=normal;
      N=view*normal;
      color=tint;
    }`;
  const fs=`#version 300 es
    precision highp float;
    in vec3 N;
    in vec3 color;
    in vec3 world,objectNormal;
    uniform vec4 body[18];
    uniform float outline;
    uniform int finish;
    out vec4 frag;
    void main(){
      if(outline>0.) {
        frag=vec4(.155,.275,.48,1.);
        return;
      }
      vec3 n=normalize(N);
      vec3 key=normalize(vec3(-.63,.85,.68));
      vec3 fill=normalize(vec3(.68,.08,.57));
      vec3 strip=normalize(vec3(.59,.74,-.62));
      float l=max(0.,dot(n,key));
      float f=max(0.,dot(n,fill));
      float rim=pow(max(0.,dot(n,strip)),2.8);
      float fresnel=pow(1.-max(0.,n.z),3.);
      float spec=pow(max(dot(n,normalize(key+vec3(0,0,1))),0.),34.);
      // Dynamic soft occlusion at joints, against the torso and near the floor.
      vec3 nw=normalize(objectNormal);
      float occlusion=0.;
      for(int i=0;i<18;i++){
        vec3 delta=body[i].xyz-world;
        float inv=inversesqrt(.00015+dot(delta,delta));
        float cover=min(1.,body[i].w*inv);
        occlusion+=max(0.,dot(nw,delta)*inv+.15)*cover*cover;
      }
      float ao=exp(-.72*occlusion)*(.77+.23*smoothstep(.0,.09,world.y));
      if (finish==2) {
        // White paper, sparse cool washes. Construction curves are attached
        // to the mesh and follow the actual depth test, including inside turns.
        float pigment=1.-smoothstep(.12,.76,color.g);
        float wash=(1.-l)*.075+(1.-ao)*.34+.13*(1.-smoothstep(.04,.42,n.z));
        wash+=.042*(1.-smoothstep(.005,.025,dot(n,key)));
        vec3 paper=vec3(1.,.998,.988);
        frag=vec4(mix(paper,vec3(.115,.25,.48),clamp(wash+.60*pigment,0.,.95)),1.);
        return;
      }
      if (finish==1) {
        // Pearl-grey clay with a warm soft box, cool bounce and two long
        // studio reflections. Keep cavity contrast on the untextured figure.
        float wrap=smoothstep(-.24,1.,dot(n,key));
        float edge=pow(1.-clamp(n.z,0.,1.),2.1);
        float sky=clamp(n.y*.52+.5,0.,1.);
        float value=dot(color,vec3(.24,.61,.15));
        vec3 bounce=mix(vec3(.183,.211,.252),vec3(.33,.395,.48),sky);
        vec3 soft=bounce+vec3(.715,.667,.598)*wrap+vec3(.045,.058,.081)*f;
        float side=pow(max(dot(n,normalize(vec3(.96,.24,.21))),0.),14.);
        float band=pow(max(dot(n,normalize(vec3(-.73,.26,.54))),0.),28.);
        vec3 reflected=vec3(.20,.245,.30)*side+vec3(.175,.162,.147)*band+vec3(.128,.127,.125)*spec;
        vec3 base=color*soft+reflected*value+vec3(.18,.234,.32)*rim;
        vec3 linear=pow(ao,1.65)*base*(1.-.20*edge);
        frag=vec4(pow(linear/(.97+.075*linear),vec3(1./2.2)),1.);
        return;
      }
      vec3 ambient=mix(vec3(.235,.25,.28),vec3(.435,.49,.54),.5+.5*nw.y);
      vec3 diffuse=ambient+vec3(.81,.775,.695)*l+vec3(.125,.16,.18)*f;
      vec3 lit=ao*(color*diffuse+vec3(.22,.32,.39)*rim+.072*spec+vec3(.034,.055,.068)*fresnel);
      frag=vec4(pow(lit/(.90+.43*lit),vec3(1./2.2)),1.);
    }`;
  const p=gl.createProgram();
  for (const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(p,shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  return p;
}

// Linear blend skinning. The exported glTF stores the same inverse binds and weights.
export function deform(rig,mesh,pose,pos,nor) {
  pos.set(mesh.vertices);
  for (const [key,weight] of Object.entries(pose.shapes)) {
    if (!weight) continue;
    for (const [i,x,y,z] of mesh.deltas[key]) {
      pos[i*3]+=weight*x;pos[i*3+1]+=weight*y;pos[i*3+2]+=weight*z;
    }
  }
  const shift=rig.joints.map(({name},i)=>sub(pose.positions[i],multiplyVec3(pose.rotations[i],rig.bind[name])));
  for (let i=0,j=0;i<pos.length;i+=3,j+=4) {
    const x=pos[i],y=pos[i+1],z=pos[i+2];
    const a=mesh.normals[i],b=mesh.normals[i+1],c=mesh.normals[i+2];
    for (let k=0;k<2;k++) {
      const w=mesh.weights[j+k];
      if (!w) break;
      const joint=mesh.joints[j+k],mat=pose.rotations[joint],d=shift[joint];
      for (let r=0;r<3;r++) {
        const l=mat[r*3],m=mat[r*3+1],n=mat[r*3+2];
        pos[i+r]=(k?pos[i+r]:0)+w*(l*x+m*y+n*z+d[r]);
        nor[i+r]=(k?nor[i+r]:0)+w*(l*a+m*b+n*c);
      }
    }
  }
}

export function stage(bottom,canvas,top) {
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,preserveDrawingBuffer:true});
  if (!gl) throw new Error('需要 WebGL 2，请用新版 Chrome 或 Safari 打开。');
  const p=program(gl), loc=name=>gl.getUniformLocation(p,name);
  const buffers=[0,1,2,3].map(()=>gl.createBuffer());
  const back=bottom.getContext('2d'), over=top.getContext('2d');
  const viewLoc=loc('view'),centerLoc=loc('center'),scaleLoc=loc('scale'),bodyLoc=loc('body[0]');
  const body=new Float32Array(18*4);
  const finishLoc=loc('finish'),outlineLoc=loc('outline');
  let previous,positions,normals;
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0,0,0,0);
  function buffer(index,data,mode) {
    gl.bindBuffer(gl.ARRAY_BUFFER,buffers[index]);
    gl.bufferData(gl.ARRAY_BUFFER,data,mode);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,3,gl.FLOAT,false,0,0);
  }
  return function render(rig,mesh,pose,opts) {
    const {width:w,height:h,yaw,pitch,shot,bones,zoom=1,offset=0,distance=0,air=false}=opts;
    for (const layer of [bottom,canvas,top]) {
      if (layer.width!==w||layer.height!==h) {layer.width=w;layer.height=h;}
    }
    const joints=pose.points;
    const figure=rig.id==='xian'||rig.id==='che',paper=opts.ink;
    const guideColor='#274578';
    const follow=opts.follow??[0,0,0];
    const aim=shot==='left'||shot==='right'?joints[shot+'Middle1']??joints[shot+'Hand']:null;
    const margin=shot==='full'?(opts.bottomMargin??0):0;
    const target=aim?aim:shot==='face'?add(joints.head,[0,figure?.042:.073,0]):
      shot==='chest'?add(joints.upperChest,[0,-.016,0]):opts.frameCenter??[follow[0],air?.99:.881,follow[2]+distance/2];
    const px=zoom*(aim?Math.min(h/.415,w/.47):shot==='face'?Math.min(h/.532,w/.50):
      shot==='chest'?Math.min(h/1.12,w/1.26):Math.min((h-margin)/(air?2.48:2.21),w/(1.42+distance*Math.abs(Math.sin(yaw)))));
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const view=[cy,0,-sy,-sp*sy,cp,-sp*cy,cp*sy,sp,cp*cy];
    // Move the optical centre up without offsetting the pick canvas or the floor.
    const center=margin?target.map((v,k)=>v-view[3+k]*margin/(2*px)):target;
    const screen=v=>{
      const a=multiplyVec3(view,sub(v,center));
      return [w*.5+a[0]*px,h*.5-a[1]*px];
    };
    back.clearRect(0,0,w,h);over.clearRect(0,0,w,h);
    if (shot==='full') {
      back.lineWidth=Math.max(1,h/950);
      back.strokeStyle=paper?guideColor+'00':opts.dark?'#bad4de16':'#25483d13';
      back.beginPath();
      const grid=opts.gridCenter??follow;
      const x0=Math.round(grid[0]/.26)*.26,z0=Math.round(grid[2]/.26)*.26;
      for (let i=-15;i<=15;i++) {
        const z=z0+i*.26-offset%.26,x=x0+i*.26-(opts.offsetX??0)%.26;
        back.moveTo(...screen([x0-3.9,0,z]));back.lineTo(...screen([x0+3.9,0,z]));
        back.moveTo(...screen([x,0,z0-3.9]));back.lineTo(...screen([x,0,z0+3.9]));
      }
      back.stroke();
      function shadow(v,rx,ry,opacity) {
        back.save();
        back.translate(...screen(v));back.scale(px*rx,px*ry);
        const fade=back.createRadialGradient(0,0,0,0,0,1);
        const tint=paper?'42,76,137':opts.dark?'9,15,22':'32,50,41';
        fade.addColorStop(0,'rgba('+tint+','+Math.min(1,opacity*(paper?.78:opts.dark?2:1))+')');fade.addColorStop(1,'rgba('+tint+',0)');
        back.fillStyle=fade;back.fillRect(-1,-1,2,2);back.restore();
      }
      const drop=Math.max(0,Math.min(joints.leftFoot[1],joints.rightFoot[1])-.08);
      shadow([pose.root[0]+.043,0,pose.root[2]-.04],.53+drop*.3,.082,.20/(1+2*drop));
      for(const side of ['left','right']) {
        const [x,y,z]=joints[side+'Foot'];
        const mat=pose.rotations[rig.nameToIndex.get(side+'Foot')];
        const at=add([x,y,z],multiplyVec3(mat,[0,-.08,.059]));
        shadow([at[0],0,at[2]],.152+.10*Math.abs(cy*mat[2]-sy*mat[8]),.034,.40*Math.min(1,.08/Math.max(.08,y)));
      }
      if(opts.trail?.length) {
        back.lineCap='round';
        back.lineWidth=Math.max(2,px*.018);back.strokeStyle=paper?'#31548663':'#7ba8cd72';
        let previous=null;
        for(const point of [...opts.trail,follow]) {
          const r=Math.hypot(point[0]-follow[0],point[2]-follow[2]);
          if(r>3.2){previous=null;continue;}
          if(previous){
            back.globalAlpha=Math.min(1,3.2-r);
            back.beginPath();back.moveTo(...screen(previous));back.lineTo(...screen(point));back.stroke();
          }
          previous=point;
        }
        back.globalAlpha=1;
      }
      for(const name of ['hips','upperChest','leftLowerLeg','rightLowerLeg','leftHand','rightHand']) {
        const [x,y,z]=joints[name];
        if(y<.23)shadow([x,0,z],name==='hips'||name==='upperChest'?.31:.149,.041,.24*(1-y/.23));
      }
      if((bones||opts.follow)&&pose.rotations[0][4]>.58) {
        const base=[pose.root[0],0,pose.root[2]];
        const mat=pose.rotations[0];
        back.beginPath();
        for(const [x,z] of [[0,.45],[.048,.35],[0,.372],[-.048,.35]]) {
          back.lineTo(...screen(add(base,multiplyVec3(mat,[x,0,z]))));
        }
        back.closePath();back.fillStyle=paper?'#355ea3a0':'#6fbaff91';back.fill();
      }
    }
    const unit=Math.max(.86,h/650);
    if(opts.ruler)drawRuler(back,screen,opts.ruler,w,unit,paper);
    if (previous!==mesh) {
      positions=new Float32Array(mesh.vertices.length);
      normals=new Float32Array(mesh.normals.length);
      buffer(2,mesh.colors,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffers[3]);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
      previous=mesh;
    }
    deform(rig,mesh,pose,positions,normals);
    const patches=(opts.support||opts.onContact)?supportPatches(rig,mesh,positions,pose,opts.tags):[];
    if(opts.support) drawSupport(back,over,patches,screen,unit,paper);
    opts.onContact?.(patches);
    buffer(0,positions,gl.DYNAMIC_DRAW);
    buffer(1,normals,gl.DYNAMIC_DRAW);
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    let cursor=0;
    const sphere=(point,r)=>{
      body[cursor++]=point[0];body[cursor++]=point[1];body[cursor++]=point[2];body[cursor++]=r;
    };
    const between=(a,b,r)=>sphere(a.map((v,i)=>(v+b[i])*.5),r);
    sphere(joints.hips,.126);sphere(joints.spine,.096);sphere(joints.chest,.126);
    sphere(joints.upperChest,.11);sphere(joints.neck,.053);
    sphere(add(joints.head,multiplyVec3(pose.rotations[rig.nameToIndex.get('head')],[0,figure?.050:.089,0])),figure?.085:.102);
    for(const side of ['left','right']){
      const limb=part=>joints[side+part];
      sphere(limb('UpperArm'),.065);
      between(limb('UpperArm'),limb('LowerArm'),.056);
      between(limb('LowerArm'),limb('Hand'),.043);
      sphere(limb('Hand'),.05);
      between(limb('UpperLeg'),limb('LowerLeg'),.089);
      between(limb('LowerLeg'),limb('Foot'),.06);
    }
    gl.uniform4fv(bodyLoc,body);
    gl.uniformMatrix3fv(viewLoc,false,[cy,-sp*sy,cp*sy,0,cp,sp,-sy,-sp*cy,cp*cy]);
    gl.uniform3fv(centerLoc,center);
    gl.uniform2f(scaleLoc,2*px/w,2*px/h);
    gl.uniform1i(finishLoc,paper?2:figure?1:0);
    gl.uniform1f(outlineLoc,0);
    gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
    if (paper) {
      // Inverted hull in camera space. A pixel-stable stroke at every zoom,
      // hidden behind the nearer forms by the same depth buffer.
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.uniform1f(outlineLoc,Math.max(1.2,h/520)/px);
      gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
      gl.disable(gl.CULL_FACE);
    }
    if (bones||opts.landmarks) {
      const r=unit*(opts.landmarks?4.4:2.7);
      const pick=[];
      const visible=name=>{
        if (aim) return name===shot+'Hand'||(name.startsWith(shot)&&/\d$/.test(name));
        if (shot==='face')return ['neck','upperNeck','head'].includes(name);
        return !/\d$/.test(name);
      };
      const tint=name=>name.startsWith('left')?'#0088ff':name.startsWith('right')?'#255cff':'#156df5';
      over.save();
      over.lineJoin='round';over.lineCap='round';
      if(bones) {
        // Two passes keep the overlay legible on both light and dark clothing.
        for (const glow of [true,false]) {
          for (const {name,parent} of rig.joints) {
            if (!parent||!visible(name)||!visible(parent)) continue;
            const small=/\d$/.test(name);
            const color=tint(name);
            over.strokeStyle=glow?color+'45':color;
            over.shadowColor=color;
            over.shadowBlur=glow?unit*7:0;
            over.lineWidth=unit*(glow?(small?3.5:6):(small?1.4:2.3));
            over.beginPath();
            over.moveTo(...screen(joints[parent]));over.lineTo(...screen(joints[name]));
            if(pose.tips[name])over.lineTo(...screen(pose.tips[name]));
            over.stroke();
          }
        }
      }
      for(const [name,p] of Object.entries(joints)) {
        const small=/\d$/.test(name);
        if (!visible(name)) continue;
        const [x,y]=screen(p),color=tint(name),radius=small?r*.63:r;
        pick.push({x,y,name,p});
        if (!opts.landmarks&&name!==opts.selected) {
          if (bones) {
            over.shadowBlur=0;
            over.beginPath();over.arc(x,y,radius,0,Math.PI*2);
            over.fillStyle=tint(name);over.fill();
            over.strokeStyle='#ecf8ff';over.lineWidth=.88*unit;over.stroke();
          }
          continue;
        }
        over.shadowColor=color;over.shadowBlur=radius*2;
        over.beginPath();over.arc(x,y,radius,0,2*Math.PI);
        over.fillStyle='#142937';over.fill();
        over.strokeStyle=color;over.lineWidth=1.55*unit;over.stroke();
        over.shadowBlur=0;
        over.beginPath();over.arc(x,y,radius*.49,0,2*Math.PI);
        over.fillStyle='#f2fffa';over.fill();
        if(name===opts.selected) {
          over.beginPath();over.arc(x,y,radius+5*unit,0,2*Math.PI);
          over.strokeStyle='#ffffff';over.stroke();
        }
      }
      over.restore();
      if(opts.balance)drawGravity(over,screen,opts.balance,opts.history??[],unit,paper);
      return pick;
    }
    if(opts.balance)drawGravity(over,screen,opts.balance,opts.history??[],unit,paper);
    return [];
  };
}
