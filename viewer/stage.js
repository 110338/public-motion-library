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
    out vec3 N;
    out vec3 color;
    void main(){
      vec3 v=view*(point-center);
      gl_Position=vec4(v.xy*scale,-v.z*.32,1.);
      N=view*normal;
      color=tint;
    }`;
  const fs=`#version 300 es
    precision highp float;
    in vec3 N;
    in vec3 color;
    out vec4 frag;
    void main(){
      vec3 n=normalize(N);
      vec3 key=normalize(vec3(-.63,.91,.76));
      float l=max(0.,dot(n,key));
      float rim=pow(max(0.,dot(n,normalize(vec3(.77,.42,-.46)))),3.);
      float edge=pow(1.-abs(n.z),3.);
      float spec=pow(max(dot(n,normalize(key+vec3(0,0,1))),0.),28.);
      vec3 lit=color*(vec3(.50,.53,.59)+vec3( .91,.84,.74)*l+.085*n.y);
      lit+=vec3(1.,.78,.48)*rim*.46+.038*spec+.033*edge;
      frag=vec4(pow(max(lit,vec3(0.)),vec3(1./2.2)),1.);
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
  const viewLoc=loc('view'),centerLoc=loc('center'),scaleLoc=loc('scale');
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
    const follow=opts.follow??[0,0,0];
    const aim=shot==='left'||shot==='right'?joints[shot+'Middle1']??joints[shot+'Hand']:null;
    const center=aim?aim:shot==='face'?add(joints.head,[0,.073,0]):
      shot==='chest'?add(joints.upperChest,[0,-.016,0]):[follow[0],air?.99:.881,follow[2]+distance/2];
    const px=zoom*(aim?Math.min(h/.415,w/.47):shot==='face'?Math.min(h/.532,w/.50):
      shot==='chest'?Math.min(h/1.12,w/1.26):Math.min(h/(air?2.48:2.21),w/(1.42+distance*Math.abs(Math.sin(yaw)))));
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const view=[cy,0,-sy,-sp*sy,cp,-sp*cy,cp*sy,sp,cp*cy];
    const screen=v=>{
      const a=multiplyVec3(view,sub(v,center));
      return [w*.5+a[0]*px,h*.5-a[1]*px];
    };
    back.clearRect(0,0,w,h);over.clearRect(0,0,w,h);
    if (shot==='full') {
      back.lineWidth=Math.max(1,h/950);
      back.strokeStyle='#25483d13';
      back.beginPath();
      const x0=Math.round(follow[0]/.26)*.26,z0=Math.round(follow[2]/.26)*.26;
      for (let i=-15;i<=15;i++) {
        const z=z0+i*.26-offset%.26,x=x0+i*.26;
        back.moveTo(...screen([x0-3.9,0,z]));back.lineTo(...screen([x0+3.9,0,z]));
        back.moveTo(...screen([x,0,z0-3.9]));back.lineTo(...screen([x,0,z0+3.9]));
      }
      back.stroke();
      function shadow(v,rx,ry,opacity) {
        back.save();
        back.translate(...screen(v));back.scale(px*rx,px*ry);
        const fade=back.createRadialGradient(0,0,0,0,0,1);
        fade.addColorStop(0,'rgba(32,50,41,'+opacity+')');fade.addColorStop(1,'rgba(32,50,41,0)');
        back.fillStyle=fade;back.fillRect(-1,-1,2,2);back.restore();
      }
      const drop=Math.max(0,Math.min(joints.leftFoot[1],joints.rightFoot[1])-.08);
      shadow([pose.root[0]+.043,0,pose.root[2]-.04],.53+drop*.3,.082,.20/(1+2*drop));
      for(const side of ['left','right']) {
        const [x,y,z]=joints[side+'Foot'];
        const mat=pose.rotations[rig.nameToIndex.get(side+'Foot')];
        const at=add([x,y,z],multiplyVec3(mat,[0,-.08,.059]));
        shadow([at[0],0,at[2]],.152+.10*Math.abs(cy*mat[2]-sy*mat[8]),.034,.40*Math.min(1,.08/y));
      }
      if(opts.trail?.length) {
        back.lineCap='round';
        back.lineWidth=Math.max(2,px*.018);back.strokeStyle='#23756775';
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
      if(bones||opts.follow) {
        const base=[pose.root[0],0,pose.root[2]];
        const mat=pose.rotations[0];
        back.beginPath();
        for(const [x,z] of [[0,.45],[.048,.35],[0,.372],[-.048,.35]]) {
          back.lineTo(...screen(add(base,multiplyVec3(mat,[x,0,z]))));
        }
        back.closePath();back.fillStyle='#bc542a';back.fill();
      }
    }
    if (previous!==mesh) {
      positions=new Float32Array(mesh.vertices.length);
      normals=new Float32Array(mesh.normals.length);
      buffer(2,mesh.colors,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffers[3]);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
      previous=mesh;
    }
    deform(rig,mesh,pose,positions,normals);
    buffer(0,positions,gl.DYNAMIC_DRAW);
    buffer(1,normals,gl.DYNAMIC_DRAW);
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(viewLoc,false,[cy,-sp*sy,cp*sy,0,cp,sp,-sy,-sp*cy,cp*cy]);
    gl.uniform3fv(centerLoc,center);
    gl.uniform2f(scaleLoc,2*px/w,2*px/h);
    gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
    if (bones) {
      over.fillStyle='#f7f9f42e';over.fillRect(0,0,w,h);
      const unit=Math.max(.7,h/620);
      for(const {name,parent} of rig.joints) {
        if (!parent) continue;
        const digit=/\d$/.test(name);
        const line=(from,to)=>{
          over.lineCap='round';
          over.beginPath();over.moveTo(...screen(from));over.lineTo(...screen(to));
          over.strokeStyle='#163437c0';over.lineWidth=unit*(digit?2.3:5);over.stroke();
          over.strokeStyle=digit?'#ffe59a':'#83fff0';over.lineWidth=unit*(digit?1.2:2.7);over.stroke();
        };
        line(joints[parent],joints[name]);
        if (pose.tips[name]) line(joints[name],pose.tips[name]);
      }
      for (const [name,point] of Object.entries(joints)) {
        over.beginPath();over.arc(...screen(point),unit*(/\d$/.test(name)?1.7:3.6),0,2*Math.PI);
        over.fillStyle='#fffdea';over.fill();over.strokeStyle='#164043';over.lineWidth=unit;over.stroke();
      }
    }
  };
}
