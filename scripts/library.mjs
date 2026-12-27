import fs from 'node:fs';
import path from 'node:path';
import { catalog } from './catalog.mjs';
import { readSource, classify } from '../src/library/intake.js';
import { splitMotion, joinMotion } from '../src/library/tracks.js';
import { OPTIONAL } from '../src/library/layers.js';
import { createRig } from '../src/performer/rig.js';
import { buildModel } from '../src/performer/model.js';
import { exportGlb } from '../src/library/gltf.js';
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
  case 'models': {
    const out=file??'tmp/models';
    fs.mkdirSync(out,{recursive:true});
    for(const person of ['heng','xiu']) for (const level of ['basic','full']) {
      const rig=createRig(person,level);
      const glb=exportGlb(rig,buildModel(rig));
      fs.writeFileSync(path.join(out,person+'-'+level+'.glb'),glb,{flag:'wx'});
      console.log(person,level,rig.joints.length,'joints',Object.keys(MOTIONS).length,'clips',glb.length,'bytes');
    }
    break;
  }
  default:
    console.error('catalog | check <file> | split <file> <new-folder> | join <folder> <new-file> | models [new-folder]');
    process.exitCode=1;
}
