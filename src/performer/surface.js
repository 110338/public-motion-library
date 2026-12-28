import { add, sub, times } from './rig.js';
import { FACE } from './face.js';

// Shared indexed surface for the browser and glTF. All vertices in bind space.
// A row is [y, xRadius, zRadius, zCenter?, xCenter?, skin?], bottom to top.
export function surface(rig) {
  const xyz=[], colors=[], joints=[], weights=[], indices=[];
  const patches=[];
  const names=rig.layers.face?[...FACE]:[];
  if (rig.layers.muscles) names.push('inhale','leftBiceps','rightBiceps','leftQuad','rightQuad');
  const deltas=Object.fromEntries(names.map(k=>[k,[]]));
  function vertex(point,color,skin,targets={}) {
    const index=xyz.length/3;
    xyz.push(...point);
    const hex=parseInt(color.slice(1),16);
    for (const n of [16,8,0]) colors.push((((hex>>n)&255)/255)**2.2);
    const [a,b,t]=typeof skin==='string'?[skin,skin,0]:skin;
    if (!rig.nameToIndex.has(a)||!rig.nameToIndex.has(b)) throw new Error('Missing weight '+a+' '+b);
    // Store active influences first. A vertex exclusively assigned to the
    // second bone must never read as an unweighted vertex in a CPU skin pass.
    joints.push(rig.nameToIndex.get(t===1?b:a),t===0||t===1?0:rig.nameToIndex.get(b),0,0);
    weights.push(t===1?1:1-t,t===1?0:t,0,0);
    for (const [key,d] of Object.entries(targets)) if (deltas[key] && d.some(Boolean)) deltas[key].push([index,...d]);
  }
  function loft(bone,color,rows,{n=20,shape=null,skin=bone,tint=null}={}) {
    const start=xyz.length/3;
    rows.forEach(([y,rx,rz,z=0,x=0,w=skin],row)=>{
      for (let i=0;i<n;i++) {
        const a=i*2*Math.PI/n;
        const p=[x+rx*Math.sin(a),y,z+rz*Math.cos(a)];
        const targets=shape?.(p,a,row);
        vertex(add(rig.bind[bone],p),tint?.(p,a,row)??color,w,targets);
        if (row===0) continue;
        const k=start+(row-1)*n+i, j=start+(row-1)*n+(i+1)%n;
        indices.push(k,j,k+n,j,j+n,k+n);
      }
    });
    const top=start+(rows.length-1)*n;
    for (let i=1;i<n-1;i++) indices.push(start,start+i+1,start+i,top,top+i,top+i+1);
  }
  function oval(bone,color,center,radii,{n=16,rows=10,shape=null,skin=bone}={}) {
    const rings=Array.from({length:rows+1},(_,i)=>{
      const a=(i/rows-.5)*(Math.PI-.02);
      return [center[1]+radii[1]*Math.sin(a),radii[0]*Math.cos(a),radii[2]*Math.cos(a),center[2],center[0]];
    });
    loft(bone,color,rings,{n,skin,shape});
  }
  // Indexed patches can carry authored normals (e.g. at split UVs) or
  // share the area-weighted normal pass used by the procedural garments.
  function patch(count,triangles,read) {
    const first=xyz.length/3;
    for(let i=0;i<count;i++){
      const {point,color,skin,targets,normal}=read(i);
      vertex(point,color,skin,targets);
      if (normal) patches.push([3*(first+i),normal]);
    }
    for(const i of triangles) indices.push(first+i);
  }
  function finish() {
    const normals=new Float32Array(xyz.length);
    for (let k=0;k<indices.length;k+=3) {
      const [a,b,c]=indices.slice(k,k+3).map(i=>3*i);
      const p=xyz.slice(a,a+3);
      const [x,y,z]=sub(xyz.slice(b,b+3),p),[u,v,w]=sub(xyz.slice(c,c+3),p);
      for (const i of [a,b,c]) {
        normals[i]+=y*w-z*v; normals[i+1]+=z*u-x*w; normals[i+2]+=x*v-y*u;
      }
    }
    for(const [i,n] of patches) normals.set(n,i);
    for (let i=0;i<normals.length;i+=3) {
      const size=Math.hypot(normals[i],normals[i+1],normals[i+2]);
      if (size<1e-15) throw new Error('Degenerate vertex '+i/3);
      normals.set(times(normals.slice(i,i+3),1/size),i);
    }
    if (xyz.length/3>=65535) throw new Error('Use 32-bit element indices');
    return {vertices:new Float32Array(xyz),colors:new Float32Array(colors),normals,
      joints:new Uint8Array(joints),weights:new Float32Array(weights),indices:new Uint16Array(indices),deltas};
  }
  return {loft,oval,patch,finish,vertexCount:()=>xyz.length/3};
}
