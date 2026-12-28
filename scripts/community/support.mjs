// Bake contacts from the actual posed surface for the takes in which shoes
// alone are insufficient. A 60 Hz correction also covers half-frame playback.
import fs from 'node:fs';
import path from 'node:path';
import {createRig} from '../../src/performer/rig.js';
import {buildModel} from '../../src/performer/model.js';
import {deform} from '../../viewer/stage.js';
import {installCommunity,sampleCommunity} from '../../src/library/community.js';

const root=process.argv[2];
const file=path.join(root,'index.json');
const index=JSON.parse(fs.readFileSync(file,'utf8'));
for(const entry of index.clips)delete entry.floorMm;
const clips=installCommunity(index,fs.readFileSync(path.join(root,index.data)));
function support(id,level) {
  const rig=createRig(id,level),mesh=buildModel(rig);
  const xyz=new Float32Array(mesh.vertices.length),normals=new Float32Array(xyz.length);
  return (clip,time)=>{
    const pose=sampleCommunity(rig,clip,time);
    deform(rig,mesh,pose,xyz,normals);
    let h=Infinity;
    for(let i=1;i<xyz.length;i+=3)h=Math.min(h,xyz[i]);
    return pose.root[1]-h;
  };
}
for(const person of ['studio','heng','xiu','xian','che']) {
  const full=support(person,'full'),basic=support(person,'basic');
  const mask=['xian','che'].includes(person)?support(person,{muscles:true,hands:true}):null;
  for(const entry of index.clips.filter(e=>e.tags.includes('floor'))) {
    const clip=clips[entry.id];
    entry.floorMm??={};
    entry.floorMm[person]=Array.from({length:(entry.frames-1)*2+1},(_,i)=>{
      const t=i/60;
      const grounded=Math.max(full(clip,t),basic(clip,t),mask?mask(clip,t):-Infinity);
      return Math.ceil(grounded*1000);
    });
  }
}
fs.writeFileSync(file,JSON.stringify(index,null,2)+'\n');
