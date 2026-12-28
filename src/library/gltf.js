import { MOTIONS, sampleMotion, movementInfo } from './compose.js';
import { DEG2RAD } from '../core/fk.js';

function quaternion(joint,values) {
  let x=0,y=0,z=0,w=1;
  joint.channels.forEach((c,i)=>{
    if (!c.endsWith('rotation')) return;
    const t=values[joint.start+i]*DEG2RAD/2, a=Math.sin(t), b=Math.cos(t);
    if (c[0]==='X') [x,y,z,w]=[x*b+w*a,y*b+z*a,z*b-y*a,w*b-x*a];
    if (c[0]==='Y') [x,y,z,w]=[x*b-z*a,y*b+w*a,z*b+x*a,w*b-y*a];
    if (c[0]==='Z') [x,y,z,w]=[x*b+y*a,y*b-x*a,z*b+w*a,w*b-z*a];
  });
  return [x,y,z,w];
}

const floats=values=>new Float32Array(values);
const pad4=n=>Math.ceil(n/4)*4;
function bounds(data,n,zero=false) {
  const min=Array(n).fill(zero?0:Infinity),max=Array(n).fill(zero?0:-Infinity);
  for (let i=0;i<data.length;i++) {
    min[i%n]=Math.min(min[i%n],data[i]);max[i%n]=Math.max(max[i%n],data[i]);
  }
  return {min,max};
}

