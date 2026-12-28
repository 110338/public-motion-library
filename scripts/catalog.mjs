import fs from 'node:fs';
import path from 'node:path';
import { createRig } from '../src/performer/rig.js';
import { MOTIONS } from '../src/library/compose.js';
import { readCommunity } from './community/read.mjs';
import { bakeMotion, fingerprints, splitMotion } from '../src/library/tracks.js';
import { classify } from '../src/library/intake.js';
import { validatePackFiles } from '../src/core/validate.js';
import { SIGNED_FILES } from '../src/core/files.js';

const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
function dirs(root) {
  return fs.existsSync(root)?fs.readdirSync(root,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name).sort():[];
}

export function checkEntry(entry,id,version) {
  if (!/^[a-z][a-z0-9-]{1,62}$/.test(id)||!/^\d+\.\d+\.\d+$/.test(version)||
      entry.id!==id||entry.version!==version||entry.scope!=='motion-only'||entry.worldRules!==null||
      entry.lifecycle!=='experimental'||entry.license!=='CC-BY-4.0'||entry.confirmed!==true||
      ![entry.title,entry.author,entry.source,entry.sourceLicense,entry.confirmedBy].every(v=>typeof v==='string'&&v.trim())||
      !Number.isFinite(Date.parse(entry.confirmedAt))) throw new Error('请核对投稿目录、来源与授权声明 '+id+'@'+version);
}

export async function catalog(root='.') {
  // Only mesh-dependent ground corrections differ on the shared skeleton.
  const list=[],library={...MOTIONS,...readCommunity()};
  for (const person of ['heng','xiu','studio','xian','che']) {
    const rig=createRig(person,'full');
    for (const [id,spec] of Object.entries(library)) {
      if((person==='studio'||person==='che')&&!spec.floorMm)continue;
      // Keep one entry per performance. The viewer exports denser samples and
      // can bake travel, so index those exact alternatives under the same id.
      const options=spec.path||spec.stride||spec.flight?.distance?['in-place','travel']:['in-place'];
      const keys=[];
      for(const fps of [60,30]) for(const mode of options) {
        keys.push(await fingerprints(bakeMotion(rig,id,fps,{},mode)));
      }
      list.push({id:(spec.community?'community/':'')+person+'/'+id,title:spec.title,keys:keys[0],variants:keys.slice(1)});
    }
  }
  for(const kind of ['packs','motions']) {
    const base=path.join(root,kind);
    for(const id of dirs(base)) for(const version of dirs(path.join(base,id))) {
      const dir=path.join(base,id,version);
      const entry=read(path.join(dir,kind==='packs'?'pack.json':'entry.json'));
      if (kind==='packs') {
        const files=Object.fromEntries([...SIGNED_FILES,'CHECKSUMS.sha256'].map(k=>[k,fs.readFileSync(path.join(dir,k))]));
        const report=await validatePackFiles(files);
        if(!report.passed) throw new Error(dir+' 未通过动作包校验');
      } else checkEntry(entry,id,version);
      const motion=read(path.join(dir,'motion.json'));
      splitMotion(motion);
      const match=await classify(motion,list);
      if (match.kind==='duplicate'&&kind==='motions') throw new Error(dir+' 重复 '+match.match);
      list.push({id:kind+'/'+id+'@'+version,title:entry.title,keys:match.keys});
    }
  }
  return list;
}
