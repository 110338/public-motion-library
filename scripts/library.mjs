import fs from 'node:fs';
import path from 'node:path';
import { catalog } from './catalog.mjs';
import { readSource, classify } from '../src/library/intake.js';
import { splitMotion, joinMotion, bakeMotion } from '../src/library/tracks.js';
import { OPTIONAL } from '../src/library/layers.js';
import { LOCOMOTION } from '../src/performer/locomotion.js';
import { FIGURES } from '../src/core/characters.js';
import { createRig } from '../src/performer/rig.js';
import { buildModel } from '../src/performer/model.js';
import { readCommunity } from './community/read.mjs';
import { exportGlb, exportFigureGlb, exportReferenceGlb } from '../src/library/gltf.js';
import { MOTIONS } from '../src/library/compose.js';

const [command,file,destination]=process.argv.slice(2);
const save=(out,value)=>fs.writeFileSync(out,JSON.stringify(value)+'\n',{flag:'wx'});
switch(command) {
  case 'catalog': {
    const rows=await catalog();
    console.log(JSON.stringify(rows,null,2));
    break;
  }
  case 'check':
  case 'split': {
    const {motion,warnings}=readSource(file,fs.readFileSync(file,'utf8'));
    for (const msg of warnings) console.warn(msg);
    if(command==='check') {
      const result=await classify(motion,await catalog());
      console.log(result.kind,result.match??'',...(result.changes??[]));
      if(result.kind==='duplicate') process.exitCode=2;
    } else {
      const parts=splitMotion(motion);
      fs.mkdirSync(destination);
      for(const [name,track] of Object.entries(parts)) save(path.join(destination,name+'.json'),track);
      console.log(Object.keys(parts).join(' + '));
    }
    break;
  }
  case 'join': {
    const parts={};
    for (const key of ['body',...OPTIONAL]) {
      const p=path.join(file,key+'.json');
      if(fs.existsSync(p)) parts[key]=JSON.parse(fs.readFileSync(p,'utf8'));
    }
    save(destination,joinMotion(parts));
    break;
  }
  case 'movement': {
    const out=file??'tmp/movement',mode=destination??'in-place',level=process.argv[5]??'basic';
    if(!['in-place','travel'].includes(mode)||!['basic','full'].includes(level)) {
      throw new RangeError('Expected in-place|travel and basic|full');
    }
    const index=[];
    fs.mkdirSync(path.dirname(out),{recursive:true});
    fs.mkdirSync(out);
    for(const person of [...FIGURES,'studio','heng','xiu']) {
      const rig=createRig(person,level);
      fs.mkdirSync(path.join(out,person));
      for (const [id,{title}] of Object.entries(LOCOMOTION)) {
        const data=bakeMotion(rig,id,60,{},mode),body=data.body??data;
        const name=person+'/'+id+'.json';
        save(path.join(out,name),data);
        index.push({person,id,title,file:name,level,durationSec:body.durationSec,loop:body.loop,movement:body.movement});
      }
    }
    save(path.join(out,'index.json'),index);
    console.log(index.length,'files',level,mode);
    break;
  }
  case 'bundle': {
    const out=file??'tmp/bundle',person=destination??'studio';
    const level=process.argv[5]??'full',mode=process.argv[6]??'in-place';
    if(level==='mask'&&!FIGURES.includes(person))throw new RangeError('mask requires xian or che');
    const rig=createRig(person,level==='mask'?{hands:true,muscles:true}:level),mesh=buildModel(rig);
    const bank={...MOTIONS,...readCommunity()};
    const ids=Object.keys(bank),stem=[person,level,mode,ids.length].join('-');
    const glb=exportGlb(rig,mesh,ids,60,{},mode);
    fs.mkdirSync(out,{recursive:true});
    fs.writeFileSync(path.join(out,stem+'.glb'),glb,{flag:'wx'});
    save(path.join(out,stem+'.json'),ids.map(id=>{
      const {title,group,loop,duration,original,source,travel}=bank[id];
      return {id,title,group,duration,loop:!!loop,original,source:source?.url,travel};
    }));
    console.log(stem,rig.joints.length,'joints',glb.length,'bytes');
    break;
  }
  case 'figures': {
    const out=file??'tmp/figures';
    fs.mkdirSync(out,{recursive:true});
    for(const who of FIGURES)for(const layer of ['basic','mask','full']){
      const rig=createRig(who,layer==='mask'?{hands:true,muscles:true}:layer),mesh=buildModel(rig);
      for(const pose of ['T','measure','balance']){
        const name=[who,layer,pose].join('-')+'.glb';
        const data=pose==='T'?exportReferenceGlb(rig,mesh):exportFigureGlb(rig,mesh,pose);
        fs.writeFileSync(path.join(out,name),data,{flag:'wx'});
        console.log(name,rig.joints.length,'joints',data.length,'bytes');
      }
    }
    break;
  }
  case 'reference':
  case 'models': {
    const ref=command==='reference';
    const out=file??('tmp/'+command);
    fs.mkdirSync(out,{recursive:true});
    for(const person of [...FIGURES,'studio','heng','xiu']) for (const level of ['basic','full']) {
      const rig=createRig(person,level);
      const glb=ref?exportReferenceGlb(rig,buildModel(rig)):
        exportGlb(rig,buildModel(rig),Object.keys(MOTIONS),60,{},destination??'in-place');
      fs.writeFileSync(path.join(out,person+'-'+level+(ref?'-T':'')+'.glb'),glb,{flag:'wx'});
      console.log(person,level,rig.joints.length,'joints',ref?0:Object.keys(MOTIONS).length,'clips',glb.length,'bytes');
    }
    break;
  }
  default:
    console.error('catalog | check <file> | split <file> <new-folder> | join <folder> <new-file> | figures [new-folder] | reference [new-folder] | bundle [new-folder] [xian|che|studio|heng|xiu] [basic|mask|full] [in-place|travel] | models [new-folder] [in-place|travel] | movement [new-folder] [in-place|travel] [basic|full]');
    process.exitCode=1;
}