// glTF 2.0, one armature, vertex colors, sparse morphs and named animation clips.
// Returns the exact same format in a browser download and in the Node CLI.
export function exportGlb(rig,mesh,ids=Object.keys(MOTIONS),fps=60,overrides={},mode='in-place') {
  if (!Number.isFinite(fps)||fps<1||fps>120) throw new RangeError('Invalid sample rate');
  if (!Array.isArray(ids)||!ids.length||ids.some(id=>!Object.hasOwn(MOTIONS,id))) throw new RangeError('Invalid motion selection');
  const shapeKeys=Object.keys(mesh.deltas);
  const jointCount=rig.joints.length, vertexCount=mesh.vertices.length/3;
  const doc={
    asset:{version:'2.0',generator:'public-motion-library / performer'},
    scene:0,scenes:[{nodes:[0,jointCount]}],nodes:[],skins:[],meshes:[],animations:[],
    materials:[{name:'Dye',pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.82}}],
    buffers:[],bufferViews:[],accessors:[],extras:{layers:rig.layers,scope:'motion-only',worldRules:null},
  };
  let length=0;
  const parts=[];
  function view(data,target) {
    const i=doc.bufferViews.push({buffer:0,byteOffset:length,byteLength:data.byteLength,target})-1;
    parts.push([length,data]);
    length+=pad4(data.byteLength);
    return i;
  }
  function field(data,type,target,measure=false) {
    const n={VEC3:3,VEC4:4,MAT4:16,SCALAR:1}[type];
    const componentType=data instanceof Uint16Array?5123:data instanceof Uint8Array?5121:5126;
    return doc.accessors.push({bufferView:view(data,target),componentType,type,count:data.length/n,
      ...(measure?bounds(data,n):{})})-1;
  }
  const vertices=mesh.vertices.slice();
  for(let i=1;i<vertices.length;i+=3) vertices[i]+=rig.bindHeight;
  const attributes={
    POSITION:field(vertices,'VEC3',34962,true), NORMAL:field(mesh.normals,'VEC3',34962),
    COLOR_0:field(mesh.colors,'VEC3',34962), JOINTS_0:field(mesh.joints,'VEC4',34962),
    WEIGHTS_0:field(mesh.weights,'VEC4',34962),
  };
  const primitive={attributes,indices:field(mesh.indices,'SCALAR',34963),material:0};
  if (shapeKeys.length) {
    primitive.targets=shapeKeys.map(key=>{
      const rows=mesh.deltas[key], sparseIndices=new Uint16Array(rows.map(r=>r[0]));
      const offsets=floats(rows.flatMap(r=>r.slice(1)));
      return {POSITION:doc.accessors.push({
        type:'VEC3',componentType:5126,count:vertexCount,...bounds(offsets,3,true),
        sparse:{count:rows.length,indices:{bufferView:view(sparseIndices),componentType:5123},values:{bufferView:view(offsets)}},
      })-1};
    });
  }
  doc.meshes.push({name:rig.id,primitives:[primitive],
    ...(shapeKeys.length?{weights:shapeKeys.map(()=>0),extras:{targetNames:shapeKeys}}:{})});
  const matrices=[];
  rig.joints.forEach(({name,parentIndex,rest},i)=>{
    doc.nodes.push({name,translation:parentIndex<0?[0,rig.bindHeight,0]:rest});
    if (parentIndex>=0) (doc.nodes[parentIndex].children??=[]).push(i);
    const [x,y,z]=rig.bind[name];
    matrices.push(1,0,0,0,0,1,0,0,0,0,1,0,-x,-y-rig.bindHeight,-z,1);
  });
  doc.nodes.push({name:rig.id,mesh:0,skin:0});
  doc.skins.push({joints:rig.joints.map((_,i)=>i),skeleton:0,inverseBindMatrices:field(floats(matrices),'MAT4')});

  for (const id of ids) {
    const clip=MOTIONS[id], movement=movementInfo(clip,mode);
    const steps=Math.ceil(clip.duration*fps);
    const intervals=Array.from({length:steps+1},(_,i)=>i/steps*clip.duration);
    // Preserve the actual instant of impact. Subdivide the fastest parts of
    // the path to limit interpolation drift between the ankle and the floor.
    for (const {at} of movement.markers) if (!intervals.some(t=>Math.abs(t-at)<1e-6)) intervals.push(at);
    intervals.sort((a,b)=>a-b);
    const times=[0];
    const liftTimes=movement.markers.filter(m=>m.type==='lift').map(m=>m.at);
    for (let i=1;i<intervals.length;i++) {
      const a=intervals[i-1],b=intervals[i];
      const impact=clip.flight&&[clip.flight.takeoff,clip.flight.land].some(t=>a<t+.12&&b>t-.12);
      const lift=clip.stride&&liftTimes.some(t=>a<t+.065&&b>t-.015);
      const rate=impact?180:id==='run'||lift?120:0;
      const n=Math.max(1,Math.ceil((b-a)*rate-1e-6));
      for(let j=1;j<n;j++) times.push(a+(b-a)*j/n);
      times.push(b);
    }
    const frames=times.map(t=>sampleMotion(rig,id,t,overrides,mode));
    const input=field(floats(times),'SCALAR',undefined,true);
    const anim={name:id,samplers:[],channels:[],extras:{loop:!!clip.loop,strideMeters:clip.stride??0,movement}};
    function track(node,path,data,type) {
      const output=field(floats(data),type);
      const sampler=anim.samplers.push({input,output,interpolation:'LINEAR'})-1;
      anim.channels.push({sampler,target:{node,path}});
    }
    track(0,'translation',frames.flatMap(p=>p.root),'VEC3');
    rig.joints.forEach((joint,i)=>{
      const data=frames.flatMap(p=>quaternion(joint,p.values));
      // Keep static non-identity poses, e.g. relaxed fingers after a fist clip.
      if (i===0 || data.some((v,k)=>Math.abs(v-(k%4===3?1:0))>1e-8)) track(i,'rotation',data,'VEC4');
    });
    if (shapeKeys.length) track(jointCount,'weights',frames.flatMap(p=>shapeKeys.map(k=>p.shapes[k])),'SCALAR');
    doc.animations.push(anim);
  }
  doc.buffers=[{byteLength:length}];
  const json=new TextEncoder().encode(JSON.stringify(doc));
  const binStart=28+pad4(json.length),bytes=new Uint8Array(binStart+length);
  const out=new DataView(bytes.buffer);
  const put=(pos,v)=>out.setUint32(pos,v,true);
  put(0,0x46546c67);put(4,2);put(8,bytes.length);
  put(12,pad4(json.length));put(16,0x4e4f534a);
  bytes.fill(32,20,binStart-8);bytes.set(json,20);
  put(binStart-8,length);put(binStart-4,0x004e4942);
  for (const [pos,data] of parts) bytes.set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),binStart+pos);
  return bytes;
}
